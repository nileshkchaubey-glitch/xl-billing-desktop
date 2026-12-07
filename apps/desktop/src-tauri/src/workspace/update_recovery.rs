//! Opt-in native preparation. Recovery evidence is held only while the exact
//! consent, workspace, backup, native job and PDF reservations are alive.
#[cfg(test)]
mod handoff_fixture;
#[cfg(target_arch = "x86_64")]
pub(super) mod native_stage;
mod storage;
#[cfg(test)]
mod tests;

use super::{
    recovery_reconciliation::reconcile_verified_copies,
    update_capacity::verify_running_installation,
    update_jobs::JobLease,
    update_preview::{prepare_attempt, prepare_with_recovery, PreparedBackup},
};
use crate::{
    application::backups::{
        hash_file, validate_directory, BackupResult, MANIFEST_FILE, RESTORE_CONFIRMATION,
    },
    pdf_export::{BusyGuard, PdfExportState},
    update_preflight::{download::VerifiedDownload, offer_session::Consent},
};
use sha2::{Digest, Sha256};
use std::{cell::OnceCell, path::Path};
use storage::{Directory, Medium, Payload, Probe, WindowsStorage};

#[cfg(target_arch = "x86_64")]
use crate::update_preflight::installer_identity::{
    ApprovedInstallation, ApprovedPublisher, IdentityError, InstalledApplication, VerifiedInstaller,
};

const UNAVAILABLE: &str = "Cannot verify the backup drive.";
const CHANGED: &str = "The backup drive changed. Check again.";
const NOT_SEPARATE: &str = "Choose a separate backup drive.";
const LOW_SPACE: &str = "The backup drive is full. Free space or choose another drive.";
const RECOVERY_FAILED: &str = "Could not verify a recovery copy. Check the backup drive.";

/// Inspect only the explicit folder selected for this update. The native
/// caller must obtain owner approval for a local, non-sync backup folder.
/// This type cannot be constructed from renderer-supplied identity facts.
pub struct RecoveryDestination(Selection<Directory>);

impl RecoveryDestination {
    pub fn inspect(directory: &Path) -> Result<Self, String> {
        Selection::inspect(&WindowsStorage, directory).map(Self)
    }
}

#[must_use]
pub struct IndependentBackup<'a>(GuardedRecovery<'a, Payload>);

impl IndependentBackup<'_> {
    /// Recheck immediately at the future handoff boundary, under these guards.
    /// This proves recovery only. Installer authority is a separate gate.
    pub fn revalidate(&self) -> Result<(), String> {
        self.0.revalidate(&WindowsStorage)
    }
}

#[cfg(target_arch = "x86_64")]
impl<'workspace> IndependentBackup<'workspace> {
    /// Read-only identity gate for a future native coordinator, after staging
    /// and while the reservation is held. Fresh release control, native
    /// capacity and durable checkpoint publication remain separate gates.
    pub fn verify_handoff_identity(
        &self,
        staging: &Path,
        download: &VerifiedDownload<'_>,
        installation: Option<&ApprovedInstallation>,
        publisher: Option<&ApprovedPublisher>,
    ) -> Result<HandoffIdentity<'_, 'workspace>, IdentityError> {
        self.0.check_staging(download, &WindowsStorage)?;
        let installed = InstalledApplication::inspect(installation)?;
        let installer = VerifiedInstaller::inspect(staging, download, publisher)?;
        installed.revalidate()?;
        self.check_handoff_reservation()?;
        Ok(HandoffIdentity {
            backup: self,
            installed,
            installer,
        })
    }

    fn check_handoff_reservation(&self) -> Result<(), IdentityError> {
        self.0.check_reservation(&WindowsStorage)
    }
}

/// Identity and recovery evidence held together. A future coordinator must
/// still obtain fresh release approval and prove installer lifecycle safety.
#[cfg(target_arch = "x86_64")]
#[must_use]
pub struct HandoffIdentity<'a, 'workspace> {
    backup: &'a IndependentBackup<'workspace>,
    installed: InstalledApplication,
    installer: VerifiedInstaller,
}

