//! Consistent, self-verifying snapshots. Restore only creates a new test profile;
//! it never replaces an open database or an existing directory.
use super::{cloud_backup::BackupLock, Backend};
use crate::infrastructure::sqlite;
use rusqlite::{Connection, OpenFlags};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File, OpenOptions},
    io::{ErrorKind, Read, Write},
    path::{Path, PathBuf},
};

const FORMAT_VERSION: u32 = 1;
pub(crate) const DATABASE_FILE: &str = "xl-billing-test-profile.sqlite3";
pub(crate) const MANIFEST_FILE: &str = "manifest.json";
const PROFILE_MARKER: &str = "xl-synthetic-profile.json";
pub(crate) const RESTORE_CONFIRMATION: &str = "RESTORE TO NEW TEST PROFILE";
/// Start of the error shown when the saved backup folder is gone (deleted
/// folder, removed pendrive). The app matches this text to offer a way to
/// choose another folder, so keep it in step with `features/settings/backupErrors.ts`.
pub(crate) const BACKUP_FOLDER_MISSING: &str = "Backup folder not found:";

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
    #[serde(skip_serializing_if = "Option::is_none")]
    pub profile_argument: Option<String>,
    pub directory: String,
    pub manifest: BackupManifest,
    /// For an upgraded restore, preserve source identity separately from the
    /// newly verified current-schema manifest/checksum.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source_manifest: Option<BackupManifest>,
    /// Native-shell identity for copy-only recovery instructions, never executed.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub executable_path: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupStatus {
    pub destination: Option<String>,
    pub last_backup: Option<BackupResult>,
    pub automatic_status: String,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupPreview {
    pub directory: String,
    pub manifest: BackupManifest,
    pub business: Option<crate::contracts::Business>,
    pub party_count: i64,
    pub invoice_count: i64,
}

