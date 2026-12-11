//! Durable, user-bound restart assessment for an opt-in Windows desktop build.
//! Publication is restricted to guarded native staging. No marker clearance.
//! DPAPI detects corruption and binds the record to the Windows user; it is
//! not protection against hostile code running as that same user or rollback.
use super::{
    process_ownership::ProcessLease,
    recovery_reconciliation::{reconcile_verified_copies, Reconciliation},
    restart_checkpoint::checkpoint_path,
    update_preview::database_footprint,
    update_recovery_storage::{Medium, Payload, Probe, WindowsStorage},
};
use crate::update_preflight::installer_identity::{
    ApprovedInstallation, ApprovedPublisher, InstalledApplication, VerifiedInstaller,
};
use crate::{
    application::{
        backups::{snapshot_existing, validate_directory, BackupManifest},
        cloud_backup::{BackupLock, SyncProbe},
    },
    domain::update_policy::disk_budget,
    infrastructure::cloud_sync_windows::NativeSyncProbe,
    update_preflight::{UpdatePreflight, UpdaterOffer},
};
use semver::Version;
use serde::{Deserialize, Serialize};
use std::{
    fs::{self, File, OpenOptions},
    io::Read,
    os::windows::fs::{MetadataExt, OpenOptionsExt},
    path::{Path, PathBuf},
};
use uuid::Uuid;
use windows::Win32::{
    Foundation::{LocalFree, HLOCAL},
    Security::Cryptography::{CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB},
};
#[cfg(any(test, all(feature = "test-support", target_arch = "x86_64")))]
use windows::{core::PCWSTR, Win32::Security::Cryptography::CryptProtectData};

const FORMAT: &str = "xl-billing-restart/v2";
pub(super) const NATIVE_FORMAT: &str = "xl-billing-restart/v3";
const MAX_RECORD_BYTES: usize = 32 * 1024;
const MAX_SEALED_BYTES: usize = 64 * 1024;
const REPARSE: u32 = 0x400;
const OPEN_REPARSE: u32 = 0x00200000;
const SHARE_READ: u32 = 1;
const ENTROPY: &[u8] = b"XL Billing Desktop durable restart record v2";

#[derive(Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct Record {
    pub format: String,
    pub database: String,
    pub current_version: String,
    pub version: String,
    pub channel: String,
    pub url: String,
    pub descriptor: String,
    pub descriptor_signature: String,
    pub installer_signature: String,
    pub target_metadata: String,
    pub target_signature: String,
    pub snapshot: String,
    pub recovery: String,
    pub manifest: BackupManifest,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub handoff: Option<HandoffEvidence>,
}

#[derive(Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct HandoffEvidence {
    pub descriptor_sha256: [u8; 32],
    pub staged_path: PathBuf,
    pub staged_bytes: u64,
    pub staged_sha256: [u8; 32],
    pub install_directory: PathBuf,
    pub current_exe_sha256: [u8; 32],
    pub current_uninstaller_sha256: [u8; 32],
    pub publisher_sha256: [u8; 32],
    pub reviewed_capacity_sha256: [u8; 32],
    pub capacity_policy_sha256: [u8; 32],
    pub independent_backup: PathBuf,
    pub workspace_medium: Medium,
    pub recovery_medium: Medium,
    pub consent_id: String,
    pub workspace_generation: u64,
    pub control_nonce: String,
}

