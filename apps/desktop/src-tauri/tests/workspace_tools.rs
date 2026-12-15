//! Synthetic manual openings and customer backup/recovery regressions.
use rusqlite::{params, Connection};
use std::{ffi::OsString, fs, path::Path};
use xl_billing_core::{workspace::Workspace, *};
const DB: &str = "xl-billing-test-profile.sqlite3";
fn day() -> String {
    chrono::Utc::now()
        .with_timezone(&chrono::FixedOffset::east_opt(19800).unwrap())
        .format("%Y-%m-%d")
        .to_string()
}
fn fixture(path: &Path) -> Backend {
    let db = Backend::open(path).unwrap();
    db.save_business(BusinessInput {
        name: "Synthetic Workspace Tools".into(),
        phone: "".into(),
        address: "Fictional".into(),
    })
    .unwrap();
    db
}
fn party(name: &str, amount: &str, key: &str) -> PartyInput {
    PartyInput {
        party_type: Default::default(),
        name: name.into(),
        phone: "".into(),
        address: "".into(),
        city: "".into(),
        creation: Some(PartyCreation {
            idempotency_key: key.into(),
            opening_balance_paise: amount.into(),
            opening_date: day(),
        }),
    }
}
fn count(c: &Connection, table: &str) -> i64 {
    c.query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r.get(0))
        .unwrap()
}
fn report(kind: &str, id: &str) -> ReportFilter {
    ReportFilter {
        kind: kind.into(),
        party_id: Some(id.into()),
        from_date: None,
        to_date: None,
        as_of_date: day(),
        offset: 0,
        limit: 100,
    }
}
#[test]
fn zero_and_positive_openings_share_authoritative_reports_receipts_reversal_and_restart() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join(DB);
    let db = fixture(&path);
    let zero = db
        .create_party(party("Synthetic Zero", "0", "zero"))
        .unwrap();
    assert_eq!(zero.outstanding_paise, "0");
    assert!(db
        .list_opening_receivables(Some(zero.id))
        .unwrap()
        .is_empty());
    let input = party("Synthetic Exact", "123457", "exact");
    let customer = db.create_party(input.clone()).unwrap();
    assert_eq!(customer.outstanding_paise, "123457");
    assert_eq!(db.create_party(input.clone()).unwrap().id, customer.id);
    let mut changed = input;
    changed.creation.as_mut().unwrap().opening_balance_paise = "123458".into();
    assert!(db
        .create_party(changed)
        .unwrap_err()
        .contains("different data"));
    let opening = db
        .list_opening_receivables(Some(customer.id.clone()))
        .unwrap()
        .remove(0);
    assert_eq!(opening.source, "MANUAL");
    assert!(opening.batch_id.is_none());
    assert_eq!(opening.cutoff_date, day());
    for kind in ["RECEIVABLES", "STATEMENT", "AGING"] {
        assert_eq!(
            db.financial_report(report(kind, &customer.id))
                .unwrap()
                .balance_paise,
            "123457"
        );
    }
    assert_eq!(
        db.financial_report(report("SALES", &customer.id))
            .unwrap()
            .debit_paise,
        "0"
    );
    let pay = PaymentInput {
        idempotency_key: "manual-receipt".into(),
        party_id: customer.id.clone(),
        payment_date: day(),
        amount_paise: "23457".into(),
        method: "Cash".into(),
        reference: "Synthetic partial".into(),
        notes: "".into(),
        allocations: vec![],
        opening_allocations: vec![OpeningAllocation {
            opening_receivable_id: opening.id.clone(),
            amount_paise: "23457".into(),
        }],
    };
    let receipt = db.create_payment(pay.clone()).unwrap();
    assert_eq!(db.create_payment(pay).unwrap().id, receipt.id);
    assert_eq!(
        db.financial_report(report("STATEMENT", &customer.id))
            .unwrap()
            .balance_paise,
        "100000"
    );
    db.reverse_payment(ReversePaymentInput {
        payment_id: receipt.id,
        idempotency_key: "reverse-manual".into(),
        reason: "Synthetic reversal".into(),
    })
    .unwrap();
    assert_eq!(
        db.list_opening_receivables(Some(customer.id.clone()))
            .unwrap()[0]
            .balance_paise,
        "123457"
    );
    db.correct_opening_receivable(OpeningCorrectionInput {
        id: opening.id.clone(),
        expected_revision: 1,
        amount_paise: "123400".into(),
        reason: "Audited synthetic correction".into(),
        idempotency_key: "correction".into(),
    })
    .unwrap();
    drop(db);
    let reopened = Backend::open(&path).unwrap();
    assert_eq!(
        reopened
            .create_party(party("Synthetic Exact", "123457", "exact"))
            .unwrap()
            .outstanding_paise,
        "123400"
    );
    let sql = Connection::open(&path).unwrap();
    assert_eq!(count(&sql, "parties"), 2);
    assert_eq!(count(&sql, "opening_receivables"), 1);
    assert_eq!(count(&sql, "import_batches"), 0);
    assert!(sql
        .execute(
            "UPDATE opening_receivables SET source='LEGACY' WHERE id=?1",
            [opening.id]
        )
        .is_err());
    assert_eq!(
        sql.query_row(
            "SELECT count(*) FROM audit_events WHERE action='MANUAL_CREATED'",
            [],
            |r| r.get::<_, i64>(0)
        )
        .unwrap(),
        1
    );
}
#[test]
fn invalid_duplicate_concurrent_and_audit_failure_cannot_leave_partial_manual_debt() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join(DB);
    let db = fixture(&path);
    for amount in ["-1", "1.23", "9223372036854775808", ""] {
        assert!(db
            .create_party(party("Synthetic Invalid", amount, "invalid"))
            .is_err());
    }
    let mut future = party("Synthetic Future", "100", "future");
    future.creation.as_mut().unwrap().opening_date = "9998-01-01".into();
    assert!(db.create_party(future).is_err());
    let sql = Connection::open(&path).unwrap();
    sql.execute_batch("CREATE TRIGGER synthetic_fail_manual BEFORE INSERT ON audit_events WHEN NEW.action='MANUAL_CREATED' BEGIN SELECT RAISE(ABORT,'synthetic audit failure'); END;").unwrap();
    let input = party("Synthetic Atomic", "50001", "atomic");
    assert!(db.create_party(input.clone()).is_err());
    for table in [
        "parties",
        "opening_receivables",
        "opening_versions",
        "party_creation_operations",
    ] {
        assert_eq!(count(&sql, table), 0);
    }
    sql.execute_batch("DROP TRIGGER synthetic_fail_manual;")
        .unwrap();
    let handles: Vec<_> = (0..2)
        .map(|_| {
            let path = path.clone();
            let input = input.clone();
            std::thread::spawn(move || Backend::open(path).unwrap().create_party(input).unwrap().id)
        })
        .collect();
    let ids: Vec<_> = handles.into_iter().map(|h| h.join().unwrap()).collect();
    assert_eq!(ids[0], ids[1]);
    assert!(db
        .create_party(party(" synthetic atomic ", "50001", "different-key"))
        .unwrap_err()
        .contains("already exists"));
    assert_eq!(count(&sql, "parties"), 1);
    assert_eq!(count(&sql, "opening_receivables"), 1);
}
#[test]
fn verified_backup_location_and_success_survive_restart_failures_do_not_replace_them() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join(DB);
    let db = fixture(&path);
    db.create_party(party("Synthetic Backup", "12000", "backup-party"))
        .unwrap();
    assert!(db.backup_status().unwrap().destination.is_none());
    assert!(db.create_manual_backup(None).is_err());
    let first = db
        .create_manual_backup(Some(root.path().to_str().unwrap().into()))
        .unwrap();
    assert_eq!(
        db.backup_status().unwrap().last_backup.unwrap().directory,
        first.directory
    );
    assert!(db
        .create_manual_backup(Some(root.path().join("missing").to_str().unwrap().into()))
        .is_err());
    drop(db);
    let db = Backend::open(&path).unwrap();
    assert_eq!(
        db.backup_status().unwrap().last_backup.unwrap().directory,
        first.directory
    );
    let second = db.create_manual_backup(None).unwrap();
    assert_ne!(first.directory, second.directory);
    assert_eq!(
        db.validate_backup(first.directory.clone()).unwrap(),
        first.manifest
    );
    let preview = db.preview_backup(first.directory.clone()).unwrap();
    assert_eq!(preview.business.unwrap().name, "Synthetic Workspace Tools");
    assert_eq!(preview.party_count, 1);
    assert_eq!(preview.invoice_count, 0);
    assert!(db
        .restore_backup_copy(
            first.directory.clone(),
            first.manifest.database_sha256.clone(),
            false
        )
        .is_err());
    assert!(db
        .restore_backup_copy(first.directory.clone(), "f".repeat(64), true)
        .unwrap_err()
        .contains("changed"));
    fs::write(Path::new(&first.directory).join(DB), b"corruption").unwrap();
    assert!(db.preview_backup(first.directory).is_err());
    assert_eq!(
        db.bootstrap().unwrap().parties[0].outstanding_paise,
        "12000"
    );
}
#[test]
fn explicit_in_app_restore_switch_preserves_original_and_selected_copy_survives_restart() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join(DB);
    let db = fixture(&path);
    db.create_party(party("Synthetic Preserved", "55005", "preserved"))
        .unwrap();
    let backup = db
        .create_manual_backup(Some(root.path().to_str().unwrap().into()))
        .unwrap();
    let original = fs::read(Path::new(&backup.directory).join(DB)).unwrap();
    db.create_party(party("Synthetic After Backup", "0", "later"))
        .unwrap();
    let copy = db
        .restore_backup_copy(
            backup.directory.clone(),
            backup.manifest.database_sha256.clone(),
            true,
        )
        .unwrap();
    assert_eq!(db.bootstrap().unwrap().parties.len(), 2);
    assert!(!root.path().join("xl-active-profile.json").exists());
    let workspace = Workspace::new(db, root.path().into());
    let old_generation = workspace.generation();
    workspace
        .open_restored_copy(Path::new(&copy.directory))
        .unwrap();
    assert!(workspace
        .with_backend_at(old_generation, |db| db.create_party(party(
            "Synthetic Stale Request",
            "100",
            "stale"
        )))
        .unwrap_err()
        .contains("Workspace changed"));
    assert_eq!(
        workspace
            .with_backend(|db| Ok(db.bootstrap()?.parties.len()))
            .unwrap(),
        1
    );
    let selected = profile::database_path(root.path().into(), Vec::<OsString>::new()).unwrap();
    assert_eq!(
        selected.canonicalize().unwrap(),
        Path::new(&copy.directory).join(DB).canonicalize().unwrap()
    );
    workspace
        .with_backend(|db| db.create_party(party("Synthetic In Restored Copy", "0", "copy-only")))
        .unwrap();
    drop(workspace);
    let reopened =
        Backend::open(profile::database_path(root.path().into(), Vec::<OsString>::new()).unwrap())
            .unwrap();
    assert_eq!(reopened.bootstrap().unwrap().parties.len(), 2);
    let original_profile = Backend::open(&path).unwrap();
    assert_eq!(original_profile.bootstrap().unwrap().parties.len(), 2);
    assert!(!original_profile
        .bootstrap()
        .unwrap()
        .parties
        .iter()
        .any(|p| p.name == "Synthetic In Restored Copy"));
    assert_eq!(
        fs::read(Path::new(&backup.directory).join(DB)).unwrap(),
        original
    );
    assert_eq!(
        reopened.list_opening_receivables(None).unwrap()[0].balance_paise,
        "55005"
    );
}
#[test]
fn failed_workspace_selection_keeps_original_backend_and_refuses_unverified_targets() {
    let root = tempfile::tempdir().unwrap();
    let db = fixture(&root.path().join(DB));
    let backup = db
        .create_manual_backup(Some(root.path().to_str().unwrap().into()))
        .unwrap();
    let copy = db
        .restore_backup_copy(backup.directory, backup.manifest.database_sha256, true)
        .unwrap();
    let workspace = Workspace::new(db, root.path().into());
    assert!(workspace.open_restored_copy(root.path()).is_err());
    fs::create_dir(root.path().join("xl-active-profile.json")).unwrap();
    assert!(workspace
        .open_restored_copy(Path::new(&copy.directory))
        .is_err());
    assert_eq!(
        workspace
            .with_backend(|db| db.health())
            .unwrap()
            .database_path,
        root.path().join(DB).to_str().unwrap()
    );
}
fn schema_five(path: &Path) -> Connection {
    let c = Connection::open(path).unwrap();
    c.execute_batch("PRAGMA foreign_keys=ON;CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY,checksum TEXT NOT NULL,applied_at TEXT NOT NULL);").unwrap();
    for (i, text) in [
        include_str!("../migrations/0001_core.sql"),
        include_str!("../migrations/0002_finance.sql"),
        include_str!("../migrations/0003_party_city.sql"),
        include_str!("../migrations/0004_legacy_openings.sql"),
        include_str!("../migrations/0005_unified_legacy.sql"),
    ]
    .iter()
    .enumerate()
    {
        c.execute_batch(text).unwrap();
        c.execute(
            "INSERT INTO schema_migrations VALUES(?1,?2,'2026-10-18')",
            params![i + 1, infrastructure::sqlite::checksum(text.as_bytes())],
        )
        .unwrap();
    }
    c.execute_batch("INSERT INTO businesses(id,name,created_at,updated_at) VALUES('b','Synthetic V5','2026-10-01','2026-10-01');INSERT INTO parties(id,business_id,name,created_at,updated_at) VALUES('p','b','Synthetic V5 Party','2026-10-01','2026-10-01');INSERT INTO import_batches VALUES('batch','b',printf('%064d',0),'2026-10-01','2026-10-01',1,'{}','2026-10-01');INSERT INTO opening_receivables VALUES('old','b','p','batch','2026-10-01','[]');INSERT INTO opening_versions VALUES('old',1,90000,'2026-10-01','Verified synthetic independent opening','2026-10-01');INSERT INTO payments(id,business_id,party_id,payment_date,amount_paise,method,reference,notes,idempotency_key,created_at) VALUES('receipt','b','p','2026-10-02',10000,'Cash','','','v5-receipt','2026-10-02');INSERT INTO opening_allocations VALUES('allocation','receipt','old',10000);").unwrap();
    c
}
#[test]
fn schema_five_upgrade_preserves_existing_opening_ids_versions_and_allocations() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join(DB);
    drop(schema_five(&path));
    let db = Backend::open(&path).unwrap();
    let opening = db.list_opening_receivables(None).unwrap().remove(0);
    assert_eq!(opening.id, "old");
    assert_eq!(opening.batch_id.as_deref(), Some("batch"));
    assert_eq!(opening.source, "LEGACY");
    assert_eq!(opening.balance_paise, "80000");
    assert_eq!(db.health().unwrap().foreign_key_violations, 0);
    assert_eq!(
        db.create_party(party("Synthetic Additional", "123", "additional"))
            .unwrap()
            .outstanding_paise,
        "123"
    );
    let c = infrastructure::sqlite::open(&path).unwrap();
    assert_eq!(
        c.query_row("PRAGMA foreign_keys", [], |r| r.get::<_, i64>(0))
            .unwrap(),
        1
    );
    assert_eq!(count(&c, "opening_allocations"), 1);
    assert_eq!(count(&c, "opening_receivables"), 2);
}
#[test]
fn failed_schema_six_rebuild_rolls_back_original_header_and_migration_ledger() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join(DB);
    let c = schema_five(&path);
    c.execute_batch("CREATE TABLE local_backup_settings(collision TEXT);")
        .unwrap();
    drop(c);
    assert!(Backend::open(&path).is_err());
    let c = Connection::open(&path).unwrap();
    assert_eq!(count(&c, "schema_migrations"), 5);
    assert_eq!(count(&c, "opening_receivables"), 1);
    assert_eq!(count(&c, "opening_allocations"), 1);
    assert!(c.prepare("SELECT source FROM opening_receivables").is_err());
    assert_eq!(
        c.query_row(
            "SELECT batch_id FROM opening_receivables WHERE id='old'",
            [],
            |r| r.get::<_, String>(0)
        )
        .unwrap(),
        "batch"
    );
}

