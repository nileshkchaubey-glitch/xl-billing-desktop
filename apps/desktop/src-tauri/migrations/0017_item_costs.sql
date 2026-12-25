-- Item cost rules (#242, FIN-11, FIN-14, FIN-19). Additive only: no old row changes.

-- Line amount plus its share of (other charges - bill discount). NULL on a bill saved before
-- schema 17: its stock value was the line amount only.
ALTER TABLE purchase_lines ADD COLUMN cost_paise INTEGER CHECK (cost_paise IS NULL OR cost_paise >= 0);

-- Cost per unit typed by the owner, used only when stock has no known cost.
-- Its history is in audit_events.
ALTER TABLE items ADD COLUMN typed_cost_paise INTEGER CHECK (typed_cost_paise IS NULL OR typed_cost_paise >= 0);
ALTER TABLE items ADD COLUMN typed_cost_at TEXT CHECK ((typed_cost_at IS NULL) = (typed_cost_paise IS NULL));

-- Estimated cost of a sale line whose stock row is absent or MISSING. Frozen with the bill
-- (version 1); a later fill adds a version and the newest counts.
CREATE TABLE sale_line_costs (
 business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
 invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE RESTRICT,
 invoice_revision INTEGER NOT NULL CHECK (invoice_revision > 0),
 position INTEGER NOT NULL CHECK (position >= 0),
 version INTEGER NOT NULL CHECK (version > 0),
 item_id TEXT NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
 qty_milli INTEGER NOT NULL CHECK (qty_milli > 0),
 cost_paise INTEGER NOT NULL CHECK (cost_paise >= 0),
 source TEXT NOT NULL CHECK (source IN ('LAST_BUY','TYPED','FILLED')),
 created_at TEXT NOT NULL,
 PRIMARY KEY (invoice_id, invoice_revision, position, version)
);
CREATE TRIGGER sale_line_cost_no_update BEFORE UPDATE ON sale_line_costs BEGIN SELECT RAISE(ABORT,'Sale line costs are immutable'); END;
CREATE TRIGGER sale_line_cost_no_delete BEFORE DELETE ON sale_line_costs BEGIN SELECT RAISE(ABORT,'Sale line costs are immutable'); END;
CREATE TRIGGER sale_line_cost_insert_guard BEFORE INSERT ON sale_line_costs BEGIN
 -- Only a line of the current revision of an issued bill made in this app.
 SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM invoices i JOIN invoice_lines l ON l.invoice_id = i.id AND l.position = NEW.position
   WHERE i.id = NEW.invoice_id AND i.business_id = NEW.business_id AND i.status = 'ISSUED' AND i.revision = NEW.invoice_revision AND l.item_id = NEW.item_id)
  OR EXISTS (SELECT 1 FROM imported_invoice_snapshots s WHERE s.invoice_id = NEW.invoice_id)
 THEN RAISE(ABORT,'Sale line cost needs its line on the current issued bill') END;
 -- Versions follow each other, and a last-buy cost is never replaced.
 SELECT CASE WHEN NEW.version != COALESCE((SELECT max(version) FROM sale_line_costs c WHERE c.invoice_id = NEW.invoice_id AND c.invoice_revision = NEW.invoice_revision AND c.position = NEW.position), 0) + 1
  OR (NEW.version > 1 AND (NEW.source != 'FILLED' OR EXISTS (SELECT 1 FROM sale_line_costs c WHERE c.invoice_id = NEW.invoice_id AND c.invoice_revision = NEW.invoice_revision AND c.position = NEW.position AND c.source = 'LAST_BUY')))
 THEN RAISE(ABORT,'Only a typed or filled cost can be filled again') END;
 -- A known stock cost always comes first.
 SELECT CASE WHEN EXISTS (SELECT 1 FROM stock_movements m WHERE m.business_id = NEW.business_id AND m.source_type = 'INVOICE' AND m.source_id = NEW.invoice_id
   AND m.kind = 'SALE' AND m.source_position = NEW.position AND m.cost_status != 'MISSING' AND NOT EXISTS (SELECT 1 FROM stock_movements r WHERE r.reverses_id = m.id))
 THEN RAISE(ABORT,'This sale line already has its stock cost') END;
END;