struct LocalBlob(CRYPT_INTEGER_BLOB);
impl Drop for LocalBlob {
    fn drop(&mut self) {
        if !self.0.pbData.is_null() {
            // SAFETY: DPAPI allocated this buffer using LocalAlloc; free once.
            unsafe {
                let _ = LocalFree(Some(HLOCAL(self.0.pbData.cast())));
            }
        }
    }
}
fn blob(bytes: &[u8]) -> CRYPT_INTEGER_BLOB {
    // Only bounded inputs are passed to DPAPI. It reads but does not mutate them.
    CRYPT_INTEGER_BLOB {
        cbData: bytes.len() as u32,
        pbData: bytes.as_ptr().cast_mut(),
    }
}
fn transform(bytes: &[u8], protect: bool) -> Result<Vec<u8>, String> {
    let (input_max, output_max) = if protect {
        (MAX_RECORD_BYTES, MAX_SEALED_BYTES)
    } else {
        (MAX_SEALED_BYTES, MAX_RECORD_BYTES)
    };
    if bytes.is_empty() || bytes.len() > input_max {
        return Err("Invalid protected restart record length".into());
    }
    let input = blob(bytes);
    let entropy = blob(ENTROPY);
    let mut output = LocalBlob(CRYPT_INTEGER_BLOB::default());
    // SAFETY: input/entropy slices live through the synchronous API call; output
    // is initialized and owned by LocalBlob. No UI, machine-wide scope or key.
    let result = unsafe {
        if protect {
            #[cfg(any(test, all(feature = "test-support", target_arch = "x86_64")))]
            {
                CryptProtectData(
                    &input,
                    PCWSTR::null(),
                    Some(&entropy),
                    None,
                    None,
                    CRYPTPROTECT_UI_FORBIDDEN,
                    &mut output.0,
                )
            }
            #[cfg(not(any(test, all(feature = "test-support", target_arch = "x86_64"))))]
            {
                return Err("Checkpoint publication is not enabled".into());
            }
        } else {
            CryptUnprotectData(
                &input,
                None,
                Some(&entropy),
                None,
                None,
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output.0,
            )
        }
    };
    result.map_err(|_| "Windows could not authenticate the restart record")?;
    let length = output.0.cbData as usize;
    if output.0.pbData.is_null() || length == 0 || length > output_max {
        return Err("Invalid authenticated restart record length".into());
    }
    // SAFETY: DPAPI returned this initialized allocation and length on success.
    Ok(unsafe { std::slice::from_raw_parts(output.0.pbData, length) }.to_vec())
}

fn regular_directory(parent: &Path, leaf: &str) -> Result<PathBuf, String> {
    let dir = parent.join(leaf);
    let meta = fs::symlink_metadata(&dir).map_err(|_| "Recovery directory unavailable")?;
    let canonical = fs::canonicalize(&dir).map_err(|_| "Recovery directory unavailable")?;
    if !meta.is_dir()
        || meta.file_attributes() & REPARSE != 0
        || canonical.parent() != Some(parent)
        || canonical.file_name() != dir.file_name()
    {
        return Err("Invalid recovery directory identity".into());
    }
    Ok(canonical)
}

fn copies(record: &Record, parent: &Path) -> Result<(PathBuf, PathBuf), String> {
    let id = record
        .snapshot
        .strip_prefix("XL-Billing-Update-")
        .ok_or("Invalid snapshot name")?;
    if Uuid::parse_str(id)
        .map_err(|_| "Invalid snapshot identity")?
        .to_string()
        != id
        || record.recovery != format!("XL-Billing-Update-Recovery-{id}")
    {
        return Err("Invalid recovery identity".into());
    }
    let base = regular_directory(parent, &record.snapshot)?;
    let recovery = regular_directory(parent, &record.recovery)?;
    if validate_directory(&base)? != record.manifest
        || validate_directory(&recovery)? != record.manifest
    {
        return Err("Protected recovery manifest mismatch".into());
    }
    Ok((base, recovery))
}

pub(super) fn read_marker(database: &Path) -> Result<(File, Record), String> {
    let file = OpenOptions::new()
        .read(true)
        .share_mode(SHARE_READ)
        .custom_flags(OPEN_REPARSE)
        .open(checkpoint_path(database)?)
        .map_err(|_| "Cannot open protected restart record")?;
    let record = decode_marker(&file)?;
    Ok((file, record))
}

fn decode_marker(file: &File) -> Result<Record, String> {
    let meta = file
        .metadata()
        .map_err(|_| "Cannot inspect protected restart record")?;
    if !meta.is_file()
        || meta.file_attributes() & REPARSE != 0
        || meta.len() > MAX_SEALED_BYTES as u64
    {
        return Err("Invalid protected restart record".into());
    }
    let mut bytes = Vec::new();
    file.take((MAX_SEALED_BYTES + 1) as u64)
        .read_to_end(&mut bytes)
        .map_err(|_| "Cannot read protected restart record")?;
    let decoded = transform(&bytes, false)?;
    serde_json::from_slice(&decoded).map_err(|_| "Invalid authenticated restart record".into())
}

