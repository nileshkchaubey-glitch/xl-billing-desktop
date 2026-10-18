//! Concrete SQLite reads and row mapping. Callers supply the connection or
//! transaction; financial validation and transaction boundaries stay in application.

use super::sqlite;
use crate::contracts::*;
use rusqlite::{params, Connection, OptionalExtension};

pub(crate) fn business(connection: &Connection) -> Result<Option<Business>, String> {
    connection
        .query_row(
            "SELECT id, name, address, phone FROM businesses WHERE singleton = 1",
            [],
            |row| {
                Ok(Business {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    address: row.get(2)?,
                    phone: row.get(3)?,
                })
            },
        )
        .optional()
        .map_err(sqlite::error)
}

pub(crate) fn party(connection: &Connection, id: &str, business_id: &str) -> Result<Party, String> {
    connection.query_row("SELECT id, name, phone, address, city FROM parties WHERE id = ?1 AND business_id = ?2 AND is_active = 1", params![id, business_id], |row| Ok(Party { id: row.get(0)?, name: row.get(1)?, phone: row.get(2)?, address: row.get(3)?, city: row.get(4)?, outstanding_paise: "0".into() })).optional().map_err(sqlite::error)?.ok_or_else(|| "Party is missing or inactive; select an active Party".into())
}

fn map_item(row: &rusqlite::Row<'_>) -> rusqlite::Result<Item> {
    Ok(Item {
        id: row.get(0)?,
        name: row.get(1)?,
        unit: row.get(2)?,
        sale_rate_paise: row.get::<_, i64>(3)?.to_string(),
        qty_precision: row.get(4)?,
        brand: row.get(5)?,
        packing: row.get(6)?,
    })
}

pub(crate) fn item(connection: &Connection, id: &str, business_id: &str) -> Result<Item, String> {
    connection.query_row("SELECT id, name, unit, sale_rate_paise, qty_precision, brand, packing_description FROM items WHERE id = ?1 AND business_id = ?2 AND is_active = 1", params![id, business_id], map_item).optional().map_err(sqlite::error)?.ok_or_else(|| "Item is missing or inactive; select an active Item".into())
}

pub(crate) fn active_parties(connection: &Connection) -> Result<Vec<Party>, String> {
    let mut statement = connection.prepare("SELECT id, name, phone, address, city FROM parties WHERE is_active = 1 ORDER BY name COLLATE NOCASE, id").map_err(sqlite::error)?;
    let rows = statement
        .query_map([], |row| {
            Ok(Party {
                id: row.get(0)?,
                name: row.get(1)?,
                phone: row.get(2)?,
                address: row.get(3)?,
                city: row.get(4)?,
                outstanding_paise: "0".into(),
            })
        })
        .map_err(sqlite::error)?;
    let parties = rows.collect::<Result<Vec<_>, _>>().map_err(sqlite::error)?;
    Ok(parties)
}

pub(crate) fn active_items(connection: &Connection) -> Result<Vec<Item>, String> {
    let mut statement = connection.prepare("SELECT id, name, unit, sale_rate_paise, qty_precision, brand, packing_description FROM items WHERE is_active = 1 ORDER BY name COLLATE NOCASE, id").map_err(sqlite::error)?;
    let rows = statement.query_map([], map_item).map_err(sqlite::error)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(sqlite::error)
}

pub(crate) struct StoredInvoiceSummary {
    pub(crate) imported: bool,
    pub(crate) adjusted: i64,
    pub(crate) id: String,
    pub(crate) invoice_number: String,
    pub(crate) invoice_date: String,
    pub(crate) party_name: String,
    pub(crate) status: String,
    pub(crate) total: i64,
    pub(crate) received: i64,
}

pub(crate) fn invoice_summaries(
    connection: &Connection,
) -> Result<Vec<StoredInvoiceSummary>, String> {
    let mut statement = connection.prepare("SELECT i.id, i.invoice_number, i.invoice_date, i.party_name_snapshot, i.total_paise, COALESCE((SELECT sum(a.amount_paise) FROM payment_allocations a JOIN payments p ON p.id = a.payment_id WHERE a.invoice_id = i.id AND p.status = 'ACTIVE'), 0), i.status, EXISTS(SELECT 1 FROM imported_invoice_snapshots s WHERE s.invoice_id=i.id), COALESCE((SELECT sum(a.amount_paise) FROM invoice_adjustments a WHERE a.invoice_id=i.id),0) FROM invoices i ORDER BY i.invoice_date DESC, i.created_at DESC, i.id DESC").map_err(sqlite::error)?;
    let rows = statement
        .query_map([], |row| {
            Ok(StoredInvoiceSummary {
                imported: row.get(7)?,
                adjusted: row.get(8)?,
                id: row.get(0)?,
                invoice_number: row.get(1)?,
                invoice_date: row.get(2)?,
                party_name: row.get(3)?,
                status: row.get(6)?,
                total: row.get(4)?,
                received: row.get(5)?,
            })
        })
        .map_err(sqlite::error)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(sqlite::error)
}

