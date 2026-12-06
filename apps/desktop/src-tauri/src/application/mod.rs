//! Public backend boundary. Commands share one connection owner; application
//! services choose transaction scope, and infrastructure only executes SQL.

pub mod dto;

pub mod backups;
pub mod cloud_backup;
pub mod cloud_restore;
pub mod cross_sell;
pub mod customer_value;
mod dashboard;
pub mod demand_trends;
mod drafts;
mod invoices;
pub mod item_sales;
pub(crate) mod legacy;
pub mod master_batch;
mod masters;
mod numbering;
mod openings;
mod payments;
pub mod period_sales;
mod queries;
mod recycle_bin;
pub mod reorder;
mod reports;
mod revisions;
pub mod sales_analytics;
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
    // Declared after the SQLite connection so its handle outlives connection drop.
    #[cfg(all(windows, feature = "update-transport"))]
    process_lease: Option<crate::workspace::process_ownership::ProcessLease>,
}

impl Backend {
    pub fn open(path: impl AsRef<Path>) -> Result<Self, String> {
        let path = path.as_ref();
        #[cfg(feature = "update-transport")]
        crate::workspace::restart_checkpoint::ensure_clear(path)?;
        Ok(Self {
            connection: Mutex::new(sqlite::open(path)?),
            database_path: path.to_string_lossy().into_owned(),
            #[cfg(all(windows, feature = "update-transport"))]
            process_lease: None,
            startup_backup_status: Mutex::new(
                "Automatic backup has not run in this session".into(),
            ),
        })
    }

    #[cfg(all(windows, feature = "update-transport"))]
    pub(crate) fn open_owned(path: impl AsRef<Path>) -> Result<Self, String> {
        let path = path.as_ref();
        crate::workspace::restart_checkpoint::ensure_clear(path)?;
        if let Some(parent) = path.parent().filter(|p| !p.as_os_str().is_empty()) {
            std::fs::create_dir_all(parent).map_err(|_| "Cannot create workspace folder")?;
        }
        let lease = crate::workspace::process_ownership::ProcessLease::acquire(path)?;
        Self::open_with_process_lease(path, lease)
    }

    #[cfg(all(windows, feature = "update-transport"))]
    pub(crate) fn open_with_process_lease(
        path: &Path,
        lease: crate::workspace::process_ownership::ProcessLease,
    ) -> Result<Self, String> {
        lease.matches(path)?;
        let mut backend = Self::open(path)?;
        backend.process_lease = Some(lease);
        Ok(backend)
    }

    #[cfg(all(windows, feature = "update-transport"))]
    pub(crate) fn has_process_ownership(&self) -> bool {
        self.process_lease.is_some()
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
