//! Stock ledger persistence (#92). Application callers own every transaction and
//! all stock math (`domain::stock`); this module only reads and appends rows.
use super::sqlite;
use crate::contracts::*;
use crate::domain::{
    money, numbering,
    stock::{Balance, CostStatus},
};
use rusqlite::{params, Connection, OptionalExtension, Transaction};

pub(crate) struct Settings {
    pub(crate) start_date: String,
    pub(crate) started_at: String,
}

pub(crate) fn settings(c: &Connection, business_id: &str) -> Result<Option<Settings>, String> {
    c.query_row(
        "SELECT start_date, started_at FROM stock_settings WHERE business_id=?1",
        [business_id],
        |r| {
            Ok(Settings {
                start_date: r.get(0)?,
                started_at: r.get(1)?,
            })
        },
    )
    .optional()
    .map_err(sqlite::error)
}

pub(crate) fn insert_settings(
    tx: &Transaction<'_>,
    business_id: &str,
    start_date: &str,
    now: &str,
) -> Result<(), String> {
    tx.execute(
        "INSERT INTO stock_settings(business_id,start_date,started_at,created_at) VALUES(?1,?2,?3,?3)",
        params![business_id, start_date, now],
    )
    .map_err(sqlite::error)?;
    Ok(())
}

/// The item's current balance from the cache; an item without movements is empty.
pub(crate) fn balance(c: &Connection, business_id: &str, item_id: &str) -> Result<Balance, String> {
    Ok(c.query_row(
        "SELECT qty_milli,value_paise,unit_cost_millipaise,cost_missing FROM item_stock WHERE business_id=?1 AND item_id=?2",
        params![business_id, item_id],
        |r| {
            Ok(Balance {
                qty_milli: r.get(0)?,
                value_paise: r.get(1)?,
                unit_cost_millipaise: r.get(2)?,
                cost_missing: r.get::<_, i64>(3)? == 1,
            })
        },
    )
    .optional()
    .map_err(sqlite::error)?
    .unwrap_or(Balance::EMPTY))
}

pub(crate) fn status_text(status: CostStatus) -> &'static str {
    match status {
        CostStatus::Exact => "EXACT",
        CostStatus::Estimated => "ESTIMATED",
        CostStatus::Missing => "MISSING",
    }
}

pub(crate) struct NewMovement<'a> {
    pub(crate) business_id: &'a str,
    pub(crate) item_id: &'a str,
    pub(crate) business_date: &'a str,
    pub(crate) kind: &'a str,
    pub(crate) source_type: &'a str,
    pub(crate) source_id: &'a str,
    pub(crate) source_revision: i64,
    pub(crate) source_position: i64,
    pub(crate) qty_milli: i64,
    pub(crate) value_paise: i64,
    pub(crate) cost_status: &'a str,
    pub(crate) after: Balance,
    pub(crate) reverses_id: Option<&'a str>,
    pub(crate) reason: &'a str,
}

/// Append one ledger row at the next posting order and move the item cache to its balance.
pub(crate) fn post(tx: &Transaction<'_>, m: NewMovement<'_>) -> Result<String, String> {
    let seq: i64 = tx
        .query_row(
            "SELECT COALESCE(max(seq),0)+1 FROM stock_movements WHERE business_id=?1",
            [m.business_id],
            |r| r.get(0),
        )
        .map_err(sqlite::error)?;
    let id = sqlite::id();
    let now = sqlite::timestamp();
    tx.execute(
        "INSERT INTO stock_movements(id,business_id,item_id,seq,business_date,kind,source_type,source_id,source_revision,source_position,qty_milli,value_paise,cost_status,balance_qty_milli,balance_value_paise,balance_unit_cost_millipaise,balance_cost_missing,reverses_id,reason,created_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20)",
        params![
            id,
            m.business_id,
            m.item_id,
            seq,
            m.business_date,
            m.kind,
            m.source_type,
            m.source_id,
            m.source_revision,
            m.source_position,
            m.qty_milli,
            m.value_paise,
            m.cost_status,
            m.after.qty_milli,
            m.after.value_paise,
            m.after.unit_cost_millipaise,
            i64::from(m.after.cost_missing),
            m.reverses_id,
            m.reason,
            now
        ],
    )
    .map_err(sqlite::error)?;
    let values = params![
        m.item_id,
        m.business_id,
        m.after.qty_milli,
        m.after.value_paise,
        m.after.unit_cost_millipaise,
        i64::from(m.after.cost_missing),
        seq,
        now
    ];
    let updated = tx
        .execute(
            "UPDATE item_stock SET qty_milli=?3,value_paise=?4,unit_cost_millipaise=?5,cost_missing=?6,last_seq=?7,updated_at=?8 WHERE item_id=?1 AND business_id=?2",
            values,
        )
        .map_err(sqlite::error)?;
    if updated == 0 {
        tx.execute(
            "INSERT INTO item_stock(item_id,business_id,qty_milli,value_paise,unit_cost_millipaise,cost_missing,last_seq,updated_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8)",
            values,
        )
        .map_err(sqlite::error)?;
    }
    Ok(id)
}