fn independent_copy(
    record: &Record,
    release: &crate::update_preflight::VerifiedRelease,
    install_directory: &Path,
    baseline: &Path,
) -> Result<Option<Payload>, String> {
    let Some(evidence) = &record.handoff else {
        return Ok(None);
    };
    let id = record
        .snapshot
        .strip_prefix("XL-Billing-Update-")
        .ok_or("Invalid snapshot name")?;
    let expected = format!("XL-Billing-Update-Backup-{id}");
    if evidence
        .independent_backup
        .file_name()
        .and_then(|part| part.to_str())
        != Some(&expected)
        || !evidence.independent_backup.is_absolute()
        || evidence.workspace_medium.volume == evidence.recovery_medium.volume
        || evidence.workspace_medium.disk == evidence.recovery_medium.disk
        || evidence.workspace_medium.serial == evidence.recovery_medium.serial
        || !evidence.staged_path.is_absolute()
        || evidence
            .staged_path
            .file_name()
            .and_then(|part| part.to_str())
            != release
                .installer_url()
                .path_segments()
                .and_then(Iterator::last)
        || evidence.descriptor_sha256 != *release.descriptor_sha256()
        || evidence.staged_bytes != release.installer_byte_count()
        || evidence.staged_sha256 != release.installer_sha256()
        || fs::canonicalize(install_directory).ok().as_ref() != Some(&evidence.install_directory)
        || [
            evidence.current_exe_sha256,
            evidence.current_uninstaller_sha256,
            evidence.publisher_sha256,
            evidence.reviewed_capacity_sha256,
            evidence.capacity_policy_sha256,
        ]
        .contains(&[0; 32])
        || Uuid::parse_str(&evidence.control_nonce).is_err()
    {
        return Err("Native handoff evidence does not match".into());
    }
    let storage = WindowsStorage;
    let payload = storage.pin_payload(&evidence.independent_backup)?;
    if storage.source_medium(baseline)? != evidence.workspace_medium
        || storage.payload_medium(&payload)? != evidence.recovery_medium
        || validate_directory(&evidence.independent_backup)? != record.manifest
    {
        return Err("Independent recovery evidence changed".into());
    }
    Ok(Some(payload))
}

/// Independently provisioned policy for the exact successor; never construct
/// this from the sealed record, local installed files or renderer input.
/// Missing or rotated approvals refuse assessment, even if DPAPI opens the record.
pub struct NativeRestartApproval {
    pub descriptor_sha256: [u8; 32],
    pub reviewed_capacity_sha256: [u8; 32],
    pub capacity_policy_sha256: [u8; 32],
    pub installation: ApprovedInstallation,
    pub publisher: ApprovedPublisher,
}

impl NativeRestartApproval {
    fn validate(&self, evidence: &HandoffEvidence) -> Result<(), String> {
        if self.descriptor_sha256 == [0; 32]
            || self.reviewed_capacity_sha256 == [0; 32]
            || self.capacity_policy_sha256 == [0; 32]
            || self.installation.executable_sha256 == [0; 32]
            || self.installation.uninstaller_sha256 == [0; 32]
            || self.publisher.certificate_sha256 == [0; 32]
            || self.descriptor_sha256 != evidence.descriptor_sha256
            || self.reviewed_capacity_sha256 != evidence.reviewed_capacity_sha256
            || self.capacity_policy_sha256 != evidence.capacity_policy_sha256
            || self.publisher.certificate_sha256 != evidence.publisher_sha256
        {
            return Err("Native restart approval differs from the staged release".into());
        }
        Ok(())
    }
}

/// A successor assessment retains the exclusive fenced workspace reservation,
/// authenticated marker, verified independent recovery and the currently
/// installed and signed staged files. It is not authority to clear the fence.
/// Dropping the assessment releases the handles but leaves both persistent
/// fences unchanged; legacy startup remains prohibited.
#[must_use]
pub struct NativeRestartAssessment {
    reconciliation: Reconciliation,
    _owner: ProcessLease,
    _marker: File,
    _backup: BackupLock,
    _independent: Payload,
    _installed: InstalledApplication,
    _installer: VerifiedInstaller,
}

impl NativeRestartAssessment {
    pub fn reconciliation(&self) -> &Reconciliation {
        &self.reconciliation
    }
}

struct NativeGuards {
    installed: InstalledApplication,
    installer: VerifiedInstaller,
}

fn verify_native_successor(
    evidence: &HandoffEvidence,
    release: &crate::update_preflight::VerifiedRelease,
    install_directory: &Path,
    approval: &NativeRestartApproval,
) -> Result<NativeGuards, String> {
    approval.validate(evidence)?;
    let installer = VerifiedInstaller::inspect_restart(
        &evidence.staged_path,
        release,
        Some(&approval.publisher),
    )
    .map_err(|error| error.to_string())?;
    let installed = InstalledApplication::inspect(Some(&approval.installation))
        .map_err(|error| error.to_string())?;
    let installed_directory = fs::canonicalize(installed.directory())
        .map_err(|_| "Cannot resolve installed successor directory")?;
    if installed_directory
        != fs::canonicalize(install_directory)
            .map_err(|_| "Cannot resolve requested installation directory")?
        || installed_directory != evidence.install_directory
    {
        return Err("Successor is not the staged current-user installation".into());
    }
    Ok(NativeGuards {
        installed,
        installer,
    })
}

