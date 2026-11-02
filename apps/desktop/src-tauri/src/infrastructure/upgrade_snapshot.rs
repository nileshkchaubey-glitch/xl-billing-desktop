//! A schema upgrade must have a durable, independently verified safety snapshot
//! first. This infrastructure path runs before application services are opened.
use super::sqlite;
use rusqlite::{Connection, OpenFlags};
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    path::Path,
};

const DATABASE: &str = "xl-billing-test-profile.sqlite3";

pub(super) fn create(connection: &Connection, path: &Path, version: i64) -> Result<(), String> {
    sqlite::validate_database_version(connection, version)?;
    let parent = path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or(Path::new("."));
    let backups = parent.join("verified-backups");
    match fs::create_dir(&backups) {
        Ok(()) => sync_directory(parent)?,
        Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {
            if !fs::symlink_metadata(&backups)
                .map_err(|_| "Cannot inspect pre-upgrade snapshot folder")?
                .file_type()
                .is_dir()
            {
                return Err(
                    "Pre-upgrade snapshot folder must be a local directory, not a link".into(),
                );
            }
        }
        Err(_) => {
            return Err(
                "Cannot create the pre-upgrade snapshot folder; schema upgrade was refused".into(),
            )
        }
    }
    let directory = backups.join(format!(
        "pre-upgrade-v{version}-to-v{}-{}",
        sqlite::SCHEMA_VERSION,
        sqlite::id()
    ));
    fs::create_dir(&directory)
        .map_err(|_| "Cannot create a new pre-upgrade snapshot; schema upgrade was refused")?;
    let database = directory.join(DATABASE);
    let manifest_path = directory.join("manifest.json");
    let result = (|| {
        sync_directory(&backups)?;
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
            .and_then(|f| f.sync_all())
            .map_err(|_| "Cannot flush pre-upgrade database snapshot")?;
        let (hash, bytes) = hash_file(&database)?;
        let manifest = serde_json::to_vec_pretty(&serde_json::json!({
            "formatVersion": 1,
            "schemaVersion": version,
            "createdAt": sqlite::timestamp(),
            "databaseSha256": hash,
            "databaseBytes": bytes,
        }))
        .map_err(|_| "Cannot encode pre-upgrade snapshot manifest")?;
        let mut output = create_file(&manifest_path)?;
        output
            .write_all(&manifest)
            .and_then(|()| output.sync_all())
            .map_err(|_| "Cannot flush pre-upgrade snapshot manifest")?;
        drop(output);
        sync_directory(&directory)?;
        if fs::read(&manifest_path).map_err(|_| "Cannot verify pre-upgrade manifest")? != manifest {
            return Err("Pre-upgrade snapshot manifest verification failed".into());
        }
        let snapshot = sqlite::open_file(&database, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
        sqlite::validate_database_version(&snapshot, version)?;
        drop(snapshot);
        if hash_file(&database)? != (hash, bytes) {
            return Err("Pre-upgrade snapshot checksum verification failed".into());
        }
        for suffix in ["-wal", "-shm", "-journal"] {
            if directory.join(format!("{DATABASE}{suffix}")).exists() {
                return Err(
                    "Pre-upgrade snapshot must be standalone without SQLite sidecars".into(),
                );
            }
        }
        Ok(())
    })();
    if result.is_err() {
        // Remove only known files in the directory exclusively created above.
        let _ = fs::remove_file(&manifest_path);
        let _ = fs::remove_file(&database);
        let _ = fs::remove_dir(&directory);
    }
    result
}

fn create_file(path: &Path) -> Result<File, String> {
    OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(path)
        .map_err(|_| "Cannot reserve pre-upgrade snapshot file; no file was overwritten".into())
}

fn hash_file(path: &Path) -> Result<(String, u64), String> {
    let mut input = File::open(path).map_err(|_| "Cannot read pre-upgrade snapshot")?;
    let mut digest = Sha256::new();
    let mut bytes = 0u64;
    let mut buffer = [0u8; 64 * 1024];
    loop {
        let count = input
            .read(&mut buffer)
            .map_err(|_| "Cannot verify pre-upgrade snapshot bytes")?;
        if count == 0 {
            break;
        }
        digest.update(&buffer[..count]);
        bytes = bytes
            .checked_add(count as u64)
            .ok_or("Pre-upgrade snapshot is too large")?;
    }
    Ok((format!("{:x}", digest.finalize()), bytes))
}

fn sync_directory(path: &Path) -> Result<(), String> {
    #[cfg(unix)]
    File::open(path)
        .and_then(|f| f.sync_all())
        .map_err(|_| "Cannot flush pre-upgrade snapshot directory")?;
    #[cfg(not(unix))]
    let _ = path;
    Ok(())
}
