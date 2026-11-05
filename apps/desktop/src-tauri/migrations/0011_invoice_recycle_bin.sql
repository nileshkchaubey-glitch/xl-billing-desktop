-- Add Sales validation without changing any applied migration or immutable guard.
DROP TRIGGER recycle_bin_payment_guard;
CREATE TRIGGER recycle_bin_payment_guard BEFORE INSERT ON recycle_bin_entries
WHEN NEW.entity_type='PAYMENT' BEGIN
 SELECT CASE WHEN NOT EXISTS (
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
CREATE TRIGGER recycle_bin_invoice_guard BEFORE INSERT ON recycle_bin_entries
WHEN NEW.entity_type='INVOICE' BEGIN
 SELECT CASE WHEN NOT EXISTS (
  SELECT 1 FROM invoices i JOIN parties t ON t.id=i.party_id AND t.business_id=i.business_id
  JOIN invoice_revisions original ON original.invoice_id=i.id AND original.revision=i.revision-1
  JOIN invoice_revisions cancelled ON cancelled.invoice_id=i.id AND cancelled.revision=i.revision
  JOIN invoice_operations op ON op.invoice_id=i.id AND op.idempotency_key=NEW.idempotency_key
  WHERE i.id=NEW.entity_id AND i.business_id=NEW.business_id AND i.status='CANCELLED'
   AND NOT EXISTS(SELECT 1 FROM imported_invoice_snapshots s WHERE s.invoice_id=i.id)
   AND NOT EXISTS(SELECT 1 FROM payment_allocations a JOIN payments p ON p.id=a.payment_id WHERE a.invoice_id=i.id AND p.status='ACTIVE')
   AND i.updated_at=NEW.deleted_at AND op.request_hash=NEW.request_hash
   AND cancelled.action='CANCELLED' AND cancelled.reason=NEW.reason
   AND op.snapshot_json=cancelled.snapshot_json
   AND original.action IN ('ISSUED','AMENDED') AND original.snapshot_json=NEW.original_snapshot_json
   AND json_extract(NEW.original_snapshot_json,'$.id')=i.id
   AND json_extract(NEW.original_snapshot_json,'$.business.id')=i.business_id
   AND json_extract(NEW.original_snapshot_json,'$.partyId')=i.party_id
   AND json_extract(NEW.original_snapshot_json,'$.status')='ISSUED'
   AND json_extract(NEW.original_snapshot_json,'$.revision')=i.revision-1
   AND json_extract(NEW.original_snapshot_json,'$.imported') IS NULL
   AND json_extract(NEW.original_snapshot_json,'$.invoiceDate')=i.invoice_date
   AND json_extract(NEW.original_snapshot_json,'$.invoiceNumber')=i.invoice_number
   AND json_extract(NEW.original_snapshot_json,'$.partyName')=i.party_name_snapshot
   AND json_extract(NEW.original_snapshot_json,'$.totalPaise')=CAST(i.total_paise AS TEXT)
   AND json_extract(NEW.original_snapshot_json,'$.receivedPaise')='0'
   AND json_extract(NEW.original_snapshot_json,'$.balancePaise')=CAST(i.total_paise AS TEXT)
   AND cancelled.snapshot_json=json_set(NEW.original_snapshot_json,'$.status','CANCELLED','$.revision',i.revision)
   AND i.invoice_date=NEW.transaction_date AND i.invoice_number=NEW.reference
   AND i.party_name_snapshot=NEW.party_name AND NEW.payment_method IS NULL
   AND CAST(i.total_paise AS TEXT)=NEW.amount_paise
 ) THEN RAISE(ABORT, 'Recycle Bin requires a matching unpaid invoice cancellation in this business') END;
END;
