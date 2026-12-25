#![cfg(all(windows, feature = "desktop"))]
#[path = "support/schema_sixteen.rs"]
mod schema_sixteen;
#[path = "support/schema_two.rs"]
mod schema_two;
use std::{fs, path::Path};
use xl_billing_core::{
    application::backups::{BackupManifest, NEWER_BACKUP_SCHEMA},
    backup_crypto, encrypted_backup_format, encrypted_backup_restore,
    infrastructure::sqlite::SCHEMA_VERSION,
    Backend, BusinessInput,
};
const WORDS: &str = "Synthetic recovery words for release 2026";
const DB: &str = "xl-billing-test-profile.sqlite3";

fn fixture(root: &Path) -> (Backend, std::path::PathBuf) {
    let backend = Backend::open(root.join(DB)).unwrap();
    backend
        .save_business(BusinessInput {
            name: "Synthetic Unicode दुकान".into(),
            address: "".into(),
            phone: "".into(),
        })
        .unwrap();
    let backup = backend
        .create_backup(root.join("backup").to_string_lossy().into_owned())
        .unwrap();
    let bytes = fs::read(Path::new(&backup.directory).join(DB)).unwrap();
    let packed = encrypted_backup_format::package_snapshot(&backup.manifest, &bytes).unwrap();
    let archive = root.join("synthetic.xlbenc");
    fs::write(&archive, backup_crypto::encrypt(&packed, WORDS).unwrap()).unwrap();
    (backend, archive)
}

#[test]
fn encrypted_recovery_preserves_source_and_retries_as_verified_siblings() {
    let temp = tempfile::tempdir().unwrap();
    let (backend, archive) = fixture(temp.path());
    let before = fs::read(&archive).unwrap();
    let cache = temp.path().join("private-cache");
    let first = encrypted_backup_restore::restore(&backend, &archive, &cache, WORDS, true).unwrap();
    let second =
        encrypted_backup_restore::restore(&backend, &archive, &cache, WORDS, true).unwrap();
    assert_ne!(first.directory, second.directory);
    assert_eq!(
        Path::new(&first.directory).parent(),
        Path::new(&second.directory).parent()
    );
    assert_eq!(first.manifest, second.manifest);
    assert_eq!(fs::read(&archive).unwrap(), before);
    assert!(fs::read_dir(&cache).unwrap().next().is_none());
    assert!(!temp.path().join("xl-active-profile.json").exists());
    let selection = temp.path().join("selection");
    fs::create_dir(&selection).unwrap();
    let workspace = xl_billing_core::workspace::Workspace::new(backend, selection.clone());
    workspace
        .open_restored_copy(Path::new(&first.directory))
        .unwrap();
    let selected = xl_billing_core::profile::database_path(selection, std::iter::empty()).unwrap();
    assert_eq!(
        Backend::open(selected)
            .unwrap()
            .bootstrap()
            .unwrap()
            .business
            .unwrap()
            .name,
        "Synthetic Unicode दुकान"
    );
}

#[test]
fn encrypted_recovery_rejects_cancel_wrong_words_tampering_and_path_hazards() {
    let temp = tempfile::tempdir().unwrap();
    let (backend, archive) = fixture(temp.path());
    let cache = temp.path().join("private-cache");
    assert!(encrypted_backup_restore::restore(&backend, &archive, &cache, WORDS, false).is_err());
    assert_eq!(
        encrypted_backup_restore::restore(
            &backend,
            &archive,
            &cache,
            "Incorrect synthetic words",
            true
        )
        .err()
        .unwrap(),
        "Wrong password, or the file is damaged."
    );
    assert!(encrypted_backup_restore::restore(
        &backend,
        Path::new("relative.xlbenc"),
        &cache,
        WORDS,
        true
    )
    .is_err());
    assert!(encrypted_backup_restore::restore(
        &backend,
        &temp.path().join("..\\synthetic.xlbenc"),
        &cache,
        WORDS,
        true
    )
    .is_err());
    let directory = temp.path().join("directory.xlbenc");
    fs::create_dir(&directory).unwrap();
    assert!(encrypted_backup_restore::restore(&backend, &directory, &cache, WORDS, true).is_err());
    let mut bytes = fs::read(&archive).unwrap();
    let last = bytes.len() - 1;
    bytes[last] ^= 1;
    fs::write(&archive, bytes).unwrap();
    assert!(encrypted_backup_restore::restore(&backend, &archive, &cache, WORDS, true).is_err());
    fs::write(&archive, b"corrupt").unwrap();
    assert!(encrypted_backup_restore::restore(&backend, &archive, &cache, WORDS, true).is_err());
    assert!(!cache.exists());
    assert!(!temp.path().join("restored-workspaces").exists());
}

