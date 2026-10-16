//! Consistent, self-verifying snapshots. Restore only creates a new test profile;
//! it never replaces an open database or an existing directory.
use super::Backend;
use crate::infrastructure::sqlite;
use rusqlite::{Connection, OpenFlags};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    path::{Path, PathBuf},
};

const FORMAT_VERSION: u32 = 1;
const DATABASE_FILE: &str = "xl-billing-test-profile.sqlite3";
const MANIFEST_FILE: &str = "manifest.json";
const PROFILE_MARKER: &str = "xl-synthetic-profile.json";
const RESTORE_CONFIRMATION: &str = "RESTORE TO NEW TEST PROFILE";

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BackupManifest {
    pub format_version: u32,
    pub schema_version: i64,
    pub created_at: String,
    pub database_sha256: String,
    pub database_bytes: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupResult {
    pub directory: String,
    pub manifest: BackupManifest,
}

impl Backend {
    /// Take an app-managed verified snapshot during native application startup. The
    /// native shell decides how to present a failure; no retention deletion occurs.
    pub fn create_startup_backup(&self) -> Result<Option<BackupResult>, String> {
        self.set_startup_backup_status("Automatic startup backup is running".into())?;
        let result = self.create_startup_backup_inner();
        let status = match &result {
            Ok(Some(backup)) => format!("Automatic startup backup verified: {}", backup.directory),
            Ok(None) => "Automatic startup backup skipped: no saved synthetic business yet".into(),
            Err(error) => format!("Automatic startup backup failed: {error}. Create a manual backup before continuing."),
        };
        self.set_startup_backup_status(status)?;
        result
    }

    fn set_startup_backup_status(&self, status: String) -> Result<(), String> {
        *self
            .startup_backup_status
            .lock()
            .map_err(|_| "Automatic backup status is unavailable; restart the app".to_string())? =
            status;
        Ok(())
    }

    fn create_startup_backup_inner(&self) -> Result<Option<BackupResult>, String> {
        if self.database_path == ":memory:" {
            return Ok(None);
        }
        let has_business: bool = self
            .connection()?
            .query_row("SELECT EXISTS(SELECT 1 FROM businesses)", [], |row| {
                row.get(0)
            })
            .map_err(sqlite::error)?;
        if !has_business {
            return Ok(None);
        }
        let database = absolute_path(&self.database_path)?;
        let parent = database
            .parent()
            .ok_or("Database profile folder is invalid")?;
        let backups = parent.join("verified-backups");
        match fs::create_dir(&backups) {
            Ok(()) => sync_directory(parent)?,
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {
                if !fs::symlink_metadata(&backups)
                    .map_err(|_| "Cannot inspect automatic backup folder".to_string())?
                    .file_type()
                    .is_dir()
                {
                    return Err(
                        "Automatic backup folder must be a local directory, not a link".into(),
                    );
                }
            }
            Err(_) => return Err("Cannot create the automatic backup folder".into()),
        }
        let name = format!(
            "startup-{}-{}",
            chrono::Utc::now().format("%Y%m%dT%H%M%SZ"),
            sqlite::id()
        );
        self.create_backup(backups.join(name).to_string_lossy().into_owned())
            .map(Some)
    }

    pub fn create_backup(&self, destination_directory: String) -> Result<BackupResult, String> {
        let directory = new_directory(&destination_directory)?;
        let result = (|| {
            let connection = self.connection()?;
            validate_database(&connection)?;
            let database = directory.join(DATABASE_FILE);
            // Reserve a fresh empty target. SQLite VACUUM INTO produces a single
            // consistent snapshot, including committed WAL data, without copying
            // an actively changing SQLite file or its sidecars.
            create_file(&database)?;
            connection
                .execute("VACUUM INTO ?1", [database.to_string_lossy().as_ref()])
                .map_err(sqlite::error)?;
            OpenOptions::new()
                .read(true)
                .write(true)
                .open(&database)
                .and_then(|file| file.sync_all())
                .map_err(|_| "Cannot flush the backup database to disk".to_string())?;
            let (database_sha256, database_bytes) = hash_file(&database)?;
            let manifest = BackupManifest {
                format_version: FORMAT_VERSION,
                schema_version: sqlite::SCHEMA_VERSION,
                created_at: sqlite::timestamp(),
                database_sha256,
                database_bytes,
            };
            write_manifest(&directory, &manifest)?;
            sync_directory(&directory)?;
            validate_directory(&directory)?;
            Ok(BackupResult {
                directory: directory.to_string_lossy().into_owned(),
                manifest,
            })
        })();
        if result.is_err() {
            cleanup_created_directory(&directory);
        }
        result
    }

    pub fn validate_backup(&self, backup_directory: String) -> Result<BackupManifest, String> {
        validate_directory(&absolute_path(&backup_directory)?)
    }

    pub fn restore_backup(
        &self,
        backup_directory: String,
        destination_directory: String,
        confirmation: String,
    ) -> Result<BackupResult, String> {
        if confirmation != RESTORE_CONFIRMATION {
            return Err(format!(
                "Type {RESTORE_CONFIRMATION} to confirm isolated recovery"
            ));
        }
        let source = absolute_path(&backup_directory)?;
        let manifest = validate_directory(&source)?;
        // create_dir refuses all existing destinations, including the currently
        // active profile. No application database is closed, deleted or replaced.
        let directory = new_directory(&destination_directory)?;
        let result = (|| {
            let mut input = File::open(source.join(DATABASE_FILE))
                .map_err(|_| "Cannot read the backup database".to_string())?;
            let mut output = create_file(&directory.join(DATABASE_FILE))?;
            std::io::copy(&mut input, &mut output)
                .map_err(|_| "Cannot copy the backup into the new test profile".to_string())?;
            output
                .sync_all()
                .map_err(|_| "Cannot flush the restored test profile to disk".to_string())?;
            drop(output);
            write_manifest(&directory, &manifest)?;
            // Validate the destination bytes again, so a changed source or failed
            // copy cannot become an accepted recovery profile.
            validate_directory(&directory)?;
            let mut marker = create_file(&directory.join(PROFILE_MARKER))?;
            marker
                .write_all(b"{\"formatVersion\":1,\"syntheticOnly\":true}\n")
                .and_then(|()| marker.sync_all())
                .map_err(|_| "Cannot mark the restored synthetic test profile".to_string())?;
            sync_directory(&directory)?;
            Ok(BackupResult {
                directory: directory.to_string_lossy().into_owned(),
                manifest,
            })
        })();
        if result.is_err() {
            cleanup_created_directory(&directory);
        }
        result
    }
}

fn absolute_path(value: &str) -> Result<PathBuf, String> {
    let path = PathBuf::from(value);
    if !path.is_absolute() {
        return Err("Choose an absolute local directory path".into());
    }
    Ok(path)
}

fn new_directory(value: &str) -> Result<PathBuf, String> {
    let directory = absolute_path(value)?;
    fs::create_dir(&directory).map_err(|_| {
        "Choose a new directory in an existing writable folder; existing profiles and backups are never overwritten".to_string()
    })?;
    if let Some(parent) = directory.parent() {
        if let Err(error) = sync_directory(parent) {
            let _ = fs::remove_dir(&directory);
            return Err(error);
        }
    }
    Ok(directory)
}

fn sync_directory(directory: &Path) -> Result<(), String> {
    // Unix supports fsync of directory entries. std does not provide a portable
    // Windows directory handle with backup semantics; payloads still sync_all.
    #[cfg(unix)]
    File::open(directory)
        .and_then(|file| file.sync_all())
        .map_err(|_| "Cannot flush backup directory entries to disk".to_string())?;
    #[cfg(not(unix))]
    let _ = directory;
    Ok(())
}

fn create_file(path: &Path) -> Result<File, String> {
    OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(path)
        .map_err(|_| "Cannot create a new backup file; no existing file was overwritten".into())
}

fn write_manifest(directory: &Path, manifest: &BackupManifest) -> Result<(), String> {
    let bytes = serde_json::to_vec_pretty(manifest)
        .map_err(|_| "Cannot encode the backup manifest".to_string())?;
    let mut file = create_file(&directory.join(MANIFEST_FILE))?;
    file.write_all(&bytes)
        .and_then(|()| file.sync_all())
        .map_err(|_| "Cannot flush the backup manifest to disk".into())
}

fn regular_file(path: &Path) -> Result<(), String> {
    if !fs::symlink_metadata(path)
        .map_err(|_| "Backup is incomplete: a required file is missing".to_string())?
        .file_type()
        .is_file()
    {
        return Err("Backup files must be regular local files, not links or directories".into());
    }
    Ok(())
}

fn hash_file(path: &Path) -> Result<(String, u64), String> {
    regular_file(path)?;
    let mut file = File::open(path).map_err(|_| "Cannot read backup data".to_string())?;
    let mut digest = Sha256::new();
    let mut length = 0u64;
    let mut buffer = [0u8; 64 * 1024];
    loop {
        let count = file
            .read(&mut buffer)
            .map_err(|_| "Cannot read backup data".to_string())?;
        if count == 0 {
            break;
        }
        digest.update(&buffer[..count]);
        length = length
            .checked_add(count as u64)
            .ok_or("Backup is too large")?;
    }
    Ok((format!("{:x}", digest.finalize()), length))
}

fn validate_directory(directory: &Path) -> Result<BackupManifest, String> {
    let manifest_path = directory.join(MANIFEST_FILE);
    regular_file(&manifest_path)?;
    if fs::metadata(&manifest_path)
        .map_err(|_| "Cannot read backup manifest metadata".to_string())?
        .len()
        > 16 * 1024
    {
        return Err("Backup manifest is too large".into());
    }
    let file = File::open(&manifest_path).map_err(|_| "Cannot read backup manifest".to_string())?;
    // Do not allocate arbitrary amounts of memory for a malformed manifest.
    let manifest: BackupManifest = serde_json::from_reader(file.take(16 * 1024))
        .map_err(|_| "Backup manifest is invalid or unsupported".to_string())?;
    if manifest.format_version != FORMAT_VERSION {
        return Err("Backup format is unsupported; use the matching application version".into());
    }
    if manifest.schema_version != sqlite::SCHEMA_VERSION {
        return Err("Backup schema version does not match this application".into());
    }
    if chrono::DateTime::parse_from_rfc3339(&manifest.created_at).is_err() {
        return Err("Backup creation timestamp is invalid".into());
    }
    let database = directory.join(DATABASE_FILE);
    for suffix in ["-wal", "-shm", "-journal"] {
        if directory.join(format!("{DATABASE_FILE}{suffix}")).exists() {
            return Err("Backup must be a standalone snapshot without SQLite sidecar files".into());
        }
    }
    let (checksum, length) = hash_file(&database)?;
    if checksum != manifest.database_sha256 || length != manifest.database_bytes {
        return Err("Backup checksum or size mismatch; recovery was refused".into());
    }
    let connection = Connection::open_with_flags(&database, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(sqlite::error)?;
    validate_database(&connection)?;
    if hash_file(&database)? != (checksum, length) {
        return Err("Backup changed during verification; recovery was refused".into());
    }
    Ok(manifest)
}

fn validate_database(connection: &Connection) -> Result<(), String> {
    sqlite::validate_schema(connection)?;
    let integrity: String = connection
        .query_row("PRAGMA integrity_check", [], |row| row.get(0))
        .map_err(sqlite::error)?;
    if integrity != "ok" {
        return Err("Backup database integrity check failed".into());
    }
    let mut statement = connection
        .prepare("PRAGMA foreign_key_check")
        .map_err(sqlite::error)?;
    if statement
        .query([])
        .map_err(sqlite::error)?
        .next()
        .map_err(sqlite::error)?
        .is_some()
    {
        return Err("Backup database contains broken foreign-key references".into());
    }
    Ok(())
}

fn cleanup_created_directory(directory: &Path) {
    // Never recursively delete a supplied path. Only our two fresh files are
    // removed; an unexpected entry keeps the directory for manual inspection.
    let _ = fs::remove_file(directory.join(MANIFEST_FILE));
    let _ = fs::remove_file(directory.join(PROFILE_MARKER));
    let _ = fs::remove_file(directory.join(DATABASE_FILE));
    let _ = fs::remove_dir(directory);
}
