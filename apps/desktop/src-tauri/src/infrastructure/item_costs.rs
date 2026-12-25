//! Item cost persistence and checks (#242, migration 0017). Application callers own every
//! transaction and the cost math.
use super::sqlite;
use crate::domain::money;
use rusqlite::{params, Connection, OptionalExtension, Transaction};

/// Audit entity of a cost request; its id is the request key.
pub(crate) const REQUEST: &str = "item_cost_request";

pub(crate) struct ItemPurchase {
    pub(crate) id: String,
    pub(crate) discount_paise: i64,
    pub(crate) charges_paise: i64,
    /// When the bill was first saved: a later edit of its notes is not a newer cost.
    pub(crate) saved_at: String,
}

/// Active purchase bills with this item, newest first (the order of the last buy rate).
pub(crate) fn item_purchases(
    c: &Connection,
    business_id: &str,
    item_id: &str,
) -> Result<Vec<ItemPurchase>, String> {
    let mut s = c
        .prepare_cached("SELECT id,discount_paise,other_charges_paise,created_at FROM purchase_bills WHERE id IN (SELECT purchase_id FROM purchase_lines WHERE item_id=?2) AND business_id=?1 AND status='ACTIVE' ORDER BY bill_date DESC,created_at DESC,id DESC")
        .map_err(sqlite::error)?;
    let rows = s
        .query_map([business_id, item_id], |r| {
            Ok(ItemPurchase {
                id: r.get(0)?,
                discount_paise: r.get(1)?,
                charges_paise: r.get(2)?,
                saved_at: r.get(3)?,
            })
        })
        .map_err(sqlite::error)?
        .collect::<Result<_, _>>()
        .map_err(sqlite::error)?;
    Ok(rows)
}

pub(crate) struct PurchaseCost {
    pub(crate) item_id: String,
    pub(crate) amount_paise: i64,
    pub(crate) qty_milli: i64,
    /// None on a bill saved before schema 17.
    pub(crate) cost_paise: Option<i64>,
}

pub(crate) fn purchase_costs(
    c: &Connection,
    purchase_id: &str,
) -> Result<Vec<PurchaseCost>, String> {
    let mut s = c
        .prepare_cached("SELECT item_id,amount_paise,final_qty_milli,cost_paise FROM purchase_lines WHERE purchase_id=?1 ORDER BY position")
        .map_err(sqlite::error)?;
    let rows = s
        .query_map([purchase_id], |r| {
            Ok(PurchaseCost {
                item_id: r.get(0)?,
                amount_paise: r.get(1)?,
                qty_milli: r.get(2)?,
                cost_paise: r.get(3)?,
            })
        })
        .map_err(sqlite::error)?
        .collect::<Result<_, _>>()
        .map_err(sqlite::error)?;
    Ok(rows)
}

/// The item must be of this business; an inactive one may still have old bills.
pub(crate) fn check_item(c: &Connection, business_id: &str, item_id: &str) -> Result<(), String> {
    let found: bool = c
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM items WHERE id=?1 AND business_id=?2)",
            [item_id, business_id],
            |r| r.get(0),
        )
        .map_err(sqlite::error)?;
    found
        .then_some(())
        .ok_or_else(|| "Item was not found".into())
}

/// (cost per unit, saved at) typed by the owner.
pub(crate) fn typed_cost(
    c: &Connection,
    business_id: &str,
    item_id: &str,
) -> Result<Option<(i64, String)>, String> {
    c.prepare_cached("SELECT typed_cost_paise,typed_cost_at FROM items WHERE id=?1 AND business_id=?2 AND typed_cost_paise IS NOT NULL")
        .and_then(|mut s| {
            s.query_row([item_id, business_id], |r| Ok((r.get(0)?, r.get(1)?)))
                .optional()
        })
        .map_err(sqlite::error)
}

pub(crate) fn save_typed_cost(
    tx: &Transaction<'_>,
    business_id: &str,
    item_id: &str,
    cost_paise: i64,
    now: &str,
) -> Result<(), String> {
    tx.execute(
        "UPDATE items SET typed_cost_paise=?3,typed_cost_at=?4 WHERE id=?1 AND business_id=?2",
        params![item_id, business_id, cost_paise, now],
    )
    .map_err(sqlite::error)?;
    Ok(())
}

pub(crate) struct NewCost<'a> {
    pub(crate) business_id: &'a str,
    pub(crate) invoice_id: &'a str,
    pub(crate) revision: i64,
    pub(crate) position: i64,
    pub(crate) version: i64,
    pub(crate) item_id: &'a str,
    pub(crate) qty_milli: i64,
    pub(crate) cost_paise: i64,
    pub(crate) source: &'a str,
}

pub(crate) fn insert(tx: &Transaction<'_>, n: NewCost<'_>) -> Result<(), String> {
    tx.prepare_cached("INSERT INTO sale_line_costs(business_id,invoice_id,invoice_revision,position,version,item_id,qty_milli,cost_paise,source,created_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)")
        .and_then(|mut s| {
            s.execute(params![
                n.business_id,
                n.invoice_id,
                n.revision,
                n.position,
                n.version,
                n.item_id,
                n.qty_milli,
                n.cost_paise,
                n.source,
                sqlite::timestamp()
            ])
        })
        .map_err(sqlite::error)?;
    Ok(())
}

