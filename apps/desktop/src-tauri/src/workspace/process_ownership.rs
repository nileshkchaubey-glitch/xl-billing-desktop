//! Cooperative Windows workspace ownership for opt-in updater builds.
//! A persistent empty sidecar is not itself a lock. Windows holds the exclusive
//! share reservation for the lifetime of the handle, including process exit.
//! Never delete a stale sidecar. Legacy binaries and external writers do not
//! participate; this is not an installation or security boundary against them.
use std::{
    fs::{self, File, OpenOptions},
    os::windows::fs::{MetadataExt, OpenOptionsExt},
    path::{Path, PathBuf},
};

const OWNER_FILE: &str = ".xl-workspace-owner.lock";
const REPARSE_POINT: u32 = 0x400;
const OPEN_REPARSE_POINT: u32 = 0x00200000;

#[must_use]
pub(crate) struct ProcessLease {
    directory: PathBuf,
    _handle: File,
}

fn directory_for(database: &Path) -> Result<PathBuf, String> {
    if database == Path::new(":memory:") {
        return Err("A persistent workspace is required".into());
    }
    let parent = database
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or(Path::new("."));
    let directory = fs::canonicalize(parent).map_err(|_| "Cannot resolve workspace folder")?;
    if !directory.is_dir() {
        return Err("Workspace folder unavailable".into());
    }
    match fs::symlink_metadata(database) {
        Ok(meta) if !meta.is_file() || meta.file_attributes() & REPARSE_POINT != 0 => {
            return Err("Workspace database must be a regular file".into());
        }
        Ok(_) => {}
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(_) => return Err("Cannot inspect workspace database".into()),
    }
    Ok(directory)
}

impl ProcessLease {
    pub(crate) fn acquire(database: &Path) -> Result<Self, String> {
        let directory = directory_for(database)?;
        // Deny all sharing, including delete/rename. OPEN_REPARSE_POINT opens
        // the entry rather than following a final-component link.
        let handle = OpenOptions::new().read(true).write(true).create(true).truncate(false)
            .share_mode(0).custom_flags(OPEN_REPARSE_POINT)
            .open(directory.join(OWNER_FILE))
            .map_err(|_| "Workspace ownership unavailable. Close the other cooperating session or check folder access.")?;
        let meta = handle
            .metadata()
            .map_err(|_| "Cannot inspect workspace ownership file")?;
        if !meta.is_file() || meta.len() != 0 || meta.file_attributes() & REPARSE_POINT != 0 {
            return Err("Invalid workspace ownership file; preserved without changes".into());
        }
        Ok(Self {
            directory,
            _handle: handle,
        })
    }
    pub(crate) fn matches(&self, database: &Path) -> Result<(), String> {
        if directory_for(database)? != self.directory {
            return Err("Workspace ownership does not match the database folder".into());
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn update_process_ownership_child() {
        let Some(path) = std::env::var_os("XL_SYNTHETIC_OWNER_TEST_DB") else {
            return;
        };
        let database = PathBuf::from(path);
        let blocked = std::env::var_os("XL_SYNTHETIC_OWNER_TEST_BLOCKED").as_deref()
            == Some(std::ffi::OsStr::new("1"));
        let lease = ProcessLease::acquire(&database);
        assert_eq!(lease.is_err(), blocked);
    }

    #[test]
    fn update_process_ownership_denies_second_process_and_recovers_after_exit() {
        let d = tempfile::tempdir().unwrap();
        let db = d.path().join("synthetic.sqlite3");
        let child = |blocked: bool| {
            std::process::Command::new(std::env::current_exe().unwrap())
                .args([
                    "--exact",
                    "workspace::process_ownership::tests::update_process_ownership_child",
                    "--nocapture",
                ])
                .env("XL_SYNTHETIC_OWNER_TEST_DB", &db)
                .env(
                    "XL_SYNTHETIC_OWNER_TEST_BLOCKED",
                    if blocked { "1" } else { "0" },
                )
                .output()
                .unwrap()
        };
        let lease = ProcessLease::acquire(&db).unwrap();
        assert!(ProcessLease::acquire(&db).is_err());
        assert!(fs::remove_file(d.path().join(OWNER_FILE)).is_err());
        let result = child(true);
        assert!(result.status.success(), "{:?}", result);
        assert!(String::from_utf8_lossy(&result.stdout).contains("1 passed"));
        drop(lease);
        let result = child(false);
        assert!(result.status.success(), "{:?}", result);
        assert!(String::from_utf8_lossy(&result.stdout).contains("1 passed"));
        assert!(ProcessLease::acquire(&db).is_ok());
        assert!(d.path().join(OWNER_FILE).is_file());
        assert!(!db.exists());
    }

    #[test]
    fn update_process_ownership_is_folder_scoped_and_preserves_invalid_file() {
        let d = tempfile::tempdir().unwrap();
        let other = tempfile::tempdir().unwrap();
        let db = d.path().join("one.sqlite3");
        let lease = ProcessLease::acquire(&db).unwrap();
        assert!(ProcessLease::acquire(&d.path().join("two.sqlite3")).is_err());
        assert!(ProcessLease::acquire(&other.path().join("one.sqlite3")).is_ok());
        assert!(lease.matches(&other.path().join("one.sqlite3")).is_err());
        drop(lease);
        fs::write(d.path().join(OWNER_FILE), b"unexpected").unwrap();
        assert!(ProcessLease::acquire(&db).is_err());
        assert_eq!(fs::read(d.path().join(OWNER_FILE)).unwrap(), b"unexpected");
    }

    #[test]
    fn update_process_ownership_precedes_writable_backend_open() {
        let d = tempfile::tempdir().unwrap();
        let db = d.path().join("synthetic.sqlite3");
        let lease = ProcessLease::acquire(&db).unwrap();
        assert!(crate::Backend::open_owned(&db).is_err());
        assert!(!db.exists());
        drop(lease);
        let backend = crate::Backend::open_owned(&db).unwrap();
        assert!(backend.has_process_ownership());
        assert!(crate::Backend::open_owned(&db).is_err());
        drop(backend);
        assert!(crate::Backend::open_owned(&db).is_ok());
    }
}
