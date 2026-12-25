use chrono::Utc;
use rusqlite::{params, Connection, OpenFlags, OptionalExtension, TransactionBehavior};
use sha2::{Digest, Sha256};
use std::{
    path::{Path, PathBuf},
    time::Duration,
};

pub const SCHEMA_VERSION: i64 = 17;
const MIGRATIONS: &[(i64, &str)] = &[
    (1, include_str!("../../migrations/0001_core.sql")),
    (2, include_str!("../../migrations/0002_finance.sql")),
    (3, include_str!("../../migrations/0003_party_city.sql")),
    (4, include_str!("../../migrations/0004_legacy_openings.sql")),
    (5, include_str!("../../migrations/0005_unified_legacy.sql")),
    (6, include_str!("../../migrations/0006_manual_openings.sql")),
    (7, include_str!("../../migrations/0007_numbering.sql")),
    (
        8,
        include_str!("../../migrations/0008_sales_column_widths.sql"),
    ),
    (
        9,
        include_str!("../../migrations/0009_invoice_print_options.sql"),
    ),
    (10, include_str!("../../migrations/0010_recycle_bin.sql")),
    (
        11,
        include_str!("../../migrations/0011_invoice_recycle_bin.sql"),
    ),
    (12, include_str!("../../migrations/0012_party_type.sql")),
    (13, include_str!("../../migrations/0013_stock.sql")),
    (14, include_str!("../../migrations/0014_purchases.sql")),
    (15, include_str!("../../migrations/0015_payment_out.sql")),
    (16, include_str!("../../migrations/0016_planner.sql")),
    (17, include_str!("../../migrations/0017_item_costs.sql")),
];
// Phase 1A Windows checkouts used Git's CRLF conversion before .gitattributes
// pinned SQL to LF. Accept only those two exact reviewed v1 byte sequences;
// preserve the original ledger rather than rewriting historical evidence.
const V1_LF_CHECKSUM: &str = "e26efe0fa044bcff9b9d17d05aa9d20b2cb134e9ea57369d6071801394354842";
const V1_WINDOWS_CHECKSUM: &str =
    "64cfd4d616ce4c2e00047e1f40ad90d1e89e0f36b3ba7b62c731f23bc52e3795";