/// An active (not yet reversed) SALE or PURCHASE ledger row.
pub(crate) struct ActiveSale {
    pub(crate) id: String,
    pub(crate) item_id: String,
    pub(crate) business_date: String,
    pub(crate) source_position: i64,
    pub(crate) qty_milli: i64,
    pub(crate) value_paise: i64,
    pub(crate) cost_status: String,
}

/// SALE rows of one invoice that have not been reversed yet, in posting order.
pub(crate) fn active_sales(
    c: &Connection,
    business_id: &str,
    invoice_id: &str,
) -> Result<Vec<ActiveSale>, String> {
    active_rows(c, business_id, "INVOICE", invoice_id, "SALE")
}

/// PURCHASE rows of one purchase bill that have not been reversed yet, in posting order.
pub(crate) fn active_purchases(
    c: &Connection,
    business_id: &str,
    purchase_id: &str,
) -> Result<Vec<ActiveSale>, String> {
    active_rows(c, business_id, "PURCHASE", purchase_id, "PURCHASE")
}

fn active_rows(
    c: &Connection,
    business_id: &str,
    source_type: &str,
    source_id: &str,
    kind: &str,
) -> Result<Vec<ActiveSale>, String> {
    let mut s = c
        .prepare("SELECT m.id,m.item_id,m.business_date,m.source_position,m.qty_milli,m.value_paise,m.cost_status FROM stock_movements m WHERE m.business_id=?1 AND m.source_type=?2 AND m.source_id=?3 AND m.kind=?4 AND NOT EXISTS(SELECT 1 FROM stock_movements r WHERE r.reverses_id=m.id) ORDER BY m.seq")
        .map_err(sqlite::error)?;
    let rows = s
        .query_map(params![business_id, source_type, source_id, kind], |r| {
            Ok(ActiveSale {
                id: r.get(0)?,
                item_id: r.get(1)?,
                business_date: r.get(2)?,
                source_position: r.get(3)?,
                qty_milli: r.get(4)?,
                value_paise: r.get(5)?,
                cost_status: r.get(6)?,
            })
        })
        .map_err(sqlite::error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sqlite::error)?;
    Ok(rows)
}

pub(crate) fn has_source_movements(
    c: &Connection,
    business_id: &str,
    source_type: &str,
    source_id: &str,
) -> Result<bool, String> {
    c.query_row(
        "SELECT EXISTS(SELECT 1 FROM stock_movements WHERE business_id=?1 AND source_type=?2 AND source_id=?3)",
        params![business_id, source_type, source_id],
        |r| r.get(0),
    )
    .map_err(sqlite::error)
}

/// (has any movement, has an OPENING row) for one item.
pub(crate) fn item_history(
    c: &Connection,
    business_id: &str,
    item_id: &str,
) -> Result<(bool, bool), String> {
    c.query_row(
        "SELECT EXISTS(SELECT 1 FROM stock_movements WHERE business_id=?1 AND item_id=?2), EXISTS(SELECT 1 FROM stock_movements WHERE business_id=?1 AND item_id=?2 AND kind='OPENING')",
        params![business_id, item_id],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )
    .map_err(sqlite::error)
}

pub(crate) struct NewCorrection<'a> {
    pub(crate) id: &'a str,
    pub(crate) business_id: &'a str,
    pub(crate) kind: &'a str,
    pub(crate) number: Option<&'a str>,
    pub(crate) business_date: &'a str,
    pub(crate) reason: &'a str,
}

pub(crate) fn insert_correction(tx: &Transaction<'_>, c: NewCorrection<'_>) -> Result<(), String> {
    tx.execute(
        "INSERT INTO stock_corrections(id,business_id,kind,number,business_date,reason,created_at) VALUES(?1,?2,?3,?4,?5,?6,?7)",
        params![c.id, c.business_id, c.kind, c.number, c.business_date, c.reason, sqlite::timestamp()],
    )
    .map_err(sqlite::error)?;
    Ok(())
}