#[cfg(target_arch = "x86_64")]
impl HandoffIdentity<'_, '_> {
    pub fn install_directory(&self) -> &Path {
        self.installed.directory()
    }

    pub fn revalidate(&self) -> Result<(), IdentityError> {
        self.backup.check_handoff_reservation()?;
        self.installer.revalidate()?;
        self.installed.revalidate()?;
        self.backup.check_handoff_reservation()
    }
}

pub fn prepare_independent_backup<'a>(
    consent: &'a Consent<'a>,
    download: &VerifiedDownload<'_>,
    destination: &'a RecoveryDestination,
    pdf: &'a PdfExportState,
) -> Result<IndependentBackup<'a>, String> {
    prepare(
        consent,
        download,
        &destination.0,
        pdf,
        &WindowsStorage,
        verify_running_installation,
    )
    .map(IndependentBackup)
}

struct Selection<D> {
    directory: D,
    medium: Medium,
}

impl<D> Selection<D> {
    fn inspect(probe: &impl Probe<Directory = D>, path: &Path) -> Result<Self, String> {
        let directory = probe.open_destination(path)?;
        let medium = probe.destination_medium(&directory)?;
        Ok(Self { directory, medium })
    }

    fn check(&self, probe: &impl Probe<Directory = D>, source: &Medium) -> Result<(), String> {
        if self.medium != probe.destination_medium(&self.directory)? {
            return Err(CHANGED.into());
        }
        if self.medium.volume == source.volume
            || self.medium.disk == source.disk
            || self.medium.serial == source.serial
        {
            return Err(NOT_SEPARATE.into());
        }
        Ok(())
    }
}

struct GuardedRecovery<'a, P> {
    consent: &'a Consent<'a>,
    source: Medium,
    destination: Medium,
    backup: BackupResult,
    payload: P,
    prepared: PreparedBackup<'a>,
    _pdf: BusyGuard<'a>,
    _jobs: JobLease,
}

impl<P> GuardedRecovery<'_, P> {
    #[cfg(target_arch = "x86_64")]
    fn check_staging(
        &self,
        download: &VerifiedDownload<'_>,
        probe: &impl Probe<Payload = P>,
    ) -> Result<(), IdentityError> {
        if !std::ptr::eq(self.consent.release(), download.release()) {
            return Err(IdentityError::PackageBytesChanged);
        }
        self.check_reservation(probe)
    }

    #[cfg(target_arch = "x86_64")]
    fn check_reservation(&self, probe: &impl Probe<Payload = P>) -> Result<(), IdentityError> {
        self.revalidate(probe)
            .map_err(|_| IdentityError::RecoveryRequired)?;
        super::restart_checkpoint::ensure_clear(self.prepared.database_path())
            .map_err(|_| IdentityError::PendingUpdate)
    }

    fn revalidate(&self, probe: &impl Probe<Payload = P>) -> Result<(), String> {
        self.consent.ensure_current()?;
        let baseline = Path::new(&self.prepared.snapshot().directory);
        if probe.source_medium(baseline)? != self.source
            || probe.payload_medium(&self.payload)? != self.destination
        {
            return Err(CHANGED.into());
        }
        self.prepared.revalidate().map_err(|_| RECOVERY_FAILED)?;
        verify_copy(self.prepared.snapshot(), &self.backup)?;
        verify_copy(self.prepared.snapshot(), self.prepared.recovery())?;
        if probe.source_medium(baseline)? != self.source
            || probe.payload_medium(&self.payload)? != self.destination
        {
            return Err(CHANGED.into());
        }
        self.consent.ensure_current()
    }
}

