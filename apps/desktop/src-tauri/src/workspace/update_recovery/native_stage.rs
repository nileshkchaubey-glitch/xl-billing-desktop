//! Native staging and checkpoint publication under one recovery reservation.
use super::{GuardedRecovery, IndependentBackup, Probe, WindowsStorage};
use crate::{
    update_preflight::{
        download::VerifiedDownload,
        installed_target::VerifiedInstalledTarget,
        installer_identity::{
            staging::{NativeStage, StagingDirectory},
            ApprovedInstallation, ApprovedPublisher, IdentityError, InstalledApplication,
            VerifiedInstaller,
        },
        release_control::{
            check_release_approval, request_release_approval, ControlError, CONTROL_DEADLINE,
        },
    },
    workspace::{
        durable_handoff::{self, HandoffEvidence, Record, NATIVE_FORMAT},
        update_capacity,
    },
};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{
    collections::BTreeMap,
    fmt,
    fs::{self, File},
    path::{Path, PathBuf},
    time::Instant,
};
use uuid::Uuid;

/// Peak additional allocated bytes for this role under the reviewed invocation.
/// Distinct roles must describe disjoint allocations, even on the same volume.
#[derive(Serialize)]
pub struct CapacityArea {
    pub directory: PathBuf,
    pub peak_bytes: u64,
}

/// Trusted, out-of-band capacity approval for one exact signed descriptor.
///
/// The manifest review must bind the exact installer and approved invocation,
/// all extraction and fallback paths, the existing uninstaller and any
/// subprocesses. Include filesystem rounding, registry/shortcut and journal
/// writes and side-by-side copies at worst-case peak, without assuming that
/// space from deleted files will be available. Each directory must already
/// exist. Leave this unprovisioned when the full write footprint is unknown.
#[derive(Serialize)]
pub struct ApprovedNsisCapacity {
    pub descriptor_sha256: [u8; 32],
    pub reviewed_manifest_sha256: [u8; 32],
    pub stage_peak_bytes: u64,
    pub install_peak_bytes: u64,
    pub temporary: CapacityArea,
    pub ancillary: Vec<CapacityArea>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StageError {
    Identity(IdentityError),
    CapacityApprovalRequired,
    CapacityUnavailable,
    InsufficientSpace,
    Release(ControlError),
}

impl From<IdentityError> for StageError {
    fn from(value: IdentityError) -> Self {
        Self::Identity(value)
    }
}

impl fmt::Display for StageError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Identity(error) => error.fmt(f),
            Self::CapacityApprovalRequired => f.write_str("Update space approval required."),
            Self::CapacityUnavailable => f.write_str("Cannot check update space."),
            Self::InsufficientSpace => f.write_str("Free disk space before updating."),
            Self::Release(error) => error.fmt(f),
        }
    }
}

impl std::error::Error for StageError {}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HandoffError {
    Stage(StageError),
    TargetMismatch,
    ApprovalExpired,
    Publication(&'static str),
    CheckpointPending,
    CheckpointRequired,
    TransferAuthorityRequired,
}

impl fmt::Display for HandoffError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Stage(error) => error.fmt(f),
            Self::TargetMismatch => f.write_str("Signed installed target does not match."),
            Self::ApprovalExpired => f.write_str("Release approval expired. Check again."),
            Self::Publication(message) => f.write_str(message),
            Self::CheckpointPending => f.write_str("An update checkpoint needs attention."),
            Self::CheckpointRequired => f.write_str("Verify the update checkpoint first."),
            Self::TransferAuthorityRequired => {
                f.write_str("Installer ownership transfer needs approval.")
            }
        }
    }
}

impl std::error::Error for HandoffError {}

/// Keeps the native identities, package and recovery reservation alive.
/// Cancellation before publication cleans up the stage. Once publication
/// starts, dropping the attempt preserves evidence and leaves billing fenced.
#[must_use]
pub struct StagedUpdate<'a> {
    installer: VerifiedInstaller,
    installed: InstalledApplication,
    pending: PendingStage,
    recovery: IndependentBackup<'a>,
}

