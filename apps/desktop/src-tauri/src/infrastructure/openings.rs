//! Opening-debt persistence. Application callers own every transaction.
use super::sqlite;
use crate::contracts::*;
use rusqlite::{params, Connection, OptionalExtension, Transaction};

pub(crate) fn load(c: &Connection, id: &str) -> Result<OpeningReceivable, String> {
    let mut row = c.query_row("SELECT o.id,o.party_id,p.name,o.cutoff_date,v.amount_paise,v.revision,o.batch_id,o.source_references,v.created_at,o.source,COALESCE((SELECT sum(a.amount_paise) FROM opening_allocations a JOIN payments r ON r.id=a.payment_id WHERE a.opening_id=o.id AND r.status='ACTIVE'),0) FROM opening_receivables o JOIN parties p ON p.id=o.party_id JOIN opening_versions v ON v.opening_id=o.id WHERE o.id=?1 ORDER BY v.revision DESC LIMIT 1",[id],|r| Ok(OpeningReceivable {id:r.get(0)?,party_id:r.get(1)?,party_name:r.get(2)?,cutoff_date:r.get(3)?,amount_paise:r.get::<_,i64>(4)?.to_string(),revision:r.get(5)?,batch_id:r.get(6)?,source_references:r.get(7)?,updated_at:r.get(8)?,source:r.get(9)?,paid_paise:r.get::<_,i64>(10)?.to_string(),balance_paise:String::new()})).optional().map_err(sqlite::error)?.ok_or("Opening receivable was not found")?;
    let total = crate::domain::money::paise(&row.amount_paise, "Opening amount")?;
    let paid = crate::domain::money::paise(&row.paid_paise, "Opening paid")?;
    row.balance_paise = total
        .checked_sub(paid)
        .filter(|n| *n >= 0)
        .ok_or("Stored opening allocation invariant failed")?
        .to_string();
    Ok(row)
}
pub(crate) fn ids(
    c: &Connection,
    business_id: &str,
    party: Option<&str>,
) -> Result<Vec<String>, String> {
    let mut s=c.prepare("SELECT o.id FROM opening_receivables o JOIN parties p ON p.id=o.party_id WHERE o.business_id=?1 AND (?2 IS NULL OR o.party_id=?2) ORDER BY p.name,o.id").map_err(sqlite::error)?;
    let rows = s
        .query_map(params![business_id, party], |r| r.get(0))
        .map_err(sqlite::error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sqlite::error)?;
    Ok(rows)
}
/// As `finance::latest_invoice_change`, for an old balance.
pub(crate) fn latest_change(c: &Connection, id: &str) -> Result<Option<String>, String> {
    c.query_row("SELECT max(day) FROM (SELECT effective_date AS day FROM opening_versions WHERE opening_id=?1 AND revision>1 UNION ALL SELECT date(p.reversed_at,'+5 hours','+30 minutes') FROM opening_allocations a JOIN payments p ON p.id=a.payment_id WHERE a.opening_id=?1 AND p.status='REVERSED')",[id],|r|r.get(0)).map_err(sqlite::error)
}
/// A reversed receipt is no limit for a correction made after the reversal.
pub(crate) fn latest_payment_date(c: &Connection, id: &str) -> Result<Option<String>, String> {
    c.query_row("SELECT max(p.payment_date) FROM opening_allocations a JOIN payments p ON p.id=a.payment_id WHERE a.opening_id=?1 AND p.status='ACTIVE'",[id],|r|r.get(0)).map_err(sqlite::error)
}
pub(crate) fn replay(c: &Connection, key: &str) -> Result<Option<(String, String)>, String> {
    c.query_row(
        "SELECT request_hash,snapshot_json FROM opening_operations WHERE idempotency_key=?1",
        [key],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )
    .optional()
    .map_err(sqlite::error)
}
pub(crate) fn append_version(
    tx: &Transaction<'_>,
    input: &OpeningCorrectionInput,
    day: &str,
) -> Result<(), String> {
    tx.execute("INSERT INTO opening_versions(opening_id,revision,amount_paise,effective_date,reason,created_at) VALUES(?1,?2,?3,?4,?5,?6)",params![input.id,input.expected_revision+1,input.amount_paise.parse::<i64>().map_err(|_|"Invalid opening amount")?,day,input.reason,sqlite::timestamp()]).map_err(sqlite::error)?;
    Ok(())
}
pub(crate) fn record_operation(
    tx: &Transaction<'_>,
    input: &OpeningCorrectionInput,
    hash: &str,
    snapshot: &str,
) -> Result<(), String> {
    tx.execute("INSERT INTO opening_operations(idempotency_key,request_hash,opening_id,snapshot_json) VALUES(?1,?2,?3,?4)",params![input.idempotency_key,hash,input.id,snapshot]).map_err(sqlite::error)?;
    Ok(())
}
pub(crate) fn allocations(c: &Connection, payment: &str) -> Result<Vec<OpeningAllocation>, String> {
    let mut s=c.prepare("SELECT opening_id,amount_paise FROM opening_allocations WHERE payment_id=?1 ORDER BY opening_id").map_err(sqlite::error)?;
    let rows = s
        .query_map([payment], |r| {
            Ok(OpeningAllocation {
                opening_receivable_id: r.get(0)?,
                amount_paise: r.get::<_, i64>(1)?.to_string(),
            })
        })
        .map_err(sqlite::error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sqlite::error)?;
    Ok(rows)
}
pub(crate) fn allocate(
    tx: &Transaction<'_>,
    payment: &str,
    a: &OpeningAllocation,
    amount: i64,
) -> Result<(), String> {
    tx.execute("INSERT INTO opening_allocations(id,payment_id,opening_id,amount_paise) VALUES(?1,?2,?3,?4)",params![sqlite::id(),payment,a.opening_receivable_id,amount]).map_err(sqlite::error)?;
    Ok(())
}
pub(crate) fn report(
    c: &Connection,
    business: &str,
    filter: &ReportFilter,
) -> Result<Vec<ReportRow>, String> {
    let mut s=c.prepare("SELECT o.id,o.cutoff_date,o.party_id,p.name,v.amount_paise,COALESCE((SELECT sum(a.amount_paise) FROM opening_allocations a JOIN payments r ON r.id=a.payment_id WHERE a.opening_id=o.id AND r.payment_date<=?3 AND (r.status='ACTIVE' OR date(r.reversed_at,'+5 hours','+30 minutes')>?3)),0) FROM opening_receivables o JOIN parties p ON p.id=o.party_id JOIN opening_versions v ON v.opening_id=o.id AND v.revision=(SELECT max(revision) FROM opening_versions WHERE opening_id=o.id AND effective_date<=?3) WHERE o.business_id=?1 AND (?2 IS NULL OR o.party_id=?2) AND o.cutoff_date<=?3 ORDER BY o.id").map_err(sqlite::error)?;
    let values = s
        .query_map(params![business, filter.party_id, filter.as_of_date], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, i64>(4)?,
                r.get::<_, i64>(5)?,
            ))
        })
        .map_err(sqlite::error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sqlite::error)?;
    values
        .into_iter()
        .map(|(id, date, party_id, party_name, total, paid)| {
            let balance = total
                .checked_sub(paid)
                .filter(|n| *n >= 0)
                .ok_or("Stored opening allocation invariant failed")?;
            Ok(ReportRow {
                id,
                date,
                kind: "OPENING".into(),
                reference: "Opening receivable".into(),
                party_id,
                party_name,
                debit_paise: total.to_string(),
                credit_paise: paid.to_string(),
                balance_paise: balance.to_string(),
                due_date: None,
                aging_bucket: "UNKNOWN".into(),
            })
        })
        .collect()
}
pub(crate) fn statement(
    c: &Connection,
    business: &str,
    filter: &ReportFilter,
) -> Result<Vec<ReportRow>, String> {
    let mut s=c.prepare("SELECT o.id,v.revision,v.effective_date,o.party_id,p.name,v.amount_paise-COALESCE((SELECT prev.amount_paise FROM opening_versions prev WHERE prev.opening_id=o.id AND prev.revision=v.revision-1),0) FROM opening_receivables o JOIN parties p ON p.id=o.party_id JOIN opening_versions v ON v.opening_id=o.id WHERE o.business_id=?1 AND (?2 IS NULL OR o.party_id=?2) AND v.effective_date<=?3 ORDER BY o.id,v.revision").map_err(sqlite::error)?;
    let rows = s
        .query_map(params![business, filter.party_id, filter.as_of_date], |r| {
            let delta = r.get::<_, i64>(5)?;
            let revision = r.get::<_, i64>(1)?;
            Ok(ReportRow {
                id: format!("{}:{revision}", r.get::<_, String>(0)?),
                date: r.get(2)?,
                kind: if revision == 1 {
                    "OPENING"
                } else {
                    "OPENING_CORRECTION"
                }
                .into(),
                reference: if revision == 1 {
                    "Opening receivable"
                } else {
                    "Opening correction"
                }
                .into(),
                party_id: r.get(3)?,
                party_name: r.get(4)?,
                debit_paise: delta.max(0).to_string(),
                credit_paise: delta.min(0).unsigned_abs().to_string(),
                balance_paise: delta.to_string(),
                due_date: None,
                aging_bucket: "UNKNOWN".into(),
            })
        })
        .map_err(sqlite::error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sqlite::error)?;
    Ok(rows)
}

/// Manual principal shares the existing immutable versions and receipt allocations.
pub(crate) fn create_manual(
    tx: &Transaction<'_>,
    business: &str,
    party: &str,
    amount: i64,
    day: &str,
    key: &str,
) -> Result<OpeningReceivable, String> {
    let id = sqlite::id();
    let provenance = serde_json::json!({"source":"MANUAL","requestKey":key,"partyId":party,"openingDate":day,"amountPaise":amount.to_string()}).to_string();
    tx.execute("INSERT INTO opening_receivables(id,business_id,party_id,batch_id,cutoff_date,source_references,source) VALUES(?1,?2,?3,NULL,?4,?5,'MANUAL')",params![id,business,party,day,provenance]).map_err(sqlite::error)?;
    tx.execute("INSERT INTO opening_versions(opening_id,revision,amount_paise,effective_date,reason,created_at) VALUES(?1,1,?2,?3,'Manual opening declared when creating Party',?4)",params![id,amount,day,sqlite::timestamp()]).map_err(sqlite::error)?;
    load(tx, &id)
}
