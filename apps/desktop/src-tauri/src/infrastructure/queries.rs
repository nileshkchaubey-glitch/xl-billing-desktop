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

fn map_party(row: &rusqlite::Row<'_>) -> rusqlite::Result<Party> {
    let party_type: String = row.get(5)?;
    Ok(Party {
        id: row.get(0)?,
        name: row.get(1)?,
        phone: row.get(2)?,
        address: row.get(3)?,
        city: row.get(4)?,
        party_type: PartyType::parse(&party_type).map_err(|message| {
            rusqlite::Error::FromSqlConversionFailure(
                5,
                rusqlite::types::Type::Text,
                message.into(),
            )
        })?,
        outstanding_paise: "0".into(),
    })
}

pub(crate) fn party(connection: &Connection, id: &str, business_id: &str) -> Result<Party, String> {
    connection.query_row("SELECT id, name, phone, address, city, party_type FROM parties WHERE id = ?1 AND business_id = ?2 AND is_active = 1", params![id, business_id], map_party).optional().map_err(sqlite::error)?.ok_or_else(|| "Party is missing or inactive; select an active Party".into())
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
    let mut statement = connection.prepare("SELECT id, name, phone, address, city, party_type FROM parties WHERE is_active = 1 ORDER BY name COLLATE NOCASE, id").map_err(sqlite::error)?;
    let rows = statement.query_map([], map_party).map_err(sqlite::error)?;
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
    pub(crate) due_date: Option<String>,
    pub(crate) party_name: String,
    pub(crate) status: String,
    pub(crate) total: i64,
    pub(crate) received: i64,
}

const SUMMARY_SELECT: &str = "SELECT i.id, i.invoice_number, i.invoice_date, i.party_name_snapshot, i.total_paise, COALESCE((SELECT sum(a.amount_paise) FROM payment_allocations a JOIN payments p ON p.id = a.payment_id WHERE a.invoice_id = i.id AND p.status = 'ACTIVE'), 0), i.status, EXISTS(SELECT 1 FROM imported_invoice_snapshots s WHERE s.invoice_id=i.id), COALESCE((SELECT sum(a.amount_paise) FROM invoice_adjustments a WHERE a.invoice_id=i.id),0), i.due_date FROM invoices i";

fn map_summary(row: &rusqlite::Row<'_>) -> rusqlite::Result<StoredInvoiceSummary> {
    Ok(StoredInvoiceSummary {
        imported: row.get(7)?,
        adjusted: row.get(8)?,
        id: row.get(0)?,
        invoice_number: row.get(1)?,
        invoice_date: row.get(2)?,
        due_date: row.get(9)?,
        party_name: row.get(3)?,
        status: row.get(6)?,
        total: row.get(4)?,
        received: row.get(5)?,
    })
}

pub(crate) fn invoice_summaries(
    connection: &Connection,
) -> Result<Vec<StoredInvoiceSummary>, String> {
    let mut statement = connection
        .prepare(&format!(
            "{SUMMARY_SELECT} ORDER BY i.invoice_date DESC, i.created_at DESC, i.id DESC"
        ))
        .map_err(sqlite::error)?;
    let rows = statement
        .query_map([], map_summary)
        .map_err(sqlite::error)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(sqlite::error)
}

pub(crate) fn party_invoice_summaries(
    connection: &Connection,
    party_id: &str,
) -> Result<Vec<StoredInvoiceSummary>, String> {
    // Each status branch uses invoices_party_status; only five headers reach allocation reads.
    let mut statement = connection.prepare("SELECT id FROM (SELECT * FROM (SELECT id,invoice_date,created_at FROM invoices WHERE party_id=?1 AND status='ISSUED' ORDER BY invoice_date DESC,created_at DESC,id DESC LIMIT 5) UNION ALL SELECT * FROM (SELECT id,invoice_date,created_at FROM invoices WHERE party_id=?1 AND status='CANCELLED' ORDER BY invoice_date DESC,created_at DESC,id DESC LIMIT 5)) ORDER BY invoice_date DESC,created_at DESC,id DESC LIMIT 5").map_err(sqlite::error)?;
    let ids = statement
        .query_map([party_id], |row| row.get::<_, String>(0))
        .map_err(sqlite::error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sqlite::error)?;
    let mut header = connection
        .prepare(&format!("{SUMMARY_SELECT} WHERE i.id=?1"))
        .map_err(sqlite::error)?;
    ids.iter()
        .map(|id| header.query_row([id], map_summary).map_err(sqlite::error))
        .collect()
}

