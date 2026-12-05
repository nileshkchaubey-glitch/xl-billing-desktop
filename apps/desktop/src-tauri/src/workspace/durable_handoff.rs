//! Durable, user-bound restart assessment for an opt-in Windows desktop build.
//! No installer execution, production checkpoint publisher or marker clearance.
//! DPAPI detects corruption and binds the record to the Windows user; it is
//! not protection against hostile code running as that same user or rollback.
use super::{
    process_ownership::ProcessLease,
    recovery_reconciliation::{reconcile_verified_copies, Reconciliation},
    restart_checkpoint::checkpoint_path,
    update_preview::database_footprint,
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
#[cfg(test)]
use windows::{core::PCWSTR, Win32::Security::Cryptography::CryptProtectData};

const FORMAT: &str = "xl-billing-restart/v2";
const MAX_RECORD_BYTES: usize = 32 * 1024;
const MAX_SEALED_BYTES: usize = 64 * 1024;
const REPARSE: u32 = 0x400;
const OPEN_REPARSE: u32 = 0x00200000;
const SHARE_READ: u32 = 1;
const ENTROPY: &[u8] = b"XL Billing Desktop durable restart record v2";

#[derive(Serialize, Deserialize)]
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
            #[cfg(test)]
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
            #[cfg(not(test))]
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

fn read_marker(database: &Path) -> Result<(File, Record), String> {
    let mut file = OpenOptions::new()
        .read(true)
        .share_mode(SHARE_READ)
        .custom_flags(OPEN_REPARSE)
        .open(checkpoint_path(database)?)
        .map_err(|_| "Cannot open protected restart record")?;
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
    (&mut file)
        .take((MAX_SEALED_BYTES + 1) as u64)
        .read_to_end(&mut bytes)
        .map_err(|_| "Cannot read protected restart record")?;
    let decoded = transform(&bytes, false)?;
    let record =
        serde_json::from_slice(&decoded).map_err(|_| "Invalid authenticated restart record")?;
    Ok((file, record))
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
    let _owner = ProcessLease::acquire(database)?;
    let database = fs::canonicalize(database).map_err(|_| "Original database unavailable")?;
    let parent = database.parent().ok_or("Missing workspace directory")?;
    let (_marker_handle, record) = read_marker(&database)?;
    let current = Version::parse(&record.current_version).map_err(|_| "Invalid source version")?;
    if record.format != FORMAT
        || record.database != database.to_str().ok_or("Invalid database path")?
        || record.version != installed_version.to_string()
        || record.manifest.schema_version != 11
    {
        return Err("Restart workspace or version mismatch".into());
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
    let target = release
        .verify_installed_target(record.target_metadata.as_bytes(), &record.target_signature)?;
    let _target_file = target.verify_file(install_directory)?;
    let _backup = BackupLock::acquire(parent, "durable-restart")?.ok_or("Backup busy")?;
    let (base, _) = copies(&record, parent)?;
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
    Ok(result)
}

#[cfg(test)]
pub(super) fn publish_fixture(database: &Path, record: &Record) -> Result<(), String> {
    use std::io::Write;
    let bytes = serde_json::to_vec(record).map_err(|_| "Cannot encode restart record")?;
    let sealed = transform(&bytes, true)?;
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .share_mode(0)
        .open(checkpoint_path(database)?)
        .map_err(|_| "Cannot create protected restart record")?;
    file.write_all(&sealed)
        .and_then(|_| file.sync_all())
        .map_err(|_| "Cannot flush restart record".into())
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
