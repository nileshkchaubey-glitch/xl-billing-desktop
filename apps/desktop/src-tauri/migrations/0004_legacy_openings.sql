CREATE TABLE import_batches (
 id TEXT PRIMARY KEY, business_id TEXT NOT NULL REFERENCES businesses(id),
 source_sha256 TEXT NOT NULL UNIQUE CHECK(length(source_sha256)=64), source_created_at TEXT NOT NULL,
 cutoff_date TEXT NOT NULL, synthetic_only INTEGER NOT NULL CHECK(synthetic_only IN (0,1)),
 summary_json TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE legacy_source_links (
 batch_id TEXT NOT NULL REFERENCES import_batches(id), collection TEXT NOT NULL,
 source_id TEXT NOT NULL, target_id TEXT NOT NULL, PRIMARY KEY(batch_id,collection,source_id)
);
CREATE TABLE legacy_archive (
 id TEXT PRIMARY KEY, batch_id TEXT NOT NULL REFERENCES import_batches(id),
 collection TEXT NOT NULL, source_id TEXT NOT NULL, reference TEXT NOT NULL,
 business_date TEXT, party_name TEXT NOT NULL, status TEXT NOT NULL,
 total_paise INTEGER NOT NULL CHECK(total_paise>=0), paid_paise INTEGER NOT NULL CHECK(paid_paise>=0),
 body_json TEXT NOT NULL, UNIQUE(batch_id,collection,source_id)
);
CREATE INDEX legacy_archive_lookup ON legacy_archive(collection,business_date,reference);
CREATE TABLE opening_receivables (
 id TEXT PRIMARY KEY, business_id TEXT NOT NULL REFERENCES businesses(id),
 party_id TEXT NOT NULL REFERENCES parties(id), batch_id TEXT NOT NULL REFERENCES import_batches(id),
 cutoff_date TEXT NOT NULL, source_references TEXT NOT NULL,
 UNIQUE(batch_id,party_id)
);
CREATE TABLE opening_versions (
 opening_id TEXT NOT NULL REFERENCES opening_receivables(id), revision INTEGER NOT NULL CHECK(revision>0),
 amount_paise INTEGER NOT NULL CHECK(amount_paise>=0), effective_date TEXT NOT NULL,
 reason TEXT NOT NULL CHECK(length(trim(reason))>0), created_at TEXT NOT NULL,
 PRIMARY KEY(opening_id,revision)
);
CREATE TABLE opening_operations (
 idempotency_key TEXT PRIMARY KEY, request_hash TEXT NOT NULL,
 opening_id TEXT NOT NULL REFERENCES opening_receivables(id), snapshot_json TEXT NOT NULL
);
CREATE TABLE opening_allocations (
 id TEXT PRIMARY KEY, payment_id TEXT NOT NULL REFERENCES payments(id),
 opening_id TEXT NOT NULL REFERENCES opening_receivables(id),
 amount_paise INTEGER NOT NULL CHECK(amount_paise>0), UNIQUE(payment_id,opening_id)
);
CREATE INDEX opening_allocations_debt ON opening_allocations(opening_id);
CREATE TRIGGER opening_allocation_guard BEFORE INSERT ON opening_allocations BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM payments p JOIN opening_receivables o ON o.id=NEW.opening_id WHERE p.id=NEW.payment_id AND p.party_id=o.party_id AND p.business_id=o.business_id AND p.status='ACTIVE' AND p.payment_date>=o.cutoff_date) THEN RAISE(ABORT,'Opening allocation Party/business/date mismatch') END;
 SELECT CASE WHEN NEW.amount_paise>(SELECT v.amount_paise-COALESCE((SELECT sum(a.amount_paise) FROM opening_allocations a JOIN payments p ON p.id=a.payment_id WHERE a.opening_id=NEW.opening_id AND p.status='ACTIVE'),0) FROM opening_versions v WHERE v.opening_id=NEW.opening_id ORDER BY v.revision DESC LIMIT 1) THEN RAISE(ABORT,'Allocation exceeds opening balance') END;
 SELECT CASE WHEN NEW.amount_paise>(SELECT amount_paise-COALESCE((SELECT sum(amount_paise) FROM payment_allocations WHERE payment_id=NEW.payment_id),0)-COALESCE((SELECT sum(amount_paise) FROM opening_allocations WHERE payment_id=NEW.payment_id),0) FROM payments WHERE id=NEW.payment_id) THEN RAISE(ABORT,'Allocation exceeds receipt amount') END;