/// Next Stock Count serial for one prefix (`SC/<FY>/`). Corrections are never deleted,
/// so numeric max + 1 never reuses a number; the caller's IMMEDIATE transaction makes
/// it gap-free (a failed save rolls the number back). Never uses SQLite CAST/MAX on text.
pub(crate) fn next_count_serial(
    c: &Connection,
    business_id: &str,
    prefix: &str,
) -> Result<i64, String> {
    let mut s = c
        .prepare("SELECT number FROM stock_corrections WHERE business_id=?1 AND kind='COUNT' AND number IS NOT NULL AND substr(number,1,?3)=?2")
        .map_err(sqlite::error)?;
    let mut rows = s
        .query(params![business_id, prefix, prefix.len() as i64])
        .map_err(sqlite::error)?;
    let mut last = 0_i64;
    while let Some(row) = rows.next().map_err(sqlite::error)? {
        let number: String = row.get(0).map_err(sqlite::error)?;
        if let Some(serial) = numbering::stock_count_serial(&number, prefix)? {
            last = last.max(serial);
        }
    }
    last.checked_add(1)
        .ok_or_else(|| "Stock Count number limit reached".into())
}

pub(crate) fn insert_correction_line(
    tx: &Transaction<'_>,
    correction_id: &str,
    position: i64,
    item_id: &str,
    entered_qty_milli: Option<i64>,
    cost_rate_millipaise: Option<i64>,
) -> Result<(), String> {
    tx.execute(
        "INSERT INTO stock_correction_lines(correction_id,position,item_id,entered_qty_milli,cost_rate_millipaise) VALUES(?1,?2,?3,?4,?5)",
        params![correction_id, position, item_id, entered_qty_milli, cost_rate_millipaise],
    )
    .map_err(sqlite::error)?;
    Ok(())
}

pub(crate) fn replay(c: &Connection, key: &str) -> Result<Option<(String, String)>, String> {
    c.query_row(
        "SELECT request_hash,snapshot_json FROM stock_operations WHERE idempotency_key=?1",
        [key],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )
    .optional()
    .map_err(sqlite::error)
}

pub(crate) fn record_operation(
    tx: &Transaction<'_>,
    key: &str,
    hash: &str,
    correction_id: &str,
    snapshot: &str,
) -> Result<(), String> {
    tx.execute(
        "INSERT INTO stock_operations(idempotency_key,request_hash,correction_id,snapshot_json,created_at) VALUES(?1,?2,?3,?4,?5)",
        params![key, hash, correction_id, snapshot, sqlite::timestamp()],
    )
    .map_err(sqlite::error)?;
    Ok(())
}

/// Signed quantity text in item units from thousandths ("-4", "2.5").
pub(crate) fn qty_text(qty_milli: i64) -> Result<String, String> {
    let magnitude = qty_milli
        .checked_abs()
        .ok_or("Stored stock quantity exceeds the supported limit")?;
    let text = money::display_decimal(magnitude, 3);
    Ok(if qty_milli < 0 {
        format!("-{text}")
    } else {
        text
    })
}

fn optional_text(value: Option<i64>) -> Option<String> {
    value.map(|v| v.to_string())
}

type CorrectionLineRow = (
    i64,
    String,
    String,
    String,
    Option<i64>,
    Option<i64>,
    Option<i64>,
    Option<i64>,
    Option<String>,
    Option<i64>,
    Option<i64>,
    Option<i64>,
);

