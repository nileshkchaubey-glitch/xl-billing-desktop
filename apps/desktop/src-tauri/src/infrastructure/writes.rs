//! Concrete SQLite writes. Transaction parameters prevent these helpers from
//! committing or starting an independent invoice save. IDs/timestamps and bindings
//! retain the original SQL; application services supply validated money and intent.

use super::sqlite;
use crate::contracts::*;
use rusqlite::{params, Connection, Transaction};

pub(crate) fn save_business(
    transaction: &Transaction<'_>,
    business: &Business,
    now: &str,
) -> Result<(), String> {
    transaction.execute("INSERT INTO businesses(id, name, address, phone, created_at, updated_at) VALUES(?1, ?2, ?3, ?4, ?5, ?5) ON CONFLICT(id) DO UPDATE SET name = excluded.name, address = excluded.address, phone = excluded.phone, updated_at = excluded.updated_at", params![business.id, business.name, business.address, business.phone, now]).map_err(sqlite::error)?;
    Ok(())
}

pub(crate) fn insert_party(
    transaction: &Transaction<'_>,
    business_id: &str,
    party: &Party,
    now: &str,
) -> Result<(), String> {
    transaction.execute("INSERT INTO parties(id, business_id, name, phone, address, city, party_type, created_at, updated_at) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)", params![party.id, business_id, party.name, party.phone, party.address, party.city, party.party_type.as_str(), now]).map_err(sqlite::error)?;
    Ok(())
}

pub(crate) fn update_party_city(
    transaction: &Transaction<'_>,
    business_id: &str,
    party: &Party,
    now: &str,
) -> Result<(), String> {
    let changed = transaction.execute(
        "UPDATE parties SET city = ?1, updated_at = ?2 WHERE id = ?3 AND business_id = ?4 AND is_active = 1",
        params![party.city, now, party.id, business_id],
    ).map_err(sqlite::error)?;
    if changed != 1 {
        return Err("Party is missing or inactive; select an active Party".into());
    }
    Ok(())
}

/// Sale bills (any status, imported too), opening receivables or Payment-In
/// rows for this Party. Such a Party must stay visible as a customer.
pub(crate) fn party_has_sales_history(
    c: &Connection,
    business: &str,
    party: &str,
) -> Result<bool, String> {
    c.query_row(
        "SELECT EXISTS(SELECT 1 FROM invoices WHERE business_id=?1 AND party_id=?2)
          OR EXISTS(SELECT 1 FROM opening_receivables WHERE business_id=?1 AND party_id=?2)
          OR EXISTS(SELECT 1 FROM payments WHERE business_id=?1 AND party_id=?2)",
        params![business, party],
        |r| r.get(0),
    )
    .map_err(sqlite::error)
}

pub(crate) fn other_party_name_exists(
    c: &Connection,
    business: &str,
    id: &str,
    name: &str,
) -> Result<bool, String> {
    c.query_row("SELECT EXISTS(SELECT 1 FROM parties WHERE business_id=?1 AND id<>?2 AND trim(name)=?3 COLLATE NOCASE)", params![business,id,name], |r| r.get(0)).map_err(sqlite::error)
}

pub(crate) fn other_item_name_exists(
    c: &Connection,
    business: &str,
    id: &str,
    name: &str,
) -> Result<bool, String> {
    c.query_row("SELECT EXISTS(SELECT 1 FROM items WHERE business_id=?1 AND id<>?2 AND trim(name)=?3 COLLATE NOCASE)", params![business,id,name], |r| r.get(0)).map_err(sqlite::error)
}

pub(crate) fn update_party(
    tx: &Transaction<'_>,
    business: &str,
    party: &Party,
    now: &str,
) -> Result<(), String> {
    let changed = tx.execute("UPDATE parties SET name=?1,phone=?2,address=?3,city=?4,party_type=?5,updated_at=?6 WHERE id=?7 AND business_id=?8 AND is_active=1", params![party.name,party.phone,party.address,party.city,party.party_type.as_str(),now,party.id,business]).map_err(sqlite::error)?;
    if changed != 1 {
        return Err("Party is missing or inactive; select an active Party".into());
    }
    Ok(())
}

