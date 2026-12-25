//! Read-only SQL for profit (#103). Application callers own the sums and the rules.
use super::stock_purchase_reports::rows;
use rusqlite::{params, Connection};

pub(crate) struct Bill {
    pub(crate) id: String,
    pub(crate) number: String,
    pub(crate) date: String,
    pub(crate) party_id: String,
    /// Name on the bill, and the Party's name now (one name for a group).
    pub(crate) party_name: String,
    pub(crate) current_party_name: String,
    pub(crate) issued: bool,
    pub(crate) imported: bool,
    pub(crate) subtotal_paise: i64,
    pub(crate) discount_paise: i64,
    pub(crate) total_paise: i64,
}

/// One bill (`?2`) or all bills. Two texts: "all or this one" in one text makes SQLite read
/// every bill of the shop to find one (#104).
fn which(invoice_id: Option<&str>) -> &'static str {
    match invoice_id {
        Some(_) => "i.id=?2",
        None => "?2 IS NULL",
    }
}

/// Issued bills by bill date, oldest first; or one bill in any state.
pub(crate) fn bills(
    c: &Connection,
    business_id: &str,
    invoice_id: Option<&str>,
    from: Option<&str>,
    to: Option<&str>,
) -> Result<Vec<Bill>, String> {
    let (which, issued) = (which(invoice_id), invoice_id.is_none());
    rows(
        c,
        &format!("SELECT i.id,i.invoice_number,i.invoice_date,i.party_id,i.party_name_snapshot,p.name,i.status='ISSUED',EXISTS(SELECT 1 FROM imported_invoice_snapshots s WHERE s.invoice_id=i.id),i.subtotal_paise,i.discount_paise,i.total_paise
         FROM invoices i JOIN parties p ON p.id=i.party_id
         WHERE i.business_id=?1 AND {which} AND (?5=0 OR i.status='ISSUED') AND (?3 IS NULL OR i.invoice_date>=?3) AND (?4 IS NULL OR i.invoice_date<=?4)
         ORDER BY i.invoice_date,i.created_at,i.id"),
        params![business_id, invoice_id, from, to, issued],
        |r| {
            Ok(Bill {
                id: r.get(0)?,
                number: r.get(1)?,
                date: r.get(2)?,
                party_id: r.get(3)?,
                party_name: r.get(4)?,
                current_party_name: r.get(5)?,
                issued: r.get(6)?,
                imported: r.get(7)?,
                subtotal_paise: r.get(8)?,
                discount_paise: r.get(9)?,
                total_paise: r.get(10)?,
            })
        },
    )
}

pub(crate) struct Line {
    pub(crate) invoice_id: String,
    pub(crate) item_id: String,
    /// Name on the bill, and the Item's name now (one name for a group).
    pub(crate) item_name: String,
    pub(crate) current_item_name: String,
    pub(crate) unit: String,
    pub(crate) final_qty: String,
    pub(crate) amount_paise: i64,
    /// Value and status of its active `SALE` stock row, unless that is MISSING.
    pub(crate) stock: Option<(i64, String)>,
    /// Newest `sale_line_costs` row of the current revision: cost and source.
    pub(crate) known: Option<(i64, String)>,
}

/// Lines of the issued bills of `bills`, in bill line order, with their frozen cost (FIN-19).
pub(crate) fn lines(
    c: &Connection,
    business_id: &str,
    invoice_id: Option<&str>,
    from: Option<&str>,
    to: Option<&str>,
) -> Result<Vec<Line>, String> {
    let which = which(invoice_id);
    rows(
        c,
        &format!("SELECT l.invoice_id,l.item_id,l.item_name_snapshot,t.name,l.unit_snapshot,l.final_qty_decimal,l.line_amount_paise,m.value_paise,m.cost_status,k.cost_paise,k.source
         FROM invoices i JOIN invoice_lines l ON l.invoice_id=i.id JOIN items t ON t.id=l.item_id
         LEFT JOIN stock_movements m ON m.business_id=i.business_id AND m.source_type='INVOICE' AND m.source_id=i.id AND m.kind='SALE' AND m.source_position=l.position AND m.cost_status!='MISSING'
           AND NOT EXISTS(SELECT 1 FROM stock_movements r WHERE r.reverses_id=m.id)
         LEFT JOIN sale_line_costs k ON k.invoice_id=i.id AND k.invoice_revision=i.revision AND k.position=l.position
           AND NOT EXISTS(SELECT 1 FROM sale_line_costs n WHERE n.invoice_id=k.invoice_id AND n.invoice_revision=k.invoice_revision AND n.position=k.position AND n.version>k.version)
         WHERE i.business_id=?1 AND i.status='ISSUED' AND {which} AND (?3 IS NULL OR i.invoice_date>=?3) AND (?4 IS NULL OR i.invoice_date<=?4)
         ORDER BY l.invoice_id,l.position"),
        params![business_id, invoice_id, from, to],
        |r| {
            Ok(Line {
                invoice_id: r.get(0)?,
                item_id: r.get(1)?,
                item_name: r.get(2)?,
                current_item_name: r.get(3)?,
                unit: r.get(4)?,
                final_qty: r.get(5)?,
                amount_paise: r.get(6)?,
                stock: r.get::<_, Option<i64>>(7)?.zip(r.get(8)?),
                known: r.get::<_, Option<i64>>(9)?.zip(r.get(10)?),
            })
        },
    )
}

/// (from a purchase, value) of every stock value change that is not a sale, a purchase or an
/// opening, dated in the period.
///
/// Left out when the item's cost was unknown before it: a first cost is not a profit, and a
/// sale that already has an estimate is not counted twice. Going back from the row, the last
/// stock above 0 with a known cost must come before any Cost missing row or MISSING sale. An
/// item with no known cost in any earlier row was unknown too. A purchase posts its adjustment
/// right after its own row (`application/stock.rs`), so the two are one step: go back from the
/// purchase row.
pub(crate) fn value_changes(
    c: &Connection,
    business_id: &str,
    from: Option<&str>,
    to: Option<&str>,
) -> Result<Vec<(bool, i64)>, String> {
    rows(
        c,
        "WITH changes AS (SELECT item_id,source_type='PURCHASE' AS purchase,value_paise,seq-(source_type='PURCHASE') AS start FROM stock_movements
           WHERE business_id=?1 AND kind IN ('ADJUSTMENT','COST_ADJUSTMENT') AND (?2 IS NULL OR business_date>=?2) AND (?3 IS NULL OR business_date<=?3))
         SELECT a.purchase,a.value_paise FROM changes a WHERE COALESCE(
           (SELECT NOT (m.balance_cost_missing=1 OR (m.kind='SALE' AND m.cost_status='MISSING')) FROM stock_movements m
              WHERE m.business_id=?1 AND m.item_id=a.item_id AND m.seq<a.start
                AND (m.balance_cost_missing=1 OR (m.kind='SALE' AND m.cost_status='MISSING') OR (m.balance_qty_milli>0 AND m.balance_unit_cost_millipaise IS NOT NULL))
              ORDER BY m.seq DESC LIMIT 1),
           EXISTS(SELECT 1 FROM stock_movements m WHERE m.business_id=?1 AND m.item_id=a.item_id AND m.seq<a.start AND m.balance_unit_cost_millipaise IS NOT NULL))",
        params![business_id, from, to],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )
}

/// (other charges, discount) of every active purchase bill in the period whose lines have no
/// item cost: it was saved before schema 17, so both are still outside item cost (FIN-14).
pub(crate) fn outside_item_cost(
    c: &Connection,
    business_id: &str,
    from: Option<&str>,
    to: Option<&str>,
) -> Result<Vec<(i64, i64)>, String> {
    rows(
        c,
        "SELECT b.other_charges_paise,b.discount_paise FROM purchase_bills b WHERE b.business_id=?1 AND b.status='ACTIVE' AND (?2 IS NULL OR b.bill_date>=?2) AND (?3 IS NULL OR b.bill_date<=?3)
           AND EXISTS(SELECT 1 FROM purchase_lines l WHERE l.purchase_id=b.id AND l.cost_paise IS NULL)",
        params![business_id, from, to],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )
}
