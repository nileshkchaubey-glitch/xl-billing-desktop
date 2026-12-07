//! Preparation preview only. No installer, restart marker or live app wiring.
#[cfg(any(test, not(all(windows, feature = "desktop"))))]
use crate::domain::update_policy::disk_budget;
use crate::update_preflight::{download::VerifiedDownload, offer_session::Consent};
#[cfg(not(all(windows, feature = "desktop")))]
use crate::{
    application::cloud_backup::SyncProbe, infrastructure::cloud_sync_windows::NativeSyncProbe,
};
use crate::{
    application::{
        backups::{BackupResult, RESTORE_CONFIRMATION},
        cloud_backup::BackupLock,
    },
    workspace::Workspace,
    Backend,
};
use std::{fs, path::Path, sync::RwLockWriteGuard};
use uuid::Uuid;

#[cfg(all(
    target_arch = "x86_64",
    windows,
    feature = "desktop",
    feature = "test-support"
))]
pub use super::update_recovery::native_stage::{
    stage_update, ApprovedNsisCapacity, CapacityArea, HandoffError, StageError, StagedUpdate,
};
#[cfg(all(
    target_arch = "x86_64",
    windows,
    feature = "desktop",
    feature = "test-support"
))]
pub use super::update_recovery::HandoffIdentity;
#[cfg(all(windows, feature = "desktop", feature = "test-support"))]
pub use super::update_recovery::{
    prepare_independent_backup, IndependentBackup, RecoveryDestination,
};

#[must_use]
pub struct PreparedBackup<'a> {
    backend: RwLockWriteGuard<'a, Backend>,
    _lock: BackupLock,
    snapshot: BackupResult,
    recovery: BackupResult,
}
impl PreparedBackup<'_> {
    #[cfg(all(
        windows,
        feature = "desktop",
        feature = "test-support",
        target_arch = "x86_64"
    ))]
    pub(super) fn fence_for_update(&mut self) {
        self.backend.fence_for_update();
    }
    #[cfg(all(
        windows,
        feature = "desktop",
        feature = "test-support",
        target_arch = "x86_64"
    ))]
    pub(super) fn arm_update_fence(&self, id: Uuid) -> Result<(), String> {
        self.backend.arm_update_fence(id)
    }
    #[cfg(all(
        windows,
        feature = "desktop",
        feature = "test-support",
        any(test, target_arch = "x86_64")
    ))]
    pub(super) fn database_path(&self) -> &Path {
        self.backend.update_preview_database_path()
    }

    pub fn snapshot(&self) -> &BackupResult {
        &self.snapshot
    }
    pub fn recovery(&self) -> &BackupResult {
        &self.recovery
    }
    pub fn revalidate(&self) -> Result<(), String> {
        if self
            .backend
            .validate_backup(self.snapshot.directory.clone())?
            != self.snapshot.manifest
            || self
                .backend
                .validate_backup(self.recovery.directory.clone())?
                != self.snapshot.manifest
        {
            return Err("Update backup or recovery copy changed".into());
        }
        Ok(())
    }
}
/// Explicit development preview. The Windows desktop path checks the workspace
/// and running executable volumes. Unsupported space queries fail closed.
/// The actual installer destination and handoff need their own checks.
pub fn prepare_backup<'a>(
    consent: &'a Consent<'_>,
    download: &'a VerifiedDownload<'_>,
) -> Result<PreparedBackup<'a>, String> {
    #[cfg(all(windows, feature = "desktop"))]
    let verify_capacity = super::update_capacity::verify_running_installation;
    #[cfg(not(all(windows, feature = "desktop")))]
    let verify_capacity = |path: &Path, installer, database| {
        check_workspace_capacity(installer, database, NativeSyncProbe.free_bytes(path))
    };
    prepare_backup_with_capacity(consent, download, verify_capacity)
}

fn prepare_backup_with_capacity<'a>(
    consent: &'a Consent<'_>,
    download: &'a VerifiedDownload<'_>,
    verify_capacity: impl FnOnce(&Path, u64, u64) -> Result<(), String>,
) -> Result<PreparedBackup<'a>, String> {
    prepare_attempt(consent, download, |workspace, generation, bytes| {
        prepare(workspace, generation, bytes, verify_capacity)
    })
}