impl Backend {
    pub fn backup_status(&self) -> Result<BackupStatus, String> {
        use rusqlite::OptionalExtension;
        let c = self.connection()?;
        let saved: Option<(String,String,String)> = c.query_row("SELECT destination,last_directory,last_manifest_json FROM local_backup_settings WHERE singleton=1",[],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?))).optional().map_err(sqlite::error)?;
        let (destination, last_backup) = if let Some((destination, directory, json)) = saved {
            let manifest =
                serde_json::from_str(&json).map_err(|_| "Saved backup details are unreadable")?;
            (
                Some(destination),
                Some(BackupResult {
                    directory,
                    manifest,
                    source_manifest: None,
                    executable_path: None,
                    profile_argument: None,
                }),
            )
        } else {
            (None, None)
        };
        Ok(BackupStatus {
            destination,
            last_backup,
            automatic_status: self
                .startup_backup_status
                .lock()
                .map_err(|_| "Automatic backup status unavailable")?
                .clone(),
        })
    }
    pub fn create_manual_backup(
        &self,
        destination: Option<String>,
    ) -> Result<BackupResult, String> {
        let destination = destination
            .or(self.backup_status()?.destination)
            .ok_or("Choose a backup location first")?;
        let _lock = self.local_backup_lock("manual")?;
        // Remember a destination only after the complete snapshot passes verification.
        let result = self.create_backup_in(destination.clone())?;
        let manifest =
            serde_json::to_string(&result.manifest).map_err(|_| "Cannot encode backup details")?;
        self.connection()?.execute("INSERT INTO local_backup_settings(singleton,destination,last_directory,last_manifest_json) VALUES(1,?1,?2,?3) ON CONFLICT(singleton) DO UPDATE SET destination=excluded.destination,last_directory=excluded.last_directory,last_manifest_json=excluded.last_manifest_json",rusqlite::params![destination,result.directory,manifest]).map_err(|e|format!("Backup verified at {} but remembering the location failed: {}", result.directory,sqlite::error(e)))?;
        Ok(result)
    }
    pub fn preview_backup(&self, backup_directory: String) -> Result<BackupPreview, String> {
        let directory = absolute_path(&backup_directory)?;
        let manifest = validate_directory(&directory)?;
        let c = sqlite::open_file(
            &directory.join(DATABASE_FILE),
            OpenFlags::SQLITE_OPEN_READ_ONLY,
        )?;
        let business = crate::infrastructure::queries::business(&c)?;
        let party_count = c
            .query_row("SELECT count(*) FROM parties", [], |r| r.get(0))
            .map_err(sqlite::error)?;
        let invoice_count = c
            .query_row("SELECT count(*) FROM invoices", [], |r| r.get(0))
            .map_err(sqlite::error)?;
        if validate_directory(&directory)? != manifest {
            return Err("Backup changed while reading its details. Select it again.".into());
        }
        Ok(BackupPreview {
            directory: backup_directory,
            manifest,
            business,
            party_count,
            invoice_count,
        })
    }
    pub fn restore_backup_copy(
        &self,
        backup_directory: String,
        expected_sha256: String,
        confirmed: bool,
    ) -> Result<BackupResult, String> {
        self.restore_backup_copy_to(backup_directory, expected_sha256, confirmed, None)
    }

    pub(crate) fn restore_backup_copy_to(
        &self,
        backup_directory: String,
        expected_sha256: String,
        confirmed: bool,
        output: Option<&Path>,
    ) -> Result<BackupResult, String> {
        if !confirmed {
            return Err("Confirm that you want a separate restored workspace".into());
        }
        let manifest = self.validate_backup(backup_directory.clone())?;
        if manifest.database_sha256 != expected_sha256 {
            return Err(
                "Backup changed after preview. Select and verify it again before restoring.".into(),
            );
        }
        let copies = if let Some(output) = output {
            output.to_path_buf()
        } else {
            let active = absolute_path(&self.database_path)?;
            let parent = active.parent().ok_or("Workspace location unavailable")?;
            crate::profile::restored_container(parent)?
                .unwrap_or_else(|| parent.join("restored-workspaces"))
        };
        match fs::create_dir(&copies) {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {}
            Err(_) => return Err("Cannot create the restored-workspaces folder".into()),
        }
        let restored = self.restore_backup_in(
            backup_directory,
            copies.to_string_lossy().into_owned(),
            RESTORE_CONFIRMATION.into(),
        )?;
        if restored
            .source_manifest
            .as_ref()
            .unwrap_or(&restored.manifest)
            .database_sha256
            != expected_sha256
        {
            cleanup_created_directory(Path::new(&restored.directory));
            return Err("Backup changed during recovery. Select and verify it again.".into());
        }
        Ok(restored)
    }

    pub fn create_backup_in(&self, parent_directory: String) -> Result<BackupResult, String> {
        self.create_backup(unique_destination(&parent_directory, "Backup")?)
    }

    pub fn restore_backup_in(
        &self,
        backup_directory: String,
        parent_directory: String,
        confirmation: String,
    ) -> Result<BackupResult, String> {
        self.restore_backup(
            backup_directory,
            unique_destination(&parent_directory, "Restored-Test")?,
            confirmation,
        )
    }

    /// Take an app-managed verified snapshot during native application startup. The
    /// native shell decides how to present a failure; no retention deletion occurs.
    pub fn create_startup_backup(&self) -> Result<Option<BackupResult>, String> {
        self.set_startup_backup_status("Automatic startup backup is running".into())?;
        let result = (|| {
            let _lock = self.local_backup_lock("startup")?;
            self.create_startup_backup_inner()
        })();
        let status = match &result {
            Ok(Some(backup)) => format!("Automatic startup backup verified: {}", backup.directory),
            Ok(None) => "Automatic startup backup skipped: no saved synthetic business yet".into(),
            Err(error) => format!("Automatic startup backup failed: {error}. Create a manual backup before continuing."),
        };
        self.set_startup_backup_status(status)?;
        result
    }

    fn local_backup_lock(&self, request: &str) -> Result<Option<BackupLock>, String> {
        if self.database_path == ":memory:" {
            return Ok(None);
        }
        let database = absolute_path(&self.database_path)?;
        let profile = database.parent().ok_or("Workspace location unavailable")?;
        BackupLock::acquire(profile, request)?
            .map(Some)
            .ok_or_else(|| "A backup is already running".into())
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
        self.create_backup(startup_destination(parent)?).map(Some)
    }

    pub fn create_backup(&self, destination_directory: String) -> Result<BackupResult, String> {
        let connection = self.connection()?;
        snapshot(&connection, destination_directory)
    }

    /// Recovery must protect the verified clone before opening it read/write or
    /// publishing selection. A failed safety snapshot leaves the same copy retryable.
    pub(crate) fn prepare_recovery_backup(
        directory: &Path,
    ) -> Result<Option<BackupResult>, String> {
        let manifest = validate_directory(directory)?;
        let connection = sqlite::open_file(
            &directory.join(DATABASE_FILE),
            OpenFlags::SQLITE_OPEN_READ_ONLY,
        )?;
        let result = if crate::infrastructure::queries::business(&connection)?.is_some() {
            Some(snapshot(&connection, startup_destination(directory)?)?)
        } else {
            None
        };
        drop(connection);
        if validate_directory(directory)? != manifest {
            return Err(
                "Restored data changed during safety verification; it was not opened".into(),
            );
        }
        Ok(result)
    }

    pub(crate) fn record_recovery_backup(
        &self,
        backup: Option<&BackupResult>,
    ) -> Result<(), String> {
        self.set_startup_backup_status(match backup {
            Some(backup) => format!("Automatic startup backup verified: {}", backup.directory),
            None => "Automatic startup backup skipped: no saved synthetic business yet".into(),
        })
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
        let destination = absolute_path(&destination_directory)?;
        let parent = destination.parent().ok_or("Choose a new profile folder")?;
        let parent = fs::canonicalize(parent)
            .map_err(|_| "Choose a new directory in an existing writable folder")?;
        let source_path =
            fs::canonicalize(&source).map_err(|_| "Cannot inspect the backup folder")?;
        if parent.starts_with(source_path) {
            return Err("Choose a restore destination outside the original backup folder".into());
        }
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
            let source_manifest =
                (manifest.schema_version < sqlite::SCHEMA_VERSION).then(|| manifest.clone());
            let restored_manifest = if source_manifest.is_some() {
                // The source remains read-only and untouched. Upgrade only the
                // newly created, byte-verified clone in a transaction.
                let connection = sqlite::open_verified_restore(&directory.join(DATABASE_FILE))?;
                validate_database(&connection)?;
                connection
                    .execute_batch("PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE;")
                    .map_err(sqlite::error)?;
                drop(connection);
                let database = directory.join(DATABASE_FILE);
                OpenOptions::new()
                    .read(true)
                    .write(true)
                    .open(&database)
                    .and_then(|file| file.sync_all())
                    .map_err(|_| "Cannot flush the upgraded recovery profile")?;
                let (database_sha256, database_bytes) = hash_file(&database)?;
                let upgraded = BackupManifest {
                    format_version: FORMAT_VERSION,
                    schema_version: sqlite::SCHEMA_VERSION,
                    created_at: sqlite::timestamp(),
                    database_sha256,
                    database_bytes,
                };
                // Keep the original identity beside the new current-schema
                // manifest. Never relabel v2 bytes as v3 or rewrite the source.
                let mut original = create_file(&directory.join("source-manifest.json"))?;
                original
                    .write_all(
                        &serde_json::to_vec_pretty(&manifest)
                            .map_err(|_| "Cannot encode source manifest")?,
                    )
                    .and_then(|()| original.sync_all())
                    .map_err(|_| "Cannot flush source manifest")?;
                fs::remove_file(directory.join(MANIFEST_FILE))
                    .map_err(|_| "Cannot replace the new recovery manifest")?;
                write_manifest(&directory, &upgraded)?;
                validate_directory(&directory)?;
                // Verify the protected source again before reporting success.
                if validate_directory(&source)? != manifest {
                    return Err("Backup changed during recovery; recovery was refused".into());
                }
                upgraded
            } else {
                manifest
            };
            let c = sqlite::open_file(
                &directory.join(DATABASE_FILE),
                OpenFlags::SQLITE_OPEN_READ_ONLY,
            )?;
            let identity = crate::infrastructure::legacy::identity(&c)?;
            drop(c);
            let (marker_name, marker_bytes, profile_argument) = if let Some(identity) = identity {
                (
                    super::legacy::IMPORT_MARKER,
                    serde_json::to_vec(&super::legacy::ImportMarker {
                        format_version: 1,
                        synthetic_only: identity.synthetic_only,
                        source_sha256: identity.source_sha256,
                        batch_id: identity.batch_id,
                    })
                    .map_err(|_| "Cannot encode restored profile provenance")?,
                    Some("--imported-profile".into()),
                )
            } else {
                (
                    PROFILE_MARKER,
                    b"{\"formatVersion\":1,\"syntheticOnly\":true}\n".to_vec(),
                    cfg!(feature = "test-support").then(|| "--synthetic-profile".into()),
                )
            };
            let mut marker = create_file(&directory.join(marker_name))?;
            marker
                .write_all(&marker_bytes)
                .and_then(|()| marker.sync_all())
                .map_err(|_| "Cannot mark the restored profile".to_string())?;
            crate::profile::mark_restored_profile(&directory, &restored_manifest)?;
            sync_directory(&directory)?;
            Ok(BackupResult {
                directory: directory.to_string_lossy().into_owned(),
                manifest: restored_manifest,
                source_manifest,
                executable_path: None,
                profile_argument,
            })
        })();
        if result.is_err() {
            cleanup_created_directory(&directory);
        }
        result
    }
}