impl StagedUpdate<'_> {
    /// Publish only for an explicit native attempt with the exact signed
    /// target and a second, fresh control exchange. No renderer entry point.
    pub async fn publish_checkpoint(
        &mut self,
        download: &VerifiedDownload<'_>,
        target: &VerifiedInstalledTarget<'_>,
    ) -> Result<(), HandoffError> {
        self.pending.check_unpublished(download, target)?;
        self.recovery
            .0
            .check_staging(download, &WindowsStorage)
            .map_err(|error| HandoffError::Stage(error.into()))?;
        let approval = request_release_approval(download.release()).await;
        let approved_at = Instant::now();
        let identity = CurrentIdentity {
            directory: self.installed.directory(),
            executable: self.installed.approved().executable_sha256,
            uninstaller: self.installed.approved().uninstaller_sha256,
            publisher: self.installer.publisher_pin(),
        };
        self.pending.publish(
            &mut self.recovery.0,
            &WindowsStorage,
            Publication {
                current_version: semver::Version::parse(env!("CARGO_PKG_VERSION")).map_err(
                    |_| {
                        HandoffError::Stage(StageError::Identity(
                            IdentityError::UnsupportedInstallation,
                        ))
                    },
                )?,
                download,
                target,
                approval,
                approved_at,
                identity,
            },
            || {
                self.installer.revalidate()?;
                self.installed.revalidate()
            },
            durable_handoff::publish,
        )
    }

    /// The current process keeps every guard. No successor can claim them
    /// until a separately approved native transfer protocol exists.
    pub fn request_ownership_transfer(&self) -> Result<std::convert::Infallible, HandoffError> {
        self.pending.check_transfer()
    }
}

pub async fn stage_update<'a>(
    recovery: IndependentBackup<'a>,
    download: &VerifiedDownload<'_>,
    installation: Option<&ApprovedInstallation>,
    publisher: Option<&ApprovedPublisher>,
    capacity: Option<&ApprovedNsisCapacity>,
) -> Result<StagedUpdate<'a>, StageError> {
    let capacity = require_capacity(capacity, download)?;
    let publisher = ApprovedPublisher::require(publisher)?;
    recovery.0.check_staging(download, &WindowsStorage)?;
    let installed = InstalledApplication::inspect(installation)?;
    let pending = PendingStage::prepare(
        &StagingDirectory::local_app_data()?,
        installed.directory(),
        capacity,
        download,
    )?;
    let installer = VerifiedInstaller::inspect(pending.stage.path(), download, Some(publisher))?;
    let approval = check_release_approval(download.release()).await;
    pending.finish(&recovery.0, &WindowsStorage, download, approval, || {
        installer.revalidate()?;
        installed.revalidate()
    })?;
    Ok(StagedUpdate {
        installer,
        installed,
        pending,
        recovery,
    })
}

fn require_capacity<'a>(
    capacity: Option<&'a ApprovedNsisCapacity>,
    download: &VerifiedDownload<'_>,
) -> Result<&'a ApprovedNsisCapacity, StageError> {
    capacity
        .filter(|policy| {
            &policy.descriptor_sha256 == download.release().descriptor_sha256()
                && policy.reviewed_manifest_sha256 != [0; 32]
                && policy.stage_peak_bytes >= download.release().installer_byte_count()
                && policy.install_peak_bytes > 0
                && policy.temporary.peak_bytes > 0
                && !policy.ancillary.is_empty()
                && policy.ancillary.iter().all(|area| area.peak_bytes > 0)
        })
        .ok_or(StageError::CapacityApprovalRequired)
}

struct PendingStage {
    stage: NativeStage,
    areas: Vec<(StagingDirectory, u64)>,
    capacity_digest: [u8; 32],
    reviewed_manifest: [u8; 32],
    checkpoint: Option<FencedCheckpoint>,
}

struct FencedCheckpoint {
    workspace: StagingDirectory,
    _marker: Option<File>,
    verified: bool,
}

struct CurrentIdentity<'a> {
    directory: &'a Path,
    executable: [u8; 32],
    uninstaller: [u8; 32],
    publisher: [u8; 32],
}

struct Publication<'a> {
    current_version: semver::Version,
    download: &'a VerifiedDownload<'a>,
    target: &'a VerifiedInstalledTarget<'a>,
    approval: Result<Uuid, ControlError>,
    approved_at: Instant,
    identity: CurrentIdentity<'a>,
}

impl PendingStage {
    fn prepare(
        parent: &StagingDirectory,
        install: &Path,
        capacity: &ApprovedNsisCapacity,
        download: &VerifiedDownload<'_>,
    ) -> Result<Self, StageError> {
        let areas = std::iter::once((install, capacity.install_peak_bytes))
            .chain(
                std::iter::once(&capacity.temporary)
                    .chain(&capacity.ancillary)
                    .map(|area| (area.directory.as_path(), area.peak_bytes)),
            )
            .map(|(path, bytes)| Ok((StagingDirectory::open(path)?, bytes)))
            .collect::<Result<Vec<_>, IdentityError>>()?;
        check_space(&areas, (parent.checked_path()?, capacity.stage_peak_bytes))?;
        let mut stage = NativeStage::create(parent)?;
        stage.write(download)?;
        let policy = serde_json::to_vec(capacity).map_err(|_| StageError::CapacityUnavailable)?;
        Ok(Self {
            stage,
            areas,
            capacity_digest: Sha256::digest(policy).into(),
            reviewed_manifest: capacity.reviewed_manifest_sha256,
            checkpoint: None,
        })
    }

