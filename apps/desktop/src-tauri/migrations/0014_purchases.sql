-- Purchase bills (#97, spec #48 sections 3 and 5). Additive only.

-- Own yearly series: PUR/<FY>/000001. Advanced only inside a successful save.
CREATE TABLE purchase_series (
 id TEXT PRIMARY KEY,
 business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
 financial_year TEXT NOT NULL CHECK (financial_year GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
 next_sequence INTEGER NOT NULL CHECK (next_sequence > 0),
 UNIQUE (business_id, financial_year)
);
CREATE TRIGGER purchase_series_forward BEFORE UPDATE ON purchase_series BEGIN
 SELECT CASE WHEN NEW.id != OLD.id OR NEW.business_id != OLD.business_id OR NEW.financial_year != OLD.financial_year OR NEW.next_sequence <= OLD.next_sequence
 THEN RAISE(ABORT,'Purchase numbers only move forward') END;
END;
CREATE TRIGGER purchase_series_no_delete BEFORE DELETE ON purchase_series BEGIN SELECT RAISE(ABORT,'Purchase series cannot be deleted'); END;

CREATE TABLE purchase_bills (
 id TEXT PRIMARY KEY,
 business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
 supplier_id TEXT NOT NULL REFERENCES parties(id) ON DELETE RESTRICT,
 series_id TEXT NOT NULL REFERENCES purchase_series(id) ON DELETE RESTRICT,
 financial_year TEXT NOT NULL CHECK (financial_year GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
 purchase_number TEXT NOT NULL CHECK (substr(purchase_number, 1, length(financial_year) + 5) = 'PUR/' || financial_year || '/'),
 -- As typed (trimmed); NULL when blank. The key is lowercase without spaces (duplicate check).
 supplier_bill_no TEXT CHECK (supplier_bill_no IS NULL OR length(trim(supplier_bill_no)) > 0),
 supplier_bill_key TEXT,
 idempotency_key TEXT NOT NULL UNIQUE,
 request_hash TEXT NOT NULL,
 bill_date TEXT NOT NULL CHECK (bill_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
 due_date TEXT CHECK (due_date IS NULL OR due_date >= bill_date),
 notes TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','CANCELLED')),
 subtotal_paise INTEGER NOT NULL CHECK (subtotal_paise >= 0),
 discount_kind TEXT NOT NULL CHECK (discount_kind IN ('AMOUNT','PERCENT')),
 discount_value TEXT NOT NULL,
 discount_paise INTEGER NOT NULL CHECK (discount_paise >= 0 AND discount_paise <= subtotal_paise),
 other_charges_label TEXT NOT NULL DEFAULT '',
 other_charges_paise INTEGER NOT NULL DEFAULT 0 CHECK (other_charges_paise >= 0),
 round_off_paise INTEGER NOT NULL DEFAULT 0 CHECK (round_off_paise BETWEEN -99 AND 99),
 total_paise INTEGER NOT NULL CHECK (total_paise >= 0 AND total_paise = subtotal_paise - discount_paise + other_charges_paise + round_off_paise),
 supplier_name_snapshot TEXT NOT NULL,
 supplier_phone_snapshot TEXT NOT NULL,
 supplier_address_snapshot TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 CHECK ((supplier_bill_no IS NULL) = (supplier_bill_key IS NULL)),
 UNIQUE (business_id, purchase_number)
);
CREATE INDEX purchase_bills_date ON purchase_bills(business_id, bill_date DESC, created_at DESC);
CREATE INDEX purchase_bills_supplier ON purchase_bills(supplier_id, status, bill_date DESC);
-- Owner answer 3b: a typed supplier bill no. is unique per supplier per financial year (active bills).
CREATE UNIQUE INDEX purchase_bills_supplier_bill_no ON purchase_bills(business_id, supplier_id, financial_year, supplier_bill_key)
 WHERE supplier_bill_key IS NOT NULL AND status = 'ACTIVE';

CREATE TABLE purchase_lines (
 id TEXT PRIMARY KEY,
 purchase_id TEXT NOT NULL REFERENCES purchase_bills(id) ON DELETE RESTRICT,
 position INTEGER NOT NULL CHECK (position >= 0),
 item_id TEXT NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
 item_name_snapshot TEXT NOT NULL,
 unit_snapshot TEXT NOT NULL,
 brand_snapshot TEXT NOT NULL,
 packing_snapshot TEXT NOT NULL,
 qty_precision_snapshot INTEGER NOT NULL CHECK (qty_precision_snapshot BETWEEN 0 AND 3),
 packs_count INTEGER CHECK (packs_count IS NULL OR packs_count > 0),
 qty_per_pack_decimal TEXT NOT NULL,
 final_qty_decimal TEXT NOT NULL,
 final_qty_milli INTEGER NOT NULL CHECK (final_qty_milli > 0),
 -- UNIT: rate per final unit (FIN-02). PACK: rate per pack, amount = packs x rate (owner answer 1b).
 rate_kind TEXT NOT NULL CHECK (rate_kind IN ('UNIT','PACK')),
 rate_paise INTEGER NOT NULL CHECK (rate_paise >= 0),
 amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
 -- Rate per final unit, rounded half-up: the item's last buy rate.
 unit_rate_paise INTEGER NOT NULL CHECK (unit_rate_paise >= 0),
 CHECK (rate_kind != 'PACK' OR (packs_count IS NOT NULL AND amount_paise = packs_count * rate_paise)),
 CHECK (rate_kind != 'UNIT' OR unit_rate_paise = rate_paise),
 UNIQUE (purchase_id, position)
);
CREATE INDEX purchase_lines_item ON purchase_lines(item_id, purchase_id);

CREATE TABLE purchase_revisions (
 purchase_id TEXT NOT NULL REFERENCES purchase_bills(id) ON DELETE RESTRICT,
 revision INTEGER NOT NULL CHECK (revision > 0),
 action TEXT NOT NULL CHECK (action IN ('SAVED','AMENDED','CANCELLED')),
 reason TEXT NOT NULL,
 snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
 created_at TEXT NOT NULL,
 PRIMARY KEY (purchase_id, revision)
);
CREATE TRIGGER purchase_revision_no_update BEFORE UPDATE ON purchase_revisions BEGIN SELECT RAISE(ABORT,'Purchase revisions are immutable'); END;
CREATE TRIGGER purchase_revision_no_delete BEFORE DELETE ON purchase_revisions BEGIN SELECT RAISE(ABORT,'Purchase revisions are immutable'); END;

-- Replay keys for edit, cancel and move-to-bin (a new bill uses purchase_bills.idempotency_key).
CREATE TABLE purchase_operations (
 idempotency_key TEXT PRIMARY KEY,
 request_hash TEXT NOT NULL,
 purchase_id TEXT NOT NULL REFERENCES purchase_bills(id) ON DELETE RESTRICT,
 snapshot_json TEXT NOT NULL,
 created_at TEXT NOT NULL
);
CREATE TRIGGER purchase_operation_no_update BEFORE UPDATE ON purchase_operations BEGIN SELECT RAISE(ABORT,'Purchase operations are immutable'); END;
CREATE TRIGGER purchase_operation_no_delete BEFORE DELETE ON purchase_operations BEGIN SELECT RAISE(ABORT,'Purchase operations are immutable'); END;

-- Exists only inside an edit or cancel transaction (FIN-06 mirror).
CREATE TABLE purchase_edit_context (
 purchase_id TEXT PRIMARY KEY REFERENCES purchase_bills(id) ON DELETE RESTRICT,
 expected_revision INTEGER NOT NULL,
 action TEXT NOT NULL CHECK (action IN ('AMENDED','CANCELLED'))
);

CREATE TRIGGER purchase_no_delete BEFORE DELETE ON purchase_bills BEGIN SELECT RAISE(ABORT,'Purchase bills cannot be deleted'); END;
CREATE TRIGGER purchase_update_guard BEFORE UPDATE ON purchase_bills BEGIN
 SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM purchase_edit_context c WHERE c.purchase_id = OLD.id AND c.expected_revision = OLD.revision
   AND ((c.action = 'AMENDED' AND NEW.status = 'ACTIVE') OR (c.action = 'CANCELLED' AND NEW.status = 'CANCELLED')))
  OR OLD.status != 'ACTIVE' OR NEW.revision != OLD.revision + 1
  OR NEW.id != OLD.id OR NEW.business_id != OLD.business_id OR NEW.supplier_id != OLD.supplier_id OR NEW.series_id != OLD.series_id
  OR NEW.financial_year != OLD.financial_year OR NEW.purchase_number != OLD.purchase_number
  OR NEW.idempotency_key != OLD.idempotency_key OR NEW.request_hash != OLD.request_hash OR NEW.created_at != OLD.created_at
  OR NEW.supplier_name_snapshot != OLD.supplier_name_snapshot OR NEW.supplier_phone_snapshot != OLD.supplier_phone_snapshot
  OR NEW.supplier_address_snapshot != OLD.supplier_address_snapshot
  OR (NEW.status = 'CANCELLED' AND (NEW.bill_date != OLD.bill_date OR NEW.total_paise != OLD.total_paise OR NEW.supplier_bill_no IS NOT OLD.supplier_bill_no))
  OR NOT EXISTS (SELECT 1 FROM purchase_revisions r WHERE r.purchase_id = OLD.id AND r.revision = OLD.revision)
 THEN RAISE(ABORT,'Purchase change requires an active edit of the saved revision') END;
END;

CREATE TRIGGER purchase_line_no_update BEFORE UPDATE ON purchase_lines BEGIN SELECT RAISE(ABORT,'Purchase lines are immutable'); END;
CREATE TRIGGER purchase_line_delete_guard BEFORE DELETE ON purchase_lines BEGIN
 SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM purchase_edit_context c JOIN purchase_bills b ON b.id = c.purchase_id
   WHERE c.purchase_id = OLD.purchase_id AND c.action = 'AMENDED' AND b.status = 'ACTIVE' AND b.revision = c.expected_revision)
 THEN RAISE(ABORT,'Purchase lines change only inside an edit') END;
END;
CREATE TRIGGER purchase_line_insert_guard BEFORE INSERT ON purchase_lines
WHEN EXISTS (SELECT 1 FROM purchase_revisions r WHERE r.purchase_id = NEW.purchase_id) BEGIN
 SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM purchase_edit_context c JOIN purchase_bills b ON b.id = c.purchase_id
   WHERE c.purchase_id = NEW.purchase_id AND c.action = 'AMENDED' AND b.status = 'ACTIVE' AND b.revision = c.expected_revision + 1)
 THEN RAISE(ABORT,'Purchase lines change only inside an edit') END;
END;

-- Singleton working draft, separate from the sale draft; consumes no number.
CREATE TABLE purchase_drafts (
 id TEXT PRIMARY KEY CHECK (id = 'working'),
 business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
 idempotency_key TEXT NOT NULL,
 draft_json TEXT NOT NULL,
 updated_at TEXT NOT NULL
);

-- Purchase Recycle Bin: separate from recycle_bin_entries (its CHECK stays unchanged).
CREATE TABLE purchase_bin_entries (
 id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
 business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
 purchase_id TEXT NOT NULL UNIQUE REFERENCES purchase_bills(id) ON DELETE RESTRICT,
 deleted_at TEXT NOT NULL CHECK (deleted_at LIKE '%Z' AND julianday(deleted_at) IS NOT NULL),
 reason TEXT NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 1000),
 idempotency_key TEXT NOT NULL CHECK (length(trim(idempotency_key)) BETWEEN 1 AND 128),
 request_hash TEXT NOT NULL CHECK (length(request_hash) = 64),
 original_snapshot_json TEXT NOT NULL CHECK (json_valid(original_snapshot_json)),
 original_snapshot_hash TEXT NOT NULL CHECK (length(original_snapshot_hash) = 64),
 bill_date TEXT NOT NULL,
 purchase_number TEXT NOT NULL,
 supplier_name TEXT NOT NULL,
 total_paise TEXT NOT NULL,
 UNIQUE (business_id, idempotency_key)
);
CREATE INDEX purchase_bin_business_date ON purchase_bin_entries(business_id, deleted_at DESC, id DESC);
CREATE TRIGGER purchase_bin_no_update BEFORE UPDATE ON purchase_bin_entries BEGIN SELECT RAISE(ABORT,'Recycle Bin events are immutable'); END;
CREATE TRIGGER purchase_bin_no_delete BEFORE DELETE ON purchase_bin_entries BEGIN SELECT RAISE(ABORT,'Recycle Bin events are immutable'); END;
CREATE TRIGGER purchase_bin_guard BEFORE INSERT ON purchase_bin_entries BEGIN
 SELECT CASE WHEN NOT EXISTS (
  SELECT 1 FROM purchase_bills b
  JOIN purchase_revisions original ON original.purchase_id = b.id AND original.revision = b.revision - 1
  JOIN purchase_revisions cancelled ON cancelled.purchase_id = b.id AND cancelled.revision = b.revision
  JOIN purchase_operations op ON op.purchase_id = b.id AND op.idempotency_key = NEW.idempotency_key
  WHERE b.id = NEW.purchase_id AND b.business_id = NEW.business_id AND b.status = 'CANCELLED'
   AND b.updated_at = NEW.deleted_at AND op.request_hash = NEW.request_hash AND op.snapshot_json = cancelled.snapshot_json
   AND cancelled.action = 'CANCELLED' AND cancelled.reason = NEW.reason
   AND original.action IN ('SAVED','AMENDED') AND original.snapshot_json = NEW.original_snapshot_json
   AND json_extract(NEW.original_snapshot_json, '$.id') = b.id AND json_extract(NEW.original_snapshot_json, '$.status') = 'ACTIVE'
   AND b.bill_date = NEW.bill_date AND b.purchase_number = NEW.purchase_number
   AND b.supplier_name_snapshot = NEW.supplier_name AND CAST(b.total_paise AS TEXT) = NEW.total_paise
 ) THEN RAISE(ABORT,'Purchase Recycle Bin requires a matching purchase cancellation in this business') END;
END;