pub(super) fn prepare_attempt<'a, T>(
    consent: &'a Consent<'_>,
    download: &VerifiedDownload<'_>,
    action: impl FnOnce(&'a Workspace, u64, u64) -> Result<T, String>,
) -> Result<T, String> {
    consent.ensure_current()?;
    if !std::ptr::eq(consent.release(), download.release()) {
        return Err("Update consent does not match downloaded release".into());
    }
    consent.claim_preparation()?;
    let prepared = action(
        consent.workspace(),
        consent.generation(),
        consent.release().installer_byte_count(),
    )?;
    consent.ensure_current()?;
    Ok(prepared)
}
fn prepare(
    workspace: &Workspace,
    generation: u64,
    installer_bytes: u64,
    verify_capacity: impl FnOnce(&Path, u64, u64) -> Result<(), String>,
) -> Result<PreparedBackup<'_>, String> {
    prepare_with_recovery(
        workspace,
        generation,
        installer_bytes,
        verify_capacity,
        |backend, snapshot, recovery, _| {
            Ok((
                backend.restore_backup(
                    snapshot.directory.clone(),
                    recovery,
                    RESTORE_CONFIRMATION.into(),
                )?,
                (),
            ))
        },
    )
    .map(|(prepared, ())| prepared)
}

pub(super) fn prepare_with_recovery<T>(
    workspace: &Workspace,
    generation: u64,
    installer_bytes: u64,
    verify_capacity: impl FnOnce(&Path, u64, u64) -> Result<(), String>,
    restore: impl FnOnce(&Backend, &BackupResult, String, Uuid) -> Result<(BackupResult, T), String>,
) -> Result<(PreparedBackup<'_>, T), String> {
    let backend = workspace
        .backend
        .try_write()
        .map_err(|_| "Billing is busy. Try again later.")?;
    if workspace.generation() != generation {
        return Err("Workspace changed. Check again.".into());
    }
    let path = backend.update_preview_database_path();
    if path == Path::new(":memory:") {
        return Err("A saved workspace is required".into());
    }
    let database = fs::canonicalize(path).map_err(|_| "Cannot locate database")?;
    if !database.is_file() {
        return Err("A saved workspace is required".into());
    }
    let parent = database.parent().ok_or("Workspace folder unavailable")?;
    let lock =
        BackupLock::acquire(parent, "update-preview")?.ok_or("A backup is already running")?;
    if backend.update_preview_has_draft()? {
        return Err("Finish the saved invoice draft before updating".into());
    }
    verify_capacity(parent, installer_bytes, database_footprint(&database)?)?;
    let id = Uuid::new_v4();
    let snapshot = backend.create_backup(
        parent
            .join(format!("XL-Billing-Update-{id}"))
            .to_str()
            .ok_or("Invalid backup path")?
            .into(),
    )?;
    if snapshot.manifest.schema_version != 11 {
        return Err("Unsupported backup schema".into());
    }
    let (recovery, evidence) = restore(
        &backend,
        &snapshot,
        parent
            .join(format!("XL-Billing-Update-Recovery-{id}"))
            .to_str()
            .ok_or("Invalid recovery path")?
            .into(),
        id,
    )?;
    let prepared = PreparedBackup {
        backend,
        _lock: lock,
        snapshot,
        recovery,
    };
    prepared.revalidate()?;
    Ok((prepared, evidence))
}
#[cfg(any(test, not(all(windows, feature = "desktop"))))]
fn check_workspace_capacity(
    installer_bytes: u64,
    database_bytes: u64,
    available: Option<u64>,
) -> Result<(), String> {
    let needed = disk_budget(installer_bytes, database_bytes)
        .map_err(|reason| format!("Cannot calculate update disk budget: {reason:?}"))?;
    let available = available.ok_or("Cannot verify available disk space")?;
    if available < needed {
        return Err(format!("Not enough disk space for update preview: need {needed} bytes, available {available} bytes"));
    }
    Ok(())
}

