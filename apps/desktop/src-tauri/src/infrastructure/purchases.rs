//! Purchase bill persistence (#97, migration 0014). Application callers own every
//! transaction and all money math (`domain::purchase`); this module reads and writes rows.
use super::sqlite;
use crate::contracts::*;
use rusqlite::{params, Connection, OptionalExtension, Transaction};

/// Saved bill plus storage-only fields.
pub(crate) struct Stored {
    pub(crate) bill: PurchaseBill,
    pub(crate) business_id: String,
    pub(crate) financial_year: String,
    pub(crate) created_at: String,
}

/// (purchase id, request hash) of a saved bill with this request key.
pub(crate) fn request(c: &Connection, key: &str) -> Result<Option<(String, String)>, String> {
    c.query_row(
        "SELECT id,request_hash FROM purchase_bills WHERE idempotency_key=?1",
        [key],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )
    .optional()
    .map_err(sqlite::error)
}

/// Next serial of one financial year without reserving it (preview only).
pub(crate) fn next_serial(c: &Connection, business_id: &str, year: &str) -> Result<i64, String> {
    Ok(c.query_row(
        "SELECT next_sequence FROM purchase_series WHERE business_id=?1 AND financial_year=?2",
        params![business_id, year],
        |r| r.get(0),
    )
    .optional()
    .map_err(sqlite::error)?
    .unwrap_or(1))
}

/// Reserve the next serial inside the caller's IMMEDIATE save transaction: a failed save
/// rolls the series back, so no number is consumed.
pub(crate) fn allocate(
    tx: &Transaction<'_>,
    business_id: &str,
    year: &str,
) -> Result<(String, i64), String> {
    tx.execute(
        "INSERT INTO purchase_series(id,business_id,financial_year,next_sequence) VALUES(?1,?2,?3,1) ON CONFLICT(business_id,financial_year) DO NOTHING",
        params![sqlite::id(), business_id, year],
    )
    .map_err(sqlite::error)?;
    let (id, serial): (String, i64) = tx
        .query_row(
            "SELECT id,next_sequence FROM purchase_series WHERE business_id=?1 AND financial_year=?2",
            params![business_id, year],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(sqlite::error)?;
    let next = serial
        .checked_add(1)
        .ok_or("Purchase number limit reached")?;
    tx.execute(
        "UPDATE purchase_series SET next_sequence=?1 WHERE id=?2",
        params![next, id],
    )
    .map_err(sqlite::error)?;
    Ok((id, serial))
}

/// Purchase no. of an active bill of this supplier and year with the same bill no. key.
pub(crate) fn duplicate_bill_no(
    c: &Connection,
    business_id: &str,
    supplier_id: &str,
    year: &str,
    key: &str,
    except: Option<&str>,
) -> Result<Option<String>, String> {
    c.query_row(
        "SELECT purchase_number FROM purchase_bills WHERE business_id=?1 AND supplier_id=?2 AND financial_year=?3 AND supplier_bill_key=?4 AND status='ACTIVE' AND (?5 IS NULL OR id!=?5) LIMIT 1",
        params![business_id, supplier_id, year, key, except],
        |r| r.get(0),
    )
    .optional()
    .map_err(sqlite::error)
}

pub(crate) struct NewPurchase<'a> {
    pub(crate) id: &'a str,
    pub(crate) business_id: &'a str,
    pub(crate) supplier: &'a Party,
    pub(crate) series_id: &'a str,
    pub(crate) year: &'a str,
    pub(crate) number: &'a str,
    pub(crate) bill_no_key: Option<&'a str>,
    pub(crate) input: &'a PurchaseInput,
    pub(crate) request_hash: &'a str,
    pub(crate) totals: &'a Amounts,
    pub(crate) now: &'a str,
}

/// Checked header amounts in paise.
pub(crate) struct Amounts {
    pub(crate) subtotal: i64,
    pub(crate) discount: i64,
    pub(crate) charges: i64,
    pub(crate) round_off: i64,
    pub(crate) total: i64,
}