#[test]
fn schema_five_correction_replay_keeps_original_snapshot_without_new_origin_field() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join(DB);
    let c = schema_five(&path);
    let request = OpeningCorrectionInput {
        id: "old".into(),
        expected_revision: 1,
        amount_paise: "90000".into(),
        reason: "Prior synthetic correction".into(),
        idempotency_key: "prior-correction".into(),
    };
    let hash = infrastructure::sqlite::checksum(&serde_json::to_vec(&request).unwrap());
    let old_snapshot=serde_json::json!({"id":"old","partyId":"p","partyName":"Synthetic V5 Party","cutoffDate":"2026-10-01","amountPaise":"90000","paidPaise":"10000","balancePaise":"80000","revision":2,"batchId":"batch","sourceReferences":"[]","updatedAt":"2026-10-02"}).to_string();
    c.execute_batch("INSERT INTO opening_versions VALUES('old',2,90000,'2026-10-02','Prior synthetic correction','2026-10-02');").unwrap();
    c.execute(
        "INSERT INTO opening_operations VALUES('prior-correction',?1,'old',?2)",
        params![hash, old_snapshot],
    )
    .unwrap();
    drop(c);
    let db = Backend::open(&path).unwrap();
    let replay = db.correct_opening_receivable(request).unwrap();
    assert_eq!(replay.source, "LEGACY");
    assert_eq!(replay.revision, 2);
    assert_eq!(replay.balance_paise, "80000");
    let c = Connection::open(&path).unwrap();
    assert_eq!(count(&c, "opening_versions"), 2);
    assert_eq!(count(&c, "opening_operations"), 1);
    assert_eq!(
        c.query_row("SELECT snapshot_json FROM opening_operations", [], |r| {
            r.get::<_, String>(0)
        })
        .unwrap(),
        old_snapshot
    );
}

#[test]
fn restored_empty_workspace_can_complete_first_business_setup_and_restart() {
    let root = tempfile::tempdir().unwrap();
    let db = Backend::open(root.path().join(DB)).unwrap();
    let backup = db
        .create_manual_backup(Some(root.path().to_str().unwrap().into()))
        .unwrap();
    let copy = db
        .restore_backup_copy(backup.directory, backup.manifest.database_sha256, true)
        .unwrap();
    let workspace = Workspace::new(db, root.path().into());
    workspace
        .open_restored_copy(Path::new(&copy.directory))
        .unwrap();
    workspace
        .with_backend(|db| {
            db.save_business(BusinessInput {
                name: "Synthetic Restored First Business".into(),
                phone: "".into(),
                address: "".into(),
            })
        })
        .unwrap();
    drop(workspace);
    let path = profile::database_path(root.path().into(), Vec::<OsString>::new()).unwrap();
    assert_eq!(
        Backend::open(path)
            .unwrap()
            .bootstrap()
            .unwrap()
            .business
            .unwrap()
            .name,
        "Synthetic Restored First Business"
    );
}
