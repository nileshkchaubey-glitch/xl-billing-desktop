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
mod item_costs;
pub mod item_sales;
pub(crate) mod legacy;
pub mod master_batch;
mod masters;
mod numbering;
mod openings;
mod payments;
mod payments_out;
pub mod period_sales;
mod planner;
mod profit;
mod purchases;
mod queries;
mod recycle_bin;
pub mod reorder;
mod reports;
mod revisions;
pub mod sales_analytics;
mod stock;
mod stock_corrections;
mod stock_purchase_reports;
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
}

impl Backend {
    pub fn open(path: impl AsRef<Path>) -> Result<Self, String> {
        let path = path.as_ref();
        Ok(Self {
            connection: Mutex::new(sqlite::open(path)?),
            database_path: path.to_string_lossy().into_owned(),
            startup_backup_status: Mutex::new(
                "Automatic backup has not run in this session".into(),
            ),
        })
    }

    pub(crate) fn ensure_admitted(&self) -> Result<(), String> {
        Ok(())
    }

    fn connection(&self) -> Result<MutexGuard<'_, Connection>, String> {
        self.ensure_admitted()?;
        self.connection.lock().map_err(|_| {
            "Database service was interrupted. Restart the application before retrying.".into()
        })
    }
}
