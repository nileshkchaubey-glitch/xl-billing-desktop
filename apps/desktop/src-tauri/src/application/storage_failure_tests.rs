//! Controlled failures on newly created synthetic databases only. No production
//! fault switch, volume filling, network change or normal-profile ACL change.
//! Keep fixture names short: Windows sandbox TEMP roots can already be long.
use super::{dto::*, Backend};
use rusqlite::{types::Value, Connection};
use std::{fs, path::Path};

fn fixture(path: &Path) -> (Backend, InvoiceInput) {
    let db = Backend::open(path).unwrap();
    db.save_business(BusinessInput {
        name: "Synthetic Storage Recovery".into(),
        address: "".into(),
        phone: "".into(),
    })
    .unwrap();
    let party = db
        .create_party(PartyInput {
            party_type: Default::default(),
            creation: None,
            name: "Synthetic Recovery Party".into(),
            phone: "".into(),
            address: "".into(),
            city: "".into(),
        })
        .unwrap();
    let item = db
        .create_item(ItemInput {
            name: "Synthetic Recovery Item".into(),
            unit: "pcs".into(),
            sale_rate_paise: "420".into(),
            qty_precision: 0,
            brand: "".into(),
            packing: "".into(),
        })
        .unwrap();
    let input = InvoiceInput {
        idempotency_key: "storage-retry".into(),
        party_id: party.id,
        invoice_date: "2026-10-21".into(),
        due_date: None,
        notes: "Preserve synthetic operator input".into(),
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
        received_paise: "2500".into(),
        payment_method: "Cash".into(),
        editor_state: None,
    };
    (db, input)
}

fn snapshot(c: &Connection) -> Vec<(String, Vec<Vec<Value>>)> {
    let tables: Vec<String> = c
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
        .unwrap()
        .query_map([], |r| r.get(0))
        .unwrap()
        .collect::<Result<_, _>>()
        .unwrap();
    tables
        .into_iter()
        .map(|name| {
            let mut statement = c
                .prepare(&format!(
                    "SELECT * FROM \"{}\" ORDER BY rowid",
                    name.replace('"', "\"\"")
                ))
                .unwrap();
            let columns = statement.column_count();
            let rows = statement
                .query_map([], |r| (0..columns).map(|i| r.get(i)).collect())
                .unwrap()
                .collect::<Result<_, _>>()
                .unwrap();
            (name, rows)
        })
        .collect()
}

