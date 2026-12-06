//! Read-only, same-schema reconciliation of verified standalone snapshots.
//!
//! No runtime authority: this comparison does not select a workspace, clear a
//! restart checkpoint, replace a database, prove independent recovery media,
//! or authorize installation. The caller must hold native/process ownership
//! and supply the expected protected baseline manifest.

use crate::{
    application::backups::{validate_directory, BackupManifest, DATABASE_FILE},
    infrastructure::sqlite,
};
use rusqlite::{types::ValueRef, Connection, OpenFlags};
use sha2::{Digest, Sha256};
use std::{fs, path::Path};

const MAX_ROWS_PER_TABLE: usize = 1_000_000;
type SchemaEntry = (String, String, String, Option<String>);

#[derive(Debug, PartialEq, Eq)]
pub struct Reconciliation {
    pub tables: usize,
    pub rows: u64,
}

/// Compare every stored value and schema object, not only row counts or sums.
/// Row digests are sorted as a multiset, independent of SQLite physical layout.
/// Refuse unknown schema, changed manifest, unsupported table types or capacity
/// limits; no writes to either snapshot are permitted.
pub fn reconcile_verified_copies(
    baseline: &Path,
    expected: &BackupManifest,
    candidate: &Path,
) -> Result<Reconciliation, String> {
    let baseline = fs::canonicalize(baseline).map_err(|_| "Baseline unavailable")?;
    let candidate = fs::canonicalize(candidate).map_err(|_| "Candidate unavailable")?;
    if baseline == candidate {
        return Err("Reconciliation requires two separate snapshot directories".into());
    }
    if expected.schema_version != sqlite::SCHEMA_VERSION
        || validate_directory(&baseline)? != *expected
    {
        return Err("Protected baseline manifest mismatch".into());
    }
    let candidate_manifest = validate_directory(&candidate)?;
    if candidate_manifest.schema_version != expected.schema_version {
        return Err("Same-schema reconciliation required".into());
    }
    let left = read_only(&baseline)?;
    let right = read_only(&candidate)?;
    let result = compare(&left, &right)?;
    drop(left);
    drop(right);
    if validate_directory(&baseline)? != *expected
        || validate_directory(&candidate)? != candidate_manifest
    {
        return Err("Snapshot changed during reconciliation".into());
    }
    Ok(result)
}

fn read_only(directory: &Path) -> Result<Connection, String> {
    let connection = sqlite::open_file(
        &directory.join(DATABASE_FILE),
        OpenFlags::SQLITE_OPEN_READ_ONLY,
    )?;
    connection
        .execute_batch("PRAGMA trusted_schema = OFF; PRAGMA query_only = ON; BEGIN DEFERRED;")
        .map_err(sqlite::error)?;
    sqlite::validate_database_version(&connection, sqlite::SCHEMA_VERSION)?;
    Ok(connection)
}

fn schema(connection: &Connection) -> Result<Vec<SchemaEntry>, String> {
    let mut stmt = connection.prepare(
        "SELECT type, name, tbl_name, sql FROM sqlite_schema ORDER BY type COLLATE BINARY, name COLLATE BINARY, tbl_name COLLATE BINARY"
    ).map_err(sqlite::error)?;
    let entries = stmt
        .query_map([], |row| {
            Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?))
        })
        .map_err(sqlite::error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(sqlite::error)?;
    // Do not run virtual tables or their shadow tables during comparison.
    let mut stmt = connection
        .prepare("PRAGMA main.table_list")
        .map_err(sqlite::error)?;
    let mut rows = stmt.query([]).map_err(sqlite::error)?;
    while let Some(row) = rows.next().map_err(sqlite::error)? {
        let kind: String = row.get(2).map_err(sqlite::error)?;
        if kind != "table" && kind != "view" {
            return Err("Unsupported table type during reconciliation".into());
        }
    }
    Ok(entries)
}

fn compare(left: &Connection, right: &Connection) -> Result<Reconciliation, String> {
    let entries = schema(left)?;
    if entries != schema(right)? {
        return Err("Database schema differs during reconciliation".into());
    }
    let mut result = Reconciliation { tables: 0, rows: 0 };
    for (kind, name, _, _) in entries {
        if kind != "table" {
            continue;
        }
        let (left_count, left_hash) = table_digest(left, &name)?;
        let (right_count, right_hash) = table_digest(right, &name)?;
        if left_count != right_count || left_hash != right_hash {
            return Err(format!("Stored records differ in table {name}"));
        }
        result.tables += 1;
        result.rows = result
            .rows
            .checked_add(left_count as u64)
            .ok_or("Row count overflow")?;
    }
    if result.tables == 0 {
        return Err("No tables to reconcile".into());
    }
    Ok(result)
}