fn startup_destination(parent: &Path) -> Result<String, String> {
    let backups = parent.join("verified-backups");
    match fs::create_dir(&backups) {
        Ok(()) => sync_directory(parent)?,
        Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {
            if !fs::symlink_metadata(&backups).map_err(|error| format!("Cannot inspect automatic backup folder: {error}"))?.file_type().is_dir() {
                return Err("Automatic backup folder must be a local directory, not a link or file. Choose a writable local workspace folder and retry.".into());
            }
        }
        Err(error) => return Err(format!("Cannot create the automatic backup folder: {error}. Check the local location and permissions, or choose a shorter folder path, then retry.")),
    }
    Ok(backups
        .join(format!(
            "startup-{}-{}",
            chrono::Utc::now().format("%Y%m%dT%H%M%SZ"),
            sqlite::id()
        ))
        .to_string_lossy()
        .into_owned())
}

/// Cloud work holds a captured database path, not the active workspace lock.
pub(crate) fn snapshot_existing(
    database: &Path,
    destination: &Path,
) -> Result<BackupResult, String> {
    let connection = sqlite::open_file(database, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    snapshot(&connection, destination.to_string_lossy().into_owned())
}

fn snapshot(
    connection: &Connection,
    destination_directory: String,
) -> Result<BackupResult, String> {
    let directory = new_directory(&destination_directory)?;
    let result = (|| {
        validate_database(connection)?;
        let database = directory.join(DATABASE_FILE);
        // VACUUM INTO also supports a read-only source; originals remain unchanged.
        create_file(&database)?;
        let sqlite_database = sqlite::filesystem_path(&database)?;
        connection
            .execute(
                "VACUUM INTO ?1",
                [sqlite_database.to_string_lossy().as_ref()],
            )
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
            source_manifest: None,
            executable_path: None,
            profile_argument: None,
        })
    })();
    if result.is_err() {
        cleanup_created_directory(&directory);
    }
    result
}

