use super::*;
use crate::{
    application::{backups::DATABASE_FILE, cloud_backup::BackupLock},
    update_preflight::{
        download::verify_bytes,
        offer_session::{tests::offer, OfferSession},
    },
    workspace::Workspace,
    Backend, BusinessInput,
};
use std::{
    cell::{Cell, RefCell},
    fs,
    path::PathBuf,
    sync::Arc,
};
use uuid::Uuid;

pub(super) struct Fixture {
    pub(super) workspace: tempfile::TempDir,
    destination: tempfile::TempDir,
    session: OfferSession,
    pdf: PdfExportState,
    pub(super) storage: FakeStorage,
}

impl Fixture {
    pub(super) fn new() -> Self {
        let workspace = tempfile::tempdir().unwrap();
        let destination = tempfile::tempdir().unwrap();
        let backend = Backend::open_owned(workspace.path().join("fixture.sqlite3")).unwrap();
        backend
            .save_business(BusinessInput {
                name: "Synthetic recovery – परीक्षण".into(),
                address: "Synthetic address".into(),
                phone: "".into(),
            })
            .unwrap();
        let native = Arc::new(Workspace::new(backend, workspace.path().into()));
        native.update_jobs.set_print_tracking(true);
        Self {
            workspace,
            destination,
            session: OfferSession::new(native),
            pdf: PdfExportState::default(),
            storage: FakeStorage::new(),
        }
    }

    pub(super) fn select(&self) -> Selection<PathBuf> {
        Selection::inspect(&self.storage, self.destination.path()).unwrap()
    }

    pub(super) fn consent(&self) -> Consent<'_> {
        self.session.consume(&offer(&self.session).id).unwrap()
    }

    #[cfg(target_arch = "x86_64")]
    pub(super) fn consent_for(
        &self,
        release: crate::update_preflight::VerifiedRelease,
    ) -> Consent<'_> {
        let offer = self
            .session
            .publish(self.session.begin_check().unwrap(), release)
            .unwrap();
        self.session.consume(&offer.id).unwrap()
    }

    #[cfg(target_arch = "x86_64")]
    pub(super) fn close_workspace(self) -> tempfile::TempDir {
        self.workspace
    }

    fn prepare<'a>(
        &'a self,
        consent: &'a Consent<'a>,
        selection: &'a Selection<PathBuf>,
    ) -> Result<GuardedRecovery<'a, PathBuf>, String> {
        self.prepare_with_capacity(consent, selection, |_, _, _| Ok(()))
    }

    pub(super) fn prepare_with_capacity<'a>(
        &'a self,
        consent: &'a Consent<'a>,
        selection: &'a Selection<PathBuf>,
        check_space: impl FnOnce(&Path, u64, u64) -> Result<(), String>,
    ) -> Result<GuardedRecovery<'a, PathBuf>, String> {
        let bytes = include_bytes!("../../../tests/fixtures/update_preflight/package.txt").to_vec();
        let download = verify_bytes(consent.release(), bytes).unwrap();
        self.prepare_verified(consent, selection, &download, check_space)
    }

    pub(super) fn prepare_verified<'a>(
        &'a self,
        consent: &'a Consent<'a>,
        selection: &'a Selection<PathBuf>,
        download: &VerifiedDownload<'_>,
        check_space: impl FnOnce(&Path, u64, u64) -> Result<(), String>,
    ) -> Result<GuardedRecovery<'a, PathBuf>, String> {
        prepare(
            consent,
            download,
            selection,
            &self.pdf,
            &self.storage,
            check_space,
        )
    }

    fn assert_no_update_output(&self) {
        assert!(!fs::read_dir(self.workspace.path())
            .unwrap()
            .any(|entry| entry
                .unwrap()
                .file_name()
                .to_string_lossy()
                .starts_with("XL-Billing-Update-")));
        assert_eq!(fs::read_dir(self.destination.path()).unwrap().count(), 0);
    }
}

pub(super) struct FakeStorage {
    source: RefCell<Medium>,
    target: RefCell<Medium>,
    available: Cell<Option<u64>>,
    interrupt: Cell<bool>,
    pub(super) inaccessible: Cell<bool>,
}