fn bill_no(input: &PurchaseInput) -> Option<&str> {
    Some(input.supplier_bill_no.as_str()).filter(|v| !v.is_empty())
}

pub(crate) fn insert(tx: &Transaction<'_>, p: NewPurchase<'_>) -> Result<(), String> {
    tx.execute(
        "INSERT INTO purchase_bills(id,business_id,supplier_id,series_id,financial_year,purchase_number,supplier_bill_no,supplier_bill_key,idempotency_key,request_hash,bill_date,due_date,notes,status,subtotal_paise,discount_kind,discount_value,discount_paise,other_charges_label,other_charges_paise,round_off_paise,total_paise,supplier_name_snapshot,supplier_phone_snapshot,supplier_address_snapshot,revision,created_at,updated_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,'ACTIVE',?14,?15,?16,?17,?18,?19,?20,?21,?22,?23,?24,1,?25,?25)",
        params![
            p.id,
            p.business_id,
            p.supplier.id,
            p.series_id,
            p.year,
            p.number,
            bill_no(p.input),
            p.bill_no_key,
            p.input.idempotency_key,
            p.request_hash,
            p.input.bill_date,
            p.input.due_date,
            p.input.notes,
            p.totals.subtotal,
            p.input.discount.kind,
            p.input.discount.value,
            p.totals.discount,
            p.input.other_charges_label,
            p.totals.charges,
            p.totals.round_off,
            p.totals.total,
            p.supplier.name,
            p.supplier.phone,
            p.supplier.address,
            p.now
        ],
    )
    .map_err(sqlite::error)?;
    Ok(())
}

pub(crate) struct NewLine<'a> {
    pub(crate) purchase_id: &'a str,
    pub(crate) position: i64,
    pub(crate) line: &'a PurchaseLine,
    pub(crate) qty_precision: u8,
    pub(crate) packs: Option<i64>,
    pub(crate) final_qty_milli: i64,
    pub(crate) rate: i64,
    pub(crate) amount: i64,
    pub(crate) unit_rate: i64,
    pub(crate) cost: i64,
}

pub(crate) fn insert_line(tx: &Transaction<'_>, l: NewLine<'_>) -> Result<(), String> {
    tx.execute(
        "INSERT INTO purchase_lines(id,purchase_id,position,item_id,item_name_snapshot,unit_snapshot,brand_snapshot,packing_snapshot,qty_precision_snapshot,packs_count,qty_per_pack_decimal,final_qty_decimal,final_qty_milli,rate_kind,rate_paise,amount_paise,unit_rate_paise,cost_paise) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18)",
        params![
            sqlite::id(),
            l.purchase_id,
            l.position,
            l.line.item_id,
            l.line.item_name,
            l.line.unit,
            l.line.brand,
            l.line.packing,
            l.qty_precision,
            l.packs,
            l.line.qty,
            l.line.final_qty,
            l.final_qty_milli,
            l.line.rate_kind,
            l.rate,
            l.amount,
            l.unit_rate,
            l.cost
        ],
    )
    .map_err(sqlite::error)?;
    Ok(())
}