/// A sale line that a fill may change.
pub(crate) struct OpenLine {
    pub(crate) invoice_id: String,
    pub(crate) revision: i64,
    pub(crate) position: i64,
    pub(crate) qty_milli: i64,
    /// Newest typed or filled cost and its version; version 0 means Cost missing.
    pub(crate) version: i64,
    pub(crate) cost_paise: Option<i64>,
}

/// Lines of this item on issued bills made in this app, from a bill date, at their current
/// revision, without a known stock cost and without a last buy cost.
pub(crate) fn open_lines(
    c: &Connection,
    business_id: &str,
    item_id: &str,
    from_date: &str,
) -> Result<Vec<OpenLine>, String> {
    let mut s = c
        .prepare("SELECT l.invoice_id,i.revision,l.position,l.final_qty_decimal,COALESCE(k.version,0),k.cost_paise FROM invoice_lines l JOIN invoices i ON i.id=l.invoice_id
           LEFT JOIN sale_line_costs k ON k.invoice_id=i.id AND k.invoice_revision=i.revision AND k.position=l.position
             AND NOT EXISTS(SELECT 1 FROM sale_line_costs n WHERE n.invoice_id=k.invoice_id AND n.invoice_revision=k.invoice_revision AND n.position=k.position AND n.version>k.version)
           WHERE l.item_id=?2 AND i.business_id=?1 AND i.status='ISSUED' AND i.invoice_date>=?3 AND k.source IS NOT 'LAST_BUY'
             AND NOT EXISTS(SELECT 1 FROM imported_invoice_snapshots s WHERE s.invoice_id=i.id)
             AND NOT EXISTS(SELECT 1 FROM stock_movements m WHERE m.business_id=i.business_id AND m.source_type='INVOICE' AND m.source_id=i.id AND m.kind='SALE' AND m.source_position=l.position AND m.cost_status!='MISSING'
               AND NOT EXISTS(SELECT 1 FROM stock_movements r WHERE r.reverses_id=m.id))
           ORDER BY i.invoice_date,i.created_at,i.id,l.position")
        .map_err(sqlite::error)?;
    let rows = s
        .query_map([business_id, item_id, from_date], |r| {
            Ok((
                r.get::<_, String>(3)?,
                OpenLine {
                    invoice_id: r.get(0)?,
                    revision: r.get(1)?,
                    position: r.get(2)?,
                    qty_milli: 0,
                    version: r.get(4)?,
                    cost_paise: r.get(5)?,
                },
            ))
        })
        .map_err(sqlite::error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sqlite::error)?;
    rows.into_iter()
        .map(|(qty, line)| {
            Ok(OpenLine {
                qty_milli: money::decimal(&qty, 3, "Final Qty")?,
                ..line
            })
        })
        .collect()
}

/// (request hash, saved answer) of a cost request with this key.
pub(crate) fn request(
    c: &Connection,
    business_id: &str,
    key: &str,
) -> Result<Option<(String, String)>, String> {
    c.query_row(
        "SELECT json_extract(after_json,'$.requestHash'),json_extract(after_json,'$.result') FROM audit_events WHERE entity_type=?1 AND entity_id=?2 AND business_id=?3",
        [REQUEST, key, business_id],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )
    .optional()
    .map_err(sqlite::error)
}

/// Purchase bills whose line costs do not add up, and sale line costs without their bill
/// line. The current revision is compared with `invoice_lines`, an older one with its saved
/// snapshot. Never repairs anything.
pub(crate) fn mismatches(c: &Connection) -> Result<i64, String> {
    c.query_row(
        "SELECT
          (SELECT count(*) FROM (SELECT count(*) AS n,count(l.cost_paise) AS known,sum(l.cost_paise) AS exact,b.subtotal_paise-b.discount_paise+b.other_charges_paise AS want
             FROM purchase_lines l JOIN purchase_bills b ON b.id=l.purchase_id GROUP BY b.id) WHERE known!=0 AND (known!=n OR exact!=want))
        + (SELECT count(*) FROM sale_line_costs c JOIN invoices i ON i.id=c.invoice_id WHERE i.business_id!=c.business_id OR CASE
             WHEN i.revision=c.invoice_revision THEN NOT EXISTS(SELECT 1 FROM invoice_lines l WHERE l.invoice_id=c.invoice_id AND l.position=c.position AND l.item_id=c.item_id)
             ELSE NOT EXISTS(SELECT 1 FROM invoice_revisions r WHERE r.invoice_id=c.invoice_id AND r.revision=c.invoice_revision AND json_extract(r.snapshot_json,'$.lines['||c.position||'].itemId')=c.item_id) END)",
        [],
        |r| r.get(0),
    )
    .map_err(sqlite::error)
}

/// Backup verify and restore: a copy with broken item costs is refused.
pub(crate) fn verify(c: &Connection) -> Result<(), String> {
    if mismatches(c)? != 0 {
        return Err("Item cost check failed: saved costs do not match their bills. Stop and use the recovery guide.".into());
    }
    Ok(())
}
