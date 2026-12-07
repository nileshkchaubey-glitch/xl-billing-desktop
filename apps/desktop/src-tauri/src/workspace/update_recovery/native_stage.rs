//! Native staging ends with pinned evidence and the existing recovery reservation.
use super::{GuardedRecovery, IndependentBackup, Probe, WindowsStorage};
use crate::{
    update_preflight::{
        download::VerifiedDownload,
        installer_identity::{
            staging::{NativeStage, StagingDirectory},
            ApprovedInstallation, ApprovedPublisher, IdentityError, InstalledApplication,
            VerifiedInstaller,
        },
        release_control::{check_release_approval, ControlError},
    },
    workspace::update_capacity,
};
use std::{
    collections::BTreeMap,
    fmt,
    path::{Path, PathBuf},
};

/// Peak additional allocated bytes for this role under the reviewed invocation.
/// Distinct roles must describe disjoint allocations, even on the same volume.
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

/// Keeps the native identities, package and recovery reservation alive.
/// Dropping this preparation aborts the attempt and cleans up its stage.
#[must_use]
pub struct StagedUpdate<'a> {
    _installer: VerifiedInstaller,
    _installed: InstalledApplication,
    _stage: PendingStage,
    _recovery: IndependentBackup<'a>,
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
        _installer: installer,
        _installed: installed,
        _stage: pending,
        _recovery: recovery,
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
        Ok(Self { stage, areas })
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
