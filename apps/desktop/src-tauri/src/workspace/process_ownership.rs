//! Cooperative Windows workspace ownership for opt-in updater builds.
//! Windows holds the exclusive share reservation until the handle closes.
//! A flushed pending flag also fences later startup if marker creation fails.
//! Never delete a stale sidecar. Legacy binaries and external writers do not
//! participate; this is not an installation or security boundary against them.
use std::{
    fs::{self, File, OpenOptions},
    io::Read,
    os::windows::fs::{MetadataExt, OpenOptionsExt},
    path::{Path, PathBuf},
};
use uuid::Uuid;

const OWNER_FILE: &str = ".xl-workspace-owner.lock";
const REPARSE_POINT: u32 = 0x400;
const OPEN_REPARSE_POINT: u32 = 0x00200000;
const UPDATE_FENCE: &[u8] = b"xl-billing-update-pending/v1\n";
const FENCE_BYTES: usize = UPDATE_FENCE.len() + 16;

#[must_use]
pub(crate) struct ProcessLease {
    directory: PathBuf,
    _handle: File,
    _fence_id: Option<Uuid>,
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
        Self::open(database, false)
    }

    #[cfg(feature = "desktop")]
    pub(super) fn acquire_for_assessment(database: &Path) -> Result<Self, String> {
        Self::open(database, true)
    }

    fn open(database: &Path, assessment: bool) -> Result<Self, String> {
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
        if !meta.is_file() || meta.file_attributes() & REPARSE_POINT != 0 {
            return Err("Invalid workspace ownership file; preserved without changes".into());
        }
        let fence_id = if meta.len() == 0 {
            None
        } else {
            let mut bytes = [0; FENCE_BYTES];
            if !assessment
                || meta.len() != bytes.len() as u64
                || (&handle).read_exact(&mut bytes).is_err()
                || !bytes.starts_with(UPDATE_FENCE)
            {
                return Err(
                    "Workspace ownership is fenced. Recover the verified workspace first.".into(),
                );
            }
            Some(
                Uuid::from_slice(&bytes[UPDATE_FENCE.len()..])
                    .map_err(|_| "Invalid workspace fence")?,
            )
        };
        Ok(Self {
            directory,
            _handle: handle,
            _fence_id: fence_id,
        })
    }

    #[cfg(feature = "desktop")]
    pub(super) fn fence_id(&self) -> Option<Uuid> {
        self._fence_id
    }

    #[cfg(all(feature = "desktop", feature = "test-support", target_arch = "x86_64"))]
    pub(crate) fn arm_update_fence(&self, database: &Path, id: Uuid) -> Result<(), String> {
        use std::io::{Seek, Write};

        self.matches(database)?;
        let mut file = &self._handle;
        if file
            .metadata()
            .map_err(|_| "Cannot inspect workspace fence")?
            .len()
            != 0
        {
            return Err("A workspace fence already exists".into());
        }
        let mut expected = [0; FENCE_BYTES];
        let (prefix, attempt) = expected.split_at_mut(UPDATE_FENCE.len());
        prefix.copy_from_slice(UPDATE_FENCE);
        attempt.copy_from_slice(id.as_bytes());
        let mut bytes = [0; FENCE_BYTES];
        file.rewind()
            .and_then(|()| file.write_all(&expected))
            .and_then(|()| file.sync_all())
            .and_then(|()| file.rewind())
            .and_then(|()| file.read_exact(&mut bytes))
            .map_err(|_| "Cannot flush and verify the workspace fence")?;
        if bytes != expected {
            return Err("Workspace fence readback failed".into());
        }
        Ok(())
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
        #[cfg(all(feature = "desktop", feature = "test-support", target_arch = "x86_64"))]
        if std::env::var_os("XL_SYNTHETIC_OWNER_TEST_INTERRUPT").is_some() {
            let lease = ProcessLease::acquire(&database).unwrap();
            lease
                .arm_update_fence(&database, Uuid::from_u128(17))
                .unwrap();
            // Terminate the disposable test process before it can publish the
            // DPAPI sidecar or run a Rust destructor.
            std::process::exit(71);
        }
        let blocked = std::env::var_os("XL_SYNTHETIC_OWNER_TEST_BLOCKED").as_deref()
            == Some(std::ffi::OsStr::new("1"));
        let lease = ProcessLease::acquire(&database);
        assert_eq!(lease.is_err(), blocked);
    }

    #[cfg(all(feature = "desktop", feature = "test-support", target_arch = "x86_64"))]
    #[test]
    fn update_process_ownership_survives_exit_before_marker_creation() {
        let dir = tempfile::tempdir().unwrap();
        let database = dir.path().join("synthetic.sqlite3");
        let result = std::process::Command::new(std::env::current_exe().unwrap())
            .args([
                "--exact",
                "workspace::process_ownership::tests::update_process_ownership_child",
            ])
            .env("XL_SYNTHETIC_OWNER_TEST_DB", &database)
            .env("XL_SYNTHETIC_OWNER_TEST_INTERRUPT", "1")
            .output()
            .unwrap();
        assert_eq!(result.status.code(), Some(71), "{result:?}");
        assert!(crate::Backend::open_owned(&database)
            .err()
            .unwrap()
            .contains("fenced"));
        assert!(!database.exists());
        assert!(crate::workspace::restart_checkpoint::ensure_clear(&database).is_ok());
        let evidence = fs::read(dir.path().join(OWNER_FILE)).unwrap();
        assert_eq!(&evidence[..UPDATE_FENCE.len()], UPDATE_FENCE);
        assert_eq!(
            ProcessLease::acquire_for_assessment(&database)
                .unwrap()
                .fence_id(),
            Some(Uuid::from_u128(17))
        );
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
    // This is a real Windows kernel sharing probe for the future transfer
    // protocol, NOT a production successor launcher or an authority to clear.
    // Only the disposable test executable participates; the publisher/recovery
    // requirements of StagedUpdate and NativeRestartAssessment are unchanged.
    #[cfg(all(feature = "desktop", feature = "test-support", target_arch = "x86_64"))]
    #[test]
    fn update_process_ownership_native_duplicate_child() {
        use std::{
            ffi::OsString,
            io::{BufRead, Seek, Write},
            os::windows::{
                ffi::OsStringExt,
                io::{AsRawHandle, FromRawHandle},
            },
        };
        use windows::Win32::{
            Foundation::HANDLE,
            Storage::FileSystem::{GetFinalPathNameByHandleW, VOLUME_NAME_DOS},
        };
        let Some(database) = std::env::var_os("XL_SYNTHETIC_OWNER_TRANSFER_DB").map(PathBuf::from)
        else {
            return;
        };
        let directory = directory_for(&database).unwrap();
        let mut input = std::io::stdin().lock();
        let mut line = String::new();
        input.read_line(&mut line).unwrap();
        let fields = line.split_whitespace().collect::<Vec<_>>();
        assert_eq!(fields.len(), 3);
        let handle: usize = fields[0].parse().unwrap();
        let fence = Uuid::parse_str(fields[1]).unwrap();
        let nonce = Uuid::parse_str(fields[2]).unwrap();
        assert_ne!(handle, 0);
        // SAFETY: the parent duplicated its synthetic file handle specifically
        // into this child (not inherited from a numeric handle in another process).
        let mut file = unsafe { File::from_raw_handle(handle as *mut std::ffi::c_void) };
        let metadata = file.metadata().unwrap();
        assert!(metadata.is_file() && metadata.file_attributes() & REPARSE_POINT == 0);
        let mut path = [0u16; 1024];
        let length = unsafe {
            GetFinalPathNameByHandleW(HANDLE(file.as_raw_handle()), &mut path, VOLUME_NAME_DOS)
        } as usize;
        assert!(length > 0 && length < path.len());
        assert_eq!(
            PathBuf::from(OsString::from_wide(&path[..length])),
            directory.join(OWNER_FILE)
        );
        let mut bytes = [0u8; FENCE_BYTES];
        assert_eq!(metadata.len(), FENCE_BYTES as u64);
        file.rewind().unwrap();
        file.read_exact(&mut bytes).unwrap();
        assert_eq!(&bytes[..UPDATE_FENCE.len()], UPDATE_FENCE);
        assert_eq!(&bytes[UPDATE_FENCE.len()..], fence.as_bytes());
        // Challenge reply binds the acknowledgement to this live child. The
        // parent still holds the original reservation while receiving it.
        let mut ack = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(directory.join("synthetic-transfer-ack"))
            .unwrap();
        writeln!(ack, "{} {}", nonce, std::process::id()).unwrap();
        ack.sync_all().unwrap();
        drop(ack);
        line.clear();
        assert_ne!(input.read_line(&mut line).unwrap(), 0);
        assert_eq!(line.trim(), "release");
        drop(file);
    }

    #[cfg(all(feature = "desktop", feature = "test-support", target_arch = "x86_64"))]
    #[test]
    fn update_process_ownership_native_duplicate_survives_predecessor_drop() {
        use std::{
            io::Write,
            os::windows::io::AsRawHandle,
            process::{Child, Command, Stdio},
            thread,
            time::{Duration, Instant},
        };
        use windows::Win32::{
            Foundation::{DuplicateHandle, DUPLICATE_SAME_ACCESS, HANDLE},
            System::Threading::GetCurrentProcess,
        };
        // A failed test must not leave its owned child waiting indefinitely.
        struct ChildCleanup(Child);
        impl Drop for ChildCleanup {
            fn drop(&mut self) {
                if self.0.try_wait().ok().flatten().is_none() {
                    let _ = self.0.kill();
                    let _ = self.0.wait();
                }
            }
        }
        let d = tempfile::tempdir().unwrap();
        let database = d.path().join("synthetic.sqlite3");
        let fence = Uuid::new_v4();
        let nonce = Uuid::new_v4();
        let lease = ProcessLease::acquire(&database).unwrap();
        lease.arm_update_fence(&database, fence).unwrap();
        let mut child = ChildCleanup(
            Command::new(std::env::current_exe().unwrap())
                .args([
                    "--exact",
                    concat!(
                        module_path!(),
                        "::update_process_ownership_native_duplicate_child"
                    )
                    .trim_start_matches("xl_billing_core::"),
                ])
                .env("XL_SYNTHETIC_OWNER_TRANSFER_DB", &database)
                .stdin(Stdio::piped())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .spawn()
                .unwrap(),
        );
        let mut remote = HANDLE::default();
        // SAFETY: the current process owns `lease`; the target OS handle is
        // retained by the exact spawned child object, not resolved by PID.
        unsafe {
            DuplicateHandle(
                GetCurrentProcess(),
                HANDLE(lease._handle.as_raw_handle()),
                HANDLE(child.0.as_raw_handle()),
                &mut remote,
                0,
                false,
                DUPLICATE_SAME_ACCESS,
            )
        }
        .unwrap();
        let child_id = child.0.id();
        let mut writer = child.0.stdin.take().unwrap();
        writeln!(writer, "{} {} {}", remote.0 as usize, fence, nonce).unwrap();
        writer.flush().unwrap();
        let expected = format!("{nonce} {child_id}");
        let until = Instant::now() + Duration::from_secs(10);
        loop {
            if fs::read_to_string(d.path().join("synthetic-transfer-ack"))
                .is_ok_and(|ack| ack.trim() == expected)
            {
                break;
            }
            assert!(
                child.0.try_wait().unwrap().is_none(),
                "Child exited before acknowledging the reservation"
            );
            assert!(
                Instant::now() < until,
                "Timed out awaiting exact child acknowledgement"
            );
            thread::sleep(Duration::from_millis(30));
        }
        assert!(ProcessLease::acquire_for_assessment(&database).is_err());
        drop(lease);
        // Crucially, the kernel share denial remains even with no predecessor
        // handle. This is stronger than the persistent fence alone.
        assert!(ProcessLease::acquire_for_assessment(&database).is_err());
        assert!(ProcessLease::acquire(&database).is_err());
        writeln!(writer, "release").unwrap();
        drop(writer);
        let until = Instant::now() + Duration::from_secs(10);
        loop {
            if let Some(status) = child.0.try_wait().unwrap() {
                assert!(status.success());
                break;
            }
            assert!(Instant::now() < until, "Child did not exit normally");
            thread::sleep(Duration::from_millis(30));
        }
        // Interrupted transfer still cannot authorize ordinary startup; only
        // a read-only assessment can reacquire the fenced lease.
        assert_eq!(
            ProcessLease::acquire_for_assessment(&database)
                .unwrap()
                .fence_id(),
            Some(fence)
        );
        assert!(ProcessLease::acquire(&database).is_err());
        assert!(!database.exists());
    }
}