#[test]
fn sqlite_full_at_final_draft_clear_rolls_back_every_write_and_retries_without_duplicates() {
    let root = tempfile::Builder::new()
        .prefix("xl-syn-")
        .tempdir()
        .unwrap();
    let path = root.path().join("synthetic.sqlite3");
    let (db, input) = fixture(&path);
    let mut previous = input.clone();
    previous.idempotency_key = "storage-previous".into();
    previous.received_paise = "2000".into();
    db.create_invoice(previous).unwrap();
    db.save_draft(input.clone()).unwrap();
    let full_trigger = "CREATE TEMP TRIGGER storage_full AFTER DELETE ON main.invoice_drafts BEGIN
             SELECT CASE WHEN
                 (SELECT count(*) FROM invoices)=2 AND
                 (SELECT count(*) FROM invoice_lines)=2 AND
                 (SELECT count(*) FROM payments)=2 AND
                 (SELECT count(*) FROM payment_allocations)=2 AND
                 (SELECT count(*) FROM invoice_revisions)=2 AND
                 (SELECT count(*) FROM audit_events WHERE action='INITIAL_RECEIPT')=2 AND
                 (SELECT count(*) FROM audit_events WHERE entity_type='invoice' AND action='ISSUED')=2
               THEN 1 ELSE RAISE(ABORT, 'Storage test did not reach final draft clearance') END;
             INSERT INTO storage_pressure VALUES(zeroblob(1048576));
             END;";
    let (before, old_limit) = {
        let c = db.connection().unwrap();
        c.execute_batch("CREATE TABLE storage_pressure(payload BLOB);")
            .unwrap();
        let old_limit: i64 = c
            .query_row("PRAGMA max_page_count", [], |r| r.get(0))
            .unwrap();
        let pages: i64 = c.query_row("PRAGMA page_count", [], |r| r.get(0)).unwrap();
        let ceiling: i64 = c
            .query_row(&format!("PRAGMA max_page_count={}", pages + 16), [], |r| {
                r.get(0)
            })
            .unwrap();
        // First prove ALL normal writes fit under this SAME page ceiling and
        // reach final draft clearance, rather than accepting an earlier FULL.
        c.execute_batch(&full_trigger.replace(
            "INSERT INTO storage_pressure VALUES(zeroblob(1048576));",
            "SELECT RAISE(ABORT, 'Storage final-clear reached sentinel');",
        ))
        .unwrap();
        println!("Real SQLite page ceiling: {pages} current / {ceiling} maximum; pressure bounded to 1 MiB");
        (snapshot(&c), old_limit)
    };
    assert!(db
        .create_invoice(input.clone())
        .unwrap_err()
        .contains("Storage final-clear reached sentinel"));
    {
        let c = db.connection().unwrap();
        assert_eq!(snapshot(&c), before);
        c.execute_batch("DROP TRIGGER storage_full;").unwrap();
        c.execute_batch(full_trigger).unwrap();
    }
    let error = db.create_invoice(input.clone()).unwrap_err();
    assert_eq!(
        error,
        "The disk is full. Your invoice was not saved. Free disk space and retry."
    );
    {
        let c = db.connection().unwrap();
        assert!(
            c.is_autocommit(),
            "failed transaction must release its write lock"
        );
        assert_eq!(
            snapshot(&c),
            before,
            "every table, including draft/audit/series, must match"
        );
        c.execute_batch(&format!(
            "DROP TRIGGER storage_full; PRAGMA max_page_count={old_limit};"
        ))
        .unwrap();
    }
    assert_eq!(
        serde_json::to_value(db.bootstrap().unwrap().draft.unwrap()).unwrap(),
        serde_json::to_value(&input).unwrap()
    );
    assert_eq!(db.health().unwrap().integrity, "ok");
    // Independently reopen to verify persisted draft recovery, then retry on
    // the ORIGINAL Backend to prove its connection remains usable as well.
    let reopened = Backend::open(&path).unwrap();
    assert_eq!(
        serde_json::to_value(reopened.bootstrap().unwrap().draft.unwrap()).unwrap(),
        serde_json::to_value(&input).unwrap()
    );
    drop(reopened);
    let invoice = db.create_invoice(input.clone()).unwrap();
    assert!(invoice.invoice_number.ends_with("000002"));
    assert_eq!(invoice.received_paise, "2500");
    assert_eq!(invoice.balance_paise, "8000");
    let after = {
        let c = db.connection().unwrap();
        for table in [
            "invoices",
            "invoice_lines",
            "payments",
            "payment_allocations",
            "invoice_revisions",
        ] {
            let count: i64 = c
                .query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r.get(0))
                .unwrap();
            assert_eq!(count, 2, "exactly one retried record in {table}");
        }
        let sequence: i64 = c
            .query_row("SELECT next_sequence FROM invoice_series", [], |r| r.get(0))
            .unwrap();
        assert_eq!(sequence, 3);
        let after = snapshot(&c);
        let audit_count = |tables: &Vec<(String, Vec<Vec<Value>>)>| {
            tables
                .iter()
                .find(|(name, _)| name == "audit_events")
                .unwrap()
                .1
                .len()
        };
        assert_eq!(audit_count(&after), audit_count(&before) + 2);
        after
    };
    assert_eq!(db.create_invoice(input).unwrap().id, invoice.id);
    assert_eq!(
        snapshot(&db.connection().unwrap()),
        after,
        "replay creates no duplicate or audit"
    );
    let state = db.bootstrap().unwrap();
    assert_eq!(state.invoices.len(), 2);
    assert!(state.draft.is_none());
    assert_eq!(state.parties[0].outstanding_paise, "16500");
    let health = db.health().unwrap();
    assert_eq!(health.integrity, "ok");
    assert_eq!(health.foreign_key_violations, 0);
    drop(db);
    let reopened = Backend::open(path).unwrap();
    assert_eq!(snapshot(&reopened.connection().unwrap()), after);
    println!("PASS: real SQLITE_FULL after staged financial/audit writes; exact rollback, prior draft/restart, number 000002, retry/replay/restart reconciliation");
}

