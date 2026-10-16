//! Public backend boundary. Commands share one connection owner; application
//! services choose transaction scope, and infrastructure only executes SQL.

pub mod dto;

mod drafts;
mod invoices;
mod masters;
mod queries;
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
}

impl Backend {
    pub fn open(path: impl AsRef<Path>) -> Result<Self, String> {
        let path = path.as_ref();
        Ok(Self {
            connection: Mutex::new(sqlite::open(path)?),
            database_path: path.to_string_lossy().into_owned(),
        })
    }

    fn connection(&self) -> Result<MutexGuard<'_, Connection>, String> {
        self.connection.lock().map_err(|_| {
            "Database service was interrupted. Restart the application before retrying.".into()
        })
    }
}
