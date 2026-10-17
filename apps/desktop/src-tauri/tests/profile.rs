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
