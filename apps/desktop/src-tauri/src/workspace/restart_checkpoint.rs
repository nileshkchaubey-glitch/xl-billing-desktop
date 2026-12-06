//! Fail-closed restart checkpoint for the opt-in updater.
//! Publication is test-only until the complete native handoff coordinator exists.
//! No automatic clearance, restore, installer execution or startup authorization.
use std::{
    fs, io,
    path::{Path, PathBuf},
};

pub(crate) fn ensure_clear(database: &Path) -> Result<(), String> {
    if database == Path::new(":memory:") {
        return Ok(());
    }
    match fs::symlink_metadata(checkpoint_path(database)?) {
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
        Ok(_) => Err("An update restart checkpoint is pending. Recover and reconcile the verified workspace before billing.".into()),
        Err(_) => Err("Cannot verify interrupted-update status. Check workspace access.".into()),
    }
}

pub(super) fn checkpoint_path(database: &Path) -> Result<PathBuf, String> {
    let resolved = match fs::canonicalize(database) {
        Ok(path) => path,
        Err(error) if error.kind() == io::ErrorKind::NotFound => database.to_path_buf(),
        Err(_) => return Err("Cannot resolve update checkpoint path".into()),
    };
    let mut name = resolved
        .file_name()
        .ok_or("Invalid update database path")?
        .to_os_string();
    name.push(".xl-update-pending.json");
    Ok(resolved.with_file_name(name))
}

#[cfg(test)]
pub(super) mod fixture {
    use super::*;
    use crate::application::backups::BackupManifest;
    use serde::{Deserialize, Serialize};
    use std::{
        fs::OpenOptions,
        io::{Read, Write},
    };
    use uuid::Uuid;

    #[derive(Debug, Serialize, Deserialize, PartialEq, Eq)]
    #[serde(rename_all = "camelCase", deny_unknown_fields)]
    pub(in crate::workspace) struct Record {
        pub format_version: u32,
        pub current_version: String,
        pub target_version: String,
        pub channel: String,
        pub descriptor_sha256: [u8; 32],
        pub snapshot: String,
        pub recovery: String,
        pub manifest: BackupManifest,
    }

    pub(in crate::workspace) fn publish(database: &Path, record: &Record) -> Result<(), String> {
        let bytes = serde_json::to_vec(record).map_err(|_| "Cannot encode checkpoint")?;
        if bytes.len() > 8192 {
            return Err("Checkpoint exceeds size limit".into());
        }
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(checkpoint_path(database)?)
            .map_err(|_| "Cannot create update checkpoint")?;
        // A short write or flush failure must retain the marker and block startup.
        file.write_all(&bytes)
            .and_then(|_| file.sync_all())
            .map_err(|_| "Cannot flush update checkpoint".into())
    }

    /// Test-only readback. Verification never removes the pending marker or
    /// authorizes startup. Only generated sibling snapshot directories are used.
    pub(in crate::workspace) fn inspect(database: &Path) -> Result<Record, String> {
        let path = checkpoint_path(database)?;
        let meta = fs::symlink_metadata(&path).map_err(|_| "Cannot inspect checkpoint")?;
        if !meta.is_file() || meta.len() > 8192 {
            return Err("Invalid checkpoint file".into());
        }
        let mut bytes = Vec::new();
        fs::File::open(&path)
            .map_err(|_| "Cannot read checkpoint")?
            .take(8193)
            .read_to_end(&mut bytes)
            .map_err(|_| "Cannot read checkpoint")?;
        if bytes.len() > 8192 {
            return Err("Checkpoint exceeds size limit".into());
        }
        let record: Record = serde_json::from_slice(&bytes).map_err(|_| "Incomplete checkpoint")?;
        let current = semver::Version::parse(&record.current_version)
            .map_err(|_| "Invalid current version")?;
        let target =
            semver::Version::parse(&record.target_version).map_err(|_| "Invalid target version")?;
        if record.format_version != 1
            || record.manifest.schema_version != 11
            || !target.cmp_precedence(&current).is_gt()
        {
            return Err("Invalid checkpoint identity".into());
        }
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
        let parent = path.parent().ok_or("Invalid checkpoint path")?;
        for leaf in [&record.snapshot, &record.recovery] {
            let dir = parent.join(leaf);
            let canonical = fs::canonicalize(&dir).map_err(|_| "Recovery directory unavailable")?;
            if canonical.parent() != Some(parent) || canonical.file_name() != dir.file_name() {
                return Err("Recovery directory is not the expected sibling".into());
            }
            if crate::application::backups::validate_directory(&dir)? != record.manifest {
                return Err("Checkpoint recovery manifest mismatch".into());
            }
        }
        Ok(record)
    }
}