/// Assess an actual native handoff only from the exact successor installation.
/// An independent approval and current Windows trust are mandatory. The native
/// assessment holds its reservations for a later, separately authorized
/// clearance protocol; no clearance or ordinary startup is performed here.
pub fn assess_native(
    database: &Path,
    install_directory: &Path,
    installed_version: &Version,
    trust: &UpdatePreflight,
    approval: &NativeRestartApproval,
) -> Result<NativeRestartAssessment, String> {
    match assess_impl(
        database,
        install_directory,
        installed_version,
        trust,
        Some(approval),
    )? {
        Assessment::Native(assessment) => Ok(*assessment),
        Assessment::Legacy(_) => Err("Native restart requires a v3 handoff".into()),
    }
}

enum Assessment {
    Legacy(Reconciliation),
    Native(Box<NativeRestartAssessment>),
}

/// Read-only restart assessment. Supply a trusted native database/installation
/// directory, installed version, and pinned release trust. Keeps cooperative
/// ownership and protected file handles through verification. Never authorizes
/// startup or clears the marker, even after a successful reconciliation.
pub fn assess(
    database: &Path,
    install_directory: &Path,
    installed_version: &Version,
    trust: &UpdatePreflight,
) -> Result<Reconciliation, String> {
    match assess_impl(database, install_directory, installed_version, trust, None)? {
        Assessment::Legacy(reconciliation) => Ok(reconciliation),
        Assessment::Native(_) => Err("Native restart approval is required".into()),
    }
}

fn assess_impl(
    database: &Path,
    install_directory: &Path,
    installed_version: &Version,
    trust: &UpdatePreflight,
    native_approval: Option<&NativeRestartApproval>,
) -> Result<Assessment, String> {
    let owner = ProcessLease::acquire_for_assessment(database)?;
    let database = fs::canonicalize(database).map_err(|_| "Original database unavailable")?;
    let parent = database.parent().ok_or("Missing workspace directory")?;
    let (marker_handle, record) = read_marker(&database)?;
    let current = Version::parse(&record.current_version).map_err(|_| "Invalid source version")?;
    let fence_id = match (record.format.as_str(), &record.handoff) {
        (FORMAT, None) => None,
        (NATIVE_FORMAT, Some(evidence)) => Some(
            Uuid::parse_str(&evidence.consent_id)
                .map_err(|_| "Invalid handoff consent identity")?,
        ),
        _ => return Err("Invalid native handoff record".into()),
    };
    if owner.fence_id() != fence_id
        || record.database != database.to_str().ok_or("Invalid database path")?
        || record.version != installed_version.to_string()
        || record.manifest.schema_version != 11
    {
        return Err("Restart workspace or version mismatch".into());
    }
    match (&record.handoff, native_approval) {
        (Some(_), None) => return Err("Native restart approval is required".into()),
        (None, Some(_)) => return Err("Native restart requires a v3 handoff".into()),
        _ => {}
    }
    let release = trust
        .verify_release(
            &current,
            11,
            record.descriptor.as_bytes(),
            &record.descriptor_signature,
            UpdaterOffer {
                version: &record.version,
                url: &record.url,
                signature: &record.installer_signature,
            },
        )
        .map_err(|e| e.to_string())?;
    if release.channel() != record.channel {
        return Err("Restart channel mismatch".into());
    }
    let native = match (&record.handoff, native_approval) {
        (Some(evidence), Some(approval)) => Some(verify_native_successor(
            evidence,
            &release,
            install_directory,
            approval,
        )?),
        _ => None,
    };
    let target = release
        .verify_installed_target(record.target_metadata.as_bytes(), &record.target_signature)?;
    let _target_file = target.verify_file(install_directory)?;
    let backup = BackupLock::acquire(parent, "durable-restart")?.ok_or("Backup busy")?;
    let (base, _) = copies(&record, parent)?;
    let independent = independent_copy(&record, &release, install_directory, &base)?;
    let needed = disk_budget(
        release.installer_byte_count(),
        database_footprint(&database)?,
    )
    .map_err(|_| "Invalid restart disk budget")?;
    if NativeSyncProbe
        .free_bytes(parent)
        .is_none_or(|available| available < needed)
    {
        return Err("Cannot verify sufficient restart workspace capacity".into());
    }
    let candidate = snapshot_existing(
        &database,
        &parent.join(format!("XL-Billing-Post-Restart-{}", Uuid::new_v4())),
    )?;
    let result =
        reconcile_verified_copies(&base, &record.manifest, Path::new(&candidate.directory))?;
    copies(&record, parent)?;
    if let (Some(payload), Some(evidence)) = (&independent, &record.handoff) {
        if WindowsStorage.payload_medium(payload)? != evidence.recovery_medium {
            return Err("Independent recovery evidence changed".into());
        }
    }
    match (native, independent) {
        (Some(guards), Some(payload)) => {
            guards
                .installed
                .revalidate()
                .map_err(|error| error.to_string())?;
            guards
                .installer
                .revalidate()
                .map_err(|error| error.to_string())?;
            Ok(Assessment::Native(Box::new(NativeRestartAssessment {
                reconciliation: result,
                _owner: owner,
                _marker: marker_handle,
                _backup: backup,
                _independent: payload,
                _installed: guards.installed,
                _installer: guards.installer,
            })))
        }
        (None, None) => Ok(Assessment::Legacy(result)),
        _ => Err("Native restart guards are incomplete".into()),
    }
}

