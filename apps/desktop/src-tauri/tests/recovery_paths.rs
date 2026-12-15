//! Synthetic recovery-path, activation atomicity and diagnostic regressions.
use rusqlite::ffi;
#[cfg(windows)]
use rusqlite::OpenFlags;
use serde_json::{json, Value};
use std::{
    collections::BTreeMap,
    ffi::OsString,
    fs,
    path::{Path, PathBuf},
};
use xl_billing_core::{infrastructure::sqlite, workspace::Workspace, *};

const DB: &str = "xl-billing-test-profile.sqlite3";
#[cfg(windows)]
const CONFIRM: &str = "RESTORE TO NEW TEST PROFILE";

fn text(path: &Path) -> String {
    path.to_str().unwrap().into()
}

fn day() -> String {
    chrono::Utc::now()
        .with_timezone(&chrono::FixedOffset::east_opt(19800).unwrap())
        .format("%Y-%m-%d")
        .to_string()
}

fn fixture(path: &Path) -> (Backend, String, String) {
    let directory = path.parent().unwrap();
    fs::create_dir_all(directory).unwrap();
    let marker = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(directory.join("xl-synthetic-profile.json"))
        .unwrap();
    serde_json::to_writer(marker, &json!({"formatVersion":1,"syntheticOnly":true})).unwrap();
    let db = Backend::open(path).unwrap();
    db.save_business(BusinessInput {
        name: "Synthetic Recovery Path Business".into(),
        address: "Fictional address".into(),
        phone: "".into(),
    })
    .unwrap();
    let party = db
        .create_party(PartyInput {
            party_type: Default::default(),
            name: "Synthetic Recovery Path Party".into(),
            phone: "".into(),
            address: "".into(),
            city: "".into(),
            creation: Some(PartyCreation {
                idempotency_key: "recovery-path-opening".into(),
                opening_balance_paise: "5000".into(),
                opening_date: day(),
            }),
        })
        .unwrap();
    let item = db
        .create_item(ItemInput {
            name: "Synthetic Recovery Path Item".into(),
            unit: "pcs".into(),
            sale_rate_paise: "5000".into(),
            qty_precision: 0,
            brand: "Synthetic".into(),
            packing: "Fictional".into(),
        })
        .unwrap();
    let invoice = db
        .create_invoice(InvoiceInput {
            idempotency_key: "recovery-path-invoice".into(),
            party_id: party.id.clone(),
            invoice_date: day(),
            due_date: None,
            notes: "Synthetic saved snapshot".into(),
            lines: vec![LineInput {
                item_id: item.id,
                packs: "".into(),
                qty: "2".into(),
                rate_paise: "5000".into(),
            }],
            discount: DiscountInput {
                kind: "AMOUNT".into(),
                value: "0".into(),
            },
            received_paise: "0".into(),
            payment_method: "Cash".into(),
            editor_state: None,
        })
        .unwrap();
    let opening = db
        .list_opening_receivables(Some(party.id.clone()))
        .unwrap()
        .remove(0);
    db.create_payment(PaymentInput {
        idempotency_key: "recovery-path-receipt".into(),
        party_id: party.id.clone(),
        payment_date: day(),
        amount_paise: "3000".into(),
        method: "Cash".into(),
        reference: "Synthetic mixed allocation".into(),
        notes: "".into(),
        allocations: vec![PaymentAllocation {
            invoice_id: invoice.id.clone(),
            amount_paise: "2000".into(),
        }],
        opening_allocations: vec![OpeningAllocation {
            opening_receivable_id: opening.id,
            amount_paise: "1000".into(),
        }],
    })
    .unwrap();
    (db, party.id, invoice.id)
}

fn records(db: &Backend, invoice_id: &str) -> Value {
    json!({
        "bootstrap": db.bootstrap().unwrap(),
        "invoice": db.get_invoice(invoice_id).unwrap(),
        "openings": db.list_opening_receivables(None).unwrap(),
        "receipts": db.list_payments(ListFilter {
            party_id: None, from_date: None, to_date: None, offset: 0, limit: 100,
        }).unwrap(),
    })
}

fn assert_balances(db: &Backend, party_id: &str, invoice_id: &str) {
    assert_eq!(db.get_invoice(invoice_id).unwrap().balance_paise, "8000");
    assert_eq!(
        db.bootstrap()
            .unwrap()
            .parties
            .iter()
            .find(|p| p.id == party_id)
            .unwrap()
            .outstanding_paise,
        "12000"
    );
    assert_eq!(
        db.list_opening_receivables(Some(party_id.into())).unwrap()[0].balance_paise,
        "4000"
    );
    for kind in ["RECEIVABLES", "STATEMENT"] {
        let report = db
            .financial_report(ReportFilter {
                kind: kind.into(),
                party_id: Some(party_id.into()),
                from_date: None,
                to_date: None,
                as_of_date: day(),
                offset: 0,
                limit: 100,
            })
            .unwrap();
        assert_eq!(report.balance_paise, "12000");
    }
}