pub(crate) fn update_item(
    tx: &Transaction<'_>,
    business: &str,
    item: &Item,
    rate: i64,
    now: &str,
) -> Result<(), String> {
    let changed = tx.execute("UPDATE items SET name=?1,brand=?2,packing_description=?3,sale_rate_paise=?4,updated_at=?5 WHERE id=?6 AND business_id=?7 AND is_active=1", params![item.name,item.brand,item.packing,rate,now,item.id,business]).map_err(sqlite::error)?;
    if changed != 1 {
        return Err("Item is missing or inactive; select an active Item".into());
    }
    Ok(())
}

pub(crate) fn insert_item(
    transaction: &Transaction<'_>,
    business_id: &str,
    item: &Item,
    rate: i64,
    now: &str,
) -> Result<(), String> {
    transaction.execute("INSERT INTO items(id, business_id, name, unit, sale_rate_paise, qty_precision, brand, packing_description, created_at, updated_at) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9)", params![item.id, business_id, item.name, item.unit, rate, item.qty_precision, item.brand, item.packing, now]).map_err(sqlite::error)?;
    Ok(())
}

pub(crate) struct AuditEvent<'a> {
    pub(crate) business_id: &'a str,
    pub(crate) entity: &'a str,
    pub(crate) entity_id: &'a str,
    pub(crate) action: &'a str,
    pub(crate) before: Option<String>,
    pub(crate) after: &'a str,
}

pub(crate) fn append_audit(
    transaction: &Transaction<'_>,
    event: AuditEvent<'_>,
) -> Result<(), String> {
    transaction.execute("INSERT INTO audit_events(id, business_id, entity_type, entity_id, action, before_json, after_json, created_at) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)", params![sqlite::id(), event.business_id, event.entity, event.entity_id, event.action, event.before, event.after, sqlite::timestamp()]).map_err(sqlite::error)?;
    Ok(())
}

pub(crate) fn ensure_invoice_series(
    transaction: &Transaction<'_>,
    business_id: &str,
    financial_year: &str,
) -> Result<(), String> {
    transaction.execute("INSERT INTO invoice_series(id, business_id, financial_year, prefix, next_sequence) VALUES(?1, ?2, ?3, 'XL', 1) ON CONFLICT(business_id, financial_year, prefix) DO NOTHING", params![sqlite::id(), business_id, financial_year]).map_err(sqlite::error)?;
    Ok(())
}

pub(crate) fn advance_invoice_series(
    transaction: &Transaction<'_>,
    series_id: &str,
    next: i64,
) -> Result<(), String> {
    transaction
        .execute(
            "UPDATE invoice_series SET next_sequence = ?1 WHERE id = ?2",
            params![next, series_id],
        )
        .map_err(sqlite::error)?;
    Ok(())
}

pub(crate) struct NewInvoice<'a> {
    pub(crate) id: &'a str,
    pub(crate) business: &'a Business,
    pub(crate) party: &'a Party,
    pub(crate) series_id: &'a str,
    pub(crate) number: &'a str,
    pub(crate) input: &'a InvoiceInput,
    pub(crate) request_hash: &'a str,
    pub(crate) subtotal: i64,
    pub(crate) discount: i64,
    pub(crate) canonical_discount: &'a DiscountInput,
    pub(crate) total: i64,
    pub(crate) now: &'a str,
}

pub(crate) fn insert_invoice(
    transaction: &Transaction<'_>,
    invoice: NewInvoice<'_>,
) -> Result<(), String> {
    transaction.execute("INSERT INTO invoices(id, business_id, party_id, series_id, invoice_number, idempotency_key, request_hash, invoice_date, due_date, notes, subtotal_paise, discount_paise, discount_kind, discount_value, total_paise, party_name_snapshot, party_phone_snapshot, party_address_snapshot, business_name_snapshot, business_phone_snapshot, business_address_snapshot, created_at, updated_at) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?22)", params![invoice.id, invoice.business.id, invoice.party.id, invoice.series_id, invoice.number, invoice.input.idempotency_key, invoice.request_hash, invoice.input.invoice_date, invoice.input.due_date, invoice.input.notes, invoice.subtotal, invoice.discount, invoice.canonical_discount.kind, invoice.canonical_discount.value, invoice.total, invoice.party.name, invoice.party.phone, invoice.party.address, invoice.business.name, invoice.business.phone, invoice.business.address, invoice.now]).map_err(sqlite::error)?;
    Ok(())
}

pub(crate) struct NewInvoiceLine<'a> {
    pub(crate) invoice_id: &'a str,
    pub(crate) position: i64,
    pub(crate) line: &'a InvoiceLine,
    pub(crate) qty_precision: u8,
    pub(crate) packs: Option<i64>,
    pub(crate) rate: i64,
    pub(crate) amount: i64,
}

