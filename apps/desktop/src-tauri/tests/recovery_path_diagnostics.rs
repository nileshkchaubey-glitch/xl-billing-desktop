//! Explicit, retained Windows diagnosis using only new marked synthetic files.
#![cfg(windows)]
use rusqlite::{ffi, Connection};
use serde_json::json;
use std::{
    ffi::{CStr, CString},
    fs,
    path::Path,
    ptr,
};
use xl_billing_core::{Backend, BusinessInput};

const DB: &str = "xl-billing-test-profile.sqlite3";

fn probe(path: &Path, vfs: Option<&str>) -> serde_json::Value {
    let name = CString::new(path.to_str().unwrap()).unwrap();
    let vfs_name = vfs.map(|v| CString::new(v).unwrap());
    let mut db = ptr::null_mut();
    // sqlite3_open_v2 returns a diagnostic handle even when opening fails.
    unsafe {
        let result = ffi::sqlite3_open_v2(
            name.as_ptr(),
            &mut db,
            ffi::SQLITE_OPEN_READONLY,
            vfs_name.as_ref().map_or(ptr::null(), |v| v.as_ptr()),
        );
        assert!(!db.is_null());
        let system = ffi::sqlite3_system_errno(db);
        let extended = ffi::sqlite3_extended_errcode(db);
        let message = CStr::from_ptr(ffi::sqlite3_errmsg(db))
            .to_string_lossy()
            .into_owned();
        ffi::sqlite3_close(db);
        json!({"path":path,"characters":path.to_string_lossy().len(),"vfs":vfs,
            "result":result,"extendedCode":extended,"systemErrno":system,"message":message})
    }
}

#[test]
#[ignore = "Explicit Windows raw SQLite diagnosis; writes only a new repository artifact root"]
fn capture_windows_path_failures_before_fix() {
    let artifacts = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../../artifacts")
        .canonicalize()
        .unwrap();
    // Deliberately compare ordinary absolute Windows paths with canonical verbatim paths.
    let root = std::path::PathBuf::from(
        artifacts
            .to_str()
            .unwrap()
            .strip_prefix(r"\\?\")
            .unwrap_or(artifacts.to_str().unwrap()),
    )
    .join(format!("raw-path-{}", uuid::Uuid::new_v4()));
    fs::create_dir(&root).unwrap();
    fs::write(
        root.join("xl-synthetic-profile.json"),
        r#"{"formatVersion":1,"syntheticOnly":true}"#,
    )
    .unwrap();
    let backend = Backend::open(root.join(DB)).unwrap();
    backend
        .save_business(BusinessInput {
            name: "Synthetic Path Diagnosis".into(),
            address: "Fictional".into(),
            phone: "".into(),
        })
        .unwrap();
    let backup = root.join("verified");
    backend
        .create_backup(backup.to_str().unwrap().into())
        .unwrap();
    let mut deep = root.join("restored-workspaces");
    while deep.join(DB).as_os_str().len() < 280 {
        deep = deep.join("synthetic-nested-component");
    }
    fs::create_dir_all(&deep).unwrap();
    fs::write(
        deep.join("xl-synthetic-profile.json"),
        r#"{"formatVersion":1,"syntheticOnly":true}"#,
    )
    .unwrap();
    fs::copy(backup.join(DB), deep.join(DB)).unwrap();
    let original = deep.join(DB);
    let canonical = original.canonicalize().unwrap();
    let cases = vec![
        probe(&original, None),
        probe(&canonical, None),
        probe(&original, Some("win32-longpath")),
        probe(&canonical, Some("win32-longpath")),
    ];
    let c = Connection::open(root.join(DB)).unwrap();
    let target = deep.join("startup-backup");
    fs::create_dir(&target).unwrap();
    fs::File::create(target.join(DB)).unwrap();
    let vacuum = c.execute("VACUUM INTO ?1", [target.join(DB).to_str().unwrap()]);
    let vacuum_error = vacuum.as_ref().err().map(|e| format!("{e:?}"));
    let vacuum_system = unsafe { ffi::sqlite3_system_errno(c.handle()) };
    let result = json!({"sqliteVersion":rusqlite::version(),"freshSyntheticRoot":root,"openCases":cases,
        "vacuumIntoError":vacuum_error,"vacuumIntoSystemErrno":vacuum_system,
        "mappedRestoreErrorBeforeFix":backend.restore_backup(backup.to_str().unwrap().into(),deep.join("restore-attempt").to_str().unwrap().into(),"RESTORE TO NEW TEST PROFILE".into()).err()});
    fs::write(
        root.join("raw-sqlite-errors.json"),
        serde_json::to_vec_pretty(&result).unwrap(),
    )
    .unwrap();
    println!("{}", serde_json::to_string_pretty(&result).unwrap());
    assert_ne!(result["openCases"][0]["result"], 0);
    assert_eq!(result["openCases"][1]["result"], 0);
    assert_eq!(result["openCases"][3]["result"], 0);
    assert!(vacuum.is_err());
}
