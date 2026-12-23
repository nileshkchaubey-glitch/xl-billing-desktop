//! Payment-Out persistence (#100, migration 0015). Application callers own every
//! transaction and all money checks; this module reads and writes rows.
use super::sqlite;
use crate::contracts::*;
use rusqlite::{params, Connection, OptionalExtension, Transaction};

/// Active Payment-Out allocations of one purchase bill.
const PURCHASE_PAID: &str = "COALESCE((SELECT sum(a.amount_paise) FROM supplier_payment_allocations a JOIN supplier_payments p ON p.id=a.payment_id WHERE a.purchase_id=b.id AND p.status='ACTIVE'),0)";
/// Active Payment-Out allocations of one opening To pay.
const OPENING_PAID: &str = "COALESCE((SELECT sum(a.amount_paise) FROM supplier_payment_allocations a JOIN supplier_payments p ON p.id=a.payment_id WHERE a.opening_payable_id=o.id AND p.status='ACTIVE'),0)";

fn rows<T>(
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

/// Active Payment-Out allocated to one purchase bill.
pub(crate) fn purchase_paid(c: &Connection, purchase_id: &str) -> Result<i64, String> {
    c.query_row(
        &format!("SELECT {PURCHASE_PAID} FROM purchase_bills b WHERE b.id=?1"),
        [purchase_id],
        |r| r.get(0),
    )
    .optional()
    .map_err(sqlite::error)
    .map(|v| v.unwrap_or(0))
}

// ---- Opening To pay ----

/// (opening id, request hash) of an opening saved with this request key.
pub(crate) fn opening_request(
    c: &Connection,
    key: &str,
) -> Result<Option<(String, String)>, String> {
    c.query_row(
        "SELECT id,request_hash FROM opening_payables WHERE idempotency_key=?1",
        [key],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )
    .optional()
    .map_err(sqlite::error)
}

pub(crate) fn opening_of_supplier(
    c: &Connection,
    business_id: &str,
    supplier_id: &str,
) -> Result<Option<String>, String> {
    c.query_row(
        "SELECT id FROM opening_payables WHERE business_id=?1 AND supplier_id=?2",
        params![business_id, supplier_id],
        |r| r.get(0),
    )
    .optional()
    .map_err(sqlite::error)
}

pub(crate) struct NewOpening<'a> {
    pub(crate) id: &'a str,
    pub(crate) business_id: &'a str,
    pub(crate) input: &'a OpeningPayableInput,
    pub(crate) amount: i64,
    pub(crate) hash: &'a str,
}

pub(crate) fn insert_opening(tx: &Transaction<'_>, o: NewOpening<'_>) -> Result<(), String> {
    let now = sqlite::timestamp();
    tx.execute(
        "INSERT INTO opening_payables(id,business_id,supplier_id,opening_date,notes,idempotency_key,request_hash,created_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8)",
        params![o.id, o.business_id, o.input.supplier_id, o.input.opening_date, o.input.notes, o.input.idempotency_key, o.hash, now],
    )
    .map_err(sqlite::error)?;
    tx.execute(
        "INSERT INTO opening_payable_versions(opening_id,revision,amount_paise,effective_date,reason,created_at) VALUES(?1,1,?2,?3,'Opening To pay',?4)",
        params![o.id, o.amount, o.input.opening_date, now],
    )
    .map_err(sqlite::error)?;
    Ok(())
}