pub(crate) fn working_draft(connection: &Connection) -> Result<Option<String>, String> {
    connection.query_row("SELECT draft_json FROM invoice_drafts WHERE id = 'working' AND NOT EXISTS (SELECT 1 FROM invoices WHERE invoices.idempotency_key = invoice_drafts.idempotency_key)", [], |row| row.get(0)).optional().map_err(sqlite::error)
}

pub(crate) fn last_rate(
    connection: &Connection,
    party_id: &str,
    item_id: &str,
) -> Result<Option<i64>, String> {
    connection.query_row("SELECT rate_paise FROM (SELECT l.rate_paise,i.invoice_date,i.created_at,i.id,l.position FROM invoice_lines l JOIN invoices i ON i.id=l.invoice_id WHERE i.party_id=?1 AND l.item_id=?2 AND i.status='ISSUED' UNION ALL SELECT CAST(json_extract(l.value,'$.ratePaise') AS INTEGER),i.invoice_date,i.created_at,i.id,CAST(l.key AS INTEGER) FROM imported_invoice_snapshots s JOIN invoices i ON i.id=s.invoice_id JOIN json_each(s.snapshot_json,'$.lines') l JOIN legacy_source_links m ON m.batch_id=s.batch_id AND m.collection='items' AND m.source_id=json_extract(l.value,'$.itemId') WHERE i.party_id=?1 AND m.target_id=?2 AND i.status='ISSUED') ORDER BY invoice_date DESC,created_at DESC,id DESC,position DESC LIMIT 1", params![party_id, item_id], |row| row.get(0)).optional().map_err(sqlite::error)
}

