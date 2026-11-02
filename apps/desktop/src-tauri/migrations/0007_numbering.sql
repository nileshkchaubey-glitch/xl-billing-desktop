-- Keep historical series and the existing NOCASE invoice identity untouched.
-- INV uses invoice_series(financial_year='CONTINUOUS', prefix='INV'); it never
-- shares an XL financial-year counter. Rust checks numeric reservations on save.
CREATE TABLE invoice_numbering_configuration (
    business_id TEXT PRIMARY KEY REFERENCES businesses(id) ON DELETE RESTRICT,
    mode TEXT NOT NULL CHECK(mode IN ('XL_FY', 'INV_CONTINUOUS')),
    updated_at TEXT NOT NULL
);
INSERT INTO invoice_numbering_configuration(business_id, mode, updated_at)
SELECT id, 'XL_FY', updated_at FROM businesses;