/// Opening To pay with its latest version, active paid amount and business id.
pub(crate) fn opening(c: &Connection, id: &str) -> Result<(OpeningPayable, String), String> {
    let (mut row, business, amount, paid) = c
        .query_row(
            &format!("SELECT o.id,o.supplier_id,t.name,o.opening_date,v.revision,o.notes,v.created_at,o.business_id,v.amount_paise,{OPENING_PAID} FROM opening_payables o JOIN parties t ON t.id=o.supplier_id JOIN opening_payable_versions v ON v.opening_id=o.id WHERE o.id=?1 ORDER BY v.revision DESC LIMIT 1"),
            [id],
            |r| {
                Ok((
                    OpeningPayable {
                        id: r.get(0)?,
                        supplier_id: r.get(1)?,
                        supplier_name: r.get(2)?,
                        opening_date: r.get(3)?,
                        revision: r.get(4)?,
                        notes: r.get(5)?,
                        updated_at: r.get(6)?,
                        amount_paise: String::new(),
                        paid_paise: String::new(),
                        due_paise: String::new(),
                    },
                    r.get::<_, String>(7)?,
                    r.get::<_, i64>(8)?,
                    r.get::<_, i64>(9)?,
                ))
            },
        )
        .optional()
        .map_err(sqlite::error)?
        .ok_or("Opening To pay was not found")?;
    let due = amount
        .checked_sub(paid)
        .filter(|n| *n >= 0 && paid >= 0)
        .ok_or("Stored opening To pay allocation invariant failed; use the recovery guide")?;
    row.amount_paise = amount.to_string();
    row.paid_paise = paid.to_string();
    row.due_paise = due.to_string();
    Ok((row, business))
}

pub(crate) fn opening_ids(
    c: &Connection,
    business_id: &str,
    supplier_id: Option<&str>,
) -> Result<Vec<String>, String> {
    rows(
        c,
        "SELECT o.id FROM opening_payables o JOIN parties t ON t.id=o.supplier_id WHERE o.business_id=?1 AND (?2 IS NULL OR o.supplier_id=?2) ORDER BY t.name,o.id",
        params![business_id, supplier_id],
        |r| r.get(0),
    )
}

pub(crate) fn append_opening_version(
    tx: &Transaction<'_>,
    input: &OpeningPayableCorrectionInput,
    amount: i64,
    day: &str,
) -> Result<(), String> {
    tx.execute(
        "INSERT INTO opening_payable_versions(opening_id,revision,amount_paise,effective_date,reason,created_at) VALUES(?1,?2,?3,?4,?5,?6)",
        params![input.id, input.expected_revision + 1, amount, day, input.reason, sqlite::timestamp()],
    )
    .map_err(sqlite::error)?;
    Ok(())
}

/// Latest date of an active Payment-Out allocated to this opening. A reversed one
/// is no limit for a correction made after the reversal.
pub(crate) fn opening_latest_payment_date(
    c: &Connection,
    id: &str,
) -> Result<Option<String>, String> {
    c.query_row(
        "SELECT max(p.payment_date) FROM supplier_payment_allocations a JOIN supplier_payments p ON p.id=a.payment_id WHERE a.opening_payable_id=?1 AND p.status='ACTIVE'",
        [id],
        |r| r.get(0),
    )
    .map_err(sqlite::error)
}

pub(crate) fn operation(c: &Connection, key: &str) -> Result<Option<(String, String)>, String> {
    c.query_row(
        "SELECT request_hash,snapshot_json FROM payment_out_operations WHERE idempotency_key=?1",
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
    action: &str,
    entity_id: &str,
    snapshot: &str,
) -> Result<(), String> {
    tx.execute(
        "INSERT INTO payment_out_operations(idempotency_key,request_hash,action,entity_id,snapshot_json,created_at) VALUES(?1,?2,?3,?4,?5,?6)",
        params![key, hash, action, entity_id, snapshot, sqlite::timestamp()],
    )
    .map_err(sqlite::error)?;
    Ok(())
}

// ---- Payments ----

pub(crate) fn payment_request(
    c: &Connection,
    key: &str,
) -> Result<Option<(String, String)>, String> {
    c.query_row(
        "SELECT id,request_hash FROM supplier_payments WHERE idempotency_key=?1",
        [key],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )
    .optional()
    .map_err(sqlite::error)
}

pub(crate) struct NewPayment<'a> {
    pub(crate) id: &'a str,
    pub(crate) business_id: &'a str,
    pub(crate) supplier_id: &'a str,
    pub(crate) payment_date: &'a str,
    pub(crate) amount: i64,
    pub(crate) method: &'a str,
    pub(crate) reference: &'a str,
    pub(crate) notes: &'a str,
    /// Some(purchase id) for "Paid now".
    pub(crate) paid_now_for: Option<&'a str>,
    pub(crate) key: &'a str,
    pub(crate) hash: &'a str,
}

