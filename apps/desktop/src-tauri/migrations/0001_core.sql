CREATE TABLE businesses (
    id TEXT PRIMARY KEY,
    singleton INTEGER NOT NULL DEFAULT 1 UNIQUE CHECK(singleton = 1),
    name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 160),
    address TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '',
    currency TEXT NOT NULL DEFAULT 'INR' CHECK(currency = 'INR'),
    timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE parties (
    id TEXT PRIMARY KEY, business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
    name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 160), phone TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '',
    opening_balance_paise INTEGER NOT NULL DEFAULT 0 CHECK(opening_balance_paise = 0),
    is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)),
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX parties_lookup ON parties(business_id, name COLLATE NOCASE);
CREATE TABLE items (
    id TEXT PRIMARY KEY, business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
    name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 160), unit TEXT NOT NULL,
    sale_rate_paise INTEGER NOT NULL CHECK(sale_rate_paise >= 0),
    qty_precision INTEGER NOT NULL CHECK(qty_precision BETWEEN 0 AND 3),
    brand TEXT NOT NULL DEFAULT '', packing_description TEXT NOT NULL DEFAULT '',
    is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)), created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX items_lookup ON items(business_id, name COLLATE NOCASE);
CREATE TABLE invoice_series (
    id TEXT PRIMARY KEY, business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
    financial_year TEXT NOT NULL, prefix TEXT NOT NULL,
    next_sequence INTEGER NOT NULL CHECK(next_sequence > 0),
    UNIQUE(business_id, financial_year, prefix)
);
CREATE TABLE invoices (
    id TEXT PRIMARY KEY, business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
    party_id TEXT NOT NULL REFERENCES parties(id) ON DELETE RESTRICT,
    series_id TEXT NOT NULL REFERENCES invoice_series(id) ON DELETE RESTRICT,
    invoice_number TEXT NOT NULL,
    idempotency_key TEXT NOT NULL UNIQUE, request_hash TEXT NOT NULL,
    invoice_date TEXT NOT NULL, due_date TEXT, notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'ISSUED' CHECK(status IN ('ISSUED', 'CANCELLED')),
    subtotal_paise INTEGER NOT NULL CHECK(subtotal_paise >= 0),
    discount_paise INTEGER NOT NULL CHECK(discount_paise >= 0 AND discount_paise <= subtotal_paise),
    discount_kind TEXT NOT NULL CHECK(discount_kind IN ('AMOUNT', 'PERCENT')), discount_value TEXT NOT NULL,
    total_paise INTEGER NOT NULL CHECK(total_paise = subtotal_paise - discount_paise),
    party_name_snapshot TEXT NOT NULL, party_phone_snapshot TEXT NOT NULL, party_address_snapshot TEXT NOT NULL,
    business_name_snapshot TEXT NOT NULL, business_phone_snapshot TEXT NOT NULL, business_address_snapshot TEXT NOT NULL,
    revision INTEGER NOT NULL DEFAULT 1 CHECK(revision > 0), created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    UNIQUE(business_id, series_id, invoice_number)
);
CREATE INDEX invoices_date ON invoices(business_id, invoice_date DESC, created_at DESC);
CREATE INDEX invoices_party_status ON invoices(party_id, status, invoice_date DESC);
CREATE TABLE invoice_lines (
    id TEXT PRIMARY KEY, invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE RESTRICT,
    position INTEGER NOT NULL CHECK(position >= 0), item_id TEXT NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
    item_name_snapshot TEXT NOT NULL, unit_snapshot TEXT NOT NULL,
    brand_snapshot TEXT NOT NULL, packing_snapshot TEXT NOT NULL, qty_precision_snapshot INTEGER NOT NULL CHECK(qty_precision_snapshot BETWEEN 0 AND 3),
    packs_count INTEGER CHECK(packs_count > 0), qty_per_pack_decimal TEXT NOT NULL, final_qty_decimal TEXT NOT NULL,
    rate_paise INTEGER NOT NULL CHECK(rate_paise >= 0), line_amount_paise INTEGER NOT NULL CHECK(line_amount_paise >= 0),
    UNIQUE(invoice_id, position)
);
CREATE INDEX invoice_lines_last_rate ON invoice_lines(item_id, invoice_id);
CREATE TABLE payments (
    id TEXT PRIMARY KEY, business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
    party_id TEXT NOT NULL REFERENCES parties(id) ON DELETE RESTRICT, payment_date TEXT NOT NULL,
    amount_paise INTEGER NOT NULL CHECK(amount_paise > 0), method TEXT NOT NULL CHECK(method IN ('Cash', 'Bank', 'UPI', 'Other')),
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE', 'REVERSED')),
    idempotency_key TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL
);
CREATE INDEX payments_date ON payments(business_id, payment_date);
CREATE TABLE payment_allocations (
    id TEXT PRIMARY KEY, payment_id TEXT NOT NULL REFERENCES payments(id) ON DELETE RESTRICT,
    invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE RESTRICT,
    amount_paise INTEGER NOT NULL CHECK(amount_paise > 0), UNIQUE(payment_id, invoice_id)
);
CREATE INDEX allocations_invoice ON payment_allocations(invoice_id);
CREATE TRIGGER allocation_guard BEFORE INSERT ON payment_allocations BEGIN
    SELECT CASE WHEN NOT EXISTS (
        SELECT 1 FROM payments p JOIN invoices i ON i.id = NEW.invoice_id
        WHERE p.id = NEW.payment_id AND p.business_id = i.business_id AND p.party_id = i.party_id AND p.status = 'ACTIVE' AND i.status = 'ISSUED'
    ) THEN RAISE(ABORT, 'Allocation party/business/status mismatch') END;
    SELECT CASE WHEN NEW.amount_paise > (
        SELECT i.total_paise - COALESCE((SELECT sum(a.amount_paise) FROM payment_allocations a JOIN payments p ON p.id = a.payment_id WHERE a.invoice_id = i.id AND p.status = 'ACTIVE'), 0) FROM invoices i WHERE i.id = NEW.invoice_id
    ) THEN RAISE(ABORT, 'Allocation exceeds invoice balance') END;
    SELECT CASE WHEN NEW.amount_paise > (
        SELECT amount_paise - COALESCE((SELECT sum(a.amount_paise) FROM payment_allocations a WHERE a.payment_id = NEW.payment_id), 0) FROM payments WHERE id = NEW.payment_id
    ) THEN RAISE(ABORT, 'Allocation exceeds payment amount') END;
