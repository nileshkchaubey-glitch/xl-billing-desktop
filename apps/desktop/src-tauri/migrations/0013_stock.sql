-- Stock ledger, sale posting and opening stock (#92, spec #48 section 3). Additive only.
ALTER TABLE items ADD COLUMN purchase_rate_paise INTEGER CHECK (purchase_rate_paise IS NULL OR purchase_rate_paise >= 0);
ALTER TABLE items ADD COLUMN min_stock_milli INTEGER CHECK (min_stock_milli IS NULL OR min_stock_milli >= 0);

-- One row per business, written once by the first opening stock save.
CREATE TABLE stock_settings (
 business_id TEXT PRIMARY KEY REFERENCES businesses(id) ON DELETE RESTRICT,
 start_date TEXT NOT NULL CHECK (start_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
 started_at TEXT NOT NULL,
 created_at TEXT NOT NULL
);
CREATE TRIGGER stock_settings_no_update BEFORE UPDATE ON stock_settings BEGIN SELECT RAISE(ABORT,'Stock start date cannot change'); END;
CREATE TRIGGER stock_settings_no_delete BEFORE DELETE ON stock_settings BEGIN SELECT RAISE(ABORT,'Stock start date cannot change'); END;

-- Opening now; Adjust Stock, Stock Count and Fix Cost come with #93.
CREATE TABLE stock_corrections (
 id TEXT PRIMARY KEY,
 business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
 kind TEXT NOT NULL CHECK (kind IN ('OPENING','ADJUST','COUNT','FIX_COST')),
 number TEXT,
 business_date TEXT NOT NULL,
 reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
 created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX stock_corrections_number ON stock_corrections(business_id, number) WHERE number IS NOT NULL;
CREATE TABLE stock_correction_lines (
 correction_id TEXT NOT NULL REFERENCES stock_corrections(id) ON DELETE RESTRICT,
 position INTEGER NOT NULL CHECK (position >= 0),
 item_id TEXT NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
 entered_qty_milli INTEGER,
 cost_rate_millipaise INTEGER CHECK (cost_rate_millipaise IS NULL OR cost_rate_millipaise >= 0),
 PRIMARY KEY (correction_id, position)
);
CREATE TRIGGER stock_correction_no_update BEFORE UPDATE ON stock_corrections BEGIN SELECT RAISE(ABORT,'Stock corrections are immutable'); END;
CREATE TRIGGER stock_correction_no_delete BEFORE DELETE ON stock_corrections BEGIN SELECT RAISE(ABORT,'Stock corrections are immutable'); END;
CREATE TRIGGER stock_correction_line_no_update BEFORE UPDATE ON stock_correction_lines BEGIN SELECT RAISE(ABORT,'Stock corrections are immutable'); END;
CREATE TRIGGER stock_correction_line_no_delete BEFORE DELETE ON stock_correction_lines BEGIN SELECT RAISE(ABORT,'Stock corrections are immutable'); END;

CREATE TABLE stock_operations (
 idempotency_key TEXT PRIMARY KEY,
 request_hash TEXT NOT NULL,
 correction_id TEXT NOT NULL REFERENCES stock_corrections(id) ON DELETE RESTRICT,
 snapshot_json TEXT NOT NULL,
 created_at TEXT NOT NULL
);
CREATE TRIGGER stock_operation_no_update BEFORE UPDATE ON stock_operations BEGIN SELECT RAISE(ABORT,'Stock operations are immutable'); END;
CREATE TRIGGER stock_operation_no_delete BEFORE DELETE ON stock_operations BEGIN SELECT RAISE(ABORT,'Stock operations are immutable'); END;

-- Append-only ledger. seq is the posting order per business; balance_* is the item's stock after the row.
CREATE TABLE stock_movements (
 id TEXT PRIMARY KEY,
 business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
 item_id TEXT NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
 seq INTEGER NOT NULL CHECK (seq > 0),
 business_date TEXT NOT NULL CHECK (business_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
 kind TEXT NOT NULL CHECK (kind IN ('OPENING','PURCHASE','PURCHASE_REVERSAL','SALE','SALE_REVERSAL','ADJUSTMENT','COST_ADJUSTMENT')),
 source_type TEXT NOT NULL CHECK (source_type IN ('INVOICE','STOCK_CORRECTION','PURCHASE')),
 source_id TEXT NOT NULL,
 source_revision INTEGER NOT NULL CHECK (source_revision > 0),
 source_position INTEGER NOT NULL CHECK (source_position >= 0),
 qty_milli INTEGER NOT NULL,
 value_paise INTEGER NOT NULL,
 cost_status TEXT NOT NULL CHECK (cost_status IN ('EXACT','ESTIMATED','MISSING')),
 balance_qty_milli INTEGER NOT NULL,
 balance_value_paise INTEGER NOT NULL,
 balance_unit_cost_millipaise INTEGER,
 balance_cost_missing INTEGER NOT NULL CHECK (balance_cost_missing IN (0,1)),
 reverses_id TEXT REFERENCES stock_movements(id) ON DELETE RESTRICT,
 reason TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL,
 UNIQUE (business_id, seq),
 CHECK ((kind IN ('SALE_REVERSAL','PURCHASE_REVERSAL')) = (reverses_id IS NOT NULL)),
 CHECK (kind != 'SALE' OR qty_milli < 0),
 CHECK (kind != 'SALE_REVERSAL' OR qty_milli > 0),
 CHECK (kind != 'OPENING' OR (qty_milli >= 0 AND value_paise >= 0)),
 CHECK (kind != 'COST_ADJUSTMENT' OR qty_milli = 0)
);
CREATE INDEX stock_movements_item ON stock_movements(business_id, item_id, seq);
CREATE INDEX stock_movements_source ON stock_movements(business_id, source_type, source_id);
CREATE UNIQUE INDEX stock_movements_one_reversal ON stock_movements(reverses_id) WHERE reverses_id IS NOT NULL;
CREATE UNIQUE INDEX stock_movements_one_opening ON stock_movements(business_id, item_id) WHERE kind = 'OPENING';
CREATE TRIGGER stock_movement_no_update BEFORE UPDATE ON stock_movements BEGIN SELECT RAISE(ABORT,'Stock movements are append-only'); END;
CREATE TRIGGER stock_movement_no_delete BEFORE DELETE ON stock_movements BEGIN SELECT RAISE(ABORT,'Stock movements are append-only'); END;
CREATE TRIGGER stock_movement_chain_guard BEFORE INSERT ON stock_movements BEGIN
 SELECT CASE WHEN NEW.seq != COALESCE((SELECT max(seq) FROM stock_movements WHERE business_id = NEW.business_id), 0) + 1
  OR NEW.balance_qty_milli != COALESCE((SELECT balance_qty_milli FROM stock_movements WHERE business_id = NEW.business_id AND item_id = NEW.item_id ORDER BY seq DESC LIMIT 1), 0) + NEW.qty_milli
  OR NEW.balance_value_paise != COALESCE((SELECT balance_value_paise FROM stock_movements WHERE business_id = NEW.business_id AND item_id = NEW.item_id ORDER BY seq DESC LIMIT 1), 0) + NEW.value_paise
 THEN RAISE(ABORT,'Stock movement must follow posting order and the running balance') END;
END;
CREATE TRIGGER stock_reversal_guard BEFORE INSERT ON stock_movements WHEN NEW.reverses_id IS NOT NULL BEGIN
 SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM stock_movements o WHERE o.id = NEW.reverses_id AND o.business_id = NEW.business_id AND o.item_id = NEW.item_id
  AND o.source_type = NEW.source_type AND o.source_id = NEW.source_id AND o.qty_milli = -NEW.qty_milli AND o.value_paise = -NEW.value_paise
  AND ((o.kind = 'SALE' AND NEW.kind = 'SALE_REVERSAL') OR (o.kind = 'PURCHASE' AND NEW.kind = 'PURCHASE_REVERSAL')))
 THEN RAISE(ABORT,'Stock reversal must mirror its original row exactly') END;
END;

-- Fast cache: always equal to the item's latest ledger balance (checked again by health and backup verify).
CREATE TABLE item_stock (
 item_id TEXT PRIMARY KEY REFERENCES items(id) ON DELETE RESTRICT,
 business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
 qty_milli INTEGER NOT NULL,
 value_paise INTEGER NOT NULL,
 unit_cost_millipaise INTEGER,
 cost_missing INTEGER NOT NULL CHECK (cost_missing IN (0,1)),
 last_seq INTEGER NOT NULL CHECK (last_seq > 0),
 updated_at TEXT NOT NULL
);
CREATE TRIGGER item_stock_insert_guard BEFORE INSERT ON item_stock BEGIN
 SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM stock_movements m WHERE m.business_id = NEW.business_id AND m.item_id = NEW.item_id AND m.seq = NEW.last_seq
  AND m.balance_qty_milli = NEW.qty_milli AND m.balance_value_paise = NEW.value_paise AND m.balance_unit_cost_millipaise IS NEW.unit_cost_millipaise AND m.balance_cost_missing = NEW.cost_missing)
  OR EXISTS (SELECT 1 FROM stock_movements m WHERE m.business_id = NEW.business_id AND m.item_id = NEW.item_id AND m.seq > NEW.last_seq)
 THEN RAISE(ABORT,'Item stock must equal its latest stock movement') END;
END;
CREATE TRIGGER item_stock_update_guard BEFORE UPDATE ON item_stock BEGIN
 SELECT CASE WHEN NEW.item_id != OLD.item_id OR NEW.business_id != OLD.business_id OR NEW.last_seq <= OLD.last_seq
  OR NOT EXISTS (SELECT 1 FROM stock_movements m WHERE m.business_id = NEW.business_id AND m.item_id = NEW.item_id AND m.seq = NEW.last_seq
  AND m.balance_qty_milli = NEW.qty_milli AND m.balance_value_paise = NEW.value_paise AND m.balance_unit_cost_millipaise IS NEW.unit_cost_millipaise AND m.balance_cost_missing = NEW.cost_missing)
  OR EXISTS (SELECT 1 FROM stock_movements m WHERE m.business_id = NEW.business_id AND m.item_id = NEW.item_id AND m.seq > NEW.last_seq)
 THEN RAISE(ABORT,'Item stock must equal its latest stock movement') END;
END;
CREATE TRIGGER item_stock_no_delete BEFORE DELETE ON item_stock BEGIN SELECT RAISE(ABORT,'Item stock cannot be deleted'); END;