fn prepare<'a, S: Probe>(
    consent: &'a Consent<'a>,
    download: &VerifiedDownload<'_>,
    destination: &'a Selection<S::Directory>,
    pdf: &'a PdfExportState,
    probe: &S,
    verify_capacity: impl FnOnce(&Path, u64, u64) -> Result<(), String>,
) -> Result<GuardedRecovery<'a, S::Payload>, String> {
    let jobs = consent.workspace().update_jobs.reserve()?;
    let pdf = pdf
        .reserve_update_preview()
        .ok_or("Finish PDF export first.")?;
    let source = OnceCell::new();
    let (prepared, (backup, payload)) =
        prepare_attempt(consent, download, |workspace, generation, bytes| {
            workspace.with_backend_at(generation, |backend| {
                if !backend.has_process_ownership() {
                    return Err("Close other billing sessions before updating.".into());
                }
                Ok(())
            })?;
            prepare_with_recovery(
                workspace,
                generation,
                bytes,
                |parent, installer, database| {
                    verify_capacity(parent, installer, database)?;
                    let medium = probe.source_medium(parent)?;
                    destination.check(probe, &medium)?;
                    check_space(probe, &destination.directory, database)?;
                    source.set(medium).map_err(|_| UNAVAILABLE.into())
                },
                |backend, baseline, rehearsal, id| {
                    let path = Path::new(&baseline.directory);
                    let medium = source.get().ok_or(UNAVAILABLE)?;
                    if probe.source_medium(path)? != *medium {
                        return Err(CHANGED.into());
                    }
                    destination.check(probe, medium)?;
                    check_space(
                        probe,
                        &destination.directory,
                        baseline.manifest.database_bytes,
                    )?;
                    let directory = probe
                        .destination_path(&destination.directory)
                        .join(format!("XL-Billing-Update-Backup-{id}"));
                    let backup = backend
                        .restore_backup(
                            baseline.directory.clone(),
                            directory.to_str().ok_or(UNAVAILABLE)?.into(),
                            RESTORE_CONFIRMATION.into(),
                        )
                        .map_err(|_| RECOVERY_FAILED)?;
                    let payload = probe.pin_payload(&directory)?;
                    if probe.payload_medium(&payload)? != destination.medium {
                        return Err(CHANGED.into());
                    }
                    verify_copy(baseline, &backup)?;
                    let restored = backend
                        .restore_backup(
                            backup.directory.clone(),
                            rehearsal,
                            RESTORE_CONFIRMATION.into(),
                        )
                        .map_err(|_| RECOVERY_FAILED)?;
                    verify_copy(baseline, &restored)?;
                    let report = reconcile_verified_copies(
                        path,
                        &baseline.manifest,
                        Path::new(&restored.directory),
                    )
                    .map_err(|_| RECOVERY_FAILED)?;
                    if report.tables != 29 {
                        return Err(RECOVERY_FAILED.into());
                    }
                    destination.check(probe, medium)?;
                    Ok((restored, (backup, payload)))
                },
            )
        })?;
    let guarded = GuardedRecovery {
        consent,
        source: source.into_inner().ok_or(UNAVAILABLE)?,
        destination: destination.medium.clone(),
        backup,
        payload,
        prepared,
        _pdf: pdf,
        _jobs: jobs,
    };
    guarded.revalidate(probe)?;
    Ok(guarded)
}

fn check_space<S: Probe>(probe: &S, directory: &S::Directory, database: u64) -> Result<(), String> {
    // Account for the manifest, profile marker and filesystem allocation
    // overhead in addition to every database byte. All writes can still fail.
    let needed = database.checked_add(1024 * 1024).ok_or(LOW_SPACE)?;
    if probe.available(directory)? < needed {
        return Err(LOW_SPACE.into());
    }
    Ok(())
}

fn verify_copy(baseline: &BackupResult, copy: &BackupResult) -> Result<(), String> {
    let directory = Path::new(&copy.directory);
    let result = (|| {
        let canonical =
            serde_json::to_vec_pretty(&baseline.manifest).map_err(|_| RECOVERY_FAILED)?;
        let expected = (
            format!("{:x}", Sha256::digest(&canonical)),
            canonical.len() as u64,
        );
        Ok::<_, String>(
            validate_directory(directory)? == baseline.manifest
                && hash_file(&directory.join(MANIFEST_FILE))? == expected
                && hash_file(&Path::new(&baseline.directory).join(MANIFEST_FILE))? == expected,
        )
    })();
    if result != Ok(true) {
        return Err(RECOVERY_FAILED.into());
    }
    Ok(())
}