pub(crate) fn insert_payment(tx: &Transaction<'_>, p: NewPayment<'_>) -> Result<(), String> {
    tx.execute(
        "INSERT INTO supplier_payments(id,business_id,supplier_id,payment_date,amount_paise,method,reference,notes,source,purchase_id,status,idempotency_key,request_hash,created_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,'ACTIVE',?11,?12,?13)",
        params![
            p.id,
            p.business_id,
            p.supplier_id,
            p.payment_date,
            p.amount,
            p.method,
            p.reference,
            p.notes,
            if p.paid_now_for.is_some() { "PAID_NOW" } else { "PAYMENT_OUT" },
            p.paid_now_for,
            p.key,
            p.hash,
            sqlite::timestamp()
        ],
    )
    .map_err(sqlite::error)?;
    Ok(())
}

/// kind: PURCHASE or OPENING.
pub(crate) fn insert_allocation(
    tx: &Transaction<'_>,
    payment_id: &str,
    kind: &str,
    target_id: &str,
    amount: i64,
) -> Result<(), String> {
    let (purchase, opening) = match kind {
        "PURCHASE" => (Some(target_id), None),
        "OPENING" => (None, Some(target_id)),
        _ => return Err("Allocation must be to a PURCHASE bill or the OPENING To pay".into()),
    };
    tx.execute(
        "INSERT INTO supplier_payment_allocations(id,payment_id,purchase_id,opening_payable_id,amount_paise) VALUES(?1,?2,?3,?4,?5)",
        params![sqlite::id(), payment_id, purchase, opening, amount],
    )
    .map_err(sqlite::error)?;
    Ok(())
}

/// Payment with its allocations and the business id.
pub(crate) fn payment(c: &Connection, id: &str) -> Result<(SupplierPayment, String), String> {
    let (mut payment, business) = c
        .query_row(
            "SELECT p.id,p.supplier_id,t.name,p.payment_date,p.amount_paise,p.method,p.reference,p.notes,p.source,p.purchase_id,p.status,p.idempotency_key,p.created_at,p.reversal_reason,p.reversed_at,p.business_id FROM supplier_payments p JOIN parties t ON t.id=p.supplier_id WHERE p.id=?1",
            [id],
            |r| {
                Ok((
                    SupplierPayment {
                        id: r.get(0)?,
                        supplier_id: r.get(1)?,
                        supplier_name: r.get(2)?,
                        payment_date: r.get(3)?,
                        amount_paise: r.get::<_, i64>(4)?.to_string(),
                        method: r.get(5)?,
                        reference: r.get(6)?,
                        notes: r.get(7)?,
                        source: r.get(8)?,
                        purchase_id: r.get(9)?,
                        status: r.get(10)?,
                        idempotency_key: r.get(11)?,
                        created_at: r.get(12)?,
                        reversal_reason: r.get(13)?,
                        reversed_at: r.get(14)?,
                        allocations: vec![],
                    },
                    r.get::<_, String>(15)?,
                ))
            },
        )
        .optional()
        .map_err(sqlite::error)?
        .ok_or("Payment-Out was not found")?;
    payment.allocations = rows(
        c,
        "SELECT CASE WHEN a.purchase_id IS NOT NULL THEN 'PURCHASE' ELSE 'OPENING' END,COALESCE(a.purchase_id,a.opening_payable_id),COALESCE(b.purchase_number,'Opening To pay'),COALESCE(b.bill_date,o.opening_date),a.amount_paise FROM supplier_payment_allocations a LEFT JOIN purchase_bills b ON b.id=a.purchase_id LEFT JOIN opening_payables o ON o.id=a.opening_payable_id WHERE a.payment_id=?1 ORDER BY COALESCE(b.bill_date,o.opening_date),CASE WHEN a.purchase_id IS NULL THEN 0 ELSE 1 END,COALESCE(b.created_at,o.created_at),a.id",
        [id],
        |r| {
            Ok(SupplierPaymentAllocation {
                kind: r.get(0)?,
                target_id: r.get(1)?,
                reference: r.get(2)?,
                date: r.get(3)?,
                amount_paise: r.get::<_, i64>(4)?.to_string(),
            })
        },
    )?;
    Ok((payment, business))
}

