-- Payment-Out (#100, spec #48 sections 3 and 6, FIN-15). Additive only: no existing
-- table, CHECK or trigger changes. Money is integer paise.

-- One opening "To pay" per supplier (owner answer 5a). Amount lives in versions.
CREATE TABLE opening_payables (
 id TEXT PRIMARY KEY,
 business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
 supplier_id TEXT NOT NULL REFERENCES parties(id) ON DELETE RESTRICT,
 opening_date TEXT NOT NULL CHECK (opening_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
 notes TEXT NOT NULL DEFAULT '',
 idempotency_key TEXT NOT NULL UNIQUE CHECK (length(trim(idempotency_key)) BETWEEN 1 AND 128),
 request_hash TEXT NOT NULL CHECK (length(request_hash) = 64),
 created_at TEXT NOT NULL,
 UNIQUE (business_id, supplier_id)
);
CREATE TRIGGER opening_payable_supplier_guard BEFORE INSERT ON opening_payables BEGIN
 SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM parties p WHERE p.id = NEW.supplier_id AND p.business_id = NEW.business_id AND p.party_type IN ('SUPPLIER','BOTH'))
 THEN RAISE(ABORT,'Opening To pay requires a Supplier or Both party of this business') END;
END;
CREATE TRIGGER opening_payable_no_update BEFORE UPDATE ON opening_payables BEGIN SELECT RAISE(ABORT,'Opening To pay provenance is immutable'); END;
CREATE TRIGGER opening_payable_no_delete BEFORE DELETE ON opening_payables BEGIN SELECT RAISE(ABORT,'Opening To pay provenance is immutable'); END;

CREATE TABLE opening_payable_versions (
 opening_id TEXT NOT NULL REFERENCES opening_payables(id) ON DELETE RESTRICT,
 revision INTEGER NOT NULL CHECK (revision > 0),
 amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0 AND (revision > 1 OR amount_paise > 0)),
 effective_date TEXT NOT NULL CHECK (effective_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
 reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
 created_at TEXT NOT NULL,
 PRIMARY KEY (opening_id, revision)
);
CREATE TRIGGER opening_payable_version_no_update BEFORE UPDATE ON opening_payable_versions BEGIN SELECT RAISE(ABORT,'Opening To pay history is immutable'); END;
CREATE TRIGGER opening_payable_version_no_delete BEFORE DELETE ON opening_payable_versions BEGIN SELECT RAISE(ABORT,'Opening To pay history is immutable'); END;

-- Payment-Out header. PAID_NOW = created with its purchase bill ("Paid now", one transaction).
CREATE TABLE supplier_payments (
 id TEXT PRIMARY KEY,
 business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
 supplier_id TEXT NOT NULL REFERENCES parties(id) ON DELETE RESTRICT,
 payment_date TEXT NOT NULL CHECK (payment_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
 amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
 method TEXT NOT NULL CHECK (method IN ('CASH','BANK','UPI','OTHER')),
 reference TEXT NOT NULL DEFAULT '',
 notes TEXT NOT NULL DEFAULT '',
 source TEXT NOT NULL CHECK (source IN ('PAYMENT_OUT','PAID_NOW')),
 purchase_id TEXT REFERENCES purchase_bills(id) ON DELETE RESTRICT,
 status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','REVERSED')),
 idempotency_key TEXT NOT NULL UNIQUE CHECK (length(trim(idempotency_key)) BETWEEN 1 AND 128),
 request_hash TEXT NOT NULL CHECK (length(request_hash) = 64),
 created_at TEXT NOT NULL,
 reversal_reason TEXT,
 reversed_at TEXT,
 reversal_key TEXT,
 reversal_hash TEXT,
 CHECK ((source = 'PAID_NOW') = (purchase_id IS NOT NULL)),
 CHECK ((status = 'ACTIVE' AND reversal_reason IS NULL AND reversed_at IS NULL AND reversal_key IS NULL AND reversal_hash IS NULL)
     OR (status = 'REVERSED' AND length(trim(reversal_reason)) > 0 AND reversed_at IS NOT NULL AND reversal_key IS NOT NULL AND length(reversal_hash) = 64))
);
CREATE INDEX supplier_payments_date ON supplier_payments(business_id, payment_date DESC, created_at DESC);
CREATE INDEX supplier_payments_supplier ON supplier_payments(supplier_id, status, payment_date);
CREATE UNIQUE INDEX supplier_payments_reversal_key ON supplier_payments(reversal_key) WHERE reversal_key IS NOT NULL;
CREATE TRIGGER supplier_payment_supplier_guard BEFORE INSERT ON supplier_payments BEGIN
 SELECT CASE WHEN NEW.status != 'ACTIVE' OR NOT EXISTS (SELECT 1 FROM parties p WHERE p.id = NEW.supplier_id AND p.business_id = NEW.business_id AND p.party_type IN ('SUPPLIER','BOTH'))
 THEN RAISE(ABORT,'Payment-Out requires an active payment to a Supplier or Both party of this business') END;
END;
-- Only an active payment can be reversed, once, and nothing else may change.
CREATE TRIGGER supplier_payment_update_guard BEFORE UPDATE ON supplier_payments BEGIN
 SELECT CASE WHEN OLD.status != 'ACTIVE' OR NEW.status != 'REVERSED' OR NEW.id != OLD.id OR NEW.business_id != OLD.business_id
  OR NEW.supplier_id != OLD.supplier_id OR NEW.payment_date != OLD.payment_date OR NEW.amount_paise != OLD.amount_paise
  OR NEW.method != OLD.method OR NEW.reference != OLD.reference OR NEW.notes != OLD.notes OR NEW.source != OLD.source
  OR NEW.purchase_id IS NOT OLD.purchase_id OR NEW.idempotency_key != OLD.idempotency_key OR NEW.request_hash != OLD.request_hash
  OR NEW.created_at != OLD.created_at
 THEN RAISE(ABORT,'Only an audited reversal of an active Payment-Out is allowed') END;
END;
CREATE TRIGGER supplier_payment_no_delete BEFORE DELETE ON supplier_payments BEGIN SELECT RAISE(ABORT,'Payment-Out cannot be deleted'); END;

-- Each allocation pays exactly one purchase bill or one opening To pay of the same supplier.
CREATE TABLE supplier_payment_allocations (
 id TEXT PRIMARY KEY,
 payment_id TEXT NOT NULL REFERENCES supplier_payments(id) ON DELETE RESTRICT,
 purchase_id TEXT REFERENCES purchase_bills(id) ON DELETE RESTRICT,
 opening_payable_id TEXT REFERENCES opening_payables(id) ON DELETE RESTRICT,
 amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
 CHECK ((purchase_id IS NULL) != (opening_payable_id IS NULL)),
 UNIQUE (payment_id, purchase_id),
 UNIQUE (payment_id, opening_payable_id)
);
CREATE INDEX supplier_allocations_purchase ON supplier_payment_allocations(purchase_id) WHERE purchase_id IS NOT NULL;
CREATE INDEX supplier_allocations_opening ON supplier_payment_allocations(opening_payable_id) WHERE opening_payable_id IS NOT NULL;
CREATE TRIGGER supplier_allocation_guard BEFORE INSERT ON supplier_payment_allocations BEGIN
 SELECT CASE WHEN NEW.purchase_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM supplier_payments p JOIN purchase_bills b ON b.id = NEW.purchase_id
  WHERE p.id = NEW.payment_id AND p.status = 'ACTIVE' AND p.business_id = b.business_id AND p.supplier_id = b.supplier_id
   AND b.status = 'ACTIVE' AND p.payment_date >= b.bill_date
 ) THEN RAISE(ABORT,'Payment-Out allocation supplier/business/status/date mismatch') END;
 SELECT CASE WHEN NEW.opening_payable_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM supplier_payments p JOIN opening_payables o ON o.id = NEW.opening_payable_id
  WHERE p.id = NEW.payment_id AND p.status = 'ACTIVE' AND p.business_id = o.business_id AND p.supplier_id = o.supplier_id
   AND p.payment_date >= o.opening_date
 ) THEN RAISE(ABORT,'Payment-Out opening allocation supplier/business/date mismatch') END;
 SELECT CASE WHEN NEW.purchase_id IS NOT NULL AND NEW.amount_paise > (
  SELECT b.total_paise - COALESCE((SELECT sum(a.amount_paise) FROM supplier_payment_allocations a JOIN supplier_payments p ON p.id = a.payment_id WHERE a.purchase_id = b.id AND p.status = 'ACTIVE'), 0)
  FROM purchase_bills b WHERE b.id = NEW.purchase_id
 ) THEN RAISE(ABORT,'Allocation exceeds purchase bill To pay') END;
 SELECT CASE WHEN NEW.opening_payable_id IS NOT NULL AND NEW.amount_paise > (
  SELECT v.amount_paise - COALESCE((SELECT sum(a.amount_paise) FROM supplier_payment_allocations a JOIN supplier_payments p ON p.id = a.payment_id WHERE a.opening_payable_id = v.opening_id AND p.status = 'ACTIVE'), 0)
  FROM opening_payable_versions v WHERE v.opening_id = NEW.opening_payable_id ORDER BY v.revision DESC LIMIT 1
 ) THEN RAISE(ABORT,'Allocation exceeds opening To pay') END;
 SELECT CASE WHEN NEW.amount_paise > (
  SELECT p.amount_paise - COALESCE((SELECT sum(a.amount_paise) FROM supplier_payment_allocations a WHERE a.payment_id = p.id), 0)
  FROM supplier_payments p WHERE p.id = NEW.payment_id
 ) THEN RAISE(ABORT,'Allocation exceeds Payment-Out amount') END;