fn checksum_matches(version: i64, migration: &str, recorded: &str) -> bool {
    let expected = checksum(migration.as_bytes());
    recorded == expected
        || (version == 1 && expected == V1_LF_CHECKSUM && recorded == V1_WINDOWS_CHECKSUM)
}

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
            rusqlite::ErrorCode::CannotOpen => {
                format!("Cannot open the database file (SQLite extended code {}). Check that its local folder is available and writable, or choose a shorter folder path, then retry. Details: {error}", info.extended_code)
            }
            rusqlite::ErrorCode::PermissionDenied | rusqlite::ErrorCode::ReadOnly => {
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

/// Rust filesystem calls support extended Windows paths; SQLite's default path
/// conversion does not add that prefix. Resolve existing files/parents before
/// passing a filename to SQLite, including parameterized VACUUM INTO targets.
pub fn filesystem_path(path: &Path) -> Result<PathBuf, String> {
    #[cfg(windows)]
    {
        if path == Path::new(":memory:") {
            return Ok(path.into());
        }
        let parent = path
            .parent()
            .filter(|p| !p.as_os_str().is_empty())
            .unwrap_or(Path::new("."));
        let resolved = parent.canonicalize().map_err(|error|
            format!("Cannot access the database folder: {error}. Check the local location and permissions, or choose a shorter folder path, then retry."))?;
        Ok(resolved.join(path.file_name().ok_or("Database filename is missing")?))
    }
    #[cfg(not(windows))]
    {
        Ok(path.into())
    }
}

pub fn open_file(path: &Path, flags: OpenFlags) -> Result<Connection, String> {
    let path = filesystem_path(path)?;
    #[cfg(windows)]
    let result = Connection::open_with_flags_and_vfs(path, flags, "win32-longpath");
    #[cfg(not(windows))]
    let result = Connection::open_with_flags(path, flags);
    result.map_err(error)
}

pub fn open(path: &Path) -> Result<Connection, String> {
    open_with_upgrade_snapshot(path, true)
}

/// Only isolated restore uses this: its original, read-only verified backup is
/// already the protected pre-upgrade snapshot. The copied bytes must be checked
/// against that manifest before calling this function.
pub(crate) fn open_verified_restore(path: &Path) -> Result<Connection, String> {
    open_with_upgrade_snapshot(path, false)
}

fn open_with_upgrade_snapshot(path: &Path, safety_snapshot: bool) -> Result<Connection, String> {
    if path != Path::new(":memory:") {
        if let Some(parent) = path.parent().filter(|p| !p.as_os_str().is_empty()) {
            std::fs::create_dir_all(parent).map_err(|_| {
                "Cannot create the billing app data folder; check permissions".to_string()
            })?;
        }
    }
    let mut connection = open_file(path, OpenFlags::default())?;
    connection
        .busy_timeout(Duration::from_secs(5))
        .map_err(error)?;
    connection
        .execute_batch(
            "PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;",
        )
        .map_err(error)?;
    let has_ledger: bool = connection
        .query_row("SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='schema_migrations')", [], |r| r.get(0))
        .map_err(error)?;
    let mut rebuild_openings = !has_ledger;
    if has_ledger {
        let version: i64 = connection
            .query_row(
                "SELECT COALESCE(max(version), 0) FROM schema_migrations",
                [],
                |r| r.get(0),
            )
            .map_err(error)?;
        rebuild_openings = version < 6;
        if version > SCHEMA_VERSION {
            return Err(
                "Database schema is newer than this application; open it with the matching version"
                    .into(),
            );
        }
        // Validate the entire historical prefix before any schema changes or
        // protective snapshot. Missing/unknown rows are never filled silently.
        validate_schema_version(&connection, version)?;
        if safety_snapshot && version < SCHEMA_VERSION && path != Path::new(":memory:") {
            super::upgrade_snapshot::create(&connection, path, version)?;
        }
    }
    // SQLite's supported table-rebuild procedure requires FK OFF outside BEGIN.
    // No application writes are exposed until the migration and FK check succeed.
    if rebuild_openings {
        connection
            .execute_batch("PRAGMA foreign_keys = OFF;")
            .map_err(error)?;
    }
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
    for &(version, migration) in MIGRATIONS {
        let existing: Option<String> = transaction
            .query_row(
                "SELECT checksum FROM schema_migrations WHERE version = ?1",
                [version],
                |row| row.get(0),
            )
            .optional()
            .map_err(error)?;
        let expected = checksum(migration.as_bytes());
        match existing {
            Some(recorded) if !checksum_matches(version, migration, &recorded) => {
                return Err(
                    "Database migration checksum mismatch; do not modify historical migrations"
                        .into(),
                )
            }
            Some(_) => {}
            None => {
                transaction.execute_batch(migration).map_err(error)?;
                transaction.execute("INSERT INTO schema_migrations(version, checksum, applied_at) VALUES(?1, ?2, ?3)", params![version, expected, timestamp()]).map_err(error)?;
            }
        }
    }
    if rebuild_openings {
        validate_database_version(&transaction, SCHEMA_VERSION)?;
    } else {
        validate_schema(&transaction)?;
    }
    transaction.commit().map_err(error)?;
    connection
        .execute_batch("PRAGMA foreign_keys = ON;")
        .map_err(error)?;
    let integrity: String = connection
        .query_row("PRAGMA quick_check", [], |row| row.get(0))
        .map_err(error)?;
    if integrity != "ok" {
        return Err("Database integrity check failed; use the recovery guide".into());
    }
    Ok(connection)
}

/// Read-only verification used before accepting a backup or restored profile.
pub fn validate_schema(connection: &Connection) -> Result<(), String> {
    validate_schema_version(connection, SCHEMA_VERSION)
}

/// Accept only an exact, contiguous reviewed prefix. A backup manifest's version
/// cannot hide a missing, additional or modified migration ledger row.
pub fn validate_schema_version(connection: &Connection, schema_version: i64) -> Result<(), String> {
    let supported = MIGRATIONS
        .get(..usize::try_from(schema_version).unwrap_or(usize::MAX))
        .filter(|prefix| !prefix.is_empty())
        .ok_or("Database contains an unsupported migration version; use the recovery guide")?;
    let mut statement = connection
        .prepare("SELECT version, checksum FROM schema_migrations ORDER BY version")
        .map_err(error)?;
    let rows = statement
        .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))
        .map_err(error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(error)?;
    if rows.len() != supported.len() {
        return Err(
            "Database contains an unsupported migration version; use the recovery guide".into(),
        );
    }
    for ((version, recorded), &(expected_version, migration)) in rows.iter().zip(supported) {
        if *version != expected_version || !checksum_matches(*version, migration, recorded) {
            return Err(
                "Database migration checksum mismatch; do not modify historical migrations".into(),
            );
        }
    }
    Ok(())
}

/// Full read-only database checks shared by snapshots and recovery verification.
pub fn validate_database_version(connection: &Connection, version: i64) -> Result<(), String> {
    validate_schema_version(connection, version)?;
    let integrity: String = connection
        .query_row("PRAGMA integrity_check", [], |r| r.get(0))
        .map_err(error)?;
    if integrity != "ok" {
        return Err("Backup database integrity check failed".into());
    }
    let mut statement = connection
        .prepare("PRAGMA foreign_key_check")
        .map_err(error)?;
    if statement
        .query([])
        .map_err(error)?
        .next()
        .map_err(error)?
        .is_some()
    {
        return Err("Backup database contains broken foreign-key references".into());
    }
    if version >= 5 {
        super::unified_legacy::validate(connection)?;
    }
    if version >= 13 {
        super::stock::verify_ledger(connection)?;
    }
    if version >= 17 {
        super::item_costs::verify(connection)?;
    }
    Ok(())
}