END;
CREATE TABLE invoice_drafts (
    id TEXT PRIMARY KEY CHECK(id = 'working'), business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
    idempotency_key TEXT NOT NULL, draft_json TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE audit_events (
    id TEXT PRIMARY KEY, business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
    entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, action TEXT NOT NULL,
    before_json TEXT, after_json TEXT NOT NULL, created_at TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'desktop'
);
CREATE INDEX audit_entity ON audit_events(entity_type, entity_id, created_at);
CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit_events BEGIN SELECT RAISE(ABORT, 'Audit history is immutable'); END;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit_events BEGIN SELECT RAISE(ABORT, 'Audit history is immutable'); END;
CREATE TRIGGER invoice_no_update BEFORE UPDATE ON invoices BEGIN SELECT RAISE(ABORT, 'Invoice editing is not enabled in Phase 1A'); END;
CREATE TRIGGER invoice_no_delete BEFORE DELETE ON invoices BEGIN SELECT RAISE(ABORT, 'Invoices cannot be deleted'); END;
CREATE TRIGGER line_no_update BEFORE UPDATE ON invoice_lines BEGIN SELECT RAISE(ABORT, 'Invoice line snapshots are immutable'); END;
CREATE TRIGGER line_no_delete BEFORE DELETE ON invoice_lines BEGIN SELECT RAISE(ABORT, 'Invoice line snapshots are immutable'); END;
CREATE TRIGGER payment_no_update BEFORE UPDATE ON payments BEGIN SELECT RAISE(ABORT, 'Payment reversal is not enabled in Phase 1A'); END;
CREATE TRIGGER payment_no_delete BEFORE DELETE ON payments BEGIN SELECT RAISE(ABORT, 'Payments cannot be deleted'); END;
CREATE TRIGGER allocation_no_update BEFORE UPDATE ON payment_allocations BEGIN SELECT RAISE(ABORT, 'Allocations are immutable in Phase 1A'); END;
CREATE TRIGGER allocation_no_delete BEFORE DELETE ON payment_allocations BEGIN SELECT RAISE(ABORT, 'Allocations are immutable in Phase 1A'); END;
