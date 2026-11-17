//! Append-only intent storage. The application owns the encompassing financial transaction.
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

pub(crate) fn require_invoice_business(
    c: &Connection,
    business: &str,
    id: &str,
) -> Result<(), String> {
    let found: bool = c
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM invoices WHERE id=?1 AND business_id=?2)",
            params![id, business],
            |r| r.get(0),
        )
        .map_err(sqlite::error)?;
    if !found {
        return Err("Invoice was not found in the current business".into());
    }
    Ok(())
}

pub(crate) fn insert_invoice(
    tx: &Transaction<'_>,
    id: &str,
    key: &str,
    hash: &str,
    reason: &str,
    before: &Invoice,
) -> Result<(), String> {
    let snapshot =
        serde_json::to_string(before).map_err(|_| "Unable to encode original invoice")?;
    tx.execute("INSERT INTO recycle_bin_entries(id,business_id,entity_type,entity_id,deleted_at,reason,idempotency_key,request_hash,original_snapshot_json,original_snapshot_hash,transaction_date,reference,party_name,payment_method,amount_paise) SELECT ?1,business_id,'INVOICE',id,updated_at,?2,?3,?4,?5,?6,invoice_date,invoice_number,party_name_snapshot,NULL,CAST(total_paise AS TEXT) FROM invoices WHERE id=?7 AND business_id=?8", params![id,reason,key,hash,snapshot,sqlite::checksum(snapshot.as_bytes()),before.id,before.business.id]).map_err(sqlite::error)?;
    Ok(())
}

// One event stream: business/date/Party filtering and pagination apply globally.
// Validate against each preserved financial source, never infer trash from status.
const SELECT: &str = r#"SELECT e.id,e.transaction_date,e.reference,e.party_name,e.payment_method,e.amount_paise,
 date(e.deleted_at,'+5 hours','+30 minutes'),e.original_snapshot_json,e.original_snapshot_hash,e.entity_id,e.entity_type,
 CASE e.entity_type WHEN 'PAYMENT' THEN EXISTS(
  SELECT 1 FROM payments p WHERE p.id=e.entity_id AND p.business_id=e.business_id
   AND p.payment_date=e.transaction_date AND CAST(p.amount_paise AS TEXT)=e.amount_paise
   AND p.method=e.payment_method AND p.reference=e.reference AND p.reversed_at=e.deleted_at AND p.status='REVERSED'
 ) WHEN 'INVOICE' THEN EXISTS(
  SELECT 1 FROM invoices i
  JOIN invoice_revisions original ON original.invoice_id=i.id AND original.revision=i.revision-1
  JOIN invoice_revisions cancelled ON cancelled.invoice_id=i.id AND cancelled.revision=i.revision
  JOIN invoice_operations op ON op.invoice_id=i.id AND op.idempotency_key=e.idempotency_key
  WHERE i.id=e.entity_id AND i.business_id=e.business_id AND i.status='CANCELLED'
   AND i.invoice_date=e.transaction_date AND i.invoice_number=e.reference AND i.party_name_snapshot=e.party_name
   AND CAST(i.total_paise AS TEXT)=e.amount_paise AND e.payment_method IS NULL AND i.updated_at=e.deleted_at
   AND original.snapshot_json=e.original_snapshot_json AND original.action IN ('ISSUED','AMENDED')
   AND cancelled.action='CANCELLED' AND cancelled.reason=e.reason
   AND op.request_hash=e.request_hash AND op.snapshot_json=cancelled.snapshot_json
   AND cancelled.snapshot_json=json_set(e.original_snapshot_json,'$.status','CANCELLED','$.revision',i.revision)
   AND json_extract(e.original_snapshot_json,'$.business.id')=i.business_id
   AND json_extract(e.original_snapshot_json,'$.partyId')=i.party_id
   AND NOT EXISTS(SELECT 1 FROM imported_invoice_snapshots s WHERE s.invoice_id=i.id)
   AND NOT EXISTS(SELECT 1 FROM payment_allocations a JOIN payments p ON p.id=a.payment_id WHERE a.invoice_id=i.id AND p.status='ACTIVE')
 ) ELSE 0 END
 FROM recycle_bin_entries e WHERE e.business_id=?1"#;

