ALTER TABLE payments ADD COLUMN reference TEXT NOT NULL DEFAULT '';
ALTER TABLE payments ADD COLUMN notes TEXT NOT NULL DEFAULT '';
ALTER TABLE payments ADD COLUMN request_hash TEXT;
ALTER TABLE payments ADD COLUMN reversal_reason TEXT;
ALTER TABLE payments ADD COLUMN reversed_at TEXT;
ALTER TABLE payments ADD COLUMN reversal_key TEXT;
CREATE UNIQUE INDEX payments_reversal_key ON payments(reversal_key) WHERE reversal_key IS NOT NULL;
ALTER TABLE payments ADD COLUMN reversal_hash TEXT;
DROP TRIGGER payment_no_update;
CREATE TRIGGER payment_update_guard BEFORE UPDATE ON payments BEGIN
 SELECT CASE WHEN substr(OLD.idempotency_key,1,8) = 'invoice:' OR OLD.status != 'ACTIVE' OR NEW.status != 'REVERSED' OR NEW.id != OLD.id OR NEW.business_id != OLD.business_id OR NEW.party_id != OLD.party_id OR NEW.payment_date != OLD.payment_date OR NEW.amount_paise != OLD.amount_paise OR NEW.method != OLD.method OR NEW.idempotency_key != OLD.idempotency_key OR NEW.created_at != OLD.created_at OR NEW.reference != OLD.reference OR NEW.notes != OLD.notes OR NEW.request_hash IS NOT OLD.request_hash OR NEW.reversal_reason IS NULL OR length(trim(NEW.reversal_reason)) = 0 OR NEW.reversed_at IS NULL OR NEW.reversal_key IS NULL OR NEW.reversal_hash IS NULL THEN RAISE(ABORT, 'Only independent active receipt reversal is allowed') END;
END;
CREATE TABLE invoice_revisions (
 invoice_id TEXT NOT NULL REFERENCES invoices(id), revision INTEGER NOT NULL CHECK(revision > 0),
 action TEXT NOT NULL, reason TEXT NOT NULL, snapshot_json TEXT NOT NULL, created_at TEXT NOT NULL,
 PRIMARY KEY(invoice_id, revision)
);
CREATE TRIGGER revision_no_update BEFORE UPDATE ON invoice_revisions BEGIN SELECT RAISE(ABORT, 'Invoice revisions are immutable'); END;
CREATE TRIGGER revision_no_delete BEFORE DELETE ON invoice_revisions BEGIN SELECT RAISE(ABORT, 'Invoice revisions are immutable'); END;
CREATE TABLE invoice_operations (idempotency_key TEXT PRIMARY KEY, request_hash TEXT NOT NULL, invoice_id TEXT NOT NULL REFERENCES invoices(id), snapshot_json TEXT NOT NULL);
CREATE TRIGGER operation_no_update BEFORE UPDATE ON invoice_operations BEGIN SELECT RAISE(ABORT, 'Invoice operations are immutable'); END;
CREATE TRIGGER operation_no_delete BEFORE DELETE ON invoice_operations BEGIN SELECT RAISE(ABORT, 'Invoice operations are immutable'); END;
CREATE TABLE invoice_edit_context (invoice_id TEXT PRIMARY KEY REFERENCES invoices(id), expected_revision INTEGER NOT NULL, action TEXT NOT NULL CHECK(action IN ('AMENDED','CANCELLED')));
DROP TRIGGER invoice_no_update;
CREATE TRIGGER invoice_update_guard BEFORE UPDATE ON invoices BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM invoice_edit_context c WHERE c.invoice_id=OLD.id AND c.expected_revision=OLD.revision AND ((c.action='AMENDED' AND NEW.status='ISSUED') OR (c.action='CANCELLED' AND NEW.status='CANCELLED'))) OR OLD.status != 'ISSUED' OR NEW.revision != OLD.revision + 1 OR NEW.id != OLD.id OR NEW.business_id != OLD.business_id OR NEW.party_id != OLD.party_id OR NEW.series_id != OLD.series_id OR NEW.invoice_number != OLD.invoice_number OR NEW.idempotency_key != OLD.idempotency_key OR NEW.request_hash != OLD.request_hash OR NEW.created_at != OLD.created_at OR NEW.party_name_snapshot != OLD.party_name_snapshot OR NEW.party_phone_snapshot != OLD.party_phone_snapshot OR NEW.party_address_snapshot != OLD.party_address_snapshot OR NEW.business_name_snapshot != OLD.business_name_snapshot OR NEW.business_phone_snapshot != OLD.business_phone_snapshot OR NEW.business_address_snapshot != OLD.business_address_snapshot OR EXISTS(SELECT 1 FROM payment_allocations a JOIN payments p ON p.id=a.payment_id WHERE a.invoice_id=OLD.id AND p.status='ACTIVE') OR NOT EXISTS(SELECT 1 FROM invoice_revisions r WHERE r.invoice_id=OLD.id AND r.revision=OLD.revision) THEN RAISE(ABORT, 'Invoice revision requires unpaid issued invoice and historical snapshot') END;
END;
DROP TRIGGER line_no_delete;
CREATE TRIGGER line_delete_guard BEFORE DELETE ON invoice_lines BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM invoice_edit_context c WHERE c.invoice_id=OLD.invoice_id AND c.action='AMENDED') OR NOT EXISTS(SELECT 1 FROM invoices i JOIN invoice_revisions r ON r.invoice_id=i.id AND r.revision=i.revision WHERE i.id=OLD.invoice_id AND i.status='ISSUED') OR EXISTS(SELECT 1 FROM payment_allocations a JOIN payments p ON p.id=a.payment_id WHERE a.invoice_id=OLD.invoice_id AND p.status='ACTIVE') THEN RAISE(ABORT, 'Invoice snapshot replacement requires unpaid revision') END;
END;
CREATE TABLE workspace_preferences (singleton INTEGER PRIMARY KEY CHECK(singleton=1), density TEXT NOT NULL CHECK(density IN ('COMFORTABLE','COMPACT')), sales_columns TEXT NOT NULL CHECK(sales_columns IN ('STANDARD','DETAILED')), entry_columns TEXT NOT NULL DEFAULT 'STANDARD' CHECK(entry_columns IN ('STANDARD','DETAILS')));

CREATE TRIGGER line_insert_guard BEFORE INSERT ON invoice_lines WHEN EXISTS(SELECT 1 FROM invoice_revisions r WHERE r.invoice_id=NEW.invoice_id) BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM invoice_edit_context c JOIN invoices i ON i.id=c.invoice_id WHERE c.invoice_id=NEW.invoice_id AND c.action='AMENDED' AND c.expected_revision+1=i.revision) THEN RAISE(ABORT, 'Invoice lines require an active amendment') END;
END;