fn unique_destination(parent_directory: &str, kind: &str) -> Result<String, String> {
    let parent = absolute_path(parent_directory)?;
    let metadata = fs::symlink_metadata(&parent).map_err(|error| {
        if kind == "Backup" && error.kind() == ErrorKind::NotFound {
            format!(
                "{BACKUP_FOLDER_MISSING} {}. Choose a folder in Settings → Backup & Restore, then try again.",
                parent.display()
            )
        } else {
            "Choose an existing destination folder that you can write to".to_string()
        }
    })?;
    if !metadata.file_type().is_dir() {
        return Err("The destination must be an existing folder, not a file or link".into());
    }
    // Naming does not reserve or overwrite anything. The existing service's
    // atomic create_dir remains the final authority, including a UUID collision.
    Ok(parent
        .join(format!(
            "XL-Billing-{kind}-{}-{}",
            chrono::Utc::now().format("%Y-%m-%d_%H-%M-%SZ"),
            sqlite::id()
        ))
        .to_string_lossy()
        .into_owned())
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

pub(crate) fn hash_file(path: &Path) -> Result<(String, u64), String> {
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

/// Shown when a backup comes from a newer app. Keep the wording short and
/// actionable: the owner updates the app, then restores again.
pub const NEWER_BACKUP_SCHEMA: &str =
    "This backup was made by a newer XL Billing version. Update the app, then restore it.";

/// Schema gate for restore inputs (SYS-03). Any verified schema from 1 up to the
/// app's own schema is accepted; an older one is upgraded only in the new copy.
/// A newer schema is always refused, so an older app never opens newer data.
pub fn ensure_restorable_schema(schema_version: i64) -> Result<(), String> {
    if schema_version > sqlite::SCHEMA_VERSION {
        return Err(NEWER_BACKUP_SCHEMA.into());
    }
    if schema_version < 1 {
        return Err("Backup schema version is invalid; recovery was refused".into());
    }
    Ok(())
}

pub(crate) fn read_manifest(directory: &Path) -> Result<BackupManifest, String> {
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
    if !(1..=sqlite::SCHEMA_VERSION).contains(&manifest.schema_version) {
        return Err("Backup schema version does not match this application".into());
    }
    if chrono::DateTime::parse_from_rfc3339(&manifest.created_at).is_err() {
        return Err("Backup creation timestamp is invalid".into());
    }
    if manifest.database_sha256.len() != 64
        || !manifest
            .database_sha256
            .bytes()
            .all(|byte| byte.is_ascii_hexdigit())
        || manifest.database_bytes == 0
    {
        return Err("Backup checksum or size is invalid".into());
    }
    Ok(manifest)
}

pub(crate) fn validate_directory(directory: &Path) -> Result<BackupManifest, String> {
    let manifest = read_manifest(directory)?;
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
    let connection = sqlite::open_file(&database, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    sqlite::validate_database_version(&connection, manifest.schema_version)?;
    if hash_file(&database)? != (checksum, length) {
        return Err("Backup changed during verification; recovery was refused".into());
    }
    Ok(manifest)
}

fn validate_database(connection: &Connection) -> Result<(), String> {
    sqlite::validate_database_version(connection, sqlite::SCHEMA_VERSION)
}

fn cleanup_created_directory(directory: &Path) {
    // Never recursively delete a supplied path. Remove only known fresh files
    // and SQLite sidecars; unexpected entries preserve the directory for inspection.
    let _ = fs::remove_file(directory.join("source-manifest.json"));
    let _ = fs::remove_file(directory.join(MANIFEST_FILE));
    let _ = fs::remove_file(directory.join(PROFILE_MARKER));
    let _ = fs::remove_file(directory.join(super::legacy::IMPORT_MARKER));
    for suffix in ["-wal", "-shm", "-journal"] {
        let _ = fs::remove_file(directory.join(format!("{DATABASE_FILE}{suffix}")));
    }
    let _ = fs::remove_file(directory.join(DATABASE_FILE));
    let _ = fs::remove_dir(directory);
}