struct StoredEntry {
    entry: RecycleBinEntry,
    snapshot: String,
    hash: String,
    original_id: String,
    matches_source: bool,
}
fn map_entry(r: &rusqlite::Row<'_>) -> rusqlite::Result<StoredEntry> {
    Ok(StoredEntry {
        entry: RecycleBinEntry {
            id: r.get(0)?,
            transaction_date: r.get(1)?,
            reference: r.get(2)?,
            party_name: r.get(3)?,
            transaction_type: if r.get::<_, String>(10)? == "INVOICE" {
                RecycleBinTransactionType::Sale
            } else {
                RecycleBinTransactionType::PaymentIn
            },
            payment_method: r.get(4)?,
            amount_paise: r.get(5)?,
            deleted_on: r.get(6)?,
        },
        snapshot: r.get(7)?,
        hash: r.get(8)?,
        original_id: r.get(9)?,
        matches_source: r.get(11)?,
    })
}
fn validate(row: StoredEntry) -> Result<RecycleBinEntry, String> {
    let StoredEntry {
        entry,
        snapshot,
        hash,
        original_id,
        matches_source,
    } = row;
    if !matches_source || sqlite::checksum(snapshot.as_bytes()) != hash {
        return Err("Stored Recycle Bin source integrity check failed".into());
    }
    let matches = match entry.transaction_type {
        RecycleBinTransactionType::PaymentIn => {
            let original: Payment = serde_json::from_str(&snapshot)
                .map_err(|_| "Stored Recycle Bin receipt snapshot is invalid")?;
            original.id == original_id
                && original.status == "ACTIVE"
                && !original.imported
                && original.payment_date == entry.transaction_date
                && original.amount_paise == entry.amount_paise
                && original.reference == entry.reference
                && original.party_name == entry.party_name
                && Some(original.method) == entry.payment_method
        }
        RecycleBinTransactionType::Sale => {
            let original: Invoice = serde_json::from_str(&snapshot)
                .map_err(|_| "Stored Recycle Bin invoice snapshot is invalid")?;
            original.id == original_id
                && original.status == "ISSUED"
                && original.imported.is_none()
                && original.invoice_date == entry.transaction_date
                && original.total_paise == entry.amount_paise
                && original.invoice_number == entry.reference
                && original.party_name == entry.party_name
                && original.received_paise == "0"
                && original.balance_paise == original.total_paise
                && entry.payment_method.is_none()
        }
    };
    if !matches {
        return Err("Stored Recycle Bin snapshot integrity check failed".into());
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
    filter: &RecycleBinFilter,
) -> Result<Vec<RecycleBinEntry>, String> {
    let entity_type = filter.transaction_type.as_ref().map(|kind| match kind {
        RecycleBinTransactionType::Sale => "INVOICE",
        RecycleBinTransactionType::PaymentIn => "PAYMENT",
    });
    let search = filter.search.as_deref().unwrap_or("").trim().to_lowercase();
    // SQLite's built-in lower() only folds ASCII. Match Unicode in Rust BEFORE
    // offset/limit, streaming the ordered query until this matching page is full.
    // Without search SQLite retains its indexed, bounded pagination path.
    let mut s = c.prepare(&format!("{SELECT} AND (?2 IS NULL OR CASE e.entity_type WHEN 'PAYMENT' THEN (SELECT party_id FROM payments WHERE id=e.entity_id AND business_id=e.business_id) WHEN 'INVOICE' THEN (SELECT party_id FROM invoices WHERE id=e.entity_id AND business_id=e.business_id) END=?2) AND (?3 IS NULL OR date(e.deleted_at,'+5 hours','+30 minutes')>=?3) AND (?4 IS NULL OR date(e.deleted_at,'+5 hours','+30 minutes')<=?4) AND (?5 IS NULL OR e.entity_type=?5) ORDER BY e.deleted_at DESC,e.id DESC LIMIT ?6 OFFSET ?7")).map_err(sqlite::error)?;
    let rows = s
        .query_map(
            params![
                business,
                filter.party_id,
                filter.from_date,
                filter.to_date,
                entity_type,
                if search.is_empty() { filter.limit } else { -1 },
                if search.is_empty() { filter.offset } else { 0 }
            ],
            map_entry,
        )
        .map_err(sqlite::error)?;
    let mut matched = 0;
    let mut entries = Vec::new();
    for row in rows {
        let entry = validate(row.map_err(sqlite::error)?)?;
        if !search.is_empty() {
            if !entry.party_name.to_lowercase().contains(&search)
                && !entry.reference.to_lowercase().contains(&search)
            {
                continue;
            }
            matched += 1;
            if matched <= filter.offset {
                continue;
            }
        }
        entries.push(entry);
        if entries.len() as i64 >= filter.limit {
            break;
        }
    }
    Ok(entries)
}
