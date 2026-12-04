//! Public backend boundary. Commands share one connection owner; application
//! services choose transaction scope, and infrastructure only executes SQL.

pub mod dto;

pub mod backups;
pub mod cloud_backup;
pub mod cloud_restore;
mod dashboard;
mod drafts;
mod invoices;
pub mod item_sales;
pub(crate) mod legacy;
pub mod master_batch;
mod masters;
mod numbering;
mod openings;
mod payments;
mod queries;
mod recycle_bin;
mod reports;
mod revisions;
#[cfg(test)]
mod storage_failure_tests;
mod support;

use crate::infrastructure::sqlite;
use rusqlite::Connection;
use std::{
    path::Path,
    sync::{Mutex, MutexGuard},
};

/// A single owner serializes commands within a process; BEGIN IMMEDIATE also
/// serializes independent connections before reading or advancing numbering.
pub struct Backend {
    connection: Mutex<Connection>,
    database_path: String,
    startup_backup_status: Mutex<String>,
}

impl Backend {
    pub fn open(path: impl AsRef<Path>) -> Result<Self, String> {
        let path = path.as_ref();
        #[cfg(feature = "update-transport")]
        crate::workspace::restart_checkpoint::ensure_clear(path)?;
        Ok(Self {
            connection: Mutex::new(sqlite::open(path)?),
            database_path: path.to_string_lossy().into_owned(),
            startup_backup_status: Mutex::new(
                "Automatic backup has not run in this session".into(),
            ),
        })
    }

    #[cfg(feature = "update-transport")]
    pub(crate) fn update_preview_database_path(&self) -> &Path {
        Path::new(&self.database_path)
    }
    #[cfg(feature = "update-transport")]
    pub(crate) fn update_preview_has_draft(&self) -> Result<bool, String> {
        let connection = self.connection()?;
        Ok(crate::infrastructure::queries::working_draft(&connection)?.is_some())
    }
    fn connection(&self) -> Result<MutexGuard<'_, Connection>, String> {
        self.connection.lock().map_err(|_| {
            "Database service was interrupted. Restart the application before retrying.".into()
        })
    }
}
