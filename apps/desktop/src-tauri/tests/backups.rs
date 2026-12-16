#[path = "support/schema_two.rs"]
mod schema_two;
use rusqlite::Connection;
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{fs, path::Path};
use xl_billing_core::*;

const DB: &str = "xl-billing-test-profile.sqlite3";
const CONFIRM: &str = "RESTORE TO NEW TEST PROFILE";

fn string(path: &Path) -> String {
    path.to_str().unwrap().into()
}

fn fixture(path: &Path) -> Backend {
    let backend = Backend::open(path).unwrap();
    backend
        .save_business(BusinessInput {
            name: "Synthetic Recovery Business".into(),
            address: "Disposable test address".into(),
            phone: "".into(),
        })
        .unwrap();
    backend
        .create_party(PartyInput {
            party_type: Default::default(),
            creation: None,
            name: "Synthetic Recovery Party".into(),
            city: "".into(),
            address: "".into(),
            phone: "".into(),
        })
        .unwrap();
    backend
}

fn manifest_change(directory: &Path, change: impl FnOnce(&mut Value)) {
    let path = directory.join("manifest.json");
    let mut value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
    change(&mut value);
    fs::write(path, serde_json::to_vec(&value).unwrap()).unwrap();
}

fn resign(directory: &Path) {
    let bytes = fs::read(directory.join(DB)).unwrap();
    manifest_change(directory, |value| {
        value["databaseSha256"] = format!("{:x}", Sha256::digest(&bytes)).into();
        value["databaseBytes"] = bytes.len().into();
    });
}

#[test]
fn consistent_wal_snapshot_restores_to_fresh_profile_and_survives_restart() {
    let root = tempfile::tempdir().unwrap();
    let backend = fixture(&root.path().join("live.sqlite3"));
    let backup = root.path().join("backup");
    let result = backend.create_backup(string(&backup)).unwrap();
    assert_eq!(
        result.manifest.schema_version,
        xl_billing_core::infrastructure::sqlite::SCHEMA_VERSION
    );
    assert!(result.manifest.database_bytes > 0);
    assert_eq!(result.manifest.database_sha256.len(), 64);
    assert!(!backup.join(format!("{DB}-wal")).exists());
    backend
        .create_party(PartyInput {
            party_type: Default::default(),
            creation: None,
            name: "Synthetic Party After Snapshot".into(),
            city: "".into(),
            address: "".into(),
            phone: "".into(),
        })
        .unwrap();
    let restored = root.path().join("restored");
    let restored_result = backend
        .restore_backup(string(&backup), string(&restored), CONFIRM.into())
        .unwrap();
    let args = [
        "--synthetic-profile".into(),
        restored.as_os_str().to_owned(),
    ];
    let selection = root.path().join("default-profile");
    fs::create_dir(&selection).unwrap();
    let original = selection.join(DB);
    fs::write(&original, b"untouched default database").unwrap();
    let workspace = xl_billing_core::workspace::Workspace::new(backend, selection.clone());
    if cfg!(feature = "test-support") {
        assert_eq!(
            restored_result.profile_argument.as_deref(),
            Some("--synthetic-profile")
        );
        assert_eq!(
            xl_billing_core::profile::database_path(selection.clone(), args).unwrap(),
            restored.join(DB)
        );
    } else {
        assert_eq!(restored_result.profile_argument, None);
        assert!(xl_billing_core::profile::database_path(selection.clone(), args).is_err());
        assert!(!selection.join("xl-active-profile.json").exists());
    }
    let marker: Value =
        serde_json::from_slice(&fs::read(restored.join("xl-synthetic-profile.json")).unwrap())
            .unwrap();
    assert_eq!(marker["formatVersion"], 1);
    assert_eq!(marker["syntheticOnly"], true);
    assert_eq!(
        workspace
            .with_backend(|db| Ok(db.bootstrap()?.parties.len()))
            .unwrap(),
        2
    );
    workspace.open_restored_copy(&restored).unwrap();
    let pointer: Value =
        serde_json::from_slice(&fs::read(selection.join("xl-active-profile.json")).unwrap())
            .unwrap();
    assert_eq!(pointer["formatVersion"], 2);
    assert_eq!(
        workspace
            .with_backend(|db| Ok(db.bootstrap()?.parties.len()))
            .unwrap(),
        1
    );
    drop(workspace);
    let normal_startup = xl_billing_core::profile::database_path(selection, []).unwrap();
    assert_eq!(normal_startup, restored.canonicalize().unwrap().join(DB));
    assert_eq!(
        Backend::open(normal_startup)
            .unwrap()
            .bootstrap()
            .unwrap()
            .parties[0]
            .name,
        "Synthetic Recovery Party"
    );
    assert_eq!(fs::read(original).unwrap(), b"untouched default database");
}

