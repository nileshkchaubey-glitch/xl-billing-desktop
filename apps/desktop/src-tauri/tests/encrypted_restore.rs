#![cfg(all(windows, feature = "desktop"))]
use std::{fs, path::Path};
use xl_billing_core::{
    backup_crypto, encrypted_backup_format, encrypted_backup_restore, Backend, BusinessInput,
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
    assert!(encrypted_backup_restore::restore(
        &backend,
        &archive,
        &cache,
        "Incorrect synthetic words",
        true
    )
    .is_err());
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