pub(crate) fn insert_invoice_line(
    transaction: &Transaction<'_>,
    record: NewInvoiceLine<'_>,
) -> Result<(), String> {
    transaction.execute("INSERT INTO invoice_lines(id, invoice_id, position, item_id, item_name_snapshot, unit_snapshot, brand_snapshot, packing_snapshot, qty_precision_snapshot, packs_count, qty_per_pack_decimal, final_qty_decimal, rate_paise, line_amount_paise) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)", params![sqlite::id(), record.invoice_id, record.position, record.line.item_id, record.line.item_name, record.line.unit, record.line.brand, record.line.packing, record.qty_precision, record.packs, record.line.qty, record.line.final_qty, record.rate, record.amount]).map_err(sqlite::error)?;
    Ok(())
}

pub(crate) struct InitialReceipt<'a> {
    pub(crate) payment_id: &'a str,
    pub(crate) business_id: &'a str,
    pub(crate) party_id: &'a str,
    pub(crate) invoice_id: &'a str,
    pub(crate) input: &'a InvoiceInput,
    pub(crate) received: i64,
    pub(crate) now: &'a str,
}

pub(crate) fn insert_initial_receipt(
    transaction: &Transaction<'_>,
    receipt: InitialReceipt<'_>,
) -> Result<(), String> {
    transaction.execute("INSERT INTO payments(id, business_id, party_id, payment_date, amount_paise, method, idempotency_key, created_at) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)", params![receipt.payment_id, receipt.business_id, receipt.party_id, receipt.input.invoice_date, receipt.received, receipt.input.payment_method, format!("invoice:{}", receipt.invoice_id), receipt.now]).map_err(sqlite::error)?;
    transaction.execute("INSERT INTO payment_allocations(id, payment_id, invoice_id, amount_paise) VALUES(?1, ?2, ?3, ?4)", params![sqlite::id(), receipt.payment_id, receipt.invoice_id, receipt.received]).map_err(sqlite::error)?;
    Ok(())
}

pub(crate) fn save_draft(
    transaction: &Transaction<'_>,
    business_id: &str,
    idempotency_key: &str,
    draft: &str,
) -> Result<(), String> {
    transaction.execute("INSERT INTO invoice_drafts(id, business_id, idempotency_key, draft_json, updated_at) VALUES('working', ?1, ?2, ?3, ?4) ON CONFLICT(id) DO UPDATE SET business_id = excluded.business_id, idempotency_key = excluded.idempotency_key, draft_json = excluded.draft_json, updated_at = excluded.updated_at", params![business_id, idempotency_key, draft, sqlite::timestamp()]).map_err(sqlite::error)?;
    Ok(())
}

pub(crate) fn clear_issued_draft(
    transaction: &Transaction<'_>,
    idempotency_key: &str,
) -> Result<(), String> {
    transaction
        .execute(
            "DELETE FROM invoice_drafts WHERE id = 'working' AND idempotency_key = ?1",
            [idempotency_key],
        )
        .map_err(sqlite::error)?;
    Ok(())
}

pub(crate) fn clear_draft(connection: &Connection) -> Result<(), String> {
    connection
        .execute("DELETE FROM invoice_drafts WHERE id = 'working'", [])
        .map_err(sqlite::error)?;
    Ok(())
}

pub(crate) fn party_creation_replay(
    c: &rusqlite::Connection,
    key: &str,
) -> Result<Option<(String, String)>, String> {
    use rusqlite::OptionalExtension;
    c.query_row(
        "SELECT request_hash,party_id FROM party_creation_operations WHERE idempotency_key=?1",
        [key],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )
    .optional()
    .map_err(sqlite::error)
}
pub(crate) fn record_party_creation(
    tx: &Transaction<'_>,
    key: &str,
    hash: &str,
    party: &str,
) -> Result<(), String> {
    tx.execute("INSERT INTO party_creation_operations(idempotency_key,request_hash,party_id) VALUES(?1,?2,?3)",params![key,hash,party]).map_err(sqlite::error)?;
    Ok(())
}
pub(crate) fn party_name_exists(
    c: &rusqlite::Connection,
    business: &str,
    name: &str,
) -> Result<bool, String> {
    c.query_row("SELECT EXISTS(SELECT 1 FROM parties WHERE business_id=?1 AND trim(name)=?2 COLLATE NOCASE)",params![business,name],|r|r.get(0)).map_err(sqlite::error)
}
