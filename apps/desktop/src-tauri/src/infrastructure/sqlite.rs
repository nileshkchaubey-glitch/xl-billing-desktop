use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior};
use sha2::{Digest, Sha256};
use std::{path::Path, time::Duration};

pub const SCHEMA_VERSION: i64 = 1;
const MIGRATION: &str = include_str!("../../migrations/0001_core.sql");

pub fn timestamp() -> String {
    Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}
pub fn id() -> String {
    uuid::Uuid::new_v4().to_string()
}
pub fn checksum(value: &[u8]) -> String {
    format!("{:x}", Sha256::digest(value))
}

pub fn error(error: rusqlite::Error) -> String {
    match &error {
        rusqlite::Error::SqliteFailure(info, _) => match info.code {
            rusqlite::ErrorCode::DatabaseBusy | rusqlite::ErrorCode::DatabaseLocked => {
                "Database is busy. Your invoice was not saved; retry shortly.".into()
            }
            rusqlite::ErrorCode::DiskFull => {
                "The disk is full. Your invoice was not saved. Free disk space and retry.".into()
            }
            rusqlite::ErrorCode::PermissionDenied
            | rusqlite::ErrorCode::ReadOnly
            | rusqlite::ErrorCode::CannotOpen => {
                "Cannot write the billing database. Check the app data folder permissions.".into()
            }
            rusqlite::ErrorCode::DatabaseCorrupt | rusqlite::ErrorCode::NotADatabase => {
                "The billing database failed a corruption check. Stop and use the recovery guide."
                    .into()
            }
            _ => format!("Database operation failed: {error}"),
        },
        _ => format!("Database operation failed: {error}"),
    }
}

pub fn open(path: &Path) -> Result<Connection, String> {
    if path != Path::new(":memory:") {
        if let Some(parent) = path.parent().filter(|p| !p.as_os_str().is_empty()) {
            std::fs::create_dir_all(parent).map_err(|_| {
                "Cannot create the billing app data folder; check permissions".to_string()
            })?;
        }
    }
    let mut connection = Connection::open(path).map_err(error)?;
    connection
        .busy_timeout(Duration::from_secs(5))
        .map_err(error)?;
    connection
        .execute_batch(
            "PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;",
        )
        .map_err(error)?;
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(error)?;
    transaction.execute_batch("CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, checksum TEXT NOT NULL, applied_at TEXT NOT NULL);").map_err(error)?;
    let newest: Option<i64> = transaction
        .query_row("SELECT max(version) FROM schema_migrations", [], |row| {
            row.get(0)
        })
        .map_err(error)?;
    if newest.is_some_and(|version| version > SCHEMA_VERSION) {
        return Err(
            "Database schema is newer than this application; open it with the matching version"
                .into(),
        );
    }
    let unknown: i64 = transaction
        .query_row(
            "SELECT count(*) FROM schema_migrations WHERE version != 1",
            [],
            |row| row.get(0),
        )
        .map_err(error)?;
    if unknown != 0 {
        return Err(
            "Database contains an unsupported migration version; use the recovery guide".into(),
        );
    }
    let existing: Option<String> = transaction
        .query_row(
            "SELECT checksum FROM schema_migrations WHERE version = 1",
            [],
            |row| row.get(0),
        )
        .optional()
        .map_err(error)?;
    let expected = checksum(MIGRATION.as_bytes());
    match existing {
        Some(recorded) if recorded != expected => {
            return Err(
                "Database migration checksum mismatch; do not modify historical migrations".into(),
            )
        }
        Some(_) => {}
        None => {
            transaction.execute_batch(MIGRATION).map_err(error)?;
            transaction.execute("INSERT INTO schema_migrations(version, checksum, applied_at) VALUES(1, ?1, ?2)", params![expected, timestamp()]).map_err(error)?;
        }
    }
    transaction.commit().map_err(error)?;
    let integrity: String = connection
        .query_row("PRAGMA quick_check", [], |row| row.get(0))
        .map_err(error)?;
    if integrity != "ok" {
        return Err("Database integrity check failed; use the recovery guide".into());
    }
    Ok(connection)
}