pub(crate) fn latest_eligible_invoice(
    connection: &Connection,
    party_id: &str,
) -> Result<Option<String>, String> {
    connection.query_row("SELECT id FROM invoices WHERE party_id=?1 AND status='ISSUED' ORDER BY invoice_date DESC,created_at DESC,id DESC LIMIT 1", [party_id], |row| row.get(0)).optional().map_err(sqlite::error)
}

pub(crate) fn working_draft(connection: &Connection) -> Result<Option<String>, String> {
    connection.query_row("SELECT draft_json FROM invoice_drafts WHERE id = 'working' AND NOT EXISTS (SELECT 1 FROM invoices WHERE invoices.idempotency_key = invoice_drafts.idempotency_key)", [], |row| row.get(0)).optional().map_err(sqlite::error)
}

// Preserve every occurrence (including repeated rates), with a stable line-position boundary.
// Native Items use invoice_lines_last_rate; imports use Party/status and immutable source links.
const RATE_HISTORY: &str = "SELECT * FROM (SELECT i.id,i.invoice_number,i.invoice_date,i.created_at,0 AS imported,l.position,l.final_qty_decimal AS quantity,l.unit_snapshot AS unit,l.rate_paise FROM invoice_lines l JOIN invoices i ON i.id=l.invoice_id WHERE i.party_id=?1 AND l.item_id=?2 AND i.status='ISSUED' UNION ALL SELECT i.id,i.invoice_number,i.invoice_date,i.created_at,1,CAST(l.key AS INTEGER),json_extract(l.value,'$.finalQty'),json_extract(l.value,'$.unit'),CAST(json_extract(l.value,'$.ratePaise') AS INTEGER) FROM invoices i JOIN imported_invoice_snapshots s ON s.invoice_id=i.id JOIN json_each(s.snapshot_json,'$.lines') l JOIN legacy_source_links m ON m.batch_id=s.batch_id AND m.collection='items' AND m.source_id=json_extract(l.value,'$.itemId') WHERE i.party_id=?1 AND i.status='ISSUED' AND m.target_id=?2) ORDER BY invoice_date DESC,created_at DESC,id DESC,position DESC LIMIT ?3";

pub(crate) fn item_rate_history(
    connection: &Connection,
    party_id: &str,
    item_id: &str,
    limit: i64,
) -> Result<Vec<ItemRateHistory>, String> {
    let mut statement = connection.prepare(RATE_HISTORY).map_err(sqlite::error)?;
    let rows = statement
        .query_map(params![party_id, item_id, limit], |row| {
            Ok(ItemRateHistory {
                invoice_id: row.get(0)?,
                invoice_number: row.get(1)?,
                invoice_date: row.get(2)?,
                imported: row.get(4)?,
                position: row.get(5)?,
                quantity: row.get(6)?,
                unit: row.get(7)?,
                rate_paise: row.get::<_, i64>(8)?.to_string(),
            })
        })
        .map_err(sqlite::error)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(sqlite::error)
}

// Match names on the small master tables, then use indexed IDs on saved invoices.
// Matching a renamed master still shows the original names stored on each invoice.
fn trace_master_ids(
    connection: &Connection,
    sql: &str,
    business_id: &str,
    query: Option<&str>,
) -> Result<Option<Vec<String>>, String> {
    let Some(query) = query.map(str::trim).filter(|query| !query.is_empty()) else {
        return Ok(None);
    };
    let lower = query.to_lowercase();
    let terms: Vec<_> = lower.split_whitespace().collect();
    let mut statement = connection.prepare_cached(sql).map_err(sqlite::error)?;
    let mut rows = statement.query([business_id]).map_err(sqlite::error)?;
    let mut matches = Vec::new();
    while let Some(row) = rows.next().map_err(sqlite::error)? {
        let name = row
            .get::<_, String>(1)
            .map_err(sqlite::error)?
            .to_lowercase();
        if terms.iter().all(|term| name.contains(term)) {
            matches.push(row.get(0).map_err(sqlite::error)?);
        }
    }
    Ok(Some(matches))
}