END;
CREATE TRIGGER supplier_allocation_no_update BEFORE UPDATE ON supplier_payment_allocations BEGIN SELECT RAISE(ABORT,'Payment-Out allocations are immutable'); END;
CREATE TRIGGER supplier_allocation_no_delete BEFORE DELETE ON supplier_payment_allocations BEGIN SELECT RAISE(ABORT,'Payment-Out allocations are immutable'); END;

-- A correction keeps the order of dates and never goes below what is already paid.
CREATE TRIGGER opening_payable_version_guard BEFORE INSERT ON opening_payable_versions BEGIN
 SELECT CASE WHEN NEW.revision != COALESCE((SELECT max(revision) + 1 FROM opening_payable_versions WHERE opening_id = NEW.opening_id), 1)
  OR NEW.amount_paise < COALESCE((SELECT sum(a.amount_paise) FROM supplier_payment_allocations a JOIN supplier_payments p ON p.id = a.payment_id WHERE a.opening_payable_id = NEW.opening_id AND p.status = 'ACTIVE'), 0)
  OR NEW.effective_date < (SELECT opening_date FROM opening_payables WHERE id = NEW.opening_id)
  OR NEW.effective_date < COALESCE((SELECT max(effective_date) FROM opening_payable_versions WHERE opening_id = NEW.opening_id), '')
 THEN RAISE(ABORT,'Opening To pay revision/amount/date invariant failed') END;
