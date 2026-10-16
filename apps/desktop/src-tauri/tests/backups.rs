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
            name: "Synthetic Recovery Party".into(),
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
    assert_eq!(result.manifest.schema_version, 2);
    assert!(result.manifest.database_bytes > 0);
    assert_eq!(result.manifest.database_sha256.len(), 64);
    assert!(!backup.join(format!("{DB}-wal")).exists());
    backend
        .create_party(PartyInput {
            name: "Synthetic Party After Snapshot".into(),
            address: "".into(),
            phone: "".into(),
        })
        .unwrap();
    let restored = root.path().join("restored");
    backend
        .restore_backup(string(&backup), string(&restored), CONFIRM.into())
        .unwrap();
    let marker: Value =
        serde_json::from_slice(&fs::read(restored.join("xl-synthetic-profile.json")).unwrap())
            .unwrap();
    assert_eq!(marker["formatVersion"], 1);
    assert_eq!(marker["syntheticOnly"], true);
    let recovery = Backend::open(restored.join(DB)).unwrap();
    assert_eq!(recovery.bootstrap().unwrap().parties.len(), 1);
    assert_eq!(backend.bootstrap().unwrap().parties.len(), 2);
    drop(recovery);
    assert_eq!(
        Backend::open(restored.join(DB))
            .unwrap()
            .bootstrap()
            .unwrap()
            .parties[0]
            .name,
        "Synthetic Recovery Party"
    );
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
    manifest_change(&backup, |value| value["schemaVersion"] = 2.into());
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