/// Include SQLite sidecars that may contribute to the next consistent snapshot.
/// Missing sidecars are normal; unreadable or non-regular files are not.
pub(super) fn database_footprint(database: &Path) -> Result<u64, String> {
    let metadata = fs::symlink_metadata(database).map_err(|_| "Cannot inspect database size")?;
    if !metadata.is_file() || metadata.len() == 0 {
        return Err("Cannot verify database size".into());
    }
    let mut bytes = metadata.len();
    for suffix in ["-wal", "-journal"] {
        let mut name = database.as_os_str().to_os_string();
        name.push(suffix);
        match fs::symlink_metadata(Path::new(&name)) {
            Ok(meta) if meta.is_file() => {
                bytes = bytes
                    .checked_add(meta.len())
                    .ok_or("Database size overflow")?;
            }
            Ok(_) => return Err("Unexpected database sidecar".into()),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(_) => return Err("Cannot inspect database sidecar".into()),
        }
    }
    Ok(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::update_preflight::offer_session::{tests::offer, OfferSession};
    use std::sync::Arc;
    fn workspace(dir: &Path) -> Arc<Workspace> {
        Arc::new(Workspace::new(
            Backend::open(dir.join("fixture.sqlite3")).unwrap(),
            dir.to_path_buf(),
        ))
    }
    #[test]
    fn busy_workspace_or_backup_refuses_preview() {
        let d = tempfile::tempdir().unwrap();
        let w = workspace(d.path());
        w.with_backend(|_| {
            assert!(prepare(&w, 0, 1, |_, _, _| Ok(())).is_err());
            Ok(())
        })
        .unwrap();
        let lock = BackupLock::acquire(d.path(), "fixture").unwrap().unwrap();
        assert!(prepare(&w, 0, 1, |_, _, _| Ok(())).is_err());
        drop(lock);
        assert!(prepare(&w, 1, 1, |_, _, _| Ok(())).is_err());
    }
    #[test]
    fn verified_copy_holds_workspace_and_refuses_tampering() {
        let d = tempfile::tempdir().unwrap();
        let w = workspace(d.path());
        let s = OfferSession::new(w.clone());
        let o = offer(&s);
        let c = s.consume(&o.id).unwrap();
        let bytes = include_bytes!("../../tests/fixtures/update_preflight/package.txt").to_vec();
        let downloaded =
            crate::update_preflight::download::verify_bytes(c.release(), bytes).unwrap();
        let prepared = prepare_backup_with_capacity(&c, &downloaded, |_, _, _| Ok(())).unwrap();
        assert_eq!(prepared.snapshot().manifest, prepared.recovery().manifest);
        assert_ne!(prepared.snapshot().directory, prepared.recovery().directory);
        assert!(w.backend.try_read().is_err());
        assert!(BackupLock::acquire(d.path(), "fixture").unwrap().is_none());
        fs::write(
            Path::new(&prepared.recovery().directory)
                .join(crate::application::backups::DATABASE_FILE),
            b"invalid",
        )
        .unwrap();
        assert!(prepared.revalidate().is_err());
        drop(prepared);
        w.with_backend(|_| Ok(())).unwrap();
        assert!(d.path().join("fixture.sqlite3").is_file());
    }
    #[test]
    fn saved_working_draft_is_preserved_and_blocks_backup() {
        use crate::{BusinessInput, DiscountInput, InvoiceInput};
        let d = tempfile::tempdir().unwrap();
        let w = workspace(d.path());
        w.with_backend(|db| {
            db.save_business(BusinessInput {
                name: "Synthetic draft fixture".into(),
                address: "".into(),
                phone: "".into(),
            })?;
            db.save_draft(InvoiceInput {
                idempotency_key: "synthetic-update-draft".into(),
                party_id: "".into(),
                invoice_date: "2026-12-02".into(),
                due_date: None,
                notes: "Keep this draft".into(),
                lines: vec![],
                discount: DiscountInput {
                    kind: "AMOUNT".into(),
                    value: "0".into(),
                },
                received_paise: "0".into(),
                payment_method: "Cash".into(),
                editor_state: None,
            })?;
            Ok(())
        })
        .unwrap();
        assert!(prepare(&w, 0, 1, |_, _, _| Ok(()))
            .err()
            .unwrap()
            .contains("draft"));
        w.with_backend(|db| {
            assert!(db.update_preview_has_draft()?);
            Ok(())
        })
        .unwrap();
        assert!(!fs::read_dir(d.path()).unwrap().any(|entry| entry
            .unwrap()
            .file_name()
            .to_string_lossy()
            .starts_with("XL-Billing-Update-")));
    }

    #[test]
    fn disk_refusal_creates_no_snapshot_and_releases_locks() {
        let d = tempfile::tempdir().unwrap();
        let w = workspace(d.path());
        for available in [None, Some(0)] {
            let error = prepare(&w, 0, 1, |_, installer, database| {
                check_workspace_capacity(installer, database, available)
            })
            .err()
            .unwrap();
            assert!(error.to_lowercase().contains("disk space"));
            assert!(!fs::read_dir(d.path()).unwrap().any(|entry| entry
                .unwrap()
                .file_name()
                .to_string_lossy()
                .starts_with("XL-Billing-Update-")));
            w.with_backend(|_| Ok(())).unwrap();
            assert!(BackupLock::acquire(d.path(), "fixture").unwrap().is_some());
        }
    }

    #[test]
    fn footprint_includes_sidecars_and_rejects_nonfiles() {
        let d = tempfile::tempdir().unwrap();
        let database = d.path().join("fixture.sqlite3");
        fs::write(&database, [0; 10]).unwrap();
        assert_eq!(database_footprint(&database), Ok(10));
        fs::write(d.path().join("fixture.sqlite3-wal"), [0; 5]).unwrap();
        fs::write(d.path().join("fixture.sqlite3-journal"), [0; 3]).unwrap();
        assert_eq!(database_footprint(&database), Ok(18));
        fs::remove_file(d.path().join("fixture.sqlite3-journal")).unwrap();
        fs::create_dir(d.path().join("fixture.sqlite3-journal")).unwrap();
        assert!(database_footprint(&database).is_err());
    }

    #[test]
    fn durable_marker_binds_verified_recovery_and_refuses_restart() {
        use super::super::restart_checkpoint::{
            checkpoint_path,
            fixture::{inspect, publish, Record},
        };
        let d = tempfile::tempdir().unwrap();
        let db = d.path().join("fixture.sqlite3");
        let w = workspace(d.path());
        let s = OfferSession::new(w.clone());
        let o = offer(&s);
        let c = s.consume(&o.id).unwrap();
        let bytes = include_bytes!("../../tests/fixtures/update_preflight/package.txt").to_vec();
        let downloaded =
            crate::update_preflight::download::verify_bytes(c.release(), bytes).unwrap();
        let prepared = prepare_backup_with_capacity(&c, &downloaded, |_, _, _| Ok(())).unwrap();
        prepared.revalidate().unwrap();
        let record = Record {
            format_version: 1,
            current_version: "0.1.13".into(),
            target_version: c.release().version().to_string(),
            channel: c.release().channel().into(),
            descriptor_sha256: *c.release().descriptor_sha256(),
            snapshot: Path::new(&prepared.snapshot().directory)
                .file_name()
                .unwrap()
                .to_str()
                .unwrap()
                .into(),
            recovery: Path::new(&prepared.recovery().directory)
                .file_name()
                .unwrap()
                .to_str()
                .unwrap()
                .into(),
            manifest: prepared.snapshot().manifest.clone(),
        };
        publish(&db, &record).unwrap();
        let marker = checkpoint_path(&db).unwrap();
        let original = fs::read(&marker).unwrap();
        assert!(publish(&db, &record).is_err());
        assert_eq!(fs::read(&marker).unwrap(), original);
        assert_eq!(inspect(&db).unwrap(), record);
        drop(prepared);
        drop(downloaded);
        drop(c);
        drop(s);
        drop(w);
        let before = fs::read(&db).unwrap();
        assert!(Backend::open(&db)
            .err()
            .unwrap()
            .contains("checkpoint is pending"));
        assert_eq!(fs::read(&db).unwrap(), before);
        fs::write(
            d.path()
                .join(&record.recovery)
                .join(crate::application::backups::DATABASE_FILE),
            b"changed",
        )
        .unwrap();
        assert!(inspect(&db).is_err());
        assert!(Backend::open(&db).is_err());
        assert_eq!(fs::read(&marker).unwrap(), original);
    }

    #[test]
    fn incomplete_marker_blocks_creation_before_sqlite_open() {
        use super::super::restart_checkpoint::checkpoint_path;
        let d = tempfile::tempdir().unwrap();
        let db = d.path().join("fixture.sqlite3");
        let marker = checkpoint_path(&db).unwrap();
        fs::write(&marker, b"{").unwrap();
        assert!(Backend::open(&db).is_err());
        assert!(!db.exists());
        assert_eq!(fs::read(marker).unwrap(), b"{");
    }

    // This harness deliberately has no production IPC, installer or clearance.
    // Expected target bytes/version and the protected record are supplied by the
    // synthetic test, not obtained from an installed executable or live server.
    struct SyntheticHandoff {
        database: std::path::PathBuf,
        expected: super::super::restart_checkpoint::fixture::Record,
        marker_bytes: Vec<u8>,
    }

    impl SyntheticHandoff {
        fn publish(consent: &Consent<'_>, prepared: &PreparedBackup<'_>) -> Result<Self, String> {
            use super::super::{
                recovery_reconciliation::reconcile_verified_copies,
                restart_checkpoint::{
                    checkpoint_path,
                    fixture::{publish, Record},
                },
            };
            let f = crate::update_preflight::installed_target::tests::fixtures();
            consent.release().verify_installed_target(
                crate::update_preflight::installed_target::tests::field(&f, "metadata").as_bytes(),
                crate::update_preflight::installed_target::tests::field(&f, "metadataSignature"),
            )?;
            consent.ensure_current()?;
            prepared.revalidate()?;
            reconcile_verified_copies(
                Path::new(&prepared.snapshot().directory),
                &prepared.snapshot().manifest,
                Path::new(&prepared.recovery().directory),
            )?;
            let database = fs::canonicalize(prepared.backend.update_preview_database_path())
                .map_err(|_| "Missing fixture database")?;
            let leaf = |directory: &str| -> Result<String, String> {
                Path::new(directory)
                    .file_name()
                    .and_then(|v| v.to_str())
                    .map(str::to_owned)
                    .ok_or("Invalid snapshot name".into())
            };
            let expected = Record {
                format_version: 1,
                current_version: env!("CARGO_PKG_VERSION").into(),
                target_version: consent.release().version().to_string(),
                channel: consent.release().channel().into(),
                descriptor_sha256: *consent.release().descriptor_sha256(),
                snapshot: leaf(&prepared.snapshot().directory)?,
                recovery: leaf(&prepared.recovery().directory)?,
                manifest: prepared.snapshot().manifest.clone(),
            };
            consent.ensure_current()?;
            publish(&database, &expected)?;
            let marker_bytes =
                fs::read(checkpoint_path(&database)?).map_err(|_| "Cannot read fixture marker")?;
            Ok(Self {
                database,
                expected,
                marker_bytes,
            })
        }

        fn assess(
            &self,
            version: &str,
            observed_target: &[u8],
        ) -> Result<super::super::recovery_reconciliation::Reconciliation, String> {
            use super::super::{
                recovery_reconciliation::reconcile_verified_copies,
                restart_checkpoint::{checkpoint_path, fixture::inspect},
            };
            use crate::{
                application::backups::snapshot_existing,
                update_preflight::installed_target::tests as signed_fixture,
            };
            let f = signed_fixture::fixtures();
            let release = signed_fixture::release(&f);
            if version != self.expected.target_version
                || release.version().to_string() != self.expected.target_version
                || release.channel() != self.expected.channel
                || release.descriptor_sha256() != &self.expected.descriptor_sha256
            {
                return Err("Synthetic target release identity mismatch".into());
            }
            let target = release.verify_installed_target(
                signed_fixture::field(&f, "metadata").as_bytes(),
                signed_fixture::field(&f, "metadataSignature"),
            )?;
            target.verify_bytes(observed_target)?;
            let parent = self.database.parent().ok_or("Missing fixture directory")?;
            let _backup = BackupLock::acquire(parent, "synthetic-restart")?.ok_or("Backup busy")?;
            let marker = checkpoint_path(&self.database)?;
            let verify_marker = || -> Result<(), String> {
                if fs::read(&marker).map_err(|_| "Cannot read fixture marker")? != self.marker_bytes
                    || inspect(&self.database)? != self.expected
                {
                    return Err("Protected checkpoint identity mismatch".into());
                }
                Ok(())
            };
            verify_marker()?;
            let baseline = parent.join(&self.expected.snapshot);
            // The candidate comes from the same original fixture, not an
            // arbitrary supplied recovery directory. No writable Backend open.
            let candidate = snapshot_existing(
                &self.database,
                &parent.join(format!("XL-Billing-Post-Restart-{}", Uuid::new_v4())),
            )?;
            let result = reconcile_verified_copies(
                &baseline,
                &self.expected.manifest,
                Path::new(&candidate.directory),
            )?;
            verify_marker()?;
            Ok(result)
        }
    }

    fn synthetic_handoff_fixture() -> (tempfile::TempDir, SyntheticHandoff) {
        let d = tempfile::tempdir().unwrap();
        let w = workspace(d.path());
        w.with_backend(|db| {
            db.save_business(crate::BusinessInput {
                name: "Synthetic restart shop".into(),
                address: "".into(),
                phone: "".into(),
            })?;
            Ok(())
        })
        .unwrap();
        let s = OfferSession::new(w.clone());
        let f = crate::update_preflight::installed_target::tests::fixtures();
        let release = crate::update_preflight::installed_target::tests::release(&f);
        let check = s.begin_check().unwrap();
        let o = s.publish(check, release).unwrap();
        let c = s.consume(&o.id).unwrap();
        #[cfg(all(windows, feature = "desktop", feature = "test-support"))]
        w.update_jobs.set_print_tracking(true);
        #[cfg(all(windows, feature = "desktop", feature = "test-support"))]
        let _jobs = w.update_jobs.reserve().unwrap();
        #[cfg(all(windows, feature = "desktop", feature = "test-support"))]
        let pdf = crate::pdf_export::PdfExportState::default();
        #[cfg(all(windows, feature = "desktop", feature = "test-support"))]
        let _pdf = pdf.reserve_update_preview().unwrap();
        c.claim_download().unwrap();
        let downloaded = crate::update_preflight::download::verify_bytes(
            c.release(),
            b"Synthetic installer fixture only\n".to_vec(),
        )
        .unwrap();
        let prepared = prepare_backup_with_capacity(&c, &downloaded, |_, _, _| Ok(())).unwrap();
        let handoff = SyntheticHandoff::publish(&c, &prepared).unwrap();
        (d, handoff)
    }

    #[test]
    fn update_synthetic_handoff_reconciles_original_after_guard_release_without_clearance() {
        let (_d, handoff) = synthetic_handoff_fixture();
        let original = fs::read(&handoff.database).unwrap();
        assert!(Backend::open(&handoff.database).is_err());
        let result = handoff
            .assess("0.1.14", b"Synthetic installed target fixture only\n")
            .unwrap();
        assert_eq!(result.tables, 29);
        assert_eq!(fs::read(&handoff.database).unwrap(), original);
        assert!(Backend::open(&handoff.database).is_err());
        assert_eq!(
            fs::read(super::super::restart_checkpoint::checkpoint_path(&handoff.database).unwrap())
                .unwrap(),
            handoff.marker_bytes
        );
    }

    #[test]
    fn update_synthetic_handoff_rejects_wrong_target_and_changed_marker() {
        let (_d, handoff) = synthetic_handoff_fixture();
        assert!(handoff
            .assess("0.1.13", b"Synthetic installed target fixture only\n")
            .is_err());
        assert!(handoff
            .assess("0.1.14", b"wrong executable fixture")
            .is_err());
        let marker = super::super::restart_checkpoint::checkpoint_path(&handoff.database).unwrap();
        let mut value: serde_json::Value = serde_json::from_slice(&handoff.marker_bytes).unwrap();
        value["channel"] = serde_json::json!("different-channel");
        fs::write(&marker, serde_json::to_vec(&value).unwrap()).unwrap();
        assert!(handoff
            .assess("0.1.14", b"Synthetic installed target fixture only\n")
            .is_err());
        assert!(Backend::open(&handoff.database).is_err());
    }

    #[test]
    fn update_synthetic_handoff_rejects_intervening_database_write() {
        let (_d, handoff) = synthetic_handoff_fixture();
        // Simulate a non-cooperating old binary in a disposable fixture only.
        let connection = rusqlite::Connection::open(&handoff.database).unwrap();
        assert_eq!(
            connection
                .execute("UPDATE businesses SET name = 'Changed fixture'", [])
                .unwrap(),
            1
        );
        drop(connection);
        assert!(handoff
            .assess("0.1.14", b"Synthetic installed target fixture only\n")
            .unwrap_err()
            .contains("Stored records differ"));
        assert!(Backend::open(&handoff.database).is_err());
        assert_eq!(
            fs::read(super::super::restart_checkpoint::checkpoint_path(&handoff.database).unwrap())
                .unwrap(),
            handoff.marker_bytes
        );
    }

    #[cfg(all(windows, feature = "desktop"))]
    fn durable_fixture() -> (tempfile::TempDir, std::path::PathBuf, std::path::PathBuf) {
        use super::super::durable_handoff::{fixture_record, publish};
        use crate::update_preflight::installed_target::tests as signed;
        let dir = tempfile::tempdir().unwrap();
        let database = dir.path().join("fixture.sqlite3");
        let install = dir.path().join("install");
        fs::create_dir(&install).unwrap();
        let f = signed::fixtures();
        fs::write(
            install.join("xl-billing-desktop.exe"),
            signed::field(&f, "target"),
        )
        .unwrap();
        let w = std::sync::Arc::new(Workspace::new(
            Backend::open_owned(&database).unwrap(),
            dir.path().to_path_buf(),
        ));
        w.with_backend(|db| {
            db.save_business(crate::BusinessInput {
                name: "Durable synthetic shop".into(),
                address: "".into(),
                phone: "".into(),
            })?;
            Ok(())
        })
        .unwrap();
        let s = OfferSession::new(w.clone());
        let check = s.begin_check().unwrap();
        let o = s.publish(check, signed::release(&f)).unwrap();
        let c = s.consume(&o.id).unwrap();
        #[cfg(feature = "test-support")]
        w.update_jobs.set_print_tracking(true);
        #[cfg(feature = "test-support")]
        let _jobs = w.update_jobs.reserve().unwrap();
        #[cfg(feature = "test-support")]
        let pdf = crate::pdf_export::PdfExportState::default();
        #[cfg(feature = "test-support")]
        let _pdf = pdf.reserve_update_preview().unwrap();
        c.claim_download().unwrap();
        let downloaded = crate::update_preflight::download::verify_bytes(
            c.release(),
            b"Synthetic installer fixture only\n".to_vec(),
        )
        .unwrap();
        let prepared = prepare_backup(&c, &downloaded).unwrap();
        c.release()
            .verify_installed_target(
                signed::field(&f, "metadata").as_bytes(),
                signed::field(&f, "metadataSignature"),
            )
            .unwrap();
        prepared.revalidate().unwrap();
        super::super::recovery_reconciliation::reconcile_verified_copies(
            Path::new(&prepared.snapshot().directory),
            &prepared.snapshot().manifest,
            Path::new(&prepared.recovery().directory),
        )
        .unwrap();
        let record = fixture_record(&database, prepared.snapshot(), prepared.recovery());
        c.ensure_current().unwrap();
        let marker = publish(&database, &record).unwrap();
        assert!(publish(&database, &record).is_err());
        drop(marker);
        (dir, database, install)
    }

    #[cfg(all(windows, feature = "desktop"))]
    #[test]
    fn update_durable_restart_child() {
        let Some(db) = std::env::var_os("XL_DURABLE_SYNTHETIC_DB") else {
            return;
        };
        let install = std::env::var_os("XL_DURABLE_SYNTHETIC_INSTALL").unwrap();
        let database = std::path::PathBuf::from(db);
        let result = super::super::durable_handoff::assess(
            &database,
            Path::new(&install),
            &semver::Version::new(0, 1, 14),
            &super::super::durable_handoff::fixture_trust(),
        )
        .unwrap();
        assert_eq!(result.tables, 29);
        assert!(Backend::open_owned(&database).is_err());
    }

    #[cfg(all(windows, feature = "desktop"))]
    #[test]
    fn update_durable_restart_reopens_in_separate_process_and_retains_marker() {
        let (_dir, database, install) = durable_fixture();
        let marker = super::super::restart_checkpoint::checkpoint_path(&database).unwrap();
        let record = fs::read(&marker).unwrap();
        let original = fs::read(&database).unwrap();
        let child = std::process::Command::new(std::env::current_exe().unwrap())
            .args([
                "--exact",
                "workspace::update_preview::tests::update_durable_restart_child",
                "--nocapture",
            ])
            .env("XL_DURABLE_SYNTHETIC_DB", &database)
            .env("XL_DURABLE_SYNTHETIC_INSTALL", &install)
            .output()
            .unwrap();
        assert!(child.status.success(), "{:?}", child);
        assert!(String::from_utf8_lossy(&child.stdout).contains("1 passed"));
        assert_eq!(fs::read(&marker).unwrap(), record);
        assert_eq!(fs::read(&database).unwrap(), original);
        assert!(Backend::open_owned(&database).is_err());
    }

    #[cfg(all(windows, feature = "desktop"))]
    #[test]
    fn update_durable_restart_refuses_busy_wrong_target_changed_data_and_tampered_record() {
        use super::super::{
            durable_handoff::{assess, fixture_trust},
            process_ownership::ProcessLease,
            restart_checkpoint::checkpoint_path,
        };
        let (_dir, database, install) = durable_fixture();
        let trust = fixture_trust();
        let version = semver::Version::new(0, 1, 14);
        let marker = checkpoint_path(&database).unwrap();
        let original = fs::read(&marker).unwrap();
        let lease = ProcessLease::acquire(&database).unwrap();
        assert!(assess(&database, &install, &version, &trust).is_err());
        drop(lease);
        assert!(assess(&database, &install, &semver::Version::new(0, 1, 13), &trust).is_err());
        let target = install.join("xl-billing-desktop.exe");
        let target_bytes = fs::read(&target).unwrap();
        fs::write(&target, b"wrong").unwrap();
        assert!(assess(&database, &install, &version, &trust).is_err());
        fs::write(&target, target_bytes).unwrap();
        let connection = rusqlite::Connection::open(&database).unwrap();
        assert_eq!(
            connection
                .execute("UPDATE businesses SET name='Changed fixture'", [])
                .unwrap(),
            1
        );
        drop(connection);
        assert!(assess(&database, &install, &version, &trust)
            .unwrap_err()
            .contains("Stored records differ"));
        assert_eq!(fs::read(&marker).unwrap(), original);
        let mut changed = original.clone();
        let index = changed.len() / 2;
        changed[index] ^= 1;
        fs::write(&marker, &changed).unwrap();
        assert!(assess(&database, &install, &version, &trust).is_err());
        assert_eq!(fs::read(&marker).unwrap(), changed);
        assert!(Backend::open_owned(&database).is_err());
    }

    #[test]
    fn different_verified_release_cannot_reuse_consent() {
        let d = tempfile::tempdir().unwrap();
        let w = workspace(d.path());
        let s = OfferSession::new(w);
        let o = offer(&s);
        let c = s.consume(&o.id).unwrap();
        let other = crate::update_preflight::offer_session::tests::release();
        let bytes = include_bytes!("../../tests/fixtures/update_preflight/package.txt").to_vec();
        let downloaded = crate::update_preflight::download::verify_bytes(&other, bytes).unwrap();
        assert!(prepare_backup_with_capacity(&c, &downloaded, |_, _, _| Ok(())).is_err());
    }
}