END;

-- FIN-06 mirror at the database level: a bill with an active Payment-Out cannot change.
CREATE TRIGGER purchase_paid_update_guard BEFORE UPDATE ON purchase_bills
WHEN EXISTS (SELECT 1 FROM supplier_payment_allocations a JOIN supplier_payments p ON p.id = a.payment_id WHERE a.purchase_id = OLD.id AND p.status = 'ACTIVE') BEGIN
 SELECT RAISE(ABORT,'Paid purchase cannot be edited or cancelled; reverse the Payment-Out first');
END;
CREATE TRIGGER purchase_paid_line_guard BEFORE DELETE ON purchase_lines
WHEN EXISTS (SELECT 1 FROM supplier_payment_allocations a JOIN supplier_payments p ON p.id = a.payment_id WHERE a.purchase_id = OLD.purchase_id AND p.status = 'ACTIVE') BEGIN
 SELECT RAISE(ABORT,'Paid purchase cannot be edited or cancelled; reverse the Payment-Out first');
END;

-- Replay keys for opening To pay corrections.
CREATE TABLE payment_out_operations (
 idempotency_key TEXT PRIMARY KEY,
 request_hash TEXT NOT NULL CHECK (length(request_hash) = 64),
 action TEXT NOT NULL CHECK (action IN ('OPENING_PAYABLE_CORRECTED')),
 entity_id TEXT NOT NULL,
 snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
 created_at TEXT NOT NULL
);
CREATE TRIGGER payment_out_operation_no_update BEFORE UPDATE ON payment_out_operations BEGIN SELECT RAISE(ABORT,'Payment-Out operations are immutable'); END;
CREATE TRIGGER payment_out_operation_no_delete BEFORE DELETE ON payment_out_operations BEGIN SELECT RAISE(ABORT,'Payment-Out operations are immutable'); END;