/// One correction with every line. Lines that posted nothing (a counted qty equal to
/// stock) show qty change 0, value 0 and cost status NONE.
pub(crate) fn correction(c: &Connection, id: &str) -> Result<StockCorrection, String> {
    let (kind, number, business_date, reason, created_at): (
        String,
        Option<String>,
        String,
        String,
        String,
    ) = c
        .query_row(
            "SELECT kind,number,business_date,reason,created_at FROM stock_corrections WHERE id=?1",
            [id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
        )
        .map_err(sqlite::error)?;
    let mut s = c
        .prepare("SELECT l.position,l.item_id,i.name,i.unit,l.entered_qty_milli,l.cost_rate_millipaise,m.qty_milli,m.value_paise,m.cost_status,m.balance_qty_milli,m.balance_unit_cost_millipaise,(SELECT p.balance_unit_cost_millipaise FROM stock_movements p WHERE p.business_id=m.business_id AND p.item_id=m.item_id AND p.seq<m.seq ORDER BY p.seq DESC LIMIT 1) FROM stock_correction_lines l JOIN stock_corrections h ON h.id=l.correction_id JOIN items i ON i.id=l.item_id LEFT JOIN stock_movements m ON m.business_id=h.business_id AND m.source_type='STOCK_CORRECTION' AND m.source_id=l.correction_id AND m.source_position=l.position WHERE l.correction_id=?1 ORDER BY l.position")
        .map_err(sqlite::error)?;
    let rows: Vec<CorrectionLineRow> = s
        .query_map([id], |r| {
            Ok((
                r.get(0)?,
                r.get(1)?,
                r.get(2)?,
                r.get(3)?,
                r.get(4)?,
                r.get(5)?,
                r.get(6)?,
                r.get(7)?,
                r.get(8)?,
                r.get(9)?,
                r.get(10)?,
                r.get(11)?,
            ))
        })
        .map_err(sqlite::error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sqlite::error)?;
    let mut total = 0_i64;
    let lines = rows
        .into_iter()
        .map(
            |(
                position,
                item_id,
                item_name,
                unit,
                entered,
                rate,
                moved,
                value,
                status,
                balance,
                after_cost,
                before_cost,
            )| {
                let value = value.unwrap_or(0);
                total = total
                    .checked_add(value)
                    .ok_or("Stored stock value exceeds the supported limit")?;
                let (change, after) = match (moved, balance) {
                    (Some(moved), Some(balance)) => (moved, balance),
                    // Nothing posted: the counted qty was the stock.
                    _ => (0, entered.unwrap_or(0)),
                };
                let before = after
                    .checked_sub(change)
                    .ok_or("Stored stock quantity exceeds the supported limit")?;
                let posted = status.is_some();
                Ok(StockCorrectionLine {
                    position,
                    item_id,
                    item_name,
                    unit,
                    qty: qty_text(entered.unwrap_or(after))?,
                    cost_rate_paise: rate.map(|r| money::display_decimal(r, 3)),
                    value_paise: value.to_string(),
                    cost_status: status.unwrap_or_else(|| "NONE".into()),
                    qty_change: qty_text(change)?,
                    before_qty: qty_text(before)?,
                    after_qty: qty_text(after)?,
                    before_unit_cost_millipaise: if posted {
                        optional_text(before_cost)
                    } else {
                        None
                    },
                    after_unit_cost_millipaise: if posted {
                        optional_text(after_cost)
                    } else {
                        None
                    },
                })
            },
        )
        .collect::<Result<Vec<_>, String>>()?;
    Ok(StockCorrection {
        id: id.into(),
        kind,
        number,
        business_date,
        reason,
        created_at,
        value_change_paise: total.to_string(),
        lines,
    })
}

/// Corrections newest first (business date, then save order), each with its lines.
pub(crate) fn corrections(
    c: &Connection,
    business_id: &str,
    filter: &StockCorrectionFilter,
) -> Result<StockCorrectionPage, String> {
    const WHERE: &str = "business_id=?1 AND (?2 IS NULL OR kind=?2) AND (?3 IS NULL OR business_date>=?3) AND (?4 IS NULL OR business_date<=?4)";
    let args = params![business_id, filter.kind, filter.from_date, filter.to_date];
    let total_rows: i64 = c
        .query_row(
            &format!("SELECT count(*) FROM stock_corrections WHERE {WHERE}"),
            args,
            |r| r.get(0),
        )
        .map_err(sqlite::error)?;
    let mut s = c
        .prepare(&format!("SELECT id FROM stock_corrections WHERE {WHERE} ORDER BY business_date DESC, rowid DESC LIMIT ?5 OFFSET ?6"))
        .map_err(sqlite::error)?;
    let ids = s
        .query_map(
            params![
                business_id,
                filter.kind,
                filter.from_date,
                filter.to_date,
                filter.limit,
                filter.offset
            ],
            |r| r.get::<_, String>(0),
        )
        .map_err(sqlite::error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sqlite::error)?;
    let rows = ids
        .iter()
        .map(|id| correction(c, id))
        .collect::<Result<Vec<_>, String>>()?;
    Ok(StockCorrectionPage { rows, total_rows })
}

type StockListRow = (
    String,
    String,
    String,
    u8,
    bool,
    Option<i64>,
    Option<i64>,
    Option<i64>,
    Option<i64>,
    bool,
    Option<i64>,
    Option<i64>,
);

pub(crate) fn item_stock_list(c: &Connection, business_id: &str) -> Result<ItemStockList, String> {
    let start_date = settings(c, business_id)?.map(|s| s.start_date);
    let mut s = c
        .prepare("SELECT i.id,i.name,i.unit,i.qty_precision,i.is_active,s.qty_milli,s.value_paise,s.unit_cost_millipaise,s.cost_missing,EXISTS(SELECT 1 FROM stock_movements m WHERE m.business_id=i.business_id AND m.item_id=i.id AND m.kind='OPENING'),i.purchase_rate_paise,i.min_stock_milli FROM items i LEFT JOIN item_stock s ON s.item_id=i.id AND s.business_id=i.business_id WHERE i.business_id=?1 ORDER BY i.name COLLATE NOCASE, i.id")
        .map_err(sqlite::error)?;
    let raw: Vec<StockListRow> = s
        .query_map([business_id], |r| {
            Ok((
                r.get(0)?,
                r.get(1)?,
                r.get(2)?,
                r.get(3)?,
                r.get::<_, i64>(4)? == 1,
                r.get(5)?,
                r.get(6)?,
                r.get(7)?,
                r.get(8)?,
                r.get(9)?,
                r.get(10)?,
                r.get(11)?,
            ))
        })
        .map_err(sqlite::error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sqlite::error)?;
    let rows = raw
        .into_iter()
        .map(
            |(
                id,
                name,
                unit,
                precision,
                active,
                qty,
                value,
                unit_cost,
                missing,
                opening,
                rate,
                min,
            )| {
                Ok(ItemStockRow {
                    item_id: id,
                    item_name: name,
                    unit,
                    qty_precision: precision,
                    active,
                    qty: qty_text(qty.unwrap_or(0))?,
                    value_paise: value.unwrap_or(0).to_string(),
                    unit_cost_millipaise: optional_text(unit_cost),
                    cost_missing: missing == Some(1),
                    has_opening: opening,
                    has_movements: qty.is_some(),
                    purchase_rate_paise: optional_text(rate),
                    // `application::stock` adds it: it needs the last buy cost.
                    typed_cost_paise: None,
                    min_stock: min.map(qty_text).transpose()?,
                })
            },
        )
        .collect::<Result<Vec<_>, String>>()?;
    Ok(ItemStockList { start_date, rows })
}

type MovementRow = (
    String,
    i64,
    String,
    String,
    String,
    String,
    String,
    i64,
    i64,
    i64,
    String,
    i64,
    i64,
    Option<i64>,
    i64,
    Option<String>,
    String,
    String,
);

pub(crate) fn movements(
    c: &Connection,
    business_id: &str,
    filter: &StockMovementFilter,
) -> Result<StockMovementPage, String> {
    let total_rows: i64 = c
        .query_row(
            "SELECT count(*) FROM stock_movements WHERE business_id=?1 AND item_id=?2",
            params![business_id, filter.item_id],
            |r| r.get(0),
        )
        .map_err(sqlite::error)?;
    let mut s = c
        .prepare("SELECT m.id,m.seq,m.business_date,m.kind,m.source_type,m.source_id,CASE m.source_type WHEN 'INVOICE' THEN COALESCE(inv.invoice_number,'') WHEN 'STOCK_CORRECTION' THEN COALESCE(sc.number,sc.kind,'') WHEN 'PURCHASE' THEN COALESCE(pb.purchase_number,'') ELSE '' END,m.source_revision,m.qty_milli,m.value_paise,m.cost_status,m.balance_qty_milli,m.balance_value_paise,m.balance_unit_cost_millipaise,m.balance_cost_missing,m.reverses_id,m.reason,m.created_at FROM stock_movements m LEFT JOIN invoices inv ON m.source_type='INVOICE' AND inv.id=m.source_id LEFT JOIN stock_corrections sc ON m.source_type='STOCK_CORRECTION' AND sc.id=m.source_id LEFT JOIN purchase_bills pb ON m.source_type='PURCHASE' AND pb.id=m.source_id WHERE m.business_id=?1 AND m.item_id=?2 ORDER BY m.seq DESC LIMIT ?3 OFFSET ?4")
        .map_err(sqlite::error)?;
    let raw: Vec<MovementRow> = s
        .query_map(
            params![business_id, filter.item_id, filter.limit, filter.offset],
            |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get(3)?,
                    r.get(4)?,
                    r.get(5)?,
                    r.get(6)?,
                    r.get(7)?,
                    r.get(8)?,
                    r.get(9)?,
                    r.get(10)?,
                    r.get(11)?,
                    r.get(12)?,
                    r.get(13)?,
                    r.get(14)?,
                    r.get(15)?,
                    r.get(16)?,
                    r.get(17)?,
                ))
            },
        )
        .map_err(sqlite::error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sqlite::error)?;
    let rows = raw
        .into_iter()
        .map(|r| {
            Ok(StockMovementRow {
                id: r.0,
                seq: r.1,
                business_date: r.2,
                kind: r.3,
                source_type: r.4,
                source_id: r.5,
                source_reference: r.6,
                source_revision: r.7,
                qty: qty_text(r.8)?,
                value_paise: r.9.to_string(),
                cost_status: r.10,
                balance_qty: qty_text(r.11)?,
                balance_value_paise: r.12.to_string(),
                balance_unit_cost_millipaise: optional_text(r.13),
                balance_cost_missing: r.14 == 1,
                reverses_id: r.15,
                reason: r.16,
                created_at: r.17,
            })
        })
        .collect::<Result<Vec<_>, String>>()?;
    Ok(StockMovementPage { rows, total_rows })
}