fn backup_bytes(directory: &str) -> Vec<(String, Vec<u8>)> {
    let mut files: Vec<_> = fs::read_dir(directory)
        .unwrap()
        .map(|entry| {
            let entry = entry.unwrap();
            (
                entry.file_name().to_string_lossy().into_owned(),
                fs::read(entry.path()).unwrap(),
            )
        })
        .collect();
    files.sort_by(|a, b| a.0.cmp(&b.0));
    files
}

#[test]
fn unavailable_backup_destination_preserves_verified_copy_and_retries_after_folder_returns() {
    let root = tempfile::Builder::new()
        .prefix("xl-syn-")
        .tempdir()
        .unwrap();
    let path = root.path().join("synthetic.sqlite3");
    let (db, input) = fixture(&path);
    db.create_invoice(input).unwrap();
    let first = db
        .create_manual_backup(Some(root.path().to_str().unwrap().into()))
        .unwrap();
    let protected = backup_bytes(&first.directory);
    let before = snapshot(&db.connection().unwrap());
    let missing = root.path().join("missing");
    let error = db
        .create_manual_backup(Some(missing.to_str().unwrap().into()))
        .unwrap_err();
    assert_eq!(
        error,
        format!(
            "Backup folder not found: {}. Choose a folder in Settings → Backup & Restore, then try again.",
            missing.display()
        )
    );
    assert_eq!(snapshot(&db.connection().unwrap()), before);
    assert_eq!(backup_bytes(&first.directory), protected);
    assert_eq!(
        db.backup_status().unwrap().last_backup.unwrap().directory,
        first.directory
    );
    // Restore-test copies keep their own wording; only backups name the folder.
    assert_eq!(
        db.restore_backup_in(
            first.directory.clone(),
            missing.to_str().unwrap().into(),
            "RESTORE TO NEW TEST PROFILE".into(),
        )
        .unwrap_err(),
        "Choose an existing destination folder that you can write to"
    );
    fs::create_dir(&missing).unwrap();
    let second = db
        .create_manual_backup(Some(missing.to_str().unwrap().into()))
        .unwrap();
    assert_ne!(first.directory, second.directory);
    assert_eq!(
        db.validate_backup(second.directory.clone()).unwrap(),
        second.manifest
    );
    assert_eq!(backup_bytes(&first.directory), protected);
    drop(db);
    let reopened = Backend::open(path).unwrap();
    assert_eq!(
        reopened
            .backup_status()
            .unwrap()
            .last_backup
            .unwrap()
            .directory,
        second.directory
    );
    assert_eq!(reopened.bootstrap().unwrap().invoices.len(), 1);
    println!("PASS: real unavailable local folder, actionable error, exact prior data/verified backup preservation, successful retry and restart");
}

#[cfg(windows)]
struct DeniedDirectory<'a> {
    path: &'a Path,
    sid: String,
    restored: bool,
}

#[cfg(windows)]
impl DeniedDirectory<'_> {
    fn change_acl(&self, operation: &str, rule: &str) -> Result<(), String> {
        let result = std::process::Command::new("icacls.exe")
            .arg(self.path)
            .args([operation, rule])
            .output()
            .map_err(|error| format!("could not start icacls {operation}: {error}"))?;
        if !result.status.success() {
            return Err(format!(
                "icacls {operation} exited with {}\nstdout: {}\nstderr: {}",
                result.status,
                String::from_utf8_lossy(&result.stdout).trim(),
                String::from_utf8_lossy(&result.stderr).trim()
            ));
        }
        Ok(())
    }

    fn deny_writes(&self) -> Result<(), String> {
        self.change_acl("/deny", &format!("*{}:(WD,AD)", self.sid))
    }

    fn remove_denial(&self) -> Result<(), String> {
        self.change_acl("/remove:d", &format!("*{}", self.sid))
    }

    fn restore(mut self) -> Result<(), String> {
        self.remove_denial()?;
        self.restored = true;
        Ok(())
    }
}