pub(crate) fn header(c: &Connection, id: &str) -> Result<Stored, String> {
    c.query_row(
        &format!("SELECT id,purchase_number,supplier_id,supplier_name_snapshot,supplier_phone_snapshot,supplier_address_snapshot,supplier_bill_no,bill_date,due_date,notes,status,revision,subtotal_paise,discount_kind,discount_value,discount_paise,other_charges_label,other_charges_paise,round_off_paise,total_paise,business_id,financial_year,created_at,{PAID} FROM purchase_bills b WHERE id=?1"),
        [id],
        |r| {
            let total: i64 = r.get(19)?;
            let paid: i64 = r.get(23)?;
            Ok((Stored {
                bill: PurchaseBill {
                    id: r.get(0)?,
                    purchase_number: r.get(1)?,
                    supplier_id: r.get(2)?,
                    supplier_name: r.get(3)?,
                    supplier_phone: r.get(4)?,
                    supplier_address: r.get(5)?,
                    supplier_bill_no: r.get(6)?,
                    bill_date: r.get(7)?,
                    due_date: r.get(8)?,
                    notes: r.get(9)?,
                    status: r.get(10)?,
                    revision: r.get(11)?,
                    lines: vec![],
                    subtotal_paise: r.get::<_, i64>(12)?.to_string(),
                    discount: DiscountInput {
                        kind: r.get(13)?,
                        value: r.get(14)?,
                    },
                    discount_paise: r.get::<_, i64>(15)?.to_string(),
                    other_charges_label: r.get(16)?,
                    other_charges_paise: r.get::<_, i64>(17)?.to_string(),
                    round_off_paise: r.get::<_, i64>(18)?.to_string(),
                    total_paise: total.to_string(),
                    paid_paise: String::new(),
                    to_pay_paise: String::new(),
                },
                business_id: r.get(20)?,
                financial_year: r.get(21)?,
                created_at: r.get(22)?,
            }, total, paid))
        },
    )
    .optional()
    .map_err(sqlite::error)?
    .ok_or("Purchase bill was not found")
    .map_err(String::from)
    .and_then(|(mut stored, total, paid)| {
        let (paid, to_pay) = paid_and_to_pay(&stored.bill.status, total, paid)?;
        stored.bill.paid_paise = paid;
        stored.bill.to_pay_paise = to_pay;
        Ok(stored)
    })
}

/// Saved lines with the item precision snapshot and final qty in thousandths.
pub(crate) fn lines(c: &Connection, id: &str) -> Result<Vec<(PurchaseLine, u8, i64)>, String> {
    let mut s = c
        .prepare("SELECT item_id,item_name_snapshot,unit_snapshot,brand_snapshot,packing_snapshot,packs_count,qty_per_pack_decimal,final_qty_decimal,rate_kind,rate_paise,amount_paise,unit_rate_paise,qty_precision_snapshot,final_qty_milli,cost_paise FROM purchase_lines WHERE purchase_id=?1 ORDER BY position")
        .map_err(sqlite::error)?;
    let rows = s
        .query_map([id], |r| {
            Ok((
                PurchaseLine {
                    item_id: r.get(0)?,
                    item_name: r.get(1)?,
                    unit: r.get(2)?,
                    brand: r.get(3)?,
                    packing: r.get(4)?,
                    packs: r
                        .get::<_, Option<i64>>(5)?
                        .map(|p| p.to_string())
                        .unwrap_or_default(),
                    qty: r.get(6)?,
                    final_qty: r.get(7)?,
                    rate_kind: r.get(8)?,
                    rate_paise: r.get::<_, i64>(9)?.to_string(),
                    amount_paise: r.get::<_, i64>(10)?.to_string(),
                    unit_rate_paise: r.get::<_, i64>(11)?.to_string(),
                    cost_paise: r.get::<_, Option<i64>>(14)?.map(|v| v.to_string()),
                },
                r.get(12)?,
                r.get(13)?,
            ))
        })
        .map_err(sqlite::error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sqlite::error)?;
    Ok(rows)
}

pub(crate) fn begin_edit(
    tx: &Transaction<'_>,
    id: &str,
    revision: i64,
    action: &str,
) -> Result<(), String> {
    tx.execute(
        "INSERT INTO purchase_edit_context(purchase_id,expected_revision,action) VALUES(?1,?2,?3)",
        params![id, revision, action],
    )
    .map_err(sqlite::error)?;
    Ok(())
}

pub(crate) fn end_edit(tx: &Transaction<'_>, id: &str) -> Result<(), String> {
    tx.execute(
        "DELETE FROM purchase_edit_context WHERE purchase_id=?1",
        [id],
    )
    .map_err(sqlite::error)?;
    Ok(())
}