#[test]
fn backup_and_restore_refuse_overwrite_relative_paths_and_missing_confirmation() {
    let root = tempfile::tempdir().unwrap();
    let active = root.path().join("active");
    let backend = fixture(&active.join(DB));
    assert!(backend.create_backup("relative-backup".into()).is_err());
    let backup = root.path().join("backup");
    backend.create_backup(string(&backup)).unwrap();
    let original = fs::read(backup.join(DB)).unwrap();
    assert!(backend.create_backup(string(&backup)).is_err());
    assert_eq!(original, fs::read(backup.join(DB)).unwrap());
    let destination = root.path().join("restore");
    assert!(backend
        .restore_backup(string(&backup), string(&destination), "yes".into())
        .is_err());
    assert!(!destination.exists());
    assert!(backend
        .restore_backup(string(&backup), string(&active), CONFIRM.into())
        .is_err());
    assert!(backend
        .restore_backup(string(&backup), string(&backup), CONFIRM.into())
        .is_err());
    assert_eq!(backend.bootstrap().unwrap().parties.len(), 1);
}

#[test]
fn corrupt_or_incomplete_backup_never_creates_destination() {
    let root = tempfile::tempdir().unwrap();
    let backend = fixture(&root.path().join("live.sqlite3"));
    let backup = root.path().join("backup");
    backend.create_backup(string(&backup)).unwrap();
    let destination = root.path().join("restored");
    fs::write(backup.join(DB), b"synthetic corrupted database").unwrap();
    assert!(backend
        .validate_backup(string(&backup))
        .unwrap_err()
        .contains("checksum"));
    assert!(backend
        .restore_backup(string(&backup), string(&destination), CONFIRM.into())
        .is_err());
    assert!(!destination.exists());
    resign(&backup);
    assert!(backend.validate_backup(string(&backup)).is_err());
    fs::remove_file(backup.join("manifest.json")).unwrap();
    assert!(backend.validate_backup(string(&backup)).is_err());
    assert_eq!(backend.bootstrap().unwrap().parties.len(), 1);
}

#[test]
fn manifest_versions_and_migration_history_are_validated_read_only() {
    let root = tempfile::tempdir().unwrap();
    let backend = fixture(&root.path().join("live.sqlite3"));
    let backup = root.path().join("backup");
    backend.create_backup(string(&backup)).unwrap();
    manifest_change(&backup, |value| value["formatVersion"] = 99.into());
    assert!(backend.validate_backup(string(&backup)).is_err());
    manifest_change(&backup, |value| {
        value["formatVersion"] = 1.into();
        value["schemaVersion"] = 99.into();
    });
    assert!(backend.validate_backup(string(&backup)).is_err());
    manifest_change(&backup, |value| {
        value["schemaVersion"] = xl_billing_core::infrastructure::sqlite::SCHEMA_VERSION.into()
    });
    let connection = Connection::open(backup.join(DB)).unwrap();
    connection
        .execute(
            "UPDATE schema_migrations SET checksum = 'changed' WHERE version = 1",
            [],
        )
        .unwrap();
    drop(connection);
    resign(&backup);
    let before = fs::read(backup.join(DB)).unwrap();
    assert!(backend
        .validate_backup(string(&backup))
        .unwrap_err()
        .contains("checksum"));
    assert_eq!(before, fs::read(backup.join(DB)).unwrap());
}