#[test]
fn encrypted_recovery_rejects_authenticated_bad_manifest_schema_and_sqlite() {
    let temp = tempfile::tempdir().unwrap();
    let (backend, archive) = fixture(temp.path());
    let cache = temp.path().join("private-cache");
    let packed = backup_crypto::decrypt(&fs::read(&archive).unwrap(), WORDS).unwrap();
    let (manifest, database) = encrypted_backup_format::unpack_snapshot(&packed).unwrap();
    for variant in 0..5 {
        let mut m = manifest.clone();
        let mut db = database.clone();
        match variant {
            0 => m.schema_version = xl_billing_core::infrastructure::sqlite::SCHEMA_VERSION + 1,
            1 => m.database_sha256 = "0".repeat(64),
            2 => m.database_bytes += 1,
            3 => m.schema_version = 9,
            _ => {
                db[..16].fill(0);
                m.database_sha256 = backup_crypto::sha256(&db);
            }
        }
        let meta = serde_json::to_vec(&m).unwrap();
        let mut body = (meta.len() as u32).to_le_bytes().to_vec();
        body.extend(meta);
        body.extend(db);
        fs::write(&archive, backup_crypto::encrypt(&body, WORDS).unwrap()).unwrap();
        assert!(
            encrypted_backup_restore::restore(&backend, &archive, &cache, WORDS, true).is_err()
        );
    }
    assert!(fs::read_dir(cache).unwrap().next().is_none());
    assert!(!temp.path().join("restored-workspaces").exists());
}

#[test]
fn pre_change_schema11_archive_restores_to_a_separate_verified_workspace() {
    // Generated on the pre-WP1 revision with its snapshot and encryption code.
    const ARCHIVE: &[u8] = include_bytes!("fixtures/encrypted-schema11.xlbenc");
    let temp = tempfile::tempdir().unwrap();
    let active = temp.path().join(DB);
    let backend = Backend::open(&active).unwrap();
    let archive = temp.path().join("pre-change.xlbenc");
    fs::write(&archive, ARCHIVE).unwrap();
    let restored = encrypted_backup_restore::restore(
        &backend,
        &archive,
        &temp.path().join("private-cache"),
        "Synthetic recovery words for WP1",
        true,
    )
    .unwrap();
    // The restored copy is upgraded to the app's schema (SYS-03, #88/#90).
    assert_eq!(
        restored.manifest.schema_version,
        xl_billing_core::infrastructure::sqlite::SCHEMA_VERSION
    );
    // The original backup stays recorded as schema 11.
    assert_eq!(
        restored.source_manifest.as_ref().map(|m| m.schema_version),
        Some(11)
    );
    let restored_file = Path::new(&restored.directory).join(DB);
    assert_ne!(restored_file, active);
    let recovered = Backend::open(restored_file)
        .unwrap()
        .bootstrap()
        .unwrap()
        .business
        .unwrap();
    assert_eq!(recovered.name, "XL Billing WP1 synthetic recovery");
    assert!(backend.bootstrap().unwrap().business.is_none());
    assert_eq!(fs::read(archive).unwrap(), ARCHIVE);
    assert!(!temp.path().join("xl-active-profile.json").exists());
}

/// A database file of an older app version, sealed as an .xlbenc archive exactly like its
/// own backup.
fn sealed(database: &Path, schema_version: i64) -> (std::path::PathBuf, BackupManifest) {
    let bytes = fs::read(database).unwrap();
    let manifest = BackupManifest {
        format_version: 1,
        schema_version,
        created_at: "2026-10-16T00:00:00.000Z".into(),
        database_sha256: backup_crypto::sha256(&bytes),
        database_bytes: bytes.len() as u64,
    };
    let packed = encrypted_backup_format::package_snapshot(&manifest, &bytes).unwrap();
    let archive = database.with_extension("xlbenc");
    fs::write(&archive, backup_crypto::encrypt(&packed, WORDS).unwrap()).unwrap();
    (archive, manifest)
}

/// A genuine schema-2 database (built from the immutable migrations 1-2).
fn older_schema_archive(root: &Path) -> (std::path::PathBuf, BackupManifest) {
    let database = root.join("schema-two.sqlite3");
    schema_two::fixture(&database);
    sealed(&database, 2)
}

