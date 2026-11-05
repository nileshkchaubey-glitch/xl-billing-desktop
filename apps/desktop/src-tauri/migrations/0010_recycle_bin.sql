-- Explicit user intent only: historical reversals/cancellations are never backfilled.
CREATE TABLE recycle_bin_entries (
 id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36),
 business_id TEXT NOT NULL REFERENCES businesses(id),
 entity_type TEXT NOT NULL CHECK(entity_type IN ('PAYMENT','INVOICE')),
 entity_id TEXT NOT NULL,
 deleted_at TEXT NOT NULL CHECK(deleted_at LIKE '%Z' AND julianday(deleted_at) IS NOT NULL),
 reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 1000),
 idempotency_key TEXT NOT NULL CHECK(length(trim(idempotency_key)) BETWEEN 1 AND 128),
 request_hash TEXT NOT NULL CHECK(length(request_hash)=64),
 original_snapshot_json TEXT NOT NULL CHECK(json_valid(original_snapshot_json)),
 original_snapshot_hash TEXT NOT NULL CHECK(length(original_snapshot_hash)=64),
 transaction_date TEXT NOT NULL,
 reference TEXT NOT NULL,
 party_name TEXT NOT NULL,
 payment_method TEXT,
 amount_paise TEXT NOT NULL CHECK(amount_paise NOT GLOB '*[^0-9]*' AND length(amount_paise)>0 AND amount_paise=CAST(CAST(amount_paise AS INTEGER) AS TEXT) AND CAST(amount_paise AS INTEGER)>0),
 UNIQUE(business_id,entity_type,entity_id),
 UNIQUE(business_id,idempotency_key)
);
CREATE INDEX recycle_bin_business_date ON recycle_bin_entries(business_id,deleted_at DESC,id DESC);
CREATE TRIGGER recycle_bin_no_update BEFORE UPDATE ON recycle_bin_entries BEGIN
 SELECT RAISE(ABORT, 'Recycle Bin events are immutable');
END;
CREATE TRIGGER recycle_bin_no_delete BEFORE DELETE ON recycle_bin_entries BEGIN
 SELECT RAISE(ABORT, 'Recycle Bin events are immutable');
END;
-- B1 implements only independent Payment-In. INVOICE is reserved for a separately
-- reviewed handler; a generic entity toggle cannot post financial mutations.
CREATE TRIGGER recycle_bin_payment_guard BEFORE INSERT ON recycle_bin_entries BEGIN
 SELECT CASE WHEN NEW.entity_type!='PAYMENT' OR NOT EXISTS (
  SELECT 1 FROM payments p JOIN parties t ON t.id=p.party_id AND t.business_id=p.business_id
  WHERE p.id=NEW.entity_id AND p.business_id=NEW.business_id AND p.status='REVERSED'
   AND p.reversal_key=NEW.idempotency_key AND p.reversal_hash=NEW.request_hash
   AND p.reversed_at=NEW.deleted_at AND p.reversal_reason=NEW.reason
   AND substr(p.idempotency_key,1,8)!='invoice:' AND substr(p.idempotency_key,1,7)!='legacy:'
   AND NOT EXISTS(SELECT 1 FROM imported_payment_sources s WHERE s.payment_id=p.id)
   AND p.payment_date=NEW.transaction_date AND p.reference=NEW.reference
   AND t.name=NEW.party_name AND p.method=NEW.payment_method
   AND CAST(p.amount_paise AS TEXT)=NEW.amount_paise
 ) THEN RAISE(ABORT, 'Recycle Bin requires a matching independent receipt reversal in this business') END;
END;