/// Payment ids newest first (payment date, then save order).
pub(crate) fn payment_ids(
    c: &Connection,
    business_id: &str,
    f: &SupplierPaymentFilter,
) -> Result<Vec<String>, String> {
    rows(
        c,
        "SELECT id FROM supplier_payments WHERE business_id=?1 AND (?2 IS NULL OR supplier_id=?2) AND (?3 IS NULL OR payment_date>=?3) AND (?4 IS NULL OR payment_date<=?4) AND (?5 IS NULL OR status=?5) ORDER BY payment_date DESC,created_at DESC,id DESC",
        params![business_id, f.supplier_id, f.from_date, f.to_date, f.status],
        |r| r.get(0),
    )
}

pub(crate) fn reverse(
    tx: &Transaction<'_>,
    input: &ReversePaymentOutInput,
    hash: &str,
) -> Result<(), String> {
    tx.execute(
        "UPDATE supplier_payments SET status='REVERSED',reversal_reason=?1,reversed_at=?2,reversal_key=?3,reversal_hash=?4 WHERE id=?5",
        params![input.reason, sqlite::timestamp(), input.idempotency_key, hash, input.payment_id],
    )
    .map_err(sqlite::error)?;
    Ok(())
}

pub(crate) fn bin_request(
    c: &Connection,
    business_id: &str,
    key: &str,
) -> Result<Option<(String, String)>, String> {
    c.query_row(
        "SELECT payment_id,request_hash FROM supplier_payment_bin_entries WHERE business_id=?1 AND idempotency_key=?2",
        params![business_id, key],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )
    .optional()
    .map_err(sqlite::error)
}

pub(crate) fn insert_bin(
    tx: &Transaction<'_>,
    business_id: &str,
    input: &ReversePaymentOutInput,
    hash: &str,
    original: &str,
) -> Result<(), String> {
    tx.execute(
        "INSERT INTO supplier_payment_bin_entries(id,business_id,payment_id,deleted_at,reason,idempotency_key,request_hash,original_snapshot_json,original_snapshot_hash,payment_date,reference,supplier_name,method,amount_paise) SELECT ?1,p.business_id,p.id,p.reversed_at,?2,?3,?4,?5,?6,p.payment_date,p.reference,t.name,p.method,CAST(p.amount_paise AS TEXT) FROM supplier_payments p JOIN parties t ON t.id=p.supplier_id WHERE p.id=?7 AND p.business_id=?8",
        params![
            sqlite::id(),
            input.reason,
            input.idempotency_key,
            hash,
            original,
            sqlite::checksum(original.as_bytes()),
            input.payment_id,
            business_id
        ],
    )
    .map_err(sqlite::error)?;
    Ok(())
}

pub(crate) fn bin_entry(
    c: &Connection,
    business_id: &str,
    payment_id: &str,
) -> Result<Option<SupplierPaymentBinEntry>, String> {
    c.query_row(
        "SELECT id,payment_id,payment_date,reference,supplier_name,method,amount_paise,reason,deleted_at,original_snapshot_json,original_snapshot_hash FROM supplier_payment_bin_entries WHERE business_id=?1 AND payment_id=?2",
        params![business_id, payment_id],
        |r| {
            Ok((
                SupplierPaymentBinEntry {
                    id: r.get(0)?,
                    payment_id: r.get(1)?,
                    payment_date: r.get(2)?,
                    reference: r.get(3)?,
                    supplier_name: r.get(4)?,
                    method: r.get(5)?,
                    amount_paise: r.get(6)?,
                    reason: r.get(7)?,
                    deleted_at: r.get(8)?,
                },
                r.get::<_, String>(9)?,
                r.get::<_, String>(10)?,
            ))
        },
    )
    .optional()
    .map_err(sqlite::error)?
    .map(|(entry, snapshot, hash)| {
        if sqlite::checksum(snapshot.as_bytes()) != hash {
            return Err("Stored Payment-Out Recycle Bin snapshot integrity check failed".into());
        }
        Ok(entry)
    })
    .transpose()
}

// ---- Supplier balances and statement ----

