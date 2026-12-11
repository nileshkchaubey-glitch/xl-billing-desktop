use std::{ffi::OsString, path::PathBuf};
use xl_billing_core::profile::database_path;

#[test]
fn default_profile_selection_does_not_create_or_reset_files() {
    let directory = tempfile::tempdir().unwrap();
    let default = directory.path().join("untouched");
    assert_eq!(
        database_path(default.clone(), Vec::<OsString>::new()).unwrap(),
        default.join("xl-billing-test-profile.sqlite3")
    );
    assert!(!default.exists());
}

#[test]
#[cfg(feature = "test-support")]
fn restore_selection_requires_absolute_path_marker_and_existing_regular_database() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path();
    let select = || {
        database_path(
            PathBuf::from("unused-default"),
            [
                OsString::from("--synthetic-profile"),
                path.as_os_str().into(),
            ],
        )
    };
    assert!(select().is_err());
    std::fs::write(
        path.join("xl-synthetic-profile.json"),
        r#"{"formatVersion":1,"syntheticOnly":true}"#,
    )
    .unwrap();
    assert!(select().is_err());
    std::fs::write(path.join("xl-billing-test-profile.sqlite3"), b"fixture").unwrap();
    assert!(
        select().is_err(),
        "A regular file is not proof of a valid synthetic database"
    );
    std::fs::remove_file(path.join("xl-billing-test-profile.sqlite3")).unwrap();
    xl_billing_core::Backend::open(path.join("xl-billing-test-profile.sqlite3")).unwrap();
    assert_eq!(
        select().unwrap(),
        path.join("xl-billing-test-profile.sqlite3")
    );
    let imported = imported_fixture(path, "selected-import", "imported-batch");
    xl_billing_core::profile::activate_imported_profile(path, &imported).unwrap();
    assert_eq!(
        select().unwrap(),
        path.join("xl-billing-test-profile.sqlite3"),
        "The explicit test fixture takes precedence over its saved selection"
    );
    std::fs::write(
        path.join("xl-synthetic-profile.json"),
        r#"{"formatVersion":1,"syntheticOnly":false}"#,
    )
    .unwrap();
    assert!(select().is_err());
    assert!(database_path(
        PathBuf::new(),
        ["--synthetic-profile", "relative"].map(OsString::from)
    )
    .is_err());
    assert!(database_path(PathBuf::new(), [OsString::from("--synthetic-profile")]).is_err());
    assert!(database_path(
        PathBuf::new(),
        ["--synthetic-profile", "one", "--synthetic-profile", "two"].map(OsString::from)
    )
    .is_err());
}

const DATABASE: &str = "xl-billing-test-profile.sqlite3";
const POINTER: &str = "xl-active-profile.json";

#[test]
fn malformed_profile_arguments_never_fall_back_to_default() {
    use xl_billing_core::profile::selection_directory;

    let root = tempfile::tempdir().unwrap();
    let default = root.path().join("default");
    let absolute = root.path().as_os_str().to_owned();
    for args in [
        vec!["--synthetic-profile".into()],
        vec!["--imported-profile".into(), "relative".into()],
        vec!["--synthetic-profile=fixture".into()],
        vec!["--imported-profile=import".into()],
        vec![
            "--imported-profile".into(),
            "--synthetic-profile".into(),
            absolute.clone(),
        ],
        vec![
            "--synthetic-profile".into(),
            absolute.clone(),
            "--synthetic-profile".into(),
            absolute.clone(),
        ],
        vec![
            "--imported-profile".into(),
            absolute.clone(),
            "--imported-profile".into(),
            absolute.clone(),
        ],
        vec![
            "--imported-profile".into(),
            absolute.clone(),
            "--synthetic-profile".into(),
            absolute,
        ],
    ] {
        assert!(
            database_path(default.clone(), args.clone()).is_err(),
            "{args:?}"
        );
        assert!(selection_directory(default.clone(), args).is_err());
    }
    assert!(!default.exists());
}

