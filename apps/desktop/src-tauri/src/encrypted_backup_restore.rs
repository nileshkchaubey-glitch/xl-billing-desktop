//! Offline encrypted recovery. The archive supplies bytes, never destination paths.
use crate::{application::backups::BackupResult, backup_crypto, encrypted_backup_format, Backend};
use std::{
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    path::{Component, Path},
};

const DATABASE: &str = "xl-billing-test-profile.sqlite3";

fn regular_local_path(path: &Path) -> Result<(), String> {
    if !path.is_absolute() || path.components().any(|c| matches!(c, Component::ParentDir)) {
        return Err("Choose an absolute local backup path without parent traversal".into());
    }
    for ancestor in path.ancestors() {
        let metadata = fs::symlink_metadata(ancestor).map_err(|_| "Backup path is unavailable")?;
        use std::os::windows::fs::MetadataExt;
        if metadata.file_attributes() & 0x400 != 0 {
            return Err("Backup paths must not contain links or reparse points".into());
        }
    }
    if let Some(Component::Prefix(prefix)) = path.components().next() {
        if !matches!(
            prefix.kind(),
            std::path::Prefix::Disk(_) | std::path::Prefix::VerbatimDisk(_)
        ) {
            return Err("Choose a file on a local drive".into());
        }
    }
    Ok(())
}

pub fn restore(
    backend: &Backend,
    archive: &Path,
    cache: &Path,
    passphrase: &str,
    confirmed: bool,
) -> Result<BackupResult, String> {
    if !confirmed {
        return Err("Confirm creation of a separate restored workspace".into());
    }
    if archive
        .extension()
        .and_then(|v| v.to_str())
        .is_none_or(|v| !v.eq_ignore_ascii_case("xlbenc"))
    {
        return Err("Choose an XL Billing .xlbenc encrypted backup".into());
    }
    regular_local_path(archive)?;
    let file = File::open(archive).map_err(|_| "Cannot read encrypted backup")?;
    let metadata = file
        .metadata()
        .map_err(|_| "Cannot inspect encrypted backup")?;
    let limit = backup_crypto::MAX_PLAINTEXT as u64 + 128;
    if !metadata.is_file() || metadata.len() > limit {
        return Err("Encrypted backup is not a regular file within the 128 MiB limit".into());
    }
    let mut encrypted = Vec::new();
    file.take(limit + 1)
        .read_to_end(&mut encrypted)
        .map_err(|_| "Cannot read encrypted backup")?;
    if encrypted.len() as u64 > limit {
        return Err("Encrypted backup exceeds the size limit".into());
    }
    let plain = backup_crypto::decrypt(&encrypted, passphrase)?;
    let (manifest, database) = encrypted_backup_format::unpack_snapshot(&plain)?;
    // Older verified schemas are accepted; restore_backup_copy upgrades only the
    // new restored copy (SYS-03). A newer schema is refused before staging.
    crate::application::backups::ensure_restorable_schema(manifest.schema_version)?;
    fs::create_dir_all(cache).map_err(|_| "Private recovery cache unavailable")?;
    regular_local_path(cache)?;
    let stage = cache.join(format!("encrypted-restore-{}", uuid::Uuid::new_v4()));
    fs::create_dir(&stage).map_err(|_| "Cannot create private recovery staging folder")?;
    // Only these two newly created files can be removed, never a supplied tree.
    let result = (|| {
        for (name, bytes) in [
            (
                "manifest.json",
                serde_json::to_vec(&manifest).map_err(|_| "Cannot stage recovery manifest")?,
            ),
            (DATABASE, database),
        ] {
            let mut output = OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(stage.join(name))
                .map_err(|_| "Cannot stage recovery data")?;
            output
                .write_all(&bytes)
                .and_then(|()| output.sync_all())
                .map_err(|_| "Cannot flush recovery data")?;
        }
        // Reuses checksum/size, migration ledger, SQLite integrity/FK checks,
        // the older-schema upgrade of only the new copy, unique sibling
        // destination and original import/restored identity.
        backend.restore_backup_copy(
            stage.to_string_lossy().into_owned(),
            manifest.database_sha256,
            true,
        )
    })();
    let cleaned = ["manifest.json", DATABASE].iter().all(|name| {
        let path = stage.join(name);
        !path.exists() || fs::remove_file(path).is_ok()
    });
    if !cleaned || fs::remove_dir(&stage).is_err() {
        return Err("Private recovery staging could not be removed. Current workspace is unchanged; inspect the private app cache before retrying.".into());
    }
    result
}