fn identity(volume: u128, disk: u32, serial: &str) -> Medium {
    Medium {
        volume: Uuid::from_u128(volume),
        disk,
        serial: serial.into(),
    }
}

impl FakeStorage {
    fn new() -> Self {
        Self {
            source: RefCell::new(identity(1, 0, "FIXTURE-A")),
            target: RefCell::new(identity(2, 1, "FIXTURE-B")),
            available: Cell::new(Some(u64::MAX)),
            interrupt: Cell::new(false),
            inaccessible: Cell::new(false),
        }
    }
}

impl Probe for FakeStorage {
    type Directory = PathBuf;
    type Payload = PathBuf;
    fn open_destination(&self, path: &Path) -> Result<PathBuf, String> {
        path.is_dir()
            .then(|| path.into())
            .ok_or_else(|| UNAVAILABLE.into())
    }
    fn destination_path<'a>(&self, path: &'a PathBuf) -> &'a Path {
        path
    }
    fn destination_medium(&self, path: &PathBuf) -> Result<Medium, String> {
        if self.inaccessible.get() || !path.is_dir() {
            return Err(UNAVAILABLE.into());
        }
        Ok(self.target.borrow().clone())
    }
    fn source_medium(&self, _: &Path) -> Result<Medium, String> {
        Ok(self.source.borrow().clone())
    }
    fn available(&self, _: &PathBuf) -> Result<u64, String> {
        self.available.get().ok_or_else(|| UNAVAILABLE.into())
    }
    fn pin_payload(&self, path: &Path) -> Result<PathBuf, String> {
        if self.interrupt.get() {
            // Simulate a partial payload observed when a copy is interrupted.
            fs::write(path.join(DATABASE_FILE), b"partial database").unwrap();
        }
        Ok(path.into())
    }
    fn payload_medium(&self, payload: &PathBuf) -> Result<Medium, String> {
        self.destination_medium(payload)
    }
}

#[test]
fn independent_recovery_uses_fresh_copy_and_holds_reservations() {
    let fixture = Fixture::new();
    let selection = fixture.select();
    let consent = fixture.consent();
    let database = fixture.workspace.path().join("fixture.sqlite3");
    let before = fs::read(&database).unwrap();
    let proof = fixture.prepare(&consent, &selection).unwrap();
    assert_ne!(proof.backup.directory, proof.prepared.recovery().directory);
    assert_ne!(proof.backup.directory, proof.prepared.snapshot().directory);
    proof.revalidate(&fixture.storage).unwrap();
    assert!(consent.workspace().backend.try_write().is_err());
    assert!(consent.workspace().update_jobs.enter().is_err());
    assert!(consent.workspace().update_jobs.enter_print().is_err());
    assert!(fixture.pdf.reserve_update_preview().is_none());
    assert!(BackupLock::acquire(fixture.workspace.path(), "fixture")
        .unwrap()
        .is_none());
    assert_eq!(fs::read(&database).unwrap(), before);
    let original = proof.backup.directory.clone();
    drop(proof);
    assert!(consent.workspace().update_jobs.enter().is_ok());
    assert!(fixture.pdf.reserve_update_preview().is_some());
    assert!(fixture.prepare(&consent, &selection).is_err());
    drop(consent);
    let fresh = fixture.consent();
    let next = fixture.prepare(&fresh, &selection).unwrap();
    assert_ne!(original, next.backup.directory);
    assert!(Path::new(&original).is_dir());
}

#[test]
fn independent_recovery_refuses_same_volume_shared_disk_and_duplicate_serial() {
    for misleading in [
        identity(1, 1, "FIXTURE-B"),
        identity(2, 0, "FIXTURE-B"),
        identity(2, 1, "FIXTURE-A"),
    ] {
        let fixture = Fixture::new();
        fixture.storage.target.replace(misleading);
        let selection = fixture.select();
        assert_eq!(
            fixture
                .prepare(&fixture.consent(), &selection)
                .err()
                .unwrap(),
            NOT_SEPARATE
        );
        fixture.assert_no_update_output();
    }
}