#[test]
fn foreign_key_damage_and_sidecars_are_rejected_even_with_matching_hash() {
    let root = tempfile::tempdir().unwrap();
    let backend = fixture(&root.path().join("live.sqlite3"));
    let backup = root.path().join("backup");
    backend.create_backup(string(&backup)).unwrap();
    fs::write(backup.join(format!("{DB}-wal")), b"unexpected").unwrap();
    assert!(backend
        .validate_backup(string(&backup))
        .unwrap_err()
        .contains("sidecar"));
    fs::remove_file(backup.join(format!("{DB}-wal"))).unwrap();
    let connection = Connection::open(backup.join(DB)).unwrap();
    connection
        .execute_batch("PRAGMA foreign_keys = OFF")
        .unwrap();
    connection
        .execute("UPDATE parties SET business_id = 'missing-business'", [])
        .unwrap();
    drop(connection);
    resign(&backup);
    assert!(backend
        .validate_backup(string(&backup))
        .unwrap_err()
        .contains("foreign-key"));
}

#[cfg(unix)]
#[test]
fn database_symlink_is_not_a_valid_backup() {
    let root = tempfile::tempdir().unwrap();
    let backend = fixture(&root.path().join("live.sqlite3"));
    let backup = root.path().join("backup");
    backend.create_backup(string(&backup)).unwrap();
    fs::rename(backup.join(DB), backup.join("moved.sqlite3")).unwrap();
    std::os::unix::fs::symlink(backup.join("moved.sqlite3"), backup.join(DB)).unwrap();
    assert!(backend
        .validate_backup(string(&backup))
        .unwrap_err()
        .contains("regular"));
}

#[test]
fn automatic_snapshots_skip_empty_profiles_preserve_history_and_report_failures() {
    let root = tempfile::tempdir().unwrap();
    let backend = Backend::open(root.path().join(DB)).unwrap();
    assert!(backend.create_startup_backup().unwrap().is_none());
    assert!(backend
        .health()
        .unwrap()
        .startup_backup_status
        .contains("skipped"));
    backend
        .save_business(BusinessInput {
            name: "Synthetic Automatic Recovery".into(),
            address: "".into(),
            phone: "".into(),
        })
        .unwrap();
    let first = backend.create_startup_backup().unwrap().unwrap();
    let second = backend.create_startup_backup().unwrap().unwrap();
    assert_ne!(first.directory, second.directory);
    assert!(Path::new(&first.directory).join("manifest.json").is_file());
    assert!(backend
        .health()
        .unwrap()
        .startup_backup_status
        .contains("verified"));
    let blocked = tempfile::tempdir().unwrap();
    let failure = fixture(&blocked.path().join(DB));
    fs::write(
        blocked.path().join("verified-backups"),
        b"synthetic obstruction",
    )
    .unwrap();
    assert!(failure.create_startup_backup().is_err());
    assert!(failure
        .health()
        .unwrap()
        .startup_backup_status
        .contains("failed"));
    assert_eq!(failure.bootstrap().unwrap().parties.len(), 1);
}

#[test]
fn failed_source_validation_cleans_up_new_backup_directory() {
    let root = tempfile::tempdir().unwrap();
    let source = root.path().join(DB);
    let backend = fixture(&source);
    let connection = Connection::open(&source).unwrap();
    connection
        .execute_batch("PRAGMA foreign_keys = OFF")
        .unwrap();
    connection
        .execute("UPDATE parties SET business_id = 'missing-business'", [])
        .unwrap();
    drop(connection);
    let destination = root.path().join("failed-backup");
    assert!(backend.create_backup(string(&destination)).is_err());
    assert!(!destination.exists());
    assert!(source.is_file());
}

fn schema_two_backup(directory: &Path) {
    fs::create_dir(directory).unwrap();
    schema_two::fixture(&directory.join(DB));
    let bytes = fs::read(directory.join(DB)).unwrap();
    fs::write(
        directory.join("manifest.json"),
        serde_json::to_vec_pretty(&serde_json::json!({
            "formatVersion": 1, "schemaVersion": 2, "createdAt": "2026-10-16T00:00:00.000Z",
            "databaseSha256": format!("{:x}", Sha256::digest(&bytes)), "databaseBytes": bytes.len(),
        }))
        .unwrap(),
    )
    .unwrap();
}