pub(crate) fn delete_lines(tx: &Transaction<'_>, id: &str) -> Result<(), String> {
    tx.execute("DELETE FROM purchase_lines WHERE purchase_id=?1", [id])
        .map_err(sqlite::error)?;
    Ok(())
}

pub(crate) fn amend_header(
    tx: &Transaction<'_>,
    id: &str,
    input: &PurchaseInput,
    bill_no_key: Option<&str>,
    totals: &Amounts,
) -> Result<(), String> {
    tx.execute(
        "UPDATE purchase_bills SET supplier_bill_no=?1,supplier_bill_key=?2,bill_date=?3,due_date=?4,notes=?5,subtotal_paise=?6,discount_kind=?7,discount_value=?8,discount_paise=?9,other_charges_label=?10,other_charges_paise=?11,round_off_paise=?12,total_paise=?13,revision=revision+1,updated_at=?14 WHERE id=?15",
        params![
            bill_no(input),
            bill_no_key,
            input.bill_date,
            input.due_date,
            input.notes,
            totals.subtotal,
            input.discount.kind,
            input.discount.value,
            totals.discount,
            input.other_charges_label,
            totals.charges,
            totals.round_off,
            totals.total,
            sqlite::timestamp(),
            id
        ],
    )
    .map_err(sqlite::error)?;
    Ok(())
}

pub(crate) fn cancel_header(tx: &Transaction<'_>, id: &str) -> Result<(), String> {
    tx.execute(
        "UPDATE purchase_bills SET status='CANCELLED',revision=revision+1,updated_at=?1 WHERE id=?2",
        params![sqlite::timestamp(), id],
    )
    .map_err(sqlite::error)?;
    Ok(())
}

pub(crate) fn remember_revision(
    tx: &Transaction<'_>,
    id: &str,
    revision: i64,
    action: &str,
    reason: &str,
    snapshot: &str,
) -> Result<(), String> {
    tx.execute(
        "INSERT INTO purchase_revisions(purchase_id,revision,action,reason,snapshot_json,created_at) VALUES(?1,?2,?3,?4,?5,?6)",
        params![id, revision, action, reason, snapshot, sqlite::timestamp()],
    )
    .map_err(sqlite::error)?;
    Ok(())
}

/// (revision, action, reason, created_at, snapshot JSON).
pub(crate) type RevisionRow = (i64, String, String, String, String);

/// Every revision of one bill, oldest first.
pub(crate) fn revisions(c: &Connection, id: &str) -> Result<Vec<RevisionRow>, String> {
    let mut s = c
        .prepare("SELECT revision,action,reason,created_at,snapshot_json FROM purchase_revisions WHERE purchase_id=?1 ORDER BY revision")
        .map_err(sqlite::error)?;
    let rows = s
        .query_map([id], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
        })
        .map_err(sqlite::error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sqlite::error)?;
    Ok(rows)
}

