//! Read-only, full-dataset invoice-line scans for native Smart Insights.
//! Never use the paginated React invoice summaries for financial ranking.
use super::sqlite;
use rusqlite::{params, Connection};

// Shared business-date and lifecycle scope for current-valid purchase reports.
macro_rules! issued_in_range {
    () => {
        "i.business_id=?1 AND i.status='ISSUED' AND i.invoice_date BETWEEN ?2 AND ?3"
    };
}

pub(crate) struct SavedInvoice {
    pub id: String,
    pub number: String,
    pub party_id: String,
    pub party_name: String,
    pub date: String,
    pub total_paise: i64,
}

pub(crate) fn for_each_issued_invoice(
    connection: &Connection,
    business_id: &str,
    from: &str,
    through: &str,
    mut visit: impl FnMut(SavedInvoice) -> Result<(), String>,
) -> Result<(), String> {
    let mut stmt = connection
        .prepare(concat!(
            "SELECT i.id, i.invoice_number, i.party_id, i.party_name_snapshot,
                    i.invoice_date, i.total_paise
             FROM invoices i
             LEFT JOIN imported_invoice_snapshots source ON source.invoice_id=i.id
             WHERE ",
            issued_in_range!(),
            "
               AND (source.invoice_id IS NULL OR source.source_state='active')"
        ))
        .map_err(sqlite::error)?;
    let rows = stmt
        .query_map(params![business_id, from, through], |r| {
            Ok(SavedInvoice {
                id: r.get(0)?,
                number: r.get(1)?,
                party_id: r.get(2)?,
                party_name: r.get(3)?,
                date: r.get(4)?,
                total_paise: r.get(5)?,
            })
        })
        .map_err(sqlite::error)?;
    for row in rows {
        visit(row.map_err(sqlite::error)?)?;
    }
    Ok(())
}

#[derive(Clone, serde::Serialize)]
pub struct SavedLine {
    pub invoice_id: String,
    pub invoice_number: String,
    pub party_id: String,
    pub party_name: String,
    pub position: usize,
    pub imported: bool,
    pub item_id: String,
    pub name: String,
    pub unit: String,
    pub date: String,
    pub final_qty: String,
    pub amount_paise: i64,
    pub rate_paise: i64,
}

pub fn for_each_native_line(
    connection: &Connection,
    business_id: &str,
    from: &str,
    through: &str,
    mut visit: impl FnMut(SavedLine) -> Result<(), String>,
) -> Result<(), String> {
    let mut stmt = connection
        .prepare(concat!(
            "SELECT l.item_id, l.item_name_snapshot, l.unit_snapshot,
                    i.invoice_date, l.final_qty_decimal, l.line_amount_paise,
                    i.id, i.invoice_number, i.party_id, i.party_name_snapshot,
                    l.position, l.rate_paise
             FROM invoice_lines l
             JOIN invoices i ON i.id=l.invoice_id
             LEFT JOIN imported_invoice_snapshots source ON source.invoice_id=i.id
             WHERE ",
            issued_in_range!(),
            "
               AND source.invoice_id IS NULL
             ORDER BY i.invoice_date DESC, i.created_at DESC, i.id DESC, l.position ASC",
        ))
        .map_err(sqlite::error)?;
    let rows = stmt
        .query_map(params![business_id, from, through], |r| {
            Ok(SavedLine {
                item_id: r.get(0)?,
                name: r.get(1)?,
                unit: r.get(2)?,
                date: r.get(3)?,
                final_qty: r.get(4)?,
                amount_paise: r.get(5)?,
                invoice_id: r.get(6)?,
                invoice_number: r.get(7)?,
                party_id: r.get(8)?,
                party_name: r.get(9)?,
                position: r.get(10)?,
                rate_paise: r.get(11)?,
                imported: false,
            })
        })
        .map_err(sqlite::error)?;
    for row in rows {
        visit(row.map_err(sqlite::error)?)?;
    }
    Ok(())
}

pub fn for_each_active_imported_invoice_id(
    connection: &Connection,
    business_id: &str,
    from: &str,
    through: &str,
    mut visit: impl FnMut(String) -> Result<(), String>,
) -> Result<(), String> {
    let mut stmt = connection
        .prepare(concat!(
            "SELECT i.id FROM invoices i
             JOIN imported_invoice_snapshots source ON source.invoice_id=i.id
             WHERE ",
            issued_in_range!(),
            "
               AND source.source_state='active'
             ORDER BY i.invoice_date DESC, i.created_at DESC, i.id DESC",
        ))
        .map_err(sqlite::error)?;
    let rows = stmt
        .query_map(params![business_id, from, through], |r| r.get(0))
        .map_err(sqlite::error)?;
    for id in rows {
        visit(id.map_err(sqlite::error)?)?;
    }
    Ok(())
}

pub fn resolved_imported_item_id(
    connection: &Connection,
    batch_id: &str,
    source_item_id: &str,
) -> Result<Option<String>, String> {
    use rusqlite::OptionalExtension;
    connection
        .query_row(
            "SELECT target_id FROM legacy_source_links
             WHERE batch_id=?1 AND collection='items' AND source_id=?2",
            params![batch_id, source_item_id],
            |r| r.get(0),
        )
        .optional()
        .map_err(sqlite::error)
}