#[test]
fn schema_two_restore_upgrades_only_new_clone_and_reports_both_verified_identities() {
    let root = tempfile::tempdir().unwrap();
    let active = root.path().join("active.sqlite3");
    let backend = fixture(&active);
    let active_before = schema_two::records(&active);
    let source = root.path().join("legacy-backup");
    schema_two_backup(&source);
    let original_database = fs::read(source.join(DB)).unwrap();
    let original_manifest = fs::read(source.join("manifest.json")).unwrap();
    let before = schema_two::records(&source.join(DB));
    assert_eq!(
        backend
            .validate_backup(string(&source))
            .unwrap()
            .schema_version,
        2
    );
    let destination = root.path().join("restored");
    let result = backend
        .restore_backup(string(&source), string(&destination), CONFIRM.into())
        .unwrap();
    assert_eq!(
        result.manifest.schema_version,
        xl_billing_core::infrastructure::sqlite::SCHEMA_VERSION
    );
    let original = result.source_manifest.unwrap();
    assert_eq!(original.schema_version, 2);
    assert_ne!(result.manifest.database_sha256, original.database_sha256);
    assert_eq!(
        backend.validate_backup(string(&destination)).unwrap(),
        result.manifest
    );
    assert_eq!(fs::read(source.join(DB)).unwrap(), original_database);
    assert_eq!(
        fs::read(source.join("manifest.json")).unwrap(),
        original_manifest
    );
    assert_eq!(
        fs::read_dir(&source).unwrap().count(),
        2,
        "Read-only validation must not add source sidecars"
    );
    let mut restored_records = schema_two::records(&destination.join(DB));
    // Only schema-8's new display-width preference column differs from schema 2.
    for row in restored_records.get_mut("workspace_preferences").unwrap() {
        assert_eq!(row.pop().as_deref(), Some("'{}'")); // print options
        assert_eq!(row.pop().as_deref(), Some("'{}'")); // Sales widths
    }
    assert_eq!(restored_records, before);
    assert_eq!(schema_two::records(&active), active_before);
    assert_eq!(
        serde_json::from_slice::<Value>(
            &fs::read(destination.join("source-manifest.json")).unwrap()
        )
        .unwrap()["schemaVersion"],
        2
    );
    let restored = Backend::open(destination.join(DB)).unwrap();
    let boot = restored.bootstrap().unwrap();
    assert_eq!(boot.parties[0].city, "");
    assert_eq!(boot.parties[0].outstanding_paise, "29000");
    assert_eq!(boot.draft.unwrap().lines[0].qty, "7.125");
    assert_eq!(
        restored.get_preferences().unwrap(),
        WorkspacePreferences {
            print_options: None,
            sales_column_widths: None,
            density: "COMPACT".into(),
            sales_columns: "DETAILED".into(),
            entry_columns: "DETAILS".into()
        }
    );
    for invoice in boot.invoices {
        let saved = restored.get_invoice(&invoice.id).unwrap();
        if saved.status == "CANCELLED" {
            assert_eq!(saved.revision, 3);
            assert_eq!(restored.invoice_history(&saved.id).unwrap().len(), 3);
        }
    }
}

#[test]
fn schema_two_failed_migration_removes_only_new_destination_and_preserves_source() {
    let root = tempfile::tempdir().unwrap();
    let backend = fixture(&root.path().join("live.sqlite3"));
    let source = root.path().join("legacy-backup");
    schema_two_backup(&source);
    let connection = Connection::open(source.join(DB)).unwrap();
    connection.execute_batch("CREATE TRIGGER synthetic_migration_failure BEFORE INSERT ON schema_migrations WHEN NEW.version=3 BEGIN SELECT RAISE(ABORT,'synthetic restore migration failure'); END;").unwrap();
    drop(connection);
    resign(&source);
    let original = fs::read(source.join(DB)).unwrap();
    let manifest = fs::read(source.join("manifest.json")).unwrap();
    let destination = root.path().join("failed-restore");
    assert!(backend
        .restore_backup(string(&source), string(&destination), CONFIRM.into())
        .unwrap_err()
        .contains("synthetic restore migration failure"));
    assert!(!destination.exists());
    assert_eq!(original, fs::read(source.join(DB)).unwrap());
    assert_eq!(manifest, fs::read(source.join("manifest.json")).unwrap());
    assert_eq!(backend.bootstrap().unwrap().parties.len(), 1);
    backend.validate_backup(string(&source)).unwrap();
}