pub(crate) fn operation(c: &Connection, key: &str) -> Result<Option<(String, String)>, String> {
    c.query_row(
        "SELECT request_hash,snapshot_json FROM purchase_operations WHERE idempotency_key=?1",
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
    id: &str,
    snapshot: &str,
) -> Result<(), String> {
    tx.execute(
        "INSERT INTO purchase_operations(idempotency_key,request_hash,purchase_id,snapshot_json,created_at) VALUES(?1,?2,?3,?4,?5)",
        params![key, hash, id, snapshot, sqlite::timestamp()],
    )
    .map_err(sqlite::error)?;
    Ok(())
}

/// An active Payment-Out is allocated to this bill (FIN-06 mirror: edit, cancel and
/// Recycle Bin wait until it is reversed).
pub(crate) fn payment_out_allocated(c: &Connection, purchase_id: &str) -> Result<bool, String> {
    Ok(super::payments_out::purchase_paid(c, purchase_id)? > 0)
}

/// (paid, to pay) of a bill: to pay is 0 once cancelled.
fn paid_and_to_pay(status: &str, total: i64, paid: i64) -> Result<(String, String), String> {
    let due = total
        .checked_sub(paid)
        .filter(|n| *n >= 0 && paid >= 0)
        .ok_or("Stored purchase payment invariant failed; use the recovery guide")?;
    let to_pay = if status == "ACTIVE" { due } else { 0 };
    Ok((paid.to_string(), to_pay.to_string()))
}

const PAID: &str = "COALESCE((SELECT sum(a.amount_paise) FROM supplier_payment_allocations a JOIN supplier_payments p ON p.id=a.payment_id WHERE a.purchase_id=b.id AND p.status='ACTIVE'),0)";

/// Any purchase bill (any status) for this Party: it must stay visible as a supplier.
pub(crate) fn party_has_purchases(
    c: &Connection,
    business_id: &str,
    party_id: &str,
) -> Result<bool, String> {
    c.query_row(
        "SELECT EXISTS(SELECT 1 FROM purchase_bills WHERE business_id=?1 AND supplier_id=?2)",
        params![business_id, party_id],
        |r| r.get(0),
    )
    .map_err(sqlite::error)
}

/// Last buy rate = unit rate of the newest active purchase line (bill date, then save
/// time, then line position); NULL when the item has no active purchase. Free lines are
/// skipped: goods given at ₹0 do not make the last buy rate ₹0 (#242).
pub(crate) fn refresh_purchase_rate(
    tx: &Transaction<'_>,
    business_id: &str,
    item_id: &str,
) -> Result<(), String> {
    tx.execute(
        "UPDATE items SET purchase_rate_paise=(SELECT l.unit_rate_paise FROM purchase_lines l JOIN purchase_bills b ON b.id=l.purchase_id WHERE l.item_id=items.id AND b.business_id=items.business_id AND b.status='ACTIVE' AND l.amount_paise>0 ORDER BY b.bill_date DESC,b.created_at DESC,b.id DESC,l.position DESC LIMIT 1) WHERE id=?1 AND business_id=?2",
        params![item_id, business_id],
    )
    .map_err(sqlite::error)?;
    Ok(())
}

pub(crate) fn item_rates(
    c: &Connection,
    business_id: &str,
    item_id: &str,
    limit: i64,
) -> Result<ItemPurchaseRates, String> {
    let last: Option<i64> = c
        .query_row(
            "SELECT purchase_rate_paise FROM items WHERE id=?1 AND business_id=?2",
            params![item_id, business_id],
            |r| r.get(0),
        )
        .optional()
        .map_err(sqlite::error)?
        .ok_or("Item was not found")?;
    let mut s = c
        .prepare("SELECT b.id,b.purchase_number,b.bill_date,b.supplier_name_snapshot,l.final_qty_decimal,l.unit_snapshot,l.rate_kind,l.rate_paise,l.unit_rate_paise FROM purchase_lines l JOIN purchase_bills b ON b.id=l.purchase_id WHERE l.item_id=?1 AND b.business_id=?2 AND b.status='ACTIVE' ORDER BY b.bill_date DESC,b.created_at DESC,b.id DESC,l.position DESC LIMIT ?3")
        .map_err(sqlite::error)?;
    let history = s
        .query_map(params![item_id, business_id, limit], |r| {
            Ok(PurchaseRateHistory {
                purchase_id: r.get(0)?,
                purchase_number: r.get(1)?,
                bill_date: r.get(2)?,
                supplier_name: r.get(3)?,
                final_qty: r.get(4)?,
                unit: r.get(5)?,
                rate_kind: r.get(6)?,
                rate_paise: r.get::<_, i64>(7)?.to_string(),
                unit_rate_paise: r.get::<_, i64>(8)?.to_string(),
            })
        })
        .map_err(sqlite::error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sqlite::error)?;
    Ok(ItemPurchaseRates {
        item_id: item_id.into(),
        last_rate_paise: last.map(|v| v.to_string()),
        history,
    })
}

pub(crate) struct ListArgs<'a> {
    pub(crate) business_id: &'a str,
    pub(crate) filter: &'a PurchaseFilter,
    /// Lowercase search for our purchase no.
    pub(crate) number_search: Option<&'a str>,
    /// Bill no. key of the search text (lowercase, no spaces).
    pub(crate) bill_no_search: Option<&'a str>,
}