pub(crate) fn invoice_request(
    connection: &Connection,
    idempotency_key: &str,
) -> Result<Option<(String, String)>, String> {
    connection
        .query_row(
            "SELECT id, request_hash FROM invoices WHERE idempotency_key = ?1",
            [idempotency_key],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()
        .map_err(sqlite::error)
}

pub(crate) fn invoice_series(
    connection: &Connection,
    business_id: &str,
    financial_year: &str,
) -> Result<(String, i64), String> {
    connection.query_row("SELECT id, next_sequence FROM invoice_series WHERE business_id = ?1 AND financial_year = ?2 AND prefix = 'XL'", params![business_id, financial_year], |row| Ok((row.get(0)?, row.get(1)?))).map_err(sqlite::error)
}

pub(crate) fn party_balances(
    connection: &Connection,
    party_id: &str,
) -> Result<Vec<(i64, i64)>, String> {
    let mut statement = connection.prepare("SELECT i.total_paise, COALESCE((SELECT sum(a.amount_paise) FROM payment_allocations a JOIN payments p ON p.id = a.payment_id WHERE a.invoice_id = i.id AND p.status = 'ACTIVE'), 0) + COALESCE((SELECT sum(a.amount_paise) FROM invoice_adjustments a WHERE a.invoice_id=i.id),0) FROM invoices i WHERE i.party_id = ?1 AND i.status = 'ISSUED' UNION ALL SELECT v.amount_paise, COALESCE((SELECT sum(a.amount_paise) FROM opening_allocations a JOIN payments p ON p.id=a.payment_id WHERE a.opening_id=o.id AND p.status='ACTIVE'),0) FROM opening_receivables o JOIN opening_versions v ON v.opening_id=o.id AND v.revision=(SELECT max(revision) FROM opening_versions WHERE opening_id=o.id) WHERE o.party_id=?1").map_err(sqlite::error)?;
    let rows = statement
        .query_map([party_id], |row| {
            Ok((row.get::<_, i64>(0)?, row.get::<_, i64>(1)?))
        })
        .map_err(sqlite::error)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(sqlite::error)
}

pub(crate) fn invoice_header(
    connection: &Connection,
    id: &str,
) -> Result<(Invoice, DiscountInput), String> {
    connection.query_row("SELECT id, invoice_number, invoice_date, due_date, notes, party_id, party_name_snapshot, party_address_snapshot, party_phone_snapshot, business_id, business_name_snapshot, business_address_snapshot, business_phone_snapshot, revision, status, subtotal_paise, discount_paise, total_paise, discount_kind, discount_value FROM invoices WHERE id = ?1", [id], |row| {
        Ok((Invoice { imported: None, id: row.get(0)?, invoice_number: row.get(1)?, invoice_date: row.get(2)?, due_date: row.get(3)?, notes: row.get(4)?, party_id: row.get(5)?, party_name: row.get(6)?, party_address: row.get(7)?, party_phone: row.get(8)?, business: Business { id: row.get(9)?, name: row.get(10)?, address: row.get(11)?, phone: row.get(12)? }, revision: row.get(13)?, status: row.get(14)?, lines: vec![], subtotal_paise: row.get::<_, i64>(15)?.to_string(), discount_paise: row.get::<_, i64>(16)?.to_string(), total_paise: row.get::<_, i64>(17)?.to_string(), received_paise: "0".into(), balance_paise: "0".into() }, DiscountInput { kind: row.get(18)?, value: row.get(19)? }))
    }).optional().map_err(sqlite::error)?.ok_or_else(|| "Invoice was not found".to_string())
}

pub(crate) fn invoice_lines(
    connection: &Connection,
    id: &str,
) -> Result<Vec<(InvoiceLine, u8)>, String> {
    let mut statement = connection.prepare("SELECT item_id, item_name_snapshot, unit_snapshot, brand_snapshot, packing_snapshot, packs_count, qty_per_pack_decimal, final_qty_decimal, rate_paise, line_amount_paise, qty_precision_snapshot FROM invoice_lines WHERE invoice_id = ?1 ORDER BY position").map_err(sqlite::error)?;
    let rows = statement
        .query_map([id], |row| {
            Ok((
                InvoiceLine {
                    item_id: row.get(0)?,
                    item_name: row.get(1)?,
                    unit: row.get(2)?,
                    brand: row.get(3)?,
                    packing: row.get(4)?,
                    packs: row
                        .get::<_, Option<i64>>(5)?
                        .map(|packs| packs.to_string())
                        .unwrap_or_default(),
                    qty: row.get(6)?,
                    final_qty: row.get(7)?,
                    rate_paise: row.get::<_, i64>(8)?.to_string(),
                    amount_paise: row.get::<_, i64>(9)?.to_string(),
                },
                row.get::<_, u8>(10)?,
            ))
        })
        .map_err(sqlite::error)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(sqlite::error)
}

pub(crate) fn invoice_received(connection: &Connection, id: &str) -> Result<i64, String> {
    connection.query_row("SELECT COALESCE(sum(a.amount_paise), 0) FROM payment_allocations a JOIN payments p ON p.id = a.payment_id WHERE a.invoice_id = ?1 AND p.status = 'ACTIVE'", [id], |row| row.get(0)).map_err(sqlite::error)
}

pub(crate) fn invoice_exists(
    connection: &Connection,
    idempotency_key: &str,
) -> Result<bool, String> {
    connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM invoices WHERE idempotency_key = ?1)",
            [idempotency_key],
            |row| row.get(0),
        )
        .map_err(sqlite::error)
}

pub(crate) struct DatabaseHealth {
    pub(crate) integrity: String,
    pub(crate) foreign_key_violations: i64,
    pub(crate) schema_version: i64,
    pub(crate) invalid_payments: i64,
}

pub(crate) fn health(connection: &Connection) -> Result<DatabaseHealth, String> {
    let integrity: String = connection
        .query_row("PRAGMA integrity_check", [], |row| row.get(0))
        .map_err(sqlite::error)?;
    let foreign_key_violations: i64 = connection
        .query_row("SELECT count(*) FROM pragma_foreign_key_check", [], |row| {
            row.get(0)
        })
        .map_err(sqlite::error)?;
    let schema_version: i64 = connection
        .query_row("SELECT max(version) FROM schema_migrations", [], |row| {
            row.get(0)
        })
        .map_err(sqlite::error)?;
    let invalid_payments: i64 = connection.query_row("SELECT (SELECT count(*) FROM payments p WHERE p.amount_paise != COALESCE((SELECT sum(a.amount_paise) FROM payment_allocations a WHERE a.payment_id = p.id), 0) + COALESCE((SELECT sum(a.amount_paise) FROM opening_allocations a WHERE a.payment_id = p.id), 0)) + (SELECT count(*) FROM invoice_edit_context)", [], |row| row.get(0)).map_err(sqlite::error)?;
    Ok(DatabaseHealth {
        integrity,
        foreign_key_violations,
        schema_version,
        invalid_payments,
    })
}