/// Active purchase bill of a supplier: (id, number, supplier bill no., bill date, due
/// date, total, paid), oldest first.
pub(crate) type BillDue = (
    String,
    String,
    Option<String>,
    String,
    Option<String>,
    i64,
    i64,
);

pub(crate) fn active_bills(
    c: &Connection,
    business_id: &str,
    supplier_id: &str,
) -> Result<Vec<BillDue>, String> {
    rows(
        c,
        &format!("SELECT b.id,b.purchase_number,b.supplier_bill_no,b.bill_date,b.due_date,b.total_paise,{PURCHASE_PAID} FROM purchase_bills b WHERE b.business_id=?1 AND b.supplier_id=?2 AND b.status='ACTIVE' ORDER BY b.bill_date,b.created_at,b.id"),
        params![business_id, supplier_id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?)),
    )
}

/// Every purchase bill of a supplier for the statement: (id, number, bill date, total,
/// status, saved at, cancelled at).
pub(crate) type StatementBill = (String, String, String, i64, String, String, Option<String>);

pub(crate) fn statement_bills(
    c: &Connection,
    business_id: &str,
    supplier_id: &str,
) -> Result<Vec<StatementBill>, String> {
    rows(
        c,
        "SELECT b.id,b.purchase_number,b.bill_date,b.total_paise,b.status,b.created_at,(SELECT r.created_at FROM purchase_revisions r WHERE r.purchase_id=b.id AND r.action='CANCELLED') FROM purchase_bills b WHERE b.business_id=?1 AND b.supplier_id=?2",
        params![business_id, supplier_id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?)),
    )
}

/// Opening To pay versions of a supplier: (opening id, revision, effective date, amount
/// change from the previous version, saved at).
pub(crate) type StatementOpening = (String, i64, String, i64, String);

pub(crate) fn statement_openings(
    c: &Connection,
    business_id: &str,
    supplier_id: &str,
) -> Result<Vec<StatementOpening>, String> {
    rows(
        c,
        "SELECT o.id,v.revision,v.effective_date,v.amount_paise-COALESCE((SELECT prev.amount_paise FROM opening_payable_versions prev WHERE prev.opening_id=o.id AND prev.revision=v.revision-1),0),v.created_at FROM opening_payables o JOIN opening_payable_versions v ON v.opening_id=o.id WHERE o.business_id=?1 AND o.supplier_id=?2 ORDER BY v.revision",
        params![business_id, supplier_id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
    )
}

/// Payments of a supplier: (id, date, amount, method, reference, status, saved at, reversed at).
pub(crate) type StatementPayment = (
    String,
    String,
    i64,
    String,
    String,
    String,
    String,
    Option<String>,
);

pub(crate) fn statement_payments(
    c: &Connection,
    business_id: &str,
    supplier_id: &str,
) -> Result<Vec<StatementPayment>, String> {
    rows(
        c,
        "SELECT id,payment_date,amount_paise,method,reference,status,created_at,reversed_at FROM supplier_payments WHERE business_id=?1 AND supplier_id=?2",
        params![business_id, supplier_id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, r.get(7)?)),
    )
}

/// Any purchase-side history for a Party: purchase bills, an opening To pay or Payment-Out.
pub(crate) fn party_has_payables(
    c: &Connection,
    business_id: &str,
    party_id: &str,
) -> Result<bool, String> {
    c.query_row(
        "SELECT EXISTS(SELECT 1 FROM opening_payables WHERE business_id=?1 AND supplier_id=?2) OR EXISTS(SELECT 1 FROM supplier_payments WHERE business_id=?1 AND supplier_id=?2)",
        params![business_id, party_id],
        |r| r.get(0),
    )
    .map_err(sqlite::error)
}

/// Payment-Out rows whose amount differs from their allocations (health check).
pub(crate) fn invalid_payments(c: &Connection) -> Result<i64, String> {
    c.query_row(
        "SELECT count(*) FROM supplier_payments p WHERE p.amount_paise != COALESCE((SELECT sum(a.amount_paise) FROM supplier_payment_allocations a WHERE a.payment_id=p.id),0)",
        [],
        |r| r.get(0),
    )
    .map_err(sqlite::error)
}