#[test]
fn schema_sixteen_archive_keeps_every_old_cost_in_the_upgraded_copy() {
    let temp = tempfile::tempdir().unwrap();
    let backend = Backend::open(temp.path().join(DB)).unwrap();
    let database = temp.path().join("schema-sixteen.sqlite3");
    schema_sixteen::fixture(&database);
    let (archive, manifest) = sealed(&database, 16);
    let cache = temp.path().join("private-cache");
    let restored =
        encrypted_backup_restore::restore(&backend, &archive, &cache, WORDS, true).unwrap();
    assert_eq!(restored.manifest.schema_version, SCHEMA_VERSION);
    assert_eq!(restored.source_manifest.as_ref(), Some(&manifest));
    let copy = Backend::open(Path::new(&restored.directory).join(DB)).unwrap();
    assert_eq!(copy.health().unwrap().schema_version, SCHEMA_VERSION);
    let old = copy.get_purchase("pb").unwrap().purchase;
    assert_eq!(old.total_paise, "139500");
    assert!(old.lines.iter().all(|line| line.cost_paise.is_none()));
    let stock = copy.item_stock().unwrap().rows;
    let values: Vec<_> = stock.iter().map(|row| row.value_paise.as_str()).collect();
    assert_eq!(values, ["67500", "58500"]);
}

#[test]
fn older_schema_archive_restores_into_an_upgraded_copy_and_leaves_the_source_unchanged() {
    let temp = tempfile::tempdir().unwrap();
    let active = temp.path().join(DB);
    let backend = Backend::open(&active).unwrap();
    let (archive, manifest) = older_schema_archive(temp.path());
    let before = schema_two::records(&temp.path().join("schema-two.sqlite3"));
    let archive_before = fs::read(&archive).unwrap();
    let cache = temp.path().join("private-cache");
    assert!(encrypted_backup_restore::restore(
        &backend,
        &archive,
        &cache,
        "Incorrect synthetic words",
        true
    )
    .is_err());
    let restored =
        encrypted_backup_restore::restore(&backend, &archive, &cache, WORDS, true).unwrap();
    // The new copy is upgraded to the app's schema; the source identity is kept.
    assert_eq!(restored.manifest.schema_version, SCHEMA_VERSION);
    assert_eq!(restored.source_manifest.as_ref(), Some(&manifest));
    assert_ne!(restored.manifest.database_sha256, manifest.database_sha256);
    let directory = Path::new(&restored.directory);
    assert_eq!(
        backend.validate_backup(restored.directory.clone()).unwrap(),
        restored.manifest
    );
    assert_eq!(
        serde_json::from_slice::<serde_json::Value>(
            &fs::read(directory.join("source-manifest.json")).unwrap()
        )
        .unwrap()["schemaVersion"],
        2
    );
    // Every table and row survives; later migrations only add columns.
    let after = schema_two::records(&directory.join(DB));
    assert_eq!(
        after.keys().collect::<Vec<_>>(),
        before.keys().collect::<Vec<_>>()
    );
    for (table, rows) in &before {
        assert_eq!(after[table].len(), rows.len(), "{table}");
    }
    let boot = Backend::open(directory.join(DB))
        .unwrap()
        .bootstrap()
        .unwrap();
    assert_eq!(boot.business.unwrap().name, "Synthetic Schema Two");
    assert_eq!(boot.parties[0].outstanding_paise, "29000");
    // Source archive, private cache and the active workspace stay untouched.
    assert_eq!(fs::read(&archive).unwrap(), archive_before);
    assert!(fs::read_dir(&cache).unwrap().next().is_none());
    assert!(backend.bootstrap().unwrap().business.is_none());
    assert!(!temp.path().join("xl-active-profile.json").exists());
}

#[test]
fn newer_schema_archive_is_refused_with_an_update_message() {
    let temp = tempfile::tempdir().unwrap();
    let (backend, archive) = fixture(temp.path());
    let packed = backup_crypto::decrypt(&fs::read(&archive).unwrap(), WORDS).unwrap();
    let (mut manifest, database) = encrypted_backup_format::unpack_snapshot(&packed).unwrap();
    manifest.schema_version = SCHEMA_VERSION + 1;
    let repacked = encrypted_backup_format::package_snapshot(&manifest, &database).unwrap();
    fs::write(&archive, backup_crypto::encrypt(&repacked, WORDS).unwrap()).unwrap();
    let cache = temp.path().join("private-cache");
    assert_eq!(
        encrypted_backup_restore::restore(&backend, &archive, &cache, WORDS, true).unwrap_err(),
        NEWER_BACKUP_SCHEMA
    );
    assert!(!cache.exists());
    assert!(!temp.path().join("restored-workspaces").exists());
}