#[cfg(windows)]
impl Drop for DeniedDirectory<'_> {
    fn drop(&mut self) {
        use std::io::Write;

        // Preserve the primary failure if cleanup also fails during unwinding.
        if self.restored {
            return;
        }
        if let Err(error) = self.remove_denial() {
            let _ = writeln!(
                std::io::stderr().lock(),
                "could not remove test-only deny ACE: {error}"
            );
        }
    }
}

#[cfg(windows)]
#[test]
fn windows_denied_backup_fixture_preserves_setup_failure_when_cleanup_also_fails() {
    let root = tempfile::Builder::new()
        .prefix("xl-syn-")
        .tempdir()
        .unwrap();
    let missing = root.path().join("missing");
    let failure = std::panic::catch_unwind(|| {
        let guard = DeniedDirectory {
            path: &missing,
            sid: "S-1-5-18".into(),
            restored: false,
        };
        guard.deny_writes().expect("controlled denial setup failed");
    })
    .expect_err("the missing test directory must fail ACL setup");
    let message = failure.downcast_ref::<String>().unwrap();
    assert!(message.contains("controlled denial setup failed"));
    assert!(message.contains("icacls /deny exited"));
    assert!(!missing.exists());
}

#[cfg(windows)]
#[test]
fn windows_denied_backup_destination_preserves_last_success_and_retries_after_access_restored() {
    use std::process::Command;
    let root = tempfile::Builder::new()
        .prefix("xl-syn-")
        .tempdir()
        .unwrap();
    let path = root.path().join("synthetic.sqlite3");
    let (db, input) = fixture(&path);
    db.create_invoice(input).unwrap();
    let first = db
        .create_manual_backup(Some(root.path().to_str().unwrap().into()))
        .unwrap();
    let protected = backup_bytes(&first.directory);
    let before = snapshot(&db.connection().unwrap());
    let denied = root.path().join("denied");
    fs::create_dir(&denied).unwrap();
    let identity = Command::new("whoami.exe")
        .args(["/user", "/fo", "csv", "/nh"])
        .output()
        .unwrap();
    assert!(identity.status.success());
    let sid = String::from_utf8(identity.stdout)
        .unwrap()
        .trim()
        .split(',')
        .nth(1)
        .unwrap()
        .trim_matches('"')
        .to_string();
    assert!(sid.starts_with("S-1-"));
    // Deny only add-file/add-subdirectory on this newly created empty leaf.
    // No inherited ACL, existing profile, account or Windows setting changes.
    let guard = DeniedDirectory {
        path: &denied,
        sid,
        restored: false,
    };
    guard
        .deny_writes()
        .expect("cannot establish controlled Windows denial");
    let os_error = fs::create_dir(denied.join("denial-probe")).unwrap_err();
    assert_eq!(os_error.kind(), std::io::ErrorKind::PermissionDenied);
    assert_eq!(os_error.raw_os_error(), Some(5));
    let error = db
        .create_manual_backup(Some(denied.to_str().unwrap().into()))
        .unwrap_err();
    assert!(
        error.contains("writable folder"),
        "actionable error: {error}"
    );
    assert_eq!(snapshot(&db.connection().unwrap()), before);
    assert_eq!(backup_bytes(&first.directory), protected);
    assert_eq!(
        db.backup_status().unwrap().last_backup.unwrap().directory,
        first.directory
    );
    assert_eq!(fs::read_dir(&denied).unwrap().count(), 0);
    guard
        .restore()
        .expect("must remove test-only deny ACE before retry");
    let second = db
        .create_manual_backup(Some(denied.to_str().unwrap().into()))
        .unwrap();
    assert_eq!(
        db.validate_backup(second.directory.clone()).unwrap(),
        second.manifest
    );
    assert_eq!(backup_bytes(&first.directory), protected);
    drop(db);
    let reopened = Backend::open(path).unwrap();
    assert_eq!(
        reopened
            .backup_status()
            .unwrap()
            .last_backup
            .unwrap()
            .directory,
        second.directory
    );
    assert_eq!(reopened.bootstrap().unwrap().invoices.len(), 1);
    println!("PASS: actual Windows ERROR_ACCESS_DENIED (5), unchanged previous data/verified backup, access restored on test-only leaf, verified retry/restart");
}
