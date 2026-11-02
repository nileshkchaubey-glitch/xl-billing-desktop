-- Imported invoices share the regular financial header and receipt allocations.
-- Their immutable source snapshots bypass modern quantity/tax recalculation.
CREATE UNIQUE INDEX invoices_number_identity ON invoices(business_id,invoice_number COLLATE NOCASE);
CREATE TABLE imported_invoice_snapshots (
 invoice_id TEXT PRIMARY KEY REFERENCES invoices(id), batch_id TEXT NOT NULL REFERENCES import_batches(id),
 source_collection TEXT NOT NULL CHECK(source_collection IN ('invoices','invoice_recycle')),
 source_id TEXT NOT NULL, source_version TEXT NOT NULL, source_state TEXT NOT NULL CHECK(source_state IN ('active','cancelled','deleted')),
 state_date TEXT, snapshot_json TEXT NOT NULL, snapshot_sha256 TEXT NOT NULL CHECK(length(snapshot_sha256)=64),
 UNIQUE(batch_id,source_collection,source_id)
);
CREATE TABLE imported_payment_sources (
 payment_id TEXT PRIMARY KEY REFERENCES payments(id), invoice_id TEXT NOT NULL REFERENCES imported_invoice_snapshots(invoice_id),
 batch_id TEXT NOT NULL REFERENCES import_batches(id), source_id TEXT NOT NULL, source_mode TEXT NOT NULL,
 UNIQUE(invoice_id,source_id)
);
CREATE TABLE invoice_adjustments (
 id TEXT PRIMARY KEY, invoice_id TEXT NOT NULL REFERENCES imported_invoice_snapshots(invoice_id),
 business_date TEXT NOT NULL, amount_paise INTEGER NOT NULL CHECK(amount_paise>0),
 source_id TEXT NOT NULL, reason TEXT NOT NULL, UNIQUE(invoice_id,source_id)
);
CREATE TRIGGER imported_snapshot_no_update BEFORE UPDATE ON imported_invoice_snapshots BEGIN SELECT RAISE(ABORT,'Imported snapshots are immutable'); END;
CREATE TRIGGER imported_snapshot_no_delete BEFORE DELETE ON imported_invoice_snapshots BEGIN SELECT RAISE(ABORT,'Imported snapshots are immutable'); END;
CREATE TRIGGER imported_payment_no_update BEFORE UPDATE ON imported_payment_sources BEGIN SELECT RAISE(ABORT,'Imported receipt provenance is immutable'); END;
CREATE TRIGGER imported_payment_no_delete BEFORE DELETE ON imported_payment_sources BEGIN SELECT RAISE(ABORT,'Imported receipt provenance is immutable'); END;
CREATE TRIGGER imported_receipt_immutable BEFORE UPDATE ON payments WHEN EXISTS(SELECT 1 FROM imported_payment_sources s WHERE s.payment_id=OLD.id) BEGIN SELECT RAISE(ABORT,'Imported receipts cannot be rewritten or reversed'); END;
CREATE TRIGGER imported_invoice_immutable BEFORE UPDATE ON invoices WHEN EXISTS(SELECT 1 FROM imported_invoice_snapshots s WHERE s.invoice_id=OLD.id) BEGIN SELECT RAISE(ABORT,'Imported invoice snapshots cannot be amended or cancelled'); END;
CREATE TRIGGER adjustment_no_update BEFORE UPDATE ON invoice_adjustments BEGIN SELECT RAISE(ABORT,'Source adjustments are immutable'); END;
CREATE TRIGGER adjustment_no_delete BEFORE DELETE ON invoice_adjustments BEGIN SELECT RAISE(ABORT,'Source adjustments are immutable'); END;
CREATE TRIGGER adjustment_guard BEFORE INSERT ON invoice_adjustments BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM invoices i WHERE i.id=NEW.invoice_id AND NEW.business_date>=i.invoice_date AND NEW.amount_paise<=i.total_paise-COALESCE((SELECT sum(a.amount_paise) FROM invoice_adjustments a WHERE a.invoice_id=i.id),0)-COALESCE((SELECT sum(a.amount_paise) FROM payment_allocations a JOIN payments p ON p.id=a.payment_id WHERE a.invoice_id=i.id AND p.status='ACTIVE'),0)) THEN RAISE(ABORT,'Source adjustment exceeds invoice balance or precedes invoice') END;
END;
DROP TRIGGER allocation_guard;
CREATE TRIGGER allocation_guard BEFORE INSERT ON payment_allocations BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM payments p JOIN invoices i ON i.id=NEW.invoice_id WHERE p.id=NEW.payment_id AND p.business_id=i.business_id AND p.party_id=i.party_id AND p.status='ACTIVE' AND (i.status='ISSUED' OR EXISTS(SELECT 1 FROM imported_payment_sources s WHERE s.payment_id=p.id AND s.invoice_id=i.id))) THEN RAISE(ABORT,'Allocation party/business/status mismatch') END;
 SELECT CASE WHEN NEW.amount_paise>(SELECT i.total_paise-COALESCE((SELECT sum(a.amount_paise) FROM payment_allocations a JOIN payments p ON p.id=a.payment_id WHERE a.invoice_id=i.id AND p.status='ACTIVE'),0)-COALESCE((SELECT sum(a.amount_paise) FROM invoice_adjustments a WHERE a.invoice_id=i.id),0) FROM invoices i WHERE i.id=NEW.invoice_id) THEN RAISE(ABORT,'Allocation exceeds invoice balance') END;
 SELECT CASE WHEN NEW.amount_paise>(SELECT amount_paise-COALESCE((SELECT sum(amount_paise) FROM payment_allocations WHERE payment_id=NEW.payment_id),0)-COALESCE((SELECT sum(amount_paise) FROM opening_allocations WHERE payment_id=NEW.payment_id),0) FROM payments WHERE id=NEW.payment_id) THEN RAISE(ABORT,'Allocation exceeds receipt amount') END;
END;