const LIST_WHERE: &str = "b.business_id=?1 AND (?2 IS NULL OR b.supplier_id=?2) AND (?3 IS NULL OR b.bill_date>=?3) AND (?4 IS NULL OR b.bill_date<=?4) AND (?5 IS NULL OR b.status=?5) AND (?6 IS NULL OR instr(lower(b.purchase_number),?6)>0 OR instr(COALESCE(b.supplier_bill_key,''),?7)>0)";

pub(crate) fn list(c: &Connection, a: ListArgs<'_>) -> Result<PurchasePage, String> {
    let f = a.filter;
    let base = params![
        a.business_id,
        f.supplier_id,
        f.from_date,
        f.to_date,
        f.status,
        a.number_search,
        a.bill_no_search
    ];
    let (total_rows, active_total): (i64, i64) = c
        .query_row(
            &format!("SELECT count(*),COALESCE(sum(CASE WHEN b.status='ACTIVE' THEN b.total_paise END),0) FROM purchase_bills b WHERE {LIST_WHERE}"),
            base,
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(sqlite::error)?;
    let mut s = c
        .prepare(&format!("SELECT b.id,b.purchase_number,b.bill_date,b.due_date,b.supplier_id,b.supplier_name_snapshot,b.supplier_bill_no,b.status,EXISTS(SELECT 1 FROM purchase_bin_entries e WHERE e.purchase_id=b.id),b.revision,(SELECT count(*) FROM purchase_lines l WHERE l.purchase_id=b.id),b.total_paise,{PAID} FROM purchase_bills b WHERE {LIST_WHERE} ORDER BY b.bill_date DESC,b.created_at DESC,b.id DESC LIMIT ?8 OFFSET ?9"))
        .map_err(sqlite::error)?;
    let rows = s
        .query_map(
            params![
                a.business_id,
                f.supplier_id,
                f.from_date,
                f.to_date,
                f.status,
                a.number_search,
                a.bill_no_search,
                f.limit,
                f.offset
            ],
            |r| {
                let total: i64 = r.get(11)?;
                Ok((
                    total,
                    r.get::<_, i64>(12)?,
                    PurchaseSummary {
                        id: r.get(0)?,
                        purchase_number: r.get(1)?,
                        bill_date: r.get(2)?,
                        due_date: r.get(3)?,
                        supplier_id: r.get(4)?,
                        supplier_name: r.get(5)?,
                        supplier_bill_no: r.get(6)?,
                        status: r.get(7)?,
                        in_bin: r.get(8)?,
                        revision: r.get(9)?,
                        line_count: r.get(10)?,
                        total_paise: total.to_string(),
                        paid_paise: String::new(),
                        to_pay_paise: String::new(),
                    },
                ))
            },
        )
        .map_err(sqlite::error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sqlite::error)?
        .into_iter()
        .map(|(total, paid, mut row)| {
            (row.paid_paise, row.to_pay_paise) = paid_and_to_pay(&row.status, total, paid)?;
            Ok(row)
        })
        .collect::<Result<Vec<_>, String>>()?;
    Ok(PurchasePage {
        rows,
        total_rows,
        active_total_paise: active_total.to_string(),
    })
}

pub(crate) fn bin_request(
    c: &Connection,
    business_id: &str,
    key: &str,
) -> Result<Option<(String, String)>, String> {
    c.query_row(
        "SELECT purchase_id,request_hash FROM purchase_bin_entries WHERE business_id=?1 AND idempotency_key=?2",
        params![business_id, key],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )
    .optional()
    .map_err(sqlite::error)
}

pub(crate) struct NewBinEntry<'a> {
    pub(crate) id: &'a str,
    pub(crate) business_id: &'a str,
    pub(crate) key: &'a str,
    pub(crate) hash: &'a str,
    pub(crate) reason: &'a str,
    pub(crate) original: &'a str,
    pub(crate) before: &'a PurchaseBill,
}