fn item_sales_trace_sql(
    has_items: bool,
    has_parties: bool,
    search: &ItemSalesTraceSearch,
) -> String {
    let mut invoice_filter = String::new();
    let invoice_index = if has_parties {
        invoice_filter.push_str(" AND i.party_id IN (SELECT value FROM json_each(?3))");
        // Keep Party-only searches selective even when the caller supplies dates.
        "INDEXED BY invoices_party_status"
    } else {
        ""
    };
    if search.from_date.is_some() {
        invoice_filter.push_str(" AND i.invoice_date >= ?4");
    }
    if search.to_date.is_some() {
        invoice_filter.push_str(" AND i.invoice_date <= ?5");
    }
    let (native_item_filter, imported_item_filter) = if has_items {
        (
            " AND l.item_id IN (SELECT value FROM json_each(?2))",
            " AND m.target_id IN (SELECT value FROM json_each(?2))",
        )
    } else {
        ("", "")
    };
    let sort = match search.sort.unwrap_or(ItemSalesTraceSort::Date) {
        ItemSalesTraceSort::Date => "invoice_date",
        ItemSalesTraceSort::Item => "item COLLATE NOCASE",
        ItemSalesTraceSort::Party => "party COLLATE NOCASE",
        ItemSalesTraceSort::Rate => "CAST(rate AS INTEGER)",
    };
    let direction = if search.descending.unwrap_or(true) {
        "DESC"
    } else {
        "ASC"
    };

    // Shared with exact-Item Trace. Every saved occurrence retains its own snapshot.
    // Imported lines require a verified Item link in this workspace. Keep JSON
    // expansion before the exact source-link index lookup, once per invoice.
    format!(
        "SELECT * FROM (
        SELECT i.id,i.invoice_number,i.invoice_date,i.created_at,0 AS imported,
            l.position,l.final_qty_decimal AS quantity,l.unit_snapshot AS unit,
            CAST(l.rate_paise AS TEXT) AS rate,i.party_name_snapshot AS party,
            CAST(l.line_amount_paise AS TEXT) AS amount,l.item_name_snapshot AS item
        FROM invoice_lines l JOIN invoices i {invoice_index} ON i.id=l.invoice_id
        WHERE i.business_id=?1 AND i.status='ISSUED' {invoice_filter} {native_item_filter}
            AND NOT EXISTS(SELECT 1 FROM imported_invoice_snapshots s WHERE s.invoice_id=i.id)
        UNION ALL
        SELECT i.id,i.invoice_number,i.invoice_date,i.created_at,1,
            CAST(l.key AS INTEGER),json_extract(l.value,'$.finalQty'),
            json_extract(l.value,'$.unit'),json_extract(l.value,'$.ratePaise'),
            i.party_name_snapshot,json_extract(l.value,'$.amountPaise'),
            json_extract(l.value,'$.itemName')
        FROM invoices i {invoice_index} JOIN imported_invoice_snapshots s ON s.invoice_id=i.id
        CROSS JOIN json_each(s.snapshot_json,'$.lines') l
        CROSS JOIN legacy_source_links m ON m.batch_id=s.batch_id AND m.collection='items'
            AND m.source_id=json_extract(l.value,'$.itemId')
        CROSS JOIN items master ON master.id=m.target_id AND master.business_id=?1
        WHERE i.business_id=?1 AND i.status='ISSUED' {invoice_filter} {imported_item_filter}
    )
    ORDER BY {sort} {direction},invoice_date DESC,created_at DESC,id DESC,position DESC
    LIMIT ?6 OFFSET ?7"
    )
}

pub(crate) fn item_sales_trace(
    connection: &Connection,
    business_id: &str,
    filter: &ItemSalesTraceFilter,
) -> Result<Vec<ItemSalesTraceRow>, String> {
    let default_search = ItemSalesTraceSearch::default();
    let search = filter.search.as_ref().unwrap_or(&default_search);
    let mut items = trace_master_ids(
        connection,
        "SELECT id,name FROM items WHERE business_id=?1",
        business_id,
        search.item_name.as_deref(),
    )?;
    if let Some(id) = &filter.item_id {
        let ids = items.get_or_insert_with(|| vec![id.clone()]);
        ids.retain(|matched| matched == id);
    }
    let parties = trace_master_ids(
        connection,
        "SELECT id,name FROM parties WHERE business_id=?1",
        business_id,
        search.party_name.as_deref(),
    )?;
    if items.as_ref().is_some_and(Vec::is_empty)
        || parties.as_ref().is_some_and(Vec::is_empty)
        || (items.is_none()
            && parties.is_none()
            && search.from_date.is_none()
            && search.to_date.is_none())
    {
        return Ok(Vec::new());
    }
    // JSON table parameters avoid SQLite's variable-count limit for broad name matches.
    let as_json = |ids| serde_json::to_string(&ids).map_err(|error| error.to_string());
    let sql = item_sales_trace_sql(items.is_some(), parties.is_some(), search);
    let mut statement = connection.prepare_cached(&sql).map_err(sqlite::error)?;
    let rows = statement
        .query_map(
            params![
                business_id,
                as_json(items)?,
                as_json(parties)?,
                search.from_date,
                search.to_date,
                filter.limit + 1,
                filter.offset
            ],
            |row| {
                Ok(ItemSalesTraceRow {
                    invoice_id: row.get(0)?,
                    invoice_number: row.get(1)?,
                    invoice_date: row.get(2)?,
                    imported: row.get(4)?,
                    position: row.get(5)?,
                    quantity: row.get(6)?,
                    unit: row.get(7)?,
                    rate_paise: row.get(8)?,
                    party_name: row.get(9)?,
                    amount_paise: row.get(10)?,
                    item_name: row.get(11)?,
                })
            },
        )
        .map_err(sqlite::error)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(sqlite::error)
}