#[test]
fn independent_recovery_refuses_changed_selection_and_missing_or_full_storage() {
    let fixture = Fixture::new();
    assert!(Selection::inspect(
        &fixture.storage,
        &fixture.destination.path().join("missing")
    )
    .is_err());
    let selection = fixture.select();
    let original = fixture.storage.target.replace(identity(3, 2, "FIXTURE-C"));
    assert_eq!(
        fixture
            .prepare(&fixture.consent(), &selection)
            .err()
            .unwrap(),
        CHANGED
    );
    fixture.storage.target.replace(original);
    fixture.storage.inaccessible.set(true);
    assert_eq!(
        fixture
            .prepare(&fixture.consent(), &selection)
            .err()
            .unwrap(),
        UNAVAILABLE
    );
    fixture.storage.inaccessible.set(false);
    fixture.storage.available.set(None);
    assert_eq!(
        fixture
            .prepare(&fixture.consent(), &selection)
            .err()
            .unwrap(),
        UNAVAILABLE
    );
    fixture.storage.available.set(Some(0));
    assert_eq!(
        fixture
            .prepare(&fixture.consent(), &selection)
            .err()
            .unwrap(),
        LOW_SPACE
    );
    fixture.assert_no_update_output();
}

#[test]
fn independent_recovery_refuses_wrong_download_and_interrupted_copy() {
    let fixture = Fixture::new();
    let selection = fixture.select();
    let consent = fixture.consent();
    let unrelated = crate::update_preflight::offer_session::tests::release();
    let download = verify_bytes(
        &unrelated,
        include_bytes!("../../../tests/fixtures/update_preflight/package.txt").to_vec(),
    )
    .unwrap();
    assert!(prepare(
        &consent,
        &download,
        &selection,
        &fixture.pdf,
        &fixture.storage,
        |_, _, _| Ok(())
    )
    .is_err());
    fixture.assert_no_update_output();
    fixture.storage.interrupt.set(true);
    assert_eq!(
        fixture.prepare(&consent, &selection).err().unwrap(),
        RECOVERY_FAILED
    );
    assert!(fixture.prepare(&consent, &selection).is_err());
    assert!(consent.workspace().update_jobs.enter().is_ok());
    drop(consent);
    fixture.storage.interrupt.set(false);
    assert!(fixture.prepare(&fixture.consent(), &selection).is_ok());
    assert_eq!(fs::read_dir(fixture.destination.path()).unwrap().count(), 2);
}

#[test]
fn independent_recovery_revalidates_exact_bytes_manifest_medium_and_generation() {
    let fixture = Fixture::new();
    let selection = fixture.select();
    let consent = fixture.consent();
    let proof = fixture.prepare(&consent, &selection).unwrap();
    let replacement = fixture.storage.target.replace(identity(3, 2, "FIXTURE-C"));
    assert_eq!(proof.revalidate(&fixture.storage).unwrap_err(), CHANGED);
    fixture.storage.target.replace(replacement);
    let directory = Path::new(&proof.backup.directory);
    let manifest = directory.join(MANIFEST_FILE);
    let content = fs::read(&manifest).unwrap();
    let mut changed = content.clone();
    changed.push(b'\n');
    fs::write(&manifest, changed).unwrap();
    assert_eq!(
        proof.revalidate(&fixture.storage).unwrap_err(),
        RECOVERY_FAILED
    );
    fs::write(manifest, content).unwrap();
    let backup_db = directory.join(DATABASE_FILE);
    let content = fs::read(&backup_db).unwrap();
    fs::write(&backup_db, b"wrong database").unwrap();
    assert_eq!(
        proof.revalidate(&fixture.storage).unwrap_err(),
        RECOVERY_FAILED
    );
    fs::write(backup_db, content).unwrap();
    consent
        .workspace()
        .generation
        .fetch_add(1, std::sync::atomic::Ordering::SeqCst);
    assert!(proof
        .revalidate(&fixture.storage)
        .unwrap_err()
        .contains("current offer"));
}