pub(crate) fn insert_bin(tx: &Transaction<'_>, e: NewBinEntry<'_>) -> Result<(), String> {
    tx.execute(
        "INSERT INTO purchase_bin_entries(id,business_id,purchase_id,deleted_at,reason,idempotency_key,request_hash,original_snapshot_json,original_snapshot_hash,bill_date,purchase_number,supplier_name,total_paise) SELECT ?1,business_id,id,updated_at,?2,?3,?4,?5,?6,bill_date,purchase_number,supplier_name_snapshot,CAST(total_paise AS TEXT) FROM purchase_bills WHERE id=?7 AND business_id=?8",
        params![
            e.id,
            e.reason,
            e.key,
            e.hash,
            e.original,
            sqlite::checksum(e.original.as_bytes()),
            e.before.id,
            e.business_id
        ],
    )
    .map_err(sqlite::error)?;
    Ok(())
}

pub(crate) fn bin_entry(
    c: &Connection,
    business_id: &str,
    purchase_id: &str,
) -> Result<Option<PurchaseBinEntry>, String> {
    c.query_row(
        "SELECT id,purchase_id,purchase_number,bill_date,supplier_name,total_paise,reason,deleted_at,original_snapshot_json,original_snapshot_hash FROM purchase_bin_entries WHERE business_id=?1 AND purchase_id=?2",
        params![business_id, purchase_id],
        |r| {
            Ok((
                PurchaseBinEntry {
                    id: r.get(0)?,
                    purchase_id: r.get(1)?,
                    purchase_number: r.get(2)?,
                    bill_date: r.get(3)?,
                    supplier_name: r.get(4)?,
                    total_paise: r.get(5)?,
                    reason: r.get(6)?,
                    deleted_at: r.get(7)?,
                },
                r.get::<_, String>(8)?,
                r.get::<_, String>(9)?,
            ))
        },
    )
    .optional()
    .map_err(sqlite::error)?
    .map(|(entry, snapshot, hash)| {
        if sqlite::checksum(snapshot.as_bytes()) != hash {
            return Err("Stored purchase Recycle Bin snapshot integrity check failed".into());
        }
        Ok(entry)
    })
    .transpose()
}

pub(crate) fn save_draft(
    tx: &Transaction<'_>,
    business_id: &str,
    key: &str,
    draft: &str,
) -> Result<(), String> {
    tx.execute(
        "INSERT INTO purchase_drafts(id,business_id,idempotency_key,draft_json,updated_at) VALUES('working',?1,?2,?3,?4) ON CONFLICT(id) DO UPDATE SET business_id=excluded.business_id,idempotency_key=excluded.idempotency_key,draft_json=excluded.draft_json,updated_at=excluded.updated_at",
        params![business_id, key, draft, sqlite::timestamp()],
    )
    .map_err(sqlite::error)?;
    Ok(())
}

/// The working draft, unless its bill is already saved.
pub(crate) fn working_draft(c: &Connection) -> Result<Option<String>, String> {
    c.query_row(
        "SELECT draft_json FROM purchase_drafts d WHERE id='working' AND NOT EXISTS(SELECT 1 FROM purchase_bills b WHERE b.idempotency_key=d.idempotency_key)",
        [],
        |r| r.get(0),
    )
    .optional()
    .map_err(sqlite::error)
}

pub(crate) fn clear_saved_draft(tx: &Transaction<'_>, key: &str) -> Result<(), String> {
    tx.execute(
        "DELETE FROM purchase_drafts WHERE id='working' AND idempotency_key=?1",
        [key],
    )
    .map_err(sqlite::error)?;
    Ok(())
}

pub(crate) fn clear_draft(c: &Connection) -> Result<(), String> {
    c.execute("DELETE FROM purchase_drafts WHERE id='working'", [])
        .map_err(sqlite::error)?;
    Ok(())
}