-- Reversed Payment-Out goes to its own Recycle Bin table (recycle_bin_entries CHECK unchanged).
CREATE TABLE supplier_payment_bin_entries (
 id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
 business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
 payment_id TEXT NOT NULL UNIQUE REFERENCES supplier_payments(id) ON DELETE RESTRICT,
 deleted_at TEXT NOT NULL CHECK (deleted_at LIKE '%Z' AND julianday(deleted_at) IS NOT NULL),
 reason TEXT NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 1000),
 idempotency_key TEXT NOT NULL CHECK (length(trim(idempotency_key)) BETWEEN 1 AND 128),
 request_hash TEXT NOT NULL CHECK (length(request_hash) = 64),
 original_snapshot_json TEXT NOT NULL CHECK (json_valid(original_snapshot_json)),
 original_snapshot_hash TEXT NOT NULL CHECK (length(original_snapshot_hash) = 64),
 payment_date TEXT NOT NULL,
 reference TEXT NOT NULL,
 supplier_name TEXT NOT NULL,
 method TEXT NOT NULL,
 amount_paise TEXT NOT NULL,
 UNIQUE (business_id, idempotency_key)
);
CREATE INDEX supplier_payment_bin_date ON supplier_payment_bin_entries(business_id, deleted_at DESC, id DESC);
CREATE TRIGGER supplier_payment_bin_no_update BEFORE UPDATE ON supplier_payment_bin_entries BEGIN SELECT RAISE(ABORT,'Recycle Bin events are immutable'); END;
CREATE TRIGGER supplier_payment_bin_no_delete BEFORE DELETE ON supplier_payment_bin_entries BEGIN SELECT RAISE(ABORT,'Recycle Bin events are immutable'); END;
CREATE TRIGGER supplier_payment_bin_guard BEFORE INSERT ON supplier_payment_bin_entries BEGIN
 SELECT CASE WHEN NOT EXISTS (
  SELECT 1 FROM supplier_payments p JOIN parties t ON t.id = p.supplier_id AND t.business_id = p.business_id
  WHERE p.id = NEW.payment_id AND p.business_id = NEW.business_id AND p.status = 'REVERSED'
   AND p.reversal_key = NEW.idempotency_key AND p.reversal_hash = NEW.request_hash
   AND p.reversed_at = NEW.deleted_at AND p.reversal_reason = NEW.reason
   AND p.payment_date = NEW.payment_date AND p.reference = NEW.reference AND p.method = NEW.method
   AND t.name = NEW.supplier_name AND CAST(p.amount_paise AS TEXT) = NEW.amount_paise
   AND json_extract(NEW.original_snapshot_json, '$.id') = p.id
   AND json_extract(NEW.original_snapshot_json, '$.status') = 'ACTIVE'
   AND json_extract(NEW.original_snapshot_json, '$.amountPaise') = NEW.amount_paise
 ) THEN RAISE(ABORT,'Payment-Out Recycle Bin requires a matching reversal in this business') END;
END;
