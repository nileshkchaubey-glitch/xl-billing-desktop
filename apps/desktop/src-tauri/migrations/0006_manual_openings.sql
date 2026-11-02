-- Rebuild only the opening header; existing IDs, versions and allocations survive.
-- The migration runner disables FK enforcement before BEGIN and checks every FK
-- inside the transaction before COMMIT. All ordinary connections keep FK ON.
PRAGMA legacy_alter_table = ON;
CREATE TABLE opening_receivables_new (
 id TEXT PRIMARY KEY, business_id TEXT NOT NULL REFERENCES businesses(id),
 party_id TEXT NOT NULL REFERENCES parties(id), batch_id TEXT REFERENCES import_batches(id),
 cutoff_date TEXT NOT NULL, source_references TEXT NOT NULL,
 source TEXT NOT NULL DEFAULT 'LEGACY' CHECK(source IN ('LEGACY','MANUAL')),
 CHECK((source='LEGACY' AND batch_id IS NOT NULL) OR (source='MANUAL' AND batch_id IS NULL)),
 UNIQUE(batch_id,party_id)
);
INSERT INTO opening_receivables_new SELECT id,business_id,party_id,batch_id,cutoff_date,source_references,'LEGACY' FROM opening_receivables;
DROP TABLE opening_receivables;
ALTER TABLE opening_receivables_new RENAME TO opening_receivables;
PRAGMA legacy_alter_table = OFF;
CREATE UNIQUE INDEX one_manual_opening_per_party ON opening_receivables(party_id) WHERE source='MANUAL';
CREATE TRIGGER opening_no_update BEFORE UPDATE ON opening_receivables BEGIN SELECT RAISE(ABORT,'Opening provenance is immutable'); END;
CREATE TRIGGER opening_no_delete BEFORE DELETE ON opening_receivables BEGIN SELECT RAISE(ABORT,'Opening provenance is immutable'); END;
CREATE TABLE party_creation_operations (
 idempotency_key TEXT PRIMARY KEY, request_hash TEXT NOT NULL,
 party_id TEXT NOT NULL UNIQUE REFERENCES parties(id)
);
CREATE TRIGGER party_creation_no_update BEFORE UPDATE ON party_creation_operations BEGIN SELECT RAISE(ABORT,'Party creation provenance is immutable'); END;
CREATE TRIGGER party_creation_no_delete BEFORE DELETE ON party_creation_operations BEGIN SELECT RAISE(ABORT,'Party creation provenance is immutable'); END;
-- Device-local backup preferences; never a financial balance authority.
CREATE TABLE local_backup_settings (
 singleton INTEGER PRIMARY KEY CHECK(singleton=1), destination TEXT NOT NULL,
 last_directory TEXT NOT NULL, last_manifest_json TEXT NOT NULL
);