    fn check_unpublished(
        &self,
        download: &VerifiedDownload<'_>,
        target: &VerifiedInstalledTarget<'_>,
    ) -> Result<(), HandoffError> {
        if self.checkpoint.is_some() {
            return Err(HandoffError::CheckpointPending);
        }
        if !std::ptr::eq(download.release(), target.release()) {
            return Err(HandoffError::TargetMismatch);
        }
        Ok(())
    }

    fn check_transfer(&self) -> Result<std::convert::Infallible, HandoffError> {
        Err(match &self.checkpoint {
            None => HandoffError::CheckpointRequired,
            Some(checkpoint) if checkpoint.verified => HandoffError::TransferAuthorityRequired,
            Some(_) => HandoffError::CheckpointPending,
        })
    }

    fn publish<P>(
        &mut self,
        recovery: &mut GuardedRecovery<'_, P>,
        probe: &impl Probe<Payload = P>,
        facts: Publication<'_>,
        identities: impl FnOnce() -> Result<(), IdentityError>,
        write: impl FnOnce(&Path, &Record) -> Result<File, &'static str>,
    ) -> Result<(), HandoffError> {
        self.check_unpublished(facts.download, facts.target)?;
        let nonce = facts
            .approval
            .map_err(|error| HandoffError::Stage(StageError::Release(error)))?;
        if facts.approved_at.elapsed() >= CONTROL_DEADLINE {
            return Err(HandoffError::ApprovalExpired);
        }
        self.finish(recovery, probe, facts.download, Ok(()), identities)
            .map_err(HandoffError::Stage)?;
        let source_path = recovery.prepared.database_path();
        let parent = source_path
            .parent()
            .and_then(Path::to_str)
            .ok_or(HandoffError::Publication("Missing workspace folder."))?;
        // Selected profiles may store a verbatim DOS path. The native pin
        // still verifies the original path's ancestors against the DOS name.
        let dos_parent = Path::new(parent.strip_prefix(r"\\?\").unwrap_or(parent));
        let workspace = StagingDirectory::open(dos_parent)
            .map_err(|error| HandoffError::Stage(error.into()))?;
        let database = fs::canonicalize(source_path)
            .map_err(|_| HandoffError::Publication("Cannot resolve the workspace."))?;
        if fs::canonicalize(dos_parent).ok().as_deref() != database.parent() {
            return Err(HandoffError::Stage(IdentityError::UnsafePath.into()));
        }
        let record = self.record(recovery, &database, &facts, nonce)?;
        recovery
            .check_staging(facts.download, probe)
            .map_err(|error| HandoffError::Stage(error.into()))?;
        if facts.approved_at.elapsed() >= CONTROL_DEADLINE {
            return Err(HandoffError::ApprovalExpired);
        }
        // Irreversible only for this process. Both fences are set before the
        // first write and survive dropping the reservation after an error.
        recovery.prepared.fence_for_update();
        recovery._jobs.retain_reservation();
        self.stage.preserve();
        let checkpoint = self.checkpoint.insert(FencedCheckpoint {
            workspace,
            _marker: None,
            verified: false,
        });
        recovery
            .prepared
            .arm_update_fence(recovery.consent.id())
            .map_err(|_| HandoffError::Publication("Cannot save the workspace restart fence."))?;
        checkpoint._marker = Some(write(&database, &record).map_err(HandoffError::Publication)?);
        // The record and marker remain even if consent or recovery expires
        // during I/O. A transfer would require a fresh recheck of every guard.
        checkpoint
            .workspace
            .checked_path()
            .map_err(|error| HandoffError::Stage(error.into()))?;
        recovery
            .revalidate(probe)
            .map_err(|_| HandoffError::Stage(IdentityError::RecoveryRequired.into()))?;
        if facts.approved_at.elapsed() >= CONTROL_DEADLINE {
            return Err(HandoffError::ApprovalExpired);
        }
        checkpoint.verified = true;
        Ok(())
    }

    fn record<P>(
        &self,
        recovery: &GuardedRecovery<'_, P>,
        database: &Path,
        facts: &Publication<'_>,
        nonce: Uuid,
    ) -> Result<Record, HandoffError> {
        let release = facts.download.release();
        if !release
            .version()
            .cmp_precedence(&facts.current_version)
            .is_gt()
        {
            return Err(HandoffError::Stage(StageError::Identity(
                IdentityError::UnsupportedInstallation,
            )));
        }
        let snapshot = recovery.prepared.snapshot();
        let path_error = HandoffError::Publication("Cannot bind the update paths.");
        let leaf = |path: &str| {
            Path::new(path)
                .file_name()
                .and_then(|name| name.to_str())
                .map(str::to_owned)
                .ok_or(path_error)
        };
        let package = release
            .installer_url()
            .path_segments()
            .and_then(Iterator::last)
            .ok_or(path_error)?;
        Ok(Record {
            format: NATIVE_FORMAT.into(),
            database: database.to_str().ok_or(path_error)?.into(),
            current_version: facts.current_version.to_string(),
            version: release.version().to_string(),
            channel: release.channel().into(),
            url: release.installer_url().to_string(),
            descriptor: release.signed.descriptor.clone(),
            descriptor_signature: release.signed.descriptor_signature.clone(),
            installer_signature: release.signed.installer_signature.clone(),
            target_metadata: facts.target.signed.0.clone(),
            target_signature: facts.target.signed.1.clone(),
            snapshot: leaf(&snapshot.directory)?,
            recovery: leaf(&recovery.prepared.recovery().directory)?,
            manifest: snapshot.manifest.clone(),
            handoff: Some(HandoffEvidence {
                descriptor_sha256: *release.descriptor_sha256(),
                staged_path: self.stage.path().join(package),
                staged_bytes: release.installer_byte_count(),
                staged_sha256: release.installer_sha256(),
                install_directory: fs::canonicalize(facts.identity.directory)
                    .map_err(|_| path_error)?,
                current_exe_sha256: facts.identity.executable,
                current_uninstaller_sha256: facts.identity.uninstaller,
                publisher_sha256: facts.identity.publisher,
                reviewed_capacity_sha256: self.reviewed_manifest,
                capacity_policy_sha256: self.capacity_digest,
                independent_backup: PathBuf::from(&recovery.backup.directory),
                workspace_medium: recovery.source.clone(),
                recovery_medium: recovery.destination.clone(),
                consent_id: recovery.consent.id().to_string(),
                workspace_generation: recovery.consent.generation(),
                control_nonce: nonce.to_string(),
            }),
        })
    }

    fn finish<P>(
        &self,
        recovery: &GuardedRecovery<'_, P>,
        probe: &impl Probe<Payload = P>,
        download: &VerifiedDownload<'_>,
        approval: Result<(), ControlError>,
        identities: impl FnOnce() -> Result<(), IdentityError>,
    ) -> Result<(), StageError> {
        approval.map_err(StageError::Release)?;
        recovery.check_staging(download, probe)?;
        self.stage.revalidate(download)?;
        identities()?;
        // The downloaded file and the completed recovery copies already reduce
        // available bytes. Charge only remaining writes at this checkpoint.
        check_space(&self.areas, (self.stage.path(), 0))?;
        recovery.check_staging(download, probe)?;
        Ok(())
    }
}

fn check_space(areas: &[(StagingDirectory, u64)], staging: (&Path, u64)) -> Result<(), StageError> {
    let roles = areas
        .iter()
        .map(|(directory, bytes)| Ok((directory.checked_path()?, *bytes)))
        .chain(std::iter::once(Ok::<_, IdentityError>(staging)))
        .map(|area| {
            let (path, bytes) = area?;
            let volume =
                update_capacity::probe(path).map_err(|_| StageError::CapacityUnavailable)?;
            Ok((volume, bytes))
        });
    check_grouped(roles)
}

fn check_grouped(
    roles: impl IntoIterator<Item = Result<(update_capacity::Volume, u64), StageError>>,
) -> Result<(), StageError> {
    let mut volumes = BTreeMap::new();
    for role in roles {
        let (volume, bytes) = role?;
        let (free, total) = volumes.entry(volume.id).or_insert((volume.free, 0u64));
        *free = (*free).min(volume.free);
        *total = total
            .checked_add(bytes)
            .ok_or(StageError::CapacityUnavailable)?;
    }
    if volumes.into_values().any(|(free, needed)| free < needed) {
        return Err(StageError::InsufficientSpace);
    }
    Ok(())
}

#[cfg(test)]
mod tests;