#[test]
#[cfg(not(feature = "test-support"))]
fn production_refuses_a_valid_raw_synthetic_fixture_without_touching_either_workspace() {
    use xl_billing_core::profile::selection_directory;

    let root = tempfile::tempdir().unwrap();
    let default = root.path().join("default");
    let raw = root.path().join("raw");
    let raw_db = raw.join(DATABASE);
    drop(xl_billing_core::Backend::open(&raw_db).unwrap());
    let marker = br#"{"formatVersion":1,"syntheticOnly":true}"#;
    std::fs::write(raw.join("xl-synthetic-profile.json"), marker).unwrap();
    std::fs::create_dir(&default).unwrap();
    let default_db = default.join(DATABASE);
    std::fs::write(&default_db, b"untouched default").unwrap();
    let raw_bytes = std::fs::read(&raw_db).unwrap();
    let args = ["--synthetic-profile".into(), raw.into_os_string()];
    for error in [
        database_path(default.clone(), args.clone()).unwrap_err(),
        selection_directory(default.clone(), args).unwrap_err(),
    ] {
        assert!(error.contains("Synthetic profile launch is unavailable"));
    }
    assert_eq!(std::fs::read(raw_db).unwrap(), raw_bytes);
    assert_eq!(std::fs::read(default_db).unwrap(), b"untouched default");
    assert_eq!(std::fs::read_dir(default).unwrap().count(), 1);
    assert!(!root.path().join("raw").join(POINTER).exists());
}

fn imported_fixture(parent: &std::path::Path, name: &str, batch: &str) -> PathBuf {
    let directory = parent.join(name);
    std::fs::create_dir(&directory).unwrap();
    let hash = "a".repeat(64);
    let connection = rusqlite::Connection::open(directory.join(DATABASE)).unwrap();
    connection
        .execute_batch(
            "CREATE TABLE import_batches (id TEXT, source_sha256 TEXT, synthetic_only INTEGER)",
        )
        .unwrap();
    connection
        .execute(
            "INSERT INTO import_batches VALUES (?1,?2,1)",
            rusqlite::params![batch, hash],
        )
        .unwrap();
    std::fs::write(
        directory.join("xl-imported-profile.json"),
        serde_json::to_vec(&serde_json::json!({
            "formatVersion":1, "syntheticOnly":true, "sourceSha256":hash, "batchId":batch
        }))
        .unwrap(),
    )
    .unwrap();
    directory
}

#[test]
fn confirmed_selection_is_persisted_without_changing_original_database() {
    use xl_billing_core::profile::activate_imported_profile;
    let root = tempfile::tempdir().unwrap();
    let original = root.path().join("original");
    std::fs::create_dir(&original).unwrap();
    std::fs::write(original.join(DATABASE), b"untouched synthetic original").unwrap();
    let first = imported_fixture(root.path(), "first", "batch-one");
    let second = imported_fixture(root.path(), "second", "batch-two");
    activate_imported_profile(&original, &first).unwrap();
    assert_eq!(
        database_path(original.clone(), []).unwrap(),
        first.canonicalize().unwrap().join(DATABASE)
    );
    activate_imported_profile(&original, &second).unwrap();
    assert_eq!(
        database_path(original.clone(), []).unwrap(),
        second.canonicalize().unwrap().join(DATABASE)
    );
    assert_eq!(
        std::fs::read(original.join(DATABASE)).unwrap(),
        b"untouched synthetic original"
    );
    assert_eq!(
        std::fs::read_dir(&original).unwrap().count(),
        2,
        "No temporary selection file remains"
    );
}

#[test]
fn invalid_activation_preserves_existing_selection_and_imported_files() {
    use xl_billing_core::profile::activate_imported_profile;
    let root = tempfile::tempdir().unwrap();
    let imported = imported_fixture(root.path(), "imported", "batch");
    activate_imported_profile(root.path(), &imported).unwrap();
    let pointer = std::fs::read(root.path().join(POINTER)).unwrap();
    assert!(activate_imported_profile(root.path(), &root.path().join("missing")).is_err());
    assert!(activate_imported_profile(root.path(), std::path::Path::new("relative")).is_err());
    assert!(activate_imported_profile(std::path::Path::new("relative"), &imported).is_err());
    let c = rusqlite::Connection::open(imported.join(DATABASE)).unwrap();
    c.execute(
        "UPDATE import_batches SET source_sha256=?1",
        ["b".repeat(64)],
    )
    .unwrap();
    drop(c);
    assert!(activate_imported_profile(root.path(), &imported).is_err());
    assert_eq!(std::fs::read(root.path().join(POINTER)).unwrap(), pointer);
    assert!(imported.join(DATABASE).is_file());
}