pub(crate) fn last_rate(
    connection: &Connection,
    party_id: &str,
    item_id: &str,
) -> Result<Option<i64>, String> {
    connection
        .query_row(RATE_HISTORY, params![party_id, item_id, 1], |row| {
            row.get(8)
        })
        .optional()
        .map_err(sqlite::error)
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
    pub(crate) stock_mismatches: i64,
    pub(crate) cost_mismatches: i64,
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
    let invalid_payments: i64 = connection.query_row("SELECT (SELECT count(*) FROM payments p WHERE p.amount_paise != COALESCE((SELECT sum(a.amount_paise) FROM payment_allocations a WHERE a.payment_id = p.id), 0) + COALESCE((SELECT sum(a.amount_paise) FROM opening_allocations a WHERE a.payment_id = p.id), 0)) + (SELECT count(*) FROM invoice_edit_context) + (SELECT count(*) FROM purchase_edit_context)", [], |row| row.get(0)).map_err(sqlite::error)?;
    let invalid_payments = invalid_payments
        .checked_add(super::payments_out::invalid_payments(connection)?)
        .ok_or("Health count overflow")?;
    let stock_mismatches = super::stock::ledger_mismatches(connection)?;
    let cost_mismatches = super::item_costs::mismatches(connection)?;
    Ok(DatabaseHealth {
        integrity,
        foreign_key_violations,
        schema_version,
        invalid_payments,
        stock_mismatches,
        cost_mismatches,
    })
}

#[cfg(test)]
mod history_query_tests {
    use super::*;
    #[test]
    fn trace_query_uses_item_party_and_date_indexes_for_selective_searches() {
        let connection = sqlite::open(std::path::Path::new(":memory:")).unwrap();
        let date_search = ItemSalesTraceSearch {
            from_date: Some("2026-10-15".into()),
            to_date: Some("2026-10-16".into()),
            ..Default::default()
        };
        for (items, parties, search, index) in [
            (
                true,
                false,
                ItemSalesTraceSearch::default(),
                "invoice_lines_last_rate",
            ),
            (false, true, date_search.clone(), "invoices_party_status"),
            (false, false, date_search, "invoices_date"),
        ] {
            let sql = item_sales_trace_sql(items, parties, &search);
            let mut statement = connection
                .prepare(&format!("EXPLAIN QUERY PLAN {sql}"))
                .unwrap();
            let plan = statement
                .query_map(
                    params![
                        "synthetic-business",
                        "[\"item\"]",
                        "[\"party\"]",
                        search.from_date,
                        search.to_date,
                        26,
                        0
                    ],
                    |row| row.get::<_, String>(3),
                )
                .unwrap()
                .collect::<Result<Vec<_>, _>>()
                .unwrap();
            assert!(plan.iter().any(|line| line.contains(index)), "{plan:?}");
            assert!(
                !plan.iter().any(|line| line == "SCAN i" || line == "SCAN l"),
                "{plan:?}"
            );
        }
    }

    #[test]
    fn rate_history_plan_uses_identity_indexes_without_full_invoice_scan() {
        let connection = sqlite::open(std::path::Path::new(":memory:")).unwrap();
        let mut statement = connection
            .prepare(&format!("EXPLAIN QUERY PLAN {RATE_HISTORY}"))
            .unwrap();
        let plan = statement
            .query_map(params!["synthetic-party", "synthetic-item", 5], |row| {
                row.get::<_, String>(3)
            })
            .unwrap()
            .collect::<Result<Vec<_>, _>>()
            .unwrap();
        assert!(
            plan.iter()
                .any(|line| line.contains("invoice_lines_last_rate")),
            "{plan:?}"
        );
        assert!(
            plan.iter()
                .any(|line| line.contains("invoices_party_status")),
            "{plan:?}"
        );
        assert!(!plan.iter().any(|line| line == "SCAN i"), "{plan:?}");
    }
}
