//! Native workspace owner. Switching excludes every in-flight command; old
//! connections and drafts remain intact until a verified replacement is selected.
use crate::{
    application::{cloud_backup::CloudContext, Backend},
    profile,
};
use std::{
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicU64, Ordering},
        RwLock,
    },
};
#[cfg(all(windows, feature = "desktop", feature = "update-transport"))]
pub mod durable_handoff;
#[cfg(all(windows, feature = "update-transport"))]
pub(crate) mod process_ownership;
#[cfg(feature = "update-transport")]
pub mod recovery_reconciliation;
#[cfg(feature = "update-transport")]
pub(crate) mod restart_checkpoint;
#[cfg(all(windows, feature = "desktop", feature = "update-transport"))]
mod update_capacity;
#[cfg(all(
    windows,
    feature = "desktop",
    feature = "test-support",
    feature = "update-transport"
))]
pub(crate) mod update_downloads;
#[cfg(all(
    windows,
    feature = "desktop",
    feature = "test-support",
    feature = "update-transport"
))]
pub(crate) mod update_jobs;
#[cfg(feature = "update-transport")]
pub mod update_preview;
#[cfg(all(
    windows,
    feature = "desktop",
    feature = "test-support",
    feature = "update-transport"
))]
mod update_recovery;
#[cfg(all(windows, feature = "desktop", feature = "update-transport"))]
#[path = "workspace/update_recovery/storage.rs"]
mod update_recovery_storage;

pub struct Workspace {
    backend: RwLock<Backend>,
    #[cfg(all(
        windows,
        feature = "desktop",
        feature = "test-support",
        feature = "update-transport"
    ))]
    pub(crate) update_jobs: update_jobs::JobGate,
    selection_directory: PathBuf,
    generation: AtomicU64,
}
impl Workspace {
    pub fn new(backend: Backend, selection_directory: PathBuf) -> Self {
        Self {
            backend: RwLock::new(backend),
            #[cfg(all(
                windows,
                feature = "desktop",
                feature = "test-support",
                feature = "update-transport"
            ))]
            update_jobs: update_jobs::JobGate::default(),
            selection_directory,
            generation: AtomicU64::new(0),
        }
    }
    pub fn with_backend<T>(
        &self,
        action: impl FnOnce(&Backend) -> Result<T, String>,
    ) -> Result<T, String> {
        self.with_backend_at(self.generation(), action)
    }
    pub fn cloud_context(&self, generation: u64) -> Result<CloudContext, String> {
        self.with_backend_at(generation, CloudContext::capture)
    }

    pub fn generation(&self) -> u64 {
        self.generation.load(Ordering::SeqCst)
    }
    pub fn with_backend_at<T>(
        &self,
        generation: u64,
        action: impl FnOnce(&Backend) -> Result<T, String>,
    ) -> Result<T, String> {
        let backend = self
            .backend
            .read()
            .map_err(|_| "Workspace service interrupted. Restart the app.")?;
        if generation != self.generation() {
            return Err("Workspace changed. Reload before retrying this operation.".into());
        }
        backend.ensure_admitted()?;
        action(&backend)
    }
    pub fn open_restored_copy(&self, directory: &Path) -> Result<(), String> {
        let mut current = self
            .backend
            .write()
            .map_err(|_| "Workspace service interrupted. Restart the app.")?;
        current.ensure_admitted()?;
        // First activation accepts only a still byte-verified recovery result.
        // Check the restored marker before creating any files: an original backup
        // is evidence, never a candidate workspace to open or write beside.
        let database = profile::verified_restored_database(directory)?;
        #[cfg(all(windows, feature = "update-transport"))]
        let lease = if current.has_process_ownership() {
            Some(process_ownership::ProcessLease::acquire(&database)?)
        } else {
            None
        };
        current.validate_backup(directory.to_string_lossy().into_owned())?;
        let safety_backup = Backend::prepare_recovery_backup(directory).map_err(|error|
            format!("Restored data was not opened because its safety backup failed: {error}. Your current workspace is unchanged. Resolve the backup folder problem and retry Open Restored Data."))?;
        #[cfg(all(windows, feature = "update-transport"))]
        let replacement = if let Some(lease) = lease {
            Backend::open_with_process_lease(&database, lease)?
        } else {
            Backend::open(&database)?
        };
        #[cfg(not(all(windows, feature = "update-transport")))]
        let replacement = Backend::open(&database)?;
        replacement.bootstrap()?;
        replacement.record_recovery_backup(safety_backup.as_ref())?;
        // Failed selection publication leaves the existing backend active.
        profile::activate_restored_profile(&self.selection_directory, directory)?;
        *current = replacement;
        self.generation.fetch_add(1, Ordering::SeqCst);
        Ok(())
    }
}
