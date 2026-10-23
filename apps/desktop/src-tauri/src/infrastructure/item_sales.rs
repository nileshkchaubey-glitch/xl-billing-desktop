//! Read-only, full-dataset invoice-line scans for native Smart Insights.
//! Never use the paginated React invoice summaries for financial ranking.
use super::sqlite;
use rusqlite::{params, Connection};

pub struct SavedLine {
    pub item_id: String,
    pub name: String,
    pub unit: String,
    pub date: String,
    pub final_qty: String,
    pub amount_paise: i64,
}

pub fn for_each_native_line(
    connection: &Connection,
    business_id: &str,
    from: &str,
    through: &str,
    mut visit: impl FnMut(SavedLine) -> Result<(), String>,
) -> Result<(), String> {
    let mut stmt = connection
        .prepare(
            "SELECT l.item_id, l.item_name_snapshot, l.unit_snapshot,
                    i.invoice_date, l.final_qty_decimal, l.line_amount_paise
             FROM invoice_lines l
             JOIN invoices i ON i.id=l.invoice_id
             LEFT JOIN imported_invoice_snapshots source ON source.invoice_id=i.id
             WHERE i.business_id=?1 AND i.status='ISSUED'
               AND i.invoice_date BETWEEN ?2 AND ?3
               AND source.invoice_id IS NULL
             ORDER BY i.invoice_date DESC, i.created_at DESC, i.id DESC, l.position ASC",
        )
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
            })
        })
        .map_err(sqlite::error)?;
    for row in rows {
        visit(row.map_err(sqlite::error)?)?;
    }
    Ok(())
}

pub fn active_imported_invoice_ids(
    connection: &Connection,
    business_id: &str,
    from: &str,
    through: &str,
) -> Result<Vec<String>, String> {
    let mut stmt = connection
        .prepare(
            "SELECT i.id FROM invoices i
             JOIN imported_invoice_snapshots source ON source.invoice_id=i.id
             WHERE i.business_id=?1 AND i.status='ISSUED'
               AND source.source_state='active'
               AND i.invoice_date BETWEEN ?2 AND ?3
             ORDER BY i.invoice_date DESC, i.created_at DESC, i.id DESC",
        )
        .map_err(sqlite::error)?;
    let invoice_ids = stmt
        .query_map(params![business_id, from, through], |r| r.get(0))
        .map_err(sqlite::error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sqlite::error)?;
    Ok(invoice_ids)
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
