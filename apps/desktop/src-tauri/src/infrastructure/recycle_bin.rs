//! Append-only intent storage. The application owns the encompassing reversal tx.
use super::sqlite;
use crate::contracts::*;
use rusqlite::{params, Connection, OptionalExtension, Transaction};

pub(crate) fn require_payment_business(
    c: &Connection,
    business: &str,
    id: &str,
) -> Result<(), String> {
    let found: bool = c
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM payments WHERE id=?1 AND business_id=?2)",
            params![id, business],
            |r| r.get(0),
        )
        .map_err(sqlite::error)?;
    if !found {
        return Err("Receipt was not found in the current business; legacy/source records cannot be moved to Recycle Bin".into());
    }
    Ok(())
}

pub(crate) fn request(
    c: &Connection,
    business: &str,
    key: &str,
) -> Result<Option<(String, String)>, String> {
    c.query_row("SELECT id,request_hash FROM recycle_bin_entries WHERE business_id=?1 AND idempotency_key=?2", params![business,key], |r| Ok((r.get(0)?,r.get(1)?))).optional().map_err(sqlite::error)
}

pub(crate) struct NewEntry<'a> {
    pub id: &'a str,
    pub business: &'a str,
    pub key: &'a str,
    pub hash: &'a str,
    pub reason: &'a str,
    pub before: &'a Payment,
    pub after: &'a Payment,
}
pub(crate) fn insert(tx: &Transaction<'_>, event: NewEntry<'_>) -> Result<(), String> {
    let before = event.before;
    let snapshot =
        serde_json::to_string(before).map_err(|_| "Unable to encode original receipt")?;
    let deleted_at = event
        .after
        .reversed_at
        .as_deref()
        .ok_or("Receipt reversal timestamp is missing")?;
    tx.execute("INSERT INTO recycle_bin_entries(id,business_id,entity_type,entity_id,deleted_at,reason,idempotency_key,request_hash,original_snapshot_json,original_snapshot_hash,transaction_date,reference,party_name,payment_method,amount_paise) VALUES(?1,?2,'PAYMENT',?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14)", params![event.id,event.business,before.id,deleted_at,event.reason,event.key,event.hash,snapshot,sqlite::checksum(snapshot.as_bytes()),before.payment_date,before.reference,before.party_name,before.method,before.amount_paise]).map_err(sqlite::error)?;
    Ok(())
}

// Detail columns are the original display snapshot; the preserved receipt join
// enforces business membership. No cancelled invoice or historic reverse source.
const SELECT: &str = "SELECT e.id,e.transaction_date,e.reference,e.party_name,e.payment_method,e.amount_paise,date(e.deleted_at,'+5 hours','+30 minutes'),e.original_snapshot_json,e.original_snapshot_hash,e.entity_id,p.payment_date,CAST(p.amount_paise AS TEXT),p.method,p.reference,p.reversed_at,e.deleted_at,p.status FROM recycle_bin_entries e JOIN payments p ON e.entity_type='PAYMENT' AND p.id=e.entity_id AND p.business_id=e.business_id WHERE e.business_id=?1";

fn map_entry(
    r: &rusqlite::Row<'_>,
) -> rusqlite::Result<(RecycleBinEntry, String, String, String, bool)> {
    Ok((
        RecycleBinEntry {
            id: r.get(0)?,
            transaction_date: r.get(1)?,
            reference: r.get(2)?,
            party_name: r.get(3)?,
            transaction_type: RecycleBinTransactionType::PaymentIn,
            payment_method: r.get(4)?,
            amount_paise: r.get(5)?,
            deleted_on: r.get(6)?,
        },
        r.get(7)?,
        r.get(8)?,
        r.get(9)?,
        r.get::<_, String>(1)? == r.get::<_, String>(10)?
            && r.get::<_, String>(5)? == r.get::<_, String>(11)?
            && r.get::<_, Option<String>>(4)? == Some(r.get::<_, String>(12)?)
            && r.get::<_, String>(2)? == r.get::<_, String>(13)?
            && r.get::<_, Option<String>>(14)? == Some(r.get::<_, String>(15)?)
            && r.get::<_, String>(16)? == "REVERSED",
    ))
}

fn validate(
    row: (RecycleBinEntry, String, String, String, bool),
) -> Result<RecycleBinEntry, String> {
    let (entry, snapshot, hash, original_id, matches_receipt) = row;
    let original: Payment = serde_json::from_str(&snapshot)
        .map_err(|_| "Stored Recycle Bin receipt snapshot is invalid")?;
    if !matches_receipt
        || sqlite::checksum(snapshot.as_bytes()) != hash
        || original.id != original_id
        || original.status != "ACTIVE"
        || original.imported
        || original.payment_date != entry.transaction_date
        || original.amount_paise != entry.amount_paise
        || original.reference != entry.reference
        || original.party_name != entry.party_name
        || Some(original.method) != entry.payment_method
    {
        return Err("Stored Recycle Bin receipt integrity check failed".into());
    }
    Ok(entry)
}

pub(crate) fn entry(c: &Connection, business: &str, id: &str) -> Result<RecycleBinEntry, String> {
    let row = c
        .query_row(
            &format!("{SELECT} AND e.id=?2"),
            params![business, id],
            map_entry,
        )
        .optional()
        .map_err(sqlite::error)?
        .ok_or("Recycle Bin entry was not found in the current business")?;
    validate(row)
}
pub(crate) fn list(
    c: &Connection,
    business: &str,
    filter: &ListFilter,
) -> Result<Vec<RecycleBinEntry>, String> {
    let mut s = c.prepare(&format!("{SELECT} AND (?2 IS NULL OR p.party_id=?2) AND (?3 IS NULL OR date(e.deleted_at,'+5 hours','+30 minutes')>=?3) AND (?4 IS NULL OR date(e.deleted_at,'+5 hours','+30 minutes')<=?4) ORDER BY e.deleted_at DESC,e.id DESC LIMIT ?5 OFFSET ?6")).map_err(sqlite::error)?;
    let rows = s
        .query_map(
            params![
                business,
                filter.party_id,
                filter.from_date,
                filter.to_date,
                filter.limit,
                filter.offset
            ],
            map_entry,
        )
        .map_err(sqlite::error)?;
    rows.map(|row| validate(row.map_err(sqlite::error)?))
        .collect()
}