#[test]
fn schema_two_damaged_ledger_hash_and_fk_never_create_a_restore_destination() {
    for damage in [
        "DELETE FROM schema_migrations WHERE version=1",
        "UPDATE schema_migrations SET checksum='tampered' WHERE version=2",
        "INSERT INTO schema_migrations VALUES(3,'unknown','2026-10-16')",
        "PRAGMA foreign_keys=OFF; UPDATE parties SET business_id='missing'",
    ] {
        let root = tempfile::tempdir().unwrap();
        let backend = fixture(&root.path().join("live.sqlite3"));
        let source = root.path().join("legacy-backup");
        schema_two_backup(&source);
        let connection = Connection::open(source.join(DB)).unwrap();
        connection.execute_batch(damage).unwrap();
        drop(connection);
        resign(&source);
        let original = fs::read(source.join(DB)).unwrap();
        let destination = root.path().join("refused");
        assert!(backend
            .restore_backup(string(&source), string(&destination), CONFIRM.into())
            .is_err());
        assert!(!destination.exists());
        assert_eq!(original, fs::read(source.join(DB)).unwrap());
        assert_eq!(backend.bootstrap().unwrap().parties.len(), 1);
    }
}

#[test]
fn verified_version_one_safety_snapshot_is_recoverable_as_an_isolated_schema_three_profile() {
    let root = tempfile::tempdir().unwrap();
    let live = root.path().join("legacy-one.sqlite3");
    let connection = Connection::open(&live).unwrap();
    let migration = include_str!("../migrations/0001_core.sql");
    connection.execute_batch("CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY, checksum TEXT NOT NULL, applied_at TEXT NOT NULL);").unwrap();
    connection.execute_batch(migration).unwrap();
    connection
        .execute(
            "INSERT INTO schema_migrations VALUES(1,?1,'2026-10-15')",
            [xl_billing_core::infrastructure::sqlite::checksum(
                migration.as_bytes(),
            )],
        )
        .unwrap();
    connection.execute_batch("INSERT INTO businesses(id,name,created_at,updated_at) VALUES('business','Synthetic V1 Safety Business','2026-10-15','2026-10-15');
      INSERT INTO parties(id,business_id,name,address,created_at,updated_at) VALUES('party','business','Synthetic V1 Party','Address is not City','2026-10-15','2026-10-15');
      INSERT INTO items(id,business_id,name,unit,sale_rate_paise,qty_precision,created_at,updated_at) VALUES('item','business','Synthetic V1 Item','kg',420,3,'2026-10-15','2026-10-15');
      INSERT INTO invoice_series VALUES('series','business','2026-27','XL',2);
      INSERT INTO invoices(id,business_id,party_id,series_id,invoice_number,idempotency_key,request_hash,invoice_date,subtotal_paise,discount_paise,discount_kind,discount_value,total_paise,party_name_snapshot,party_phone_snapshot,party_address_snapshot,business_name_snapshot,business_phone_snapshot,business_address_snapshot,created_at,updated_at) VALUES('invoice','business','party','series','XL/2026-27/000001','legacy-key','synthetic-hash','2026-10-15',10500,0,'AMOUNT','0',10500,'Synthetic V1 Party','','Address is not City','Synthetic V1 Safety Business','','','2026-10-15','2026-10-15');
      INSERT INTO invoice_lines VALUES('line','invoice',0,'item','Synthetic V1 Item','kg','','',3,NULL,'25','25',420,10500);
      INSERT INTO payments(id,business_id,party_id,payment_date,amount_paise,method,idempotency_key,created_at) VALUES('initial','business','party','2026-10-15',2500,'Cash','invoice:invoice','2026-10-15');
      INSERT INTO payment_allocations VALUES('allocation','initial','invoice',2500);").unwrap();
    drop(connection);
    let backend = Backend::open(&live).unwrap();
    let snapshots = fs::read_dir(root.path().join("verified-backups"))
        .unwrap()
        .collect::<Result<Vec<_>, _>>()
        .unwrap();
    assert_eq!(snapshots.len(), 1);
    let snapshot = snapshots[0].path();
    let manifest = backend.validate_backup(string(&snapshot)).unwrap();
    assert_eq!(manifest.schema_version, 1);
    let original = fs::read(snapshot.join(DB)).unwrap();
    let original_manifest = fs::read(snapshot.join("manifest.json")).unwrap();
    let destination = root.path().join("recovered-one");
    let result = backend
        .restore_backup(string(&snapshot), string(&destination), CONFIRM.into())
        .unwrap();
    assert_eq!(
        result.manifest.schema_version,
        xl_billing_core::infrastructure::sqlite::SCHEMA_VERSION
    );
    assert_eq!(result.source_manifest.unwrap(), manifest);
    assert_eq!(fs::read(snapshot.join(DB)).unwrap(), original);
    assert_eq!(
        fs::read(snapshot.join("manifest.json")).unwrap(),
        original_manifest
    );
    let recovered = Backend::open(destination.join(DB)).unwrap();
    assert_eq!(
        recovered.get_invoice("invoice").unwrap(),
        backend.get_invoice("invoice").unwrap()
    );
    assert_eq!(
        recovered.get_invoice("invoice").unwrap().balance_paise,
        "8000"
    );
    assert_eq!(recovered.bootstrap().unwrap().parties[0].city, "");
    assert_eq!(
        recovered.bootstrap().unwrap().parties[0].outstanding_paise,
        "8000"
    );
    assert_eq!(
        recovered.health().unwrap().schema_version,
        xl_billing_core::infrastructure::sqlite::SCHEMA_VERSION
    );
}

#[test]
fn owner_workflow_creates_unique_children_in_existing_folder_and_preserves_source() {
    let root = tempfile::tempdir().unwrap();
    let backend = fixture(&root.path().join("live.sqlite3"));
    let before = serde_json::to_value(backend.bootstrap().unwrap()).unwrap();
    let first = backend.create_backup_in(string(root.path())).unwrap();
    let original = fs::read(Path::new(&first.directory).join(DB)).unwrap();
    let original_manifest = fs::read(Path::new(&first.directory).join("manifest.json")).unwrap();
    let second = backend.create_backup_in(string(root.path())).unwrap();
    assert_ne!(first.directory, second.directory);
    assert!(Path::new(&first.directory)
        .file_name()
        .unwrap()
        .to_str()
        .unwrap()
        .starts_with("XL-Billing-Backup-"));
    for _ in 0..2 {
        let result = backend
            .restore_backup_in(first.directory.clone(), string(root.path()), CONFIRM.into())
            .unwrap();
        assert_eq!(result.manifest, first.manifest);
        assert!(Path::new(&result.directory)
            .file_name()
            .unwrap()
            .to_str()
            .unwrap()
            .starts_with("XL-Billing-Restored-Test-"));
        let recovered = Backend::open(Path::new(&result.directory).join(DB)).unwrap();
        assert_eq!(
            serde_json::to_value(recovered.bootstrap().unwrap()).unwrap(),
            before
        );
    }
    assert_eq!(
        original,
        fs::read(Path::new(&first.directory).join(DB)).unwrap()
    );
    assert_eq!(
        original_manifest,
        fs::read(Path::new(&first.directory).join("manifest.json")).unwrap()
    );
    assert_eq!(
        serde_json::to_value(backend.bootstrap().unwrap()).unwrap(),
        before
    );
}

#[test]
fn owner_workflow_refuses_invalid_parent_confirmation_and_restore_inside_source() {
    let root = tempfile::tempdir().unwrap();
    let backend = fixture(&root.path().join("live.sqlite3"));
    let backup = backend.create_backup_in(string(root.path())).unwrap();
    let before_entries = fs::read_dir(&backup.directory).unwrap().count();
    for parent in [
        "relative".into(),
        string(&root.path().join("missing")),
        string(&root.path().join("live.sqlite3")),
    ] {
        assert!(backend.create_backup_in(parent.clone()).is_err());
        assert!(backend
            .restore_backup_in(backup.directory.clone(), parent, CONFIRM.into())
            .is_err());
    }
    assert!(backend
        .restore_backup_in(backup.directory.clone(), string(root.path()), "yes".into())
        .is_err());
    assert!(backend
        .restore_backup_in(
            backup.directory.clone(),
            backup.directory.clone(),
            CONFIRM.into()
        )
        .unwrap_err()
        .contains("outside"));
    assert_eq!(
        fs::read_dir(&backup.directory).unwrap().count(),
        before_entries
    );
    assert!(!root.path().join("missing").exists());
    assert_eq!(
        backend.validate_backup(backup.directory).unwrap(),
        backup.manifest
    );
}

#[test]
fn interrupted_owner_backup_is_refused_and_retry_uses_new_child() {
    let root = tempfile::tempdir().unwrap();
    let backend = fixture(&root.path().join("live.sqlite3"));
    let interrupted = root.path().join("XL-Billing-Backup-interrupted");
    fs::create_dir(&interrupted).unwrap();
    fs::write(interrupted.join(DB), b"synthetic partial snapshot").unwrap();
    let original = fs::read(interrupted.join(DB)).unwrap();
    assert!(backend.validate_backup(string(&interrupted)).is_err());
    assert!(backend
        .restore_backup_in(string(&interrupted), string(root.path()), CONFIRM.into())
        .is_err());
    let retry = backend.create_backup_in(string(root.path())).unwrap();
    assert_eq!(
        backend.validate_backup(retry.directory).unwrap(),
        retry.manifest
    );
    assert_eq!(fs::read(interrupted.join(DB)).unwrap(), original);
}

#[cfg(unix)]
#[test]
fn owner_workflow_rejects_symlink_parent_and_read_only_disk() {
    use std::os::unix::fs::symlink;
    let root = tempfile::tempdir().unwrap();
    let backend = fixture(&root.path().join("live.sqlite3"));
    let link = root.path().join("linked-parent");
    symlink(root.path(), &link).unwrap();
    assert!(backend.create_backup_in(string(&link)).is_err());
    let backup = backend.create_backup_in(string(root.path())).unwrap();
    let alias = root.path().join("backup-alias");
    symlink(&backup.directory, &alias).unwrap();
    assert!(backend
        .restore_backup(
            backup.directory.clone(),
            string(&alias.join("nested-restore")),
            CONFIRM.into()
        )
        .unwrap_err()
        .contains("outside"));
    assert!(!Path::new(&backup.directory).join("nested-restore").exists());
    assert_eq!(
        backend.validate_backup(backup.directory).unwrap(),
        backup.manifest
    );

    // /sys is read-only in both developer containers and Linux CI, even for root.
    assert!(backend.create_backup_in("/sys".into()).is_err());
    assert_eq!(backend.bootstrap().unwrap().parties.len(), 1);
}

#[test]
fn restore_schema_gate_accepts_every_older_schema_and_refuses_a_newer_one() {
    use xl_billing_core::application::backups::{ensure_restorable_schema, NEWER_BACKUP_SCHEMA};
    use xl_billing_core::infrastructure::sqlite::SCHEMA_VERSION;
    for version in 1..=SCHEMA_VERSION {
        assert_eq!(ensure_restorable_schema(version), Ok(()), "{version}");
    }
    assert_eq!(
        ensure_restorable_schema(SCHEMA_VERSION + 1).unwrap_err(),
        NEWER_BACKUP_SCHEMA
    );
    assert!(ensure_restorable_schema(0).is_err());
}