#[derive(Debug, PartialEq, Eq)]
enum Entry {
    Directory,
    File(Vec<u8>),
}

fn tree(directory: &Path) -> BTreeMap<PathBuf, Entry> {
    fn visit(root: &Path, directory: &Path, entries: &mut BTreeMap<PathBuf, Entry>) {
        for entry in fs::read_dir(directory).unwrap() {
            let entry = entry.unwrap();
            let path = entry.path();
            let relative = path.strip_prefix(root).unwrap().to_path_buf();
            if entry.file_type().unwrap().is_dir() {
                entries.insert(relative, Entry::Directory);
                visit(root, &path, entries);
            } else {
                assert!(entry.file_type().unwrap().is_file());
                entries.insert(relative, Entry::File(fs::read(path).unwrap()));
            }
        }
    }
    let mut entries = BTreeMap::new();
    visit(directory, directory, &mut entries);
    entries
}

#[cfg(windows)]
fn ordinary_path(path: &Path) -> PathBuf {
    PathBuf::from(
        text(path)
            .strip_prefix(r"\\?\")
            .unwrap_or(path.to_str().unwrap()),
    )
}

#[cfg(windows)]
fn verify_long_path_round_trip(directory: &Path) {
    fs::create_dir_all(directory).unwrap();
    let path = directory.join(DB);
    assert!(!text(&path).starts_with(r"\\?\"));
    let (db, party_id, invoice_id) = fixture(&path);
    let expected = records(&db, &invoice_id);
    assert_balances(&db, &party_id, &invoice_id);
    let backup = db
        .create_backup(text(&directory.join("verified-snapshot")))
        .unwrap();
    let untouched = tree(Path::new(&backup.directory));
    assert_eq!(
        db.validate_backup(backup.directory.clone()).unwrap(),
        backup.manifest
    );
    let readonly = sqlite::open_file(
        &Path::new(&backup.directory).join(DB),
        OpenFlags::SQLITE_OPEN_READ_ONLY,
    )
    .unwrap();
    assert_eq!(
        readonly
            .query_row("SELECT count(*) FROM invoices", [], |r| r.get::<_, i64>(0))
            .unwrap(),
        1
    );
    drop(readonly);
    let restored = db
        .restore_backup(
            backup.directory.clone(),
            text(&directory.join("isolated-recovery")),
            CONFIRM.into(),
        )
        .unwrap();
    assert_eq!(restored.manifest, backup.manifest);
    assert_eq!(records(&db, &invoice_id), expected);
    drop(db);
    for database in [path, Path::new(&restored.directory).join(DB)] {
        let reopened = Backend::open(&database).unwrap();
        assert_eq!(records(&reopened, &invoice_id), expected);
        assert_balances(&reopened, &party_id, &invoice_id);
        let automatic = reopened.create_startup_backup().unwrap().unwrap();
        assert_eq!(
            reopened.validate_backup(automatic.directory).unwrap(),
            automatic.manifest
        );
        assert!(reopened
            .health()
            .unwrap()
            .startup_backup_status
            .contains("verified"));
    }
    assert_eq!(tree(Path::new(&backup.directory)), untouched);
}

#[cfg(windows)]
#[test]
fn ordinary_windows_path_over_267_characters_preserves_backup_restore_and_restart() {
    let root = tempfile::tempdir().unwrap();
    let mut directory = ordinary_path(root.path());
    while text(&directory.join(DB)).encode_utf16().count() <= 280 {
        directory = directory.join("synthetic-long-path-component");
    }
    assert!(text(&directory.join(DB)).encode_utf16().count() > 267);
    verify_long_path_round_trip(&directory);
}

#[cfg(windows)]
#[test]
fn unicode_windows_path_over_1040_utf8_bytes_preserves_backup_restore_and_restart() {
    let root = tempfile::tempdir().unwrap();
    let mut directory = ordinary_path(root.path());
    while text(&directory.join(DB)).len() <= 1100 {
        directory = directory.join(format!("synthetic-{}", "界".repeat(32)));
    }
    assert!(text(&directory.join(DB)).len() > 1040);
    verify_long_path_round_trip(&directory);
}

#[test]
fn repeated_verified_restores_are_siblings_and_tampered_identity_cannot_reuse_container() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("original").join(DB);
    let (db, party_id, invoice_id) = fixture(&path);
    let expected = records(&db, &invoice_id);
    let backup = db
        .create_backup(text(&root.path().join("verified-backup")))
        .unwrap();
    let backup_bytes = tree(Path::new(&backup.directory));
    let original_bytes = fs::read(&path).unwrap();
    let first = db
        .restore_backup_copy(
            backup.directory.clone(),
            backup.manifest.database_sha256.clone(),
            true,
        )
        .unwrap();
    assert_eq!(
        db.validate_backup(first.directory.clone()).unwrap(),
        first.manifest
    );
    let container = path
        .parent()
        .unwrap()
        .join("restored-workspaces")
        .canonicalize()
        .unwrap();
    let first_backend = Backend::open(Path::new(&first.directory).join(DB)).unwrap();
    let second = first_backend
        .restore_backup_copy(
            backup.directory.clone(),
            backup.manifest.database_sha256.clone(),
            true,
        )
        .unwrap();
    assert_eq!(
        db.validate_backup(second.directory.clone()).unwrap(),
        second.manifest
    );
    let second_backend = Backend::open(Path::new(&second.directory).join(DB)).unwrap();
    let third = second_backend
        .restore_backup_copy(
            backup.directory.clone(),
            backup.manifest.database_sha256.clone(),
            true,
        )
        .unwrap();
    for restored in [&first, &second, &third] {
        let directory = Path::new(&restored.directory);
        assert_eq!(
            directory.parent().unwrap().canonicalize().unwrap(),
            container
        );
        assert!(!directory.join("restored-workspaces").exists());
    }
    assert_eq!(
        db.validate_backup(third.directory.clone()).unwrap(),
        third.manifest
    );
    assert_ne!(first.directory, second.directory);
    assert_ne!(second.directory, third.directory);
    assert_ne!(first.directory, third.directory);
    assert_eq!(records(&first_backend, &invoice_id), expected);
    assert_eq!(records(&second_backend, &invoice_id), expected);
    assert_balances(&first_backend, &party_id, &invoice_id);
    let marker = Path::new(&first.directory).join("xl-restored-profile.json");
    let mut changed: Value = serde_json::from_slice(&fs::read(&marker).unwrap()).unwrap();
    changed["workspaceId"] = "invalid-synthetic-identity".into();
    fs::write(&marker, serde_json::to_vec(&changed).unwrap()).unwrap();
    let before_refusal = tree(&container);
    assert!(first_backend
        .restore_backup_copy(
            backup.directory.clone(),
            backup.manifest.database_sha256.clone(),
            true
        )
        .unwrap_err()
        .contains("identity"));
    assert_eq!(tree(&container), before_refusal);
    assert_eq!(fs::read(path).unwrap(), original_bytes);
    assert_eq!(records(&db, &invoice_id), expected);
    assert_eq!(tree(Path::new(&backup.directory)), backup_bytes);
}

#[test]
fn startup_backup_failure_preserves_selection_and_pristine_clone_then_same_copy_retries() {
    let root = tempfile::tempdir().unwrap();
    let (db, party_id, invoice_id) = fixture(&root.path().join("original").join(DB));
    let expected = records(&db, &invoice_id);
    let backup = db
        .create_backup(text(&root.path().join("verified-backup")))
        .unwrap();
    let backup_bytes = tree(Path::new(&backup.directory));
    let baseline = db
        .restore_backup_copy(
            backup.directory.clone(),
            backup.manifest.database_sha256.clone(),
            true,
        )
        .unwrap();
    profile::activate_restored_profile(root.path(), Path::new(&baseline.directory)).unwrap();
    let current = Backend::open(Path::new(&baseline.directory).join(DB)).unwrap();
    current
        .create_party(PartyInput {
            party_type: Default::default(),
            name: "Synthetic Original-Only Party".into(),
            phone: "".into(),
            address: "".into(),
            city: "".into(),
            creation: None,
        })
        .unwrap();
    let workspace = Workspace::new(current, root.path().into());
    let current_records = workspace
        .with_backend(|db| Ok(records(db, &invoice_id)))
        .unwrap();
    let current_health = workspace.with_backend(|db| db.health()).unwrap();
    let generation = workspace.generation();
    let pointer = root.path().join("xl-active-profile.json");
    let pointer_bytes = fs::read(&pointer).unwrap();
    assert!(workspace
        .open_restored_copy(Path::new(&backup.directory))
        .is_err());
    assert_eq!(workspace.generation(), generation);
    assert_eq!(
        workspace.with_backend(|db| db.health()).unwrap(),
        current_health
    );
    assert_eq!(
        workspace
            .with_backend(|db| Ok(records(db, &invoice_id)))
            .unwrap(),
        current_records
    );
    assert_eq!(fs::read(&pointer).unwrap(), pointer_bytes);
    assert_eq!(tree(Path::new(&backup.directory)), backup_bytes, "An ordinary verified backup without a restored marker must never be opened for writes or receive a startup snapshot");
    let copy = db
        .restore_backup_copy(
            backup.directory.clone(),
            backup.manifest.database_sha256.clone(),
            true,
        )
        .unwrap();
    let directory = Path::new(&copy.directory);
    let pristine = tree(directory);
    let blocker = directory.join("verified-backups");
    let sentinel = b"Synthetic owned startup-backup blocker";
    fs::write(&blocker, sentinel).unwrap();
    let blocked = tree(directory);
    let error = workspace.open_restored_copy(directory).unwrap_err();
    assert!(error.to_lowercase().contains("backup"), "{error}");
    assert_eq!(workspace.generation(), generation);
    assert_eq!(
        workspace.with_backend(|db| db.health()).unwrap(),
        current_health
    );
    assert_eq!(
        workspace
            .with_backend(|db| Ok(records(db, &invoice_id)))
            .unwrap(),
        current_records
    );
    assert_eq!(fs::read(&pointer).unwrap(), pointer_bytes);
    assert_eq!(
        tree(directory),
        blocked,
        "Failed preflight must not open the clone for writes or leave sidecars"
    );
    assert_eq!(tree(Path::new(&backup.directory)), backup_bytes);
    assert_eq!(fs::read(&blocker).unwrap(), sentinel);
    fs::remove_file(&blocker).unwrap();
    assert_eq!(
        tree(directory),
        pristine,
        "The same confirmed copy must remain byte-verified after refusal"
    );
    assert_eq!(
        db.validate_backup(copy.directory.clone()).unwrap(),
        copy.manifest
    );
    workspace.open_restored_copy(directory).unwrap();
    assert_eq!(workspace.generation(), generation + 1);
    assert!(workspace
        .with_backend_at(generation, |db| db.bootstrap())
        .unwrap_err()
        .contains("Workspace changed"));
    workspace
        .with_backend(|db| {
            assert_eq!(records(db, &invoice_id), expected);
            assert_balances(db, &party_id, &invoice_id);
            assert!(db.health()?.startup_backup_status.contains("verified"));
            let automatic: Vec<_> = fs::read_dir(directory.join("verified-backups"))
                .unwrap()
                .map(|entry| entry.unwrap().path())
                .collect();
            assert!(
                !automatic.is_empty(),
                "Activation must prepare an actual verified startup snapshot"
            );
            for path in automatic {
                db.validate_backup(text(&path))?;
            }
            Ok(())
        })
        .unwrap();
    let selected = profile::database_path(root.path().into(), Vec::<OsString>::new()).unwrap();
    assert_eq!(
        selected.canonicalize().unwrap(),
        directory.join(DB).canonicalize().unwrap()
    );
    assert_ne!(fs::read(&pointer).unwrap(), pointer_bytes);
    drop(workspace);
    let reopened = Backend::open(selected).unwrap();
    assert_eq!(records(&reopened, &invoice_id), expected);
    assert_balances(&reopened, &party_id, &invoice_id);
    let startup = reopened.create_startup_backup().unwrap().unwrap();
    assert_eq!(
        reopened.validate_backup(startup.directory).unwrap(),
        startup.manifest
    );
    assert!(reopened
        .health()
        .unwrap()
        .startup_backup_status
        .contains("verified"));
    assert_eq!(tree(Path::new(&backup.directory)), backup_bytes);
}

#[test]
fn cannot_open_diagnostic_retains_extended_code_and_actionable_location_advice() {
    let code = ffi::SQLITE_CANTOPEN_ISDIR;
    let error = sqlite::error(rusqlite::Error::SqliteFailure(
        ffi::Error::new(code),
        Some("Synthetic target is a directory".into()),
    ));
    assert!(error.contains(&format!("extended code {code}")), "{error}");
    assert!(error.contains("Synthetic target is a directory"));
    for advice in ["local folder", "available", "writable", "shorter", "retry"] {
        assert!(error.contains(advice), "Missing {advice}: {error}");
    }
    // Unix VFS may report IOERR when opening a directory read-only instead of CANTOPEN.
    #[cfg(windows)]
    {
        let root = tempfile::tempdir().unwrap();
        let error = match sqlite::open_file(root.path(), OpenFlags::SQLITE_OPEN_READ_ONLY) {
            Ok(_) => panic!("A directory cannot be opened as a SQLite database"),
            Err(error) => error,
        };
        assert!(error.contains("extended code"), "{error}");
        assert!(
            error.contains("local folder") && error.contains("retry"),
            "{error}"
        );
    }
}
