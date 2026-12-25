//! Read-only SQL for the stock and purchase reports (#102). Application callers own the
//! money math (checked i64 sums) and every classification; this module only reads rows.
use super::sqlite;
use rusqlite::{params, Connection};

pub(super) fn rows<T>(
    c: &Connection,
    sql: &str,
    args: impl rusqlite::Params,
    map: impl FnMut(&rusqlite::Row<'_>) -> rusqlite::Result<T>,
) -> Result<Vec<T>, String> {
    let mut s = c.prepare(sql).map_err(sqlite::error)?;
    let out = s
        .query_map(args, map)
        .map_err(sqlite::error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sqlite::error)?;
    Ok(out)
}

/// One Item with its cached stock (null when it has no ledger row).
pub(crate) struct ItemCache {
    pub(crate) id: String,
    pub(crate) name: String,
    pub(crate) unit: String,
    pub(crate) qty_precision: u8,
    pub(crate) active: bool,
    pub(crate) min_stock_milli: Option<i64>,
    pub(crate) qty_milli: Option<i64>,
    pub(crate) value_paise: Option<i64>,
    pub(crate) unit_cost_millipaise: Option<i64>,
    pub(crate) cost_missing: bool,
    pub(crate) last_seq: Option<i64>,
}

pub(crate) fn items_with_cache(
    c: &Connection,
    business_id: &str,
) -> Result<Vec<ItemCache>, String> {
    rows(
        c,
        "SELECT i.id,i.name,i.unit,i.qty_precision,i.is_active,i.min_stock_milli,s.qty_milli,s.value_paise,s.unit_cost_millipaise,COALESCE(s.cost_missing,0),s.last_seq FROM items i LEFT JOIN item_stock s ON s.item_id=i.id AND s.business_id=i.business_id WHERE i.business_id=?1 ORDER BY i.name COLLATE NOCASE, i.id",
        [business_id],
        |r| {
            Ok(ItemCache {
                id: r.get(0)?,
                name: r.get(1)?,
                unit: r.get(2)?,
                qty_precision: r.get(3)?,
                active: r.get::<_, i64>(4)? == 1,
                min_stock_milli: r.get(5)?,
                qty_milli: r.get(6)?,
                value_paise: r.get(7)?,
                unit_cost_millipaise: r.get(8)?,
                cost_missing: r.get::<_, i64>(9)? == 1,
                last_seq: r.get(10)?,
            })
        },
    )
}

/// A ledger row reduced to what "stock as on date" needs.
pub(crate) struct DatedMovement {
    pub(crate) item_id: String,
    pub(crate) seq: i64,
    pub(crate) qty_milli: i64,
    pub(crate) value_paise: i64,
    pub(crate) balance_qty_milli: i64,
    pub(crate) balance_value_paise: i64,
    pub(crate) balance_unit_cost_millipaise: Option<i64>,
    pub(crate) balance_cost_missing: bool,
}

/// Every ledger row dated on or before `as_of`, in posting order.
pub(crate) fn movements_until(
    c: &Connection,
    business_id: &str,
    as_of: &str,
) -> Result<Vec<DatedMovement>, String> {
    rows(
        c,
        "SELECT item_id,seq,qty_milli,value_paise,balance_qty_milli,balance_value_paise,balance_unit_cost_millipaise,balance_cost_missing FROM stock_movements WHERE business_id=?1 AND business_date<=?2 ORDER BY seq",
        params![business_id, as_of],
        |r| {
            Ok(DatedMovement {
                item_id: r.get(0)?,
                seq: r.get(1)?,
                qty_milli: r.get(2)?,
                value_paise: r.get(3)?,
                balance_qty_milli: r.get(4)?,
                balance_value_paise: r.get(5)?,
                balance_unit_cost_millipaise: r.get(6)?,
                balance_cost_missing: r.get::<_, i64>(7)? == 1,
            })
        },
    )
}

/// (name, unit) of one Item of this business, active or not.
pub(crate) fn item(
    c: &Connection,
    business_id: &str,
    item_id: &str,
) -> Result<Option<(String, String)>, String> {
    Ok(rows(
        c,
        "SELECT name,unit FROM items WHERE business_id=?1 AND id=?2",
        params![business_id, item_id],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?
    .into_iter()
    .next())
}

/// One ledger row of an Item with the number of its source document.
pub(crate) struct LedgerMovement {
    pub(crate) id: String,
    pub(crate) seq: i64,
    pub(crate) business_date: String,
    pub(crate) kind: String,
    pub(crate) source_type: String,
    pub(crate) source_id: String,
    pub(crate) source_reference: String,
    pub(crate) qty_milli: i64,
    pub(crate) value_paise: i64,
    pub(crate) cost_status: String,
    pub(crate) reason: String,
}

/// Every ledger row of one Item, by business date and then posting order.
pub(crate) fn item_movements(
    c: &Connection,
    business_id: &str,
    item_id: &str,
) -> Result<Vec<LedgerMovement>, String> {
    rows(
        c,
        "SELECT m.id,m.seq,m.business_date,m.kind,m.source_type,m.source_id,CASE m.source_type WHEN 'INVOICE' THEN COALESCE(inv.invoice_number,'') WHEN 'STOCK_CORRECTION' THEN COALESCE(sc.number,sc.kind,'') WHEN 'PURCHASE' THEN COALESCE(pb.purchase_number,'') ELSE '' END,m.qty_milli,m.value_paise,m.cost_status,m.reason FROM stock_movements m LEFT JOIN invoices inv ON m.source_type='INVOICE' AND inv.id=m.source_id LEFT JOIN stock_corrections sc ON m.source_type='STOCK_CORRECTION' AND sc.id=m.source_id LEFT JOIN purchase_bills pb ON m.source_type='PURCHASE' AND pb.id=m.source_id WHERE m.business_id=?1 AND m.item_id=?2 ORDER BY m.business_date, m.seq",
        params![business_id, item_id],
        |r| {
            Ok(LedgerMovement {
                id: r.get(0)?,
                seq: r.get(1)?,
                business_date: r.get(2)?,
                kind: r.get(3)?,
                source_type: r.get(4)?,
                source_id: r.get(5)?,
                source_reference: r.get(6)?,
                qty_milli: r.get(7)?,
                value_paise: r.get(8)?,
                cost_status: r.get(9)?,
                reason: r.get(10)?,
            })
        },
    )
}

/// Active purchase bill with its money columns and active Payment-Out allocations.
pub(crate) struct ReportBill {
    pub(crate) id: String,
    pub(crate) purchase_number: String,
    pub(crate) bill_date: String,
    pub(crate) due_date: Option<String>,
    pub(crate) supplier_id: String,
    pub(crate) supplier_name: String,
    pub(crate) supplier_bill_no: Option<String>,
    pub(crate) line_count: i64,
    pub(crate) subtotal_paise: i64,
    pub(crate) discount_paise: i64,
    pub(crate) other_charges_paise: i64,
    pub(crate) round_off_paise: i64,
    pub(crate) total_paise: i64,
    pub(crate) paid_paise: i64,
}

/// Active bills by bill date (oldest first); cancelled bills (and so the Recycle Bin) never.
pub(crate) fn active_bills(
    c: &Connection,
    business_id: &str,
    supplier_id: Option<&str>,
    from: Option<&str>,
    to: Option<&str>,
) -> Result<Vec<ReportBill>, String> {
    rows(
        c,
        "SELECT b.id,b.purchase_number,b.bill_date,b.due_date,b.supplier_id,b.supplier_name_snapshot,b.supplier_bill_no,(SELECT count(*) FROM purchase_lines l WHERE l.purchase_id=b.id),b.subtotal_paise,b.discount_paise,b.other_charges_paise,b.round_off_paise,b.total_paise,COALESCE((SELECT sum(a.amount_paise) FROM supplier_payment_allocations a JOIN supplier_payments p ON p.id=a.payment_id WHERE a.purchase_id=b.id AND p.status='ACTIVE'),0) FROM purchase_bills b WHERE b.business_id=?1 AND b.status='ACTIVE' AND (?2 IS NULL OR b.supplier_id=?2) AND (?3 IS NULL OR b.bill_date>=?3) AND (?4 IS NULL OR b.bill_date<=?4) ORDER BY b.bill_date,b.created_at,b.id",
        params![business_id, supplier_id, from, to],
        |r| {
            Ok(ReportBill {
                id: r.get(0)?,
                purchase_number: r.get(1)?,
                bill_date: r.get(2)?,
                due_date: r.get(3)?,
                supplier_id: r.get(4)?,
                supplier_name: r.get(5)?,
                supplier_bill_no: r.get(6)?,
                line_count: r.get(7)?,
                subtotal_paise: r.get(8)?,
                discount_paise: r.get(9)?,
                other_charges_paise: r.get(10)?,
                round_off_paise: r.get(11)?,
                total_paise: r.get(12)?,
                paid_paise: r.get(13)?,
            })
        },
    )
}

/// Active Payment-Out ids by payment date (oldest first); reversed payments never.
pub(crate) fn active_payment_ids(
    c: &Connection,
    business_id: &str,
    supplier_id: Option<&str>,
    from: Option<&str>,
    to: Option<&str>,
    method: Option<&str>,
) -> Result<Vec<String>, String> {
    rows(
        c,
        "SELECT id FROM supplier_payments WHERE business_id=?1 AND status='ACTIVE' AND (?2 IS NULL OR supplier_id=?2) AND (?3 IS NULL OR payment_date>=?3) AND (?4 IS NULL OR payment_date<=?4) AND (?5 IS NULL OR method=?5) ORDER BY payment_date,created_at,id",
        params![business_id, supplier_id, from, to, method],
        |r| r.get(0),
    )
}

/// (id, name, phone) of every party with an active purchase bill or an opening To pay,
/// active or not.
pub(crate) fn payable_parties(
    c: &Connection,
    business_id: &str,
) -> Result<Vec<(String, String, String)>, String> {
    rows(
        c,
        "SELECT p.id,p.name,p.phone FROM parties p WHERE p.business_id=?1 AND (EXISTS(SELECT 1 FROM purchase_bills b WHERE b.supplier_id=p.id AND b.business_id=?1 AND b.status='ACTIVE') OR EXISTS(SELECT 1 FROM opening_payables o WHERE o.supplier_id=p.id AND o.business_id=?1)) ORDER BY p.name COLLATE NOCASE, p.id",
        [business_id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )
}
