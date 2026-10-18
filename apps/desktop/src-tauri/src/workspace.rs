//! Native workspace owner. Switching excludes every in-flight command; old
//! connections and drafts remain intact until a verified replacement is selected.
use crate::{application::Backend, profile};
use std::{
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicU64, Ordering},
        RwLock,
    },
};
pub struct Workspace {
    backend: RwLock<Backend>,
    selection_directory: PathBuf,
    generation: AtomicU64,
}
impl Workspace {
    pub fn new(backend: Backend, selection_directory: PathBuf) -> Self {
        Self {
            backend: RwLock::new(backend),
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
        action(&backend)
    }
    pub fn open_restored_copy(&self, directory: &Path) -> Result<(), String> {
        let mut current = self
            .backend
            .write()
            .map_err(|_| "Workspace service interrupted. Restart the app.")?;
        // First activation accepts only a still byte-verified recovery result.
        current.validate_backup(directory.to_string_lossy().into_owned())?;
        let database = directory.join("xl-billing-test-profile.sqlite3");
        let replacement = Backend::open(&database)?;
        replacement.bootstrap()?;
        // Failed selection publication leaves the existing backend active.
        profile::activate_restored_profile(&self.selection_directory, directory)?;
        *current = replacement;
        self.generation.fetch_add(1, Ordering::SeqCst);
        // Failure is reported through status, as with ordinary startup; no deletion.
        let _ = current.create_startup_backup();
        Ok(())
    }
}