#[test]
fn invalid_or_unavailable_selection_fails_instead_of_opening_original() {
    let root = tempfile::tempdir().unwrap();
    let original = root.path().to_path_buf();
    let select = || database_path(original.clone(), Vec::<OsString>::new());
    assert_eq!(select().unwrap(), original.join(DATABASE));
    for bytes in [
        b"{".as_slice(),
        br#"{"formatVersion":2,"directory":"missing","sourceSha256":"a","batchId":"b"}"#,
        &vec![b' '; 17 * 1024],
    ] {
        std::fs::write(original.join(POINTER), bytes).unwrap();
        assert!(select().is_err());
    }
    let imported = imported_fixture(root.path(), "imported", "batch");
    xl_billing_core::profile::activate_imported_profile(root.path(), &imported).unwrap();
    let mut marker: serde_json::Value =
        serde_json::from_slice(&std::fs::read(imported.join("xl-imported-profile.json")).unwrap())
            .unwrap();
    marker["batchId"] = serde_json::json!("replaced-batch");
    let c = rusqlite::Connection::open(imported.join(DATABASE)).unwrap();
    c.execute("UPDATE import_batches SET id='replaced-batch'", [])
        .unwrap();
    drop(c);
    std::fs::write(
        imported.join("xl-imported-profile.json"),
        serde_json::to_vec(&marker).unwrap(),
    )
    .unwrap();
    assert!(select().unwrap_err().contains("identity changed"));
    std::fs::remove_file(imported.join(DATABASE)).unwrap();
    assert!(select().is_err());
    assert!(
        !original.join(DATABASE).exists(),
        "No default database is created on selection failure"
    );
}

#[test]
fn explicit_profiles_override_invalid_default_pointer_and_scope_activation() {
    use xl_billing_core::profile::{activate_imported_profile, selection_directory};
    let root = tempfile::tempdir().unwrap();
    let default = root.path().join("default");
    std::fs::create_dir(&default).unwrap();
    std::fs::write(default.join(POINTER), b"invalid").unwrap();
    let imported = imported_fixture(root.path(), "imported", "batch");
    let args = [
        OsString::from("--imported-profile"),
        imported.as_os_str().to_owned(),
    ];
    assert_eq!(
        database_path(default.clone(), args.clone()).unwrap(),
        imported.join(DATABASE)
    );
    assert_eq!(
        selection_directory(default.clone(), args).unwrap(),
        imported
    );
    let other = imported_fixture(root.path(), "other", "batch-two");
    activate_imported_profile(&imported, &other).unwrap();
    assert_eq!(
        database_path(
            default.clone(),
            ["--imported-profile".into(), imported.into_os_string()]
        )
        .unwrap(),
        root.path().join("imported").join(DATABASE),
        "The verified legacy shortcut takes precedence over its selection pointer"
    );
    assert_eq!(std::fs::read(default.join(POINTER)).unwrap(), b"invalid");
    assert_eq!(selection_directory(default.clone(), []).unwrap(), default);
}

#[test]
fn non_regular_selection_destination_is_never_replaced() {
    let root = tempfile::tempdir().unwrap();
    let imported = imported_fixture(root.path(), "imported", "batch");
    let pointer = root.path().join(POINTER);
    std::fs::create_dir(&pointer).unwrap();
    std::fs::write(pointer.join("preserved"), b"synthetic sentinel").unwrap();
    assert!(xl_billing_core::profile::activate_imported_profile(root.path(), &imported).is_err());
    assert!(database_path(root.path().into(), []).is_err());
    assert_eq!(
        std::fs::read(pointer.join("preserved")).unwrap(),
        b"synthetic sentinel"
    );
    assert!(database_path(
        root.path().into(),
        [
            OsString::from("--synthetic-profile"),
            OsString::from("one"),
            OsString::from("--imported-profile"),
            OsString::from("two"),
        ]
    )
    .is_err());
}