fn table_digest(connection: &Connection, table: &str) -> Result<(usize, [u8; 32]), String> {
    // SQLite identifier quoting, not interpolation of raw SQL or data.
    let quoted = format!("\"{}\"", table.replace('"', "\"\""));
    let mut statement = connection
        .prepare(&format!("SELECT * FROM main.{quoted}"))
        .map_err(sqlite::error)?;
    let columns = statement.column_count();
    let mut rows = statement.query([]).map_err(sqlite::error)?;
    let mut digests: Vec<[u8; 32]> = Vec::new();
    while let Some(row) = rows.next().map_err(sqlite::error)? {
        if digests.len() >= MAX_ROWS_PER_TABLE {
            return Err(format!("Reconciliation capacity exceeded in table {table}"));
        }
        let mut digest = Sha256::new();
        digest.update((columns as u64).to_be_bytes());
        for index in 0..columns {
            match row.get_ref(index).map_err(sqlite::error)? {
                ValueRef::Null => digest.update([0]),
                ValueRef::Integer(value) => {
                    digest.update([1]);
                    digest.update(value.to_be_bytes());
                }
                ValueRef::Real(value) => {
                    digest.update([2]);
                    digest.update(value.to_bits().to_be_bytes());
                }
                ValueRef::Text(value) => {
                    digest.update([3]);
                    digest.update((value.len() as u64).to_be_bytes());
                    digest.update(value);
                }
                ValueRef::Blob(value) => {
                    digest.update([4]);
                    digest.update((value.len() as u64).to_be_bytes());
                    digest.update(value);
                }
            }
        }
        digests.push(digest.finalize().into());
    }
    digests.sort_unstable();
    let mut digest = Sha256::new();
    digest.update((digests.len() as u64).to_be_bytes());
    for row in &digests {
        digest.update(row);
    }
    Ok((digests.len(), digest.finalize().into()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::application::backups::{BackupResult, RESTORE_CONFIRMATION};
    use crate::{
        Backend, BusinessInput, DiscountInput, InvoiceInput, ItemInput, LineInput, PartyInput,
        PaymentAllocation, PaymentInput, ReversePaymentInput,
    };

    fn populated(path: &Path) -> (Backend, String) {
        let db = Backend::open(path).unwrap();
        db.save_business(BusinessInput {
            name: "Synthetic update shop".into(),
            address: "".into(),
            phone: "".into(),
        })
        .unwrap();
        let party = db
            .create_party(PartyInput {
                creation: None,
                city: "".into(),
                name: "Synthetic party".into(),
                address: "".into(),
                phone: "".into(),
            })
            .unwrap();
        let item = db
            .create_item(ItemInput {
                name: "Synthetic item".into(),
                unit: "kg".into(),
                sale_rate_paise: "420".into(),
                qty_precision: 3,
                brand: "".into(),
                packing: "".into(),
            })
            .unwrap();
        let mut input = InvoiceInput {
            idempotency_key: "update-invoice".into(),
            party_id: party.id.clone(),
            invoice_date: "2026-10-15".into(),
            due_date: None,
            notes: "Synthetic".into(),
            lines: vec![LineInput {
                item_id: item.id,
                packs: "".into(),
                qty: "25".into(),
                rate_paise: "420".into(),
            }],
            discount: DiscountInput {
                kind: "AMOUNT".into(),
                value: "0".into(),
            },
            received_paise: "0".into(),
            payment_method: "Cash".into(),
            editor_state: None,
        };
        let invoice = db.create_invoice(input.clone()).unwrap();
        let receipt = db
            .create_payment(PaymentInput {
                opening_allocations: vec![],
                idempotency_key: "update-receipt".into(),
                party_id: party.id,
                payment_date: "2026-10-16".into(),
                amount_paise: "2500".into(),
                method: "UPI".into(),
                reference: "".into(),
                notes: "Synthetic receipt".into(),
                allocations: vec![PaymentAllocation {
                    invoice_id: invoice.id.clone(),
                    amount_paise: "2500".into(),
                }],
            })
            .unwrap();
        assert_eq!(db.get_invoice(&invoice.id).unwrap().balance_paise, "8000");
        input.idempotency_key = "update-draft".into();
        db.save_draft(input).unwrap();
        (db, receipt.id)
    }
    fn snapshot(db: &Backend, path: &Path) -> BackupResult {
        db.create_backup(path.to_str().unwrap().into()).unwrap()
    }
    fn verify(base: &BackupResult, candidate: &BackupResult) -> Result<Reconciliation, String> {
        reconcile_verified_copies(
            Path::new(&base.directory),
            &base.manifest,
            Path::new(&candidate.directory),
        )
    }

    #[test]
    fn update_reconciliation_matches_all_tables_after_independent_snapshot() {
        let dir = tempfile::tempdir().unwrap();
        let (db, _) = populated(&dir.path().join("source.sqlite3"));
        let base = snapshot(&db, &dir.path().join("baseline"));
        let restored = db
            .restore_backup(
                base.directory.clone(),
                dir.path().join("restored").to_str().unwrap().into(),
                RESTORE_CONFIRMATION.into(),
            )
            .unwrap();
        let copy = Backend::open(Path::new(&restored.directory).join(DATABASE_FILE)).unwrap();
        let post = snapshot(&copy, &dir.path().join("post-restart"));
        let result = verify(&base, &post).unwrap();
        assert_eq!(result.tables, 29);
        assert!(result.rows > 20);
        assert_eq!(
            validate_directory(Path::new(&base.directory)).unwrap(),
            base.manifest
        );
        assert_eq!(
            validate_directory(Path::new(&post.directory)).unwrap(),
            post.manifest
        );
    }

    #[test]
    fn update_reconciliation_detects_same_count_numbering_change_and_receipt_reversal() {
        let dir = tempfile::tempdir().unwrap();
        let db_path = dir.path().join("source.sqlite3");
        let (db, receipt) = populated(&db_path);
        let base = snapshot(&db, &dir.path().join("baseline"));
        // Fault injection only in a disposable fixture. No application policy changes.
        let connection = Connection::open(&db_path).unwrap();
        assert_eq!(
            connection
                .execute(
                    "UPDATE invoice_series SET next_sequence = next_sequence + 1",
                    []
                )
                .unwrap(),
            1
        );
        drop(connection);
        let changed = snapshot(&db, &dir.path().join("changed"));
        assert!(verify(&base, &changed)
            .unwrap_err()
            .contains("invoice_series"));
        db.reverse_payment(ReversePaymentInput {
            payment_id: receipt,
            idempotency_key: "update-reverse".into(),
            reason: "Synthetic change".into(),
        })
        .unwrap();
        let reversed = snapshot(&db, &dir.path().join("reversed"));
        assert!(verify(&changed, &reversed).is_err());
    }

    #[test]
    fn update_reconciliation_refuses_changed_manifest_and_same_directory() {
        let dir = tempfile::tempdir().unwrap();
        let (db, _) = populated(&dir.path().join("source.sqlite3"));
        let base = snapshot(&db, &dir.path().join("baseline"));
        let candidate = snapshot(&db, &dir.path().join("candidate"));
        assert!(verify(&base, &base).is_err());
        let mut bad = base.clone();
        bad.manifest.database_sha256 = "0".repeat(64);
        assert!(verify(&bad, &candidate).is_err());
        fs::write(
            Path::new(&candidate.directory).join(DATABASE_FILE),
            b"changed",
        )
        .unwrap();
        assert!(verify(&base, &candidate).is_err());
    }

    #[test]
    fn update_reconciliation_hashes_types_boundaries_duplicates_and_order() {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch("CREATE TABLE a(x,y); CREATE TABLE b(x,y); INSERT INTO a VALUES (1,'23'), (NULL,x'0102'), (1,'23'); INSERT INTO b VALUES (NULL,x'0102'), (1,'23'), (1,'23');").unwrap();
        assert_eq!(
            table_digest(&db, "a").unwrap(),
            table_digest(&db, "b").unwrap()
        );
        db.execute_batch("UPDATE b SET x='1' WHERE rowid=2")
            .unwrap();
        assert_ne!(
            table_digest(&db, "a").unwrap(),
            table_digest(&db, "b").unwrap()
        );
        db.execute_batch("UPDATE b SET x=1 WHERE rowid=2; DELETE FROM b WHERE rowid=3")
            .unwrap();
        assert_ne!(
            table_digest(&db, "a").unwrap(),
            table_digest(&db, "b").unwrap()
        );
    }
}