/// Active sale rows of one invoice that left the item below zero ("Foil roll: 8 → −4").
pub(crate) fn invoice_warnings(
    c: &Connection,
    business_id: &str,
    invoice_id: &str,
) -> Result<Vec<StockWarning>, String> {
    let mut s = c
        .prepare("SELECT m.item_id,i.name,i.unit,m.balance_qty_milli-m.qty_milli,m.balance_qty_milli,m.cost_status FROM stock_movements m JOIN items i ON i.id=m.item_id WHERE m.business_id=?1 AND m.source_type='INVOICE' AND m.source_id=?2 AND m.kind='SALE' AND m.balance_qty_milli<0 AND NOT EXISTS(SELECT 1 FROM stock_movements r WHERE r.reverses_id=m.id) ORDER BY m.seq")
        .map_err(sqlite::error)?;
    let raw = s
        .query_map(params![business_id, invoice_id], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, i64>(3)?,
                r.get::<_, i64>(4)?,
                r.get::<_, String>(5)?,
            ))
        })
        .map_err(sqlite::error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sqlite::error)?;
    raw.into_iter()
        .map(|(item_id, item_name, unit, before, after, cost_status)| {
            Ok(StockWarning {
                item_id,
                item_name,
                unit,
                before_qty: qty_text(before)?,
                after_qty: qty_text(after)?,
                cost_status,
            })
        })
        .collect()
}