END;
DROP TRIGGER allocation_guard;
CREATE TRIGGER allocation_guard BEFORE INSERT ON payment_allocations BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM payments p JOIN invoices i ON i.id=NEW.invoice_id WHERE p.id=NEW.payment_id AND p.business_id=i.business_id AND p.party_id=i.party_id AND p.status='ACTIVE' AND i.status='ISSUED') THEN RAISE(ABORT,'Allocation party/business/status mismatch') END;
 SELECT CASE WHEN NEW.amount_paise>(SELECT i.total_paise-COALESCE((SELECT sum(a.amount_paise) FROM payment_allocations a JOIN payments p ON p.id=a.payment_id WHERE a.invoice_id=i.id AND p.status='ACTIVE'),0) FROM invoices i WHERE i.id=NEW.invoice_id) THEN RAISE(ABORT,'Allocation exceeds invoice balance') END;
 SELECT CASE WHEN NEW.amount_paise>(SELECT amount_paise-COALESCE((SELECT sum(amount_paise) FROM payment_allocations WHERE payment_id=NEW.payment_id),0)-COALESCE((SELECT sum(amount_paise) FROM opening_allocations WHERE payment_id=NEW.payment_id),0) FROM payments WHERE id=NEW.payment_id) THEN RAISE(ABORT,'Allocation exceeds payment amount') END;
END;
CREATE TRIGGER opening_version_guard BEFORE INSERT ON opening_versions BEGIN
 SELECT CASE WHEN NEW.revision!=COALESCE((SELECT max(revision)+1 FROM opening_versions WHERE opening_id=NEW.opening_id),1) OR NEW.amount_paise<COALESCE((SELECT sum(a.amount_paise) FROM opening_allocations a JOIN payments p ON p.id=a.payment_id WHERE a.opening_id=NEW.opening_id AND p.status='ACTIVE'),0) OR NEW.effective_date<(SELECT cutoff_date FROM opening_receivables WHERE id=NEW.opening_id) OR NEW.effective_date<COALESCE((SELECT max(effective_date) FROM opening_versions WHERE opening_id=NEW.opening_id),'') THEN RAISE(ABORT,'Opening correction revision/amount/date invariant failed') END;
END;
CREATE TRIGGER import_batch_no_update BEFORE UPDATE ON import_batches BEGIN SELECT RAISE(ABORT,'Import provenance is immutable'); END;
CREATE TRIGGER import_batch_no_delete BEFORE DELETE ON import_batches BEGIN SELECT RAISE(ABORT,'Import provenance is immutable'); END;
CREATE TRIGGER source_link_no_update BEFORE UPDATE ON legacy_source_links BEGIN SELECT RAISE(ABORT,'Import source mapping is immutable'); END;
CREATE TRIGGER source_link_no_delete BEFORE DELETE ON legacy_source_links BEGIN SELECT RAISE(ABORT,'Import source mapping is immutable'); END;
CREATE TRIGGER archive_no_update BEFORE UPDATE ON legacy_archive BEGIN SELECT RAISE(ABORT,'Historical archive is read-only'); END;
CREATE TRIGGER archive_no_delete BEFORE DELETE ON legacy_archive BEGIN SELECT RAISE(ABORT,'Historical archive is read-only'); END;
CREATE TRIGGER opening_no_update BEFORE UPDATE ON opening_receivables BEGIN SELECT RAISE(ABORT,'Opening provenance is immutable'); END;
CREATE TRIGGER opening_no_delete BEFORE DELETE ON opening_receivables BEGIN SELECT RAISE(ABORT,'Opening provenance is immutable'); END;
CREATE TRIGGER opening_version_no_update BEFORE UPDATE ON opening_versions BEGIN SELECT RAISE(ABORT,'Opening history is immutable'); END;
CREATE TRIGGER opening_version_no_delete BEFORE DELETE ON opening_versions BEGIN SELECT RAISE(ABORT,'Opening history is immutable'); END;
CREATE TRIGGER opening_operation_no_update BEFORE UPDATE ON opening_operations BEGIN SELECT RAISE(ABORT,'Opening replay history is immutable'); END;
CREATE TRIGGER opening_operation_no_delete BEFORE DELETE ON opening_operations BEGIN SELECT RAISE(ABORT,'Opening replay history is immutable'); END;
CREATE TRIGGER opening_allocation_no_update BEFORE UPDATE ON opening_allocations BEGIN SELECT RAISE(ABORT,'Opening allocations are immutable'); END;
CREATE TRIGGER opening_allocation_no_delete BEFORE DELETE ON opening_allocations BEGIN SELECT RAISE(ABORT,'Opening allocations are immutable'); END;