#[cfg(any(test, all(feature = "test-support", target_arch = "x86_64")))]
pub(super) fn publish(database: &Path, record: &Record) -> Result<File, &'static str> {
    use std::io::Write;
    publish_with(database, record, |file, bytes| file.write_all(bytes))
}

#[cfg(any(test, all(feature = "test-support", target_arch = "x86_64")))]
pub(super) fn publish_with(
    database: &Path,
    record: &Record,
    write: impl FnOnce(&mut File, &[u8]) -> std::io::Result<()>,
) -> Result<File, &'static str> {
    use std::io::Seek;
    const WRITE_THROUGH: u32 = 0x80000000;
    let mut file = OpenOptions::new()
        .read(true)
        .write(true)
        .create_new(true)
        .share_mode(0)
        .custom_flags(OPEN_REPARSE | WRITE_THROUGH)
        .open(checkpoint_path(database).map_err(|_| "Cannot resolve the restart checkpoint")?)
        .map_err(|_| "Cannot create protected restart record")?;
    // From create-new onward, every error leaves the sidecar in place. Flush
    // the pending entry before encoding and keep the same exclusive handle
    // across the update, flush and DPAPI readback.
    file.sync_all()
        .map_err(|_| "Cannot flush pending restart record")?;
    let bytes = serde_json::to_vec(record).map_err(|_| "Cannot encode restart record")?;
    let sealed = transform(&bytes, true).map_err(|_| "Cannot protect restart record")?;
    write(&mut file, &sealed)
        .and_then(|_| file.sync_all())
        .map_err(|_| "Cannot flush restart record")?;
    file.rewind()
        .map_err(|_| "Cannot read back restart record")?;
    if decode_marker(&file).as_ref() != Ok(record) {
        return Err("Restart record readback failed");
    }
    Ok(file)
}

#[cfg(test)]
pub(super) fn fixture_record(
    database: &Path,
    snapshot: &crate::application::backups::BackupResult,
    recovery: &crate::application::backups::BackupResult,
) -> Record {
    use crate::update_preflight::installed_target::tests as fixture;
    let f = fixture::fixtures();
    let field = |key| fixture::field(&f, key).to_owned();
    let leaf = |directory: &str| {
        Path::new(directory)
            .file_name()
            .unwrap()
            .to_str()
            .unwrap()
            .to_owned()
    };
    Record {
        format: FORMAT.into(),
        database: fs::canonicalize(database).unwrap().to_str().unwrap().into(),
        current_version: "0.1.13".into(),
        version: "0.1.14".into(),
        channel: "spare-pc".into(),
        url: "https://updates.example.test/releases/0.1.14/XL-Billing-setup.exe".into(),
        descriptor: field("release"),
        descriptor_signature: field("releaseSignature"),
        installer_signature: field("installerSignature"),
        target_metadata: field("metadata"),
        target_signature: field("metadataSignature"),
        snapshot: leaf(&snapshot.directory),
        recovery: leaf(&recovery.directory),
        manifest: snapshot.manifest.clone(),
        handoff: None,
    }
}

#[cfg(test)]
pub(super) fn fixture_trust() -> UpdatePreflight {
    use crate::update_preflight::installed_target::tests as fixture;
    let f = fixture::fixtures();
    UpdatePreflight::new(
        "https://updates.example.test",
        "spare-pc",
        fixture::field(&f, "publicKey"),
    )
    .unwrap()
}