/// Number of broken ledger chains or item caches. Never repairs anything.
pub(crate) fn ledger_mismatches(c: &Connection) -> Result<i64, String> {
    c.query_row(
        "SELECT
          (SELECT count(*) FROM (SELECT balance_qty_milli-qty_milli AS pq, balance_value_paise-value_paise AS pv,
             lag(balance_qty_milli,1,0) OVER w AS lq, lag(balance_value_paise,1,0) OVER w AS lv
             FROM stock_movements WINDOW w AS (PARTITION BY business_id,item_id ORDER BY seq)) WHERE pq!=lq OR pv!=lv)
        + (SELECT count(*) FROM (SELECT business_id,item_id,max(seq) AS seq,sum(qty_milli) AS q,sum(value_paise) AS v FROM stock_movements GROUP BY business_id,item_id) l
             LEFT JOIN item_stock s ON s.business_id=l.business_id AND s.item_id=l.item_id
             LEFT JOIN stock_movements m ON m.business_id=l.business_id AND m.seq=l.seq
             WHERE s.item_id IS NULL OR s.last_seq!=l.seq OR s.qty_milli!=l.q OR s.value_paise!=l.v
               OR s.qty_milli!=m.balance_qty_milli OR s.value_paise!=m.balance_value_paise
               OR s.unit_cost_millipaise IS NOT m.balance_unit_cost_millipaise OR s.cost_missing!=m.balance_cost_missing)
        + (SELECT count(*) FROM item_stock s WHERE NOT EXISTS(SELECT 1 FROM stock_movements m WHERE m.business_id=s.business_id AND m.item_id=s.item_id))",
        [],
        |r| r.get(0),
    )
    .map_err(sqlite::error)
}

/// Backup verify and restore: item stock must equal the stock ledger, or the copy is refused.
pub(crate) fn verify_ledger(c: &Connection) -> Result<(), String> {
    if ledger_mismatches(c)? != 0 {
        return Err("Stock ledger check failed: item stock does not match stock movements. Stop and use the recovery guide.".into());
    }
    Ok(())
}
