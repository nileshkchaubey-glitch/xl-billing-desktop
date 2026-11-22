//! Profile-bound OneDrive snapshots. The sync client owns the transfer.
use super::{
    backups::{self, BackupManifest, DATABASE_FILE, MANIFEST_FILE},
    Backend,
};
use chrono::{DateTime, SecondsFormat, Utc};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File, OpenOptions},
    io::{self, Read, Write},
    path::{Path, PathBuf},
};

pub const DEFAULT_FOLDER: &str = "XL Billing Backups";
const STATE_NAME: &str = "cloud-sync-state.json";
const SOURCE_LOCK: &str = "xl-backup.lock";
const STATE_LIMIT: u64 = 128 * 1024;
const PATH_LIMIT: usize = 240;

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CloudRoot {
    pub id: String,
    pub folder: PathBuf,
    pub label: String,
}

pub trait SyncProbe {
    fn roots(&self) -> Vec<CloudRoot>;
    fn registered(&self, root: &Path, path: &Path) -> bool;
    fn flags(&self, path: &Path) -> Option<u32>;
    fn online_only(&self, path: &Path) -> bool;
    fn free_bytes(&self, path: &Path) -> Option<u64>;

    fn folder_writable(&self, path: &Path) -> bool {
        path.metadata()
            .is_ok_and(|meta| !meta.permissions().readonly())
    }
}

#[derive(Clone, Copy, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum CloudSchedule {
    Manual,
    #[default]
    Daily,
    Every7Days,
    Every15Days,
    Monthly,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum CloudBackupState {
    NotSetUp,
    OneDriveMissing,
    BackingUp,
    Uploading,
    Safe,
    SavedUnconfirmed,
    Old,
    Problem,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum SyncSignal {
    Available,
    Unavailable,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum CloudProgress {
    Saving,
    Checking,
    Copying,
    Uploading,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CloudProblem {
    pub code: String,
    pub message: String,
    pub action: String,
}

impl CloudProblem {
    fn new(code: &str, message: &str, action: &str) -> Self {
        Self {
            code: code.into(),
            message: message.into(),
            action: action.into(),
        }
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CloudGeneration {
    pub name: String,
    pub directory: PathBuf,
    pub created_at: String,
    pub published_at: String,
    pub database_bytes: u64,
    pub state: CloudBackupState,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CloudBackupStatus {
    pub state: CloudBackupState,
    pub provider: &'static str,
    pub folder: Option<PathBuf>,
    pub account_label: Option<String>,
    pub last_safe_at: Option<String>,
    pub last_attempt_at: Option<String>,
    pub newest: Option<CloudGeneration>,
    pub problem: Option<CloudProblem>,
    pub schedule: CloudSchedule,
    pub next_due_at: Option<String>,
    pub sync_signal: SyncSignal,
    pub history: Vec<CloudGeneration>,
    pub total_bytes: u64,
    pub attention: bool,
    pub progress: Option<CloudProgress>,
    pub user_confirmed_at: Option<String>,
}

#[derive(Clone, Debug)]
pub struct CloudContext {
    database: PathBuf,
    profile: PathBuf,
    business_key: Option<String>,
}

impl CloudContext {
    pub fn capture(backend: &Backend) -> Result<Self, String> {
        let database = canonical(Path::new(&backend.database_path))?;
        let profile = database
            .parent()
            .ok_or("Workspace location unavailable")?
            .to_owned();
        let connection = backend.connection()?;
        let business = crate::infrastructure::queries::business(&connection)?;
        // Copies of the same business in different workspaces have different histories.
        let business_key = business.map(|business| {
            let input = format!("{}\0{}", database.display(), business.id);
            format!("{:x}", Sha256::digest(input.as_bytes()))
        });
        Ok(Self {
            database,
            profile,
            business_key,
        })
    }

    fn key(&self) -> Result<&str, String> {
        self.business_key
            .as_deref()
            .ok_or_else(|| "Set up your business before making a cloud backup.".into())
    }
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Binding {
    root_id: String,
    folder: PathBuf,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Published {
    name: String,
    manifest: BackupManifest,
    published_at: i64,
    safe_at: Option<i64>,
    #[serde(default)]
    user_confirmed_at: Option<i64>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Sidecar {
    version: u32,
    workspace: String,
    binding: Binding,
    schedule: CloudSchedule,
    last_attempt_at: Option<i64>,
    last_failure_at: Option<i64>,
    problem: Option<CloudProblem>,
    request_id: Option<String>,
    generations: Vec<Published>,
}

impl Sidecar {
    fn new(workspace: &str, binding: Binding) -> Self {
        Self {
            version: 1,
            workspace: workspace.into(),
            binding,
            schedule: CloudSchedule::Daily,
            last_attempt_at: None,
            last_failure_at: None,
            problem: None,
            request_id: None,
            generations: Vec::new(),
        }
    }
}

pub struct CloudService<'a> {
    probe: &'a dyn SyncProbe,
    ctx: &'a CloudContext,
}

impl<'a> CloudService<'a> {
    pub fn new(probe: &'a dyn SyncProbe, ctx: &'a CloudContext) -> Self {
        Self { probe, ctx }
    }

    pub fn restore_sources(&self, roots: &[CloudRoot]) -> Vec<super::cloud_restore::SourceFolder> {
        let configured = self
            .read_state(false)
            .ok()
            .flatten()
            .map(|state| state.binding);
        let defaults = roots.iter().map(|root| Binding {
            root_id: root.id.clone(),
            folder: root.folder.join(DEFAULT_FOLDER),
        });
        let mut sources = Vec::new();
        for binding in configured.into_iter().chain(defaults) {
            if let Ok(root) = self.validate_folder(&binding, roots) {
                if !sources
                    .iter()
                    .any(|source: &super::cloud_restore::SourceFolder| {
                        source.folder == binding.folder
                    })
                {
                    sources.push(super::cloud_restore::SourceFolder {
                        folder: binding.folder,
                        root: root.clone(),
                    });
                }
            }
        }
        sources
    }

    pub fn setup(
        &self,
        root_id: &str,
        folder: Option<PathBuf>,
        acknowledged: bool,
    ) -> Result<CloudBackupStatus, String> {
        let key = self.ctx.key()?;
        if !acknowledged {
            return Err("Confirm the OneDrive backup privacy notice.".into());
        }
        let roots = self.probe.roots();
        self.check_profile(&roots)
            .map_err(|problem| problem.message)?;
        let root = roots.iter().find(|root| root.id == root_id).ok_or(
            "OneDrive account changed or signed out. Sign in again or choose the folder again.",
        )?;
        let _lock = BackupLock::acquire(&self.ctx.profile, "setup")?
            .ok_or("A backup is already running")?;
        let folder = if let Some(path) = folder {
            canonical(&path)?
        } else {
            let path = root.folder.join(DEFAULT_FOLDER);
            create_directory(&path)?;
            canonical(&path)?
        };
        let binding = Binding {
            root_id: root_id.into(),
            folder,
        };
        self.validate_folder(&binding, &roots)
            .map_err(|problem| problem.message)?;
        writable(&binding.folder)?;
        let mut state = Sidecar::new(key, binding.clone());
        if let Some(previous) = self.read_state(true)? {
            if previous.binding == binding {
                state = previous;
            } else {
                state.schedule = previous.schedule;
            }
        }
        self.save(&state)?;
        drop(_lock);
        self.status()
    }

    pub fn status(&self) -> Result<CloudBackupStatus, String> {
        let Some(_) = self.ctx.business_key else {
            return Ok(empty_status());
        };
        let roots = self.probe.roots();
        let mut view = empty_status();
        if let Err(problem) = self.check_profile(&roots) {
            view.state = CloudBackupState::Problem;
            view.problem = Some(problem);
            return Ok(view);
        }
        // The same lock serializes all writers across windows and processes.
        // Readers can show the last atomically saved state while work is active.
        let Some(_lock) = BackupLock::acquire(&self.ctx.profile, "status")? else {
            let mut view = self
                .read_state(false)?
                .as_ref()
                .map(view_from)
                .unwrap_or_else(empty_status);
            if view.folder.is_some() {
                view.state = CloudBackupState::BackingUp;
            }
            return Ok(view);
        };
        let Some(mut state) = self.read_or_recover(&roots)? else {
            return Ok(view);
        };
        view = view_from(&state);
        let root = match self.validate_folder(&state.binding, &roots) {
            Ok(root) => root,
            Err(problem) => {
                view.state = if problem.code == "accountMissing" {
                    CloudBackupState::OneDriveMissing
                } else {
                    CloudBackupState::Problem
                };
                view.problem = Some(problem);
                return Ok(view);
            }
        };
        view.account_label = Some(root.label.clone());
        if !self.probe.folder_writable(&state.binding.folder) {
            view.state = CloudBackupState::Problem;
            view.problem = Some(CloudProblem::new(
                "folderUnwritable",
                "Cannot write to the OneDrive backup folder. Choose the folder again.",
                "chooseFolder",
            ));
            return Ok(view);
        }
        self.reconcile(&mut state)?;
        self.prove_newest(&mut state, &mut view, &root.folder)?;
        // Persist proofs before exposing a green state.
        self.save(&state)?;
        view.last_safe_at = state
            .generations
            .iter()
            .filter_map(|g| g.safe_at)
            .max()
            .and_then(iso);
        if let Some(newest) = state.generations.last() {
            view.user_confirmed_at = newest.user_confirmed_at.and_then(iso);
        }
        view.history = state
            .generations
            .iter()
            .rev()
            .take(8)
            .map(|entry| {
                let status = if entry.safe_at.is_some() {
                    CloudBackupState::Safe
                } else if Some(&entry.name) == state.generations.last().map(|g| &g.name) {
                    view.newest
                        .as_ref()
                        .map_or(view.state, |generation| generation.state)
                } else {
                    CloudBackupState::Uploading
                };
                generation(&state, entry, status)
            })
            .collect();
        let now = Utc::now().timestamp();
        view.next_due_at = next_due(&state, now).and_then(iso);
        let age_anchor = state
            .generations
            .iter()
            .filter_map(|record| record.safe_at)
            .max()
            .or_else(|| {
                (view.sync_signal == SyncSignal::Unavailable)
                    .then(|| state.generations.last().map(|record| record.published_at))
                    .flatten()
            });
        if let Some(anchor) = age_anchor {
            let (old, attention) = freshness(state.schedule, now.saturating_sub(anchor));
            view.attention = attention;
            if old && view.state == CloudBackupState::Safe {
                view.state = CloudBackupState::Old;
            }
        }
        view.total_bytes = folder_bytes(&state.binding.folder);
        if let Some(problem) = &state.problem {
            view.state = CloudBackupState::Problem;
            view.problem = Some(problem.clone());
        }
        Ok(view)
    }

    pub fn confirm_seen(&self, name: &str) -> Result<CloudBackupStatus, String> {
        let roots = self.probe.roots();
        self.check_profile(&roots)
            .map_err(|problem| problem.message)?;
        let Some(lock) = BackupLock::acquire(&self.ctx.profile, "confirm")? else {
            return Err("A backup is already running".into());
        };
        let Some(mut state) = self.read_or_recover(&roots)? else {
            return Err("Set up cloud backup first.".into());
        };
        self.validate_folder(&state.binding, &roots)
            .map_err(|problem| problem.message)?;
        let Some(newest) = state
            .generations
            .last_mut()
            .filter(|entry| entry.name == name)
        else {
            return Err("A newer backup is available. Check that copy instead.".into());
        };
        newest.user_confirmed_at = Some(Utc::now().timestamp());
        self.save(&state)?;
        drop(lock);
        self.status()
    }

    pub fn set_schedule(&self, schedule: CloudSchedule) -> Result<CloudBackupStatus, String> {
        let roots = self.probe.roots();
        self.check_profile(&roots)
            .map_err(|problem| problem.message)?;
        let Some(lock) = BackupLock::acquire(&self.ctx.profile, "schedule")? else {
            return Err("A backup is already running".into());
        };
        let Some(mut state) = self.read_or_recover(&roots)? else {
            return Err("Set up cloud backup first.".into());
        };
        self.validate_folder(&state.binding, &roots)
            .map_err(|problem| problem.message)?;
        state.schedule = schedule;
        self.save(&state)?;
        drop(lock);
        self.status()
    }

    /// Check and claim due work in one lock so simultaneous triggers cannot publish twice.
    pub fn run_due(&self, now: i64) -> Result<(), String> {
        if self.ctx.business_key.is_none() {
            return Ok(());
        }
        let roots = self.probe.roots();
        if self.check_profile(&roots).is_err() {
            return Ok(());
        }
        let request_id = uuid::Uuid::new_v4().to_string();
        let Some(_lock) = BackupLock::acquire(&self.ctx.profile, &request_id)? else {
            return Ok(());
        };
        let Some(mut state) = self.read_or_recover(&roots)? else {
            return Ok(());
        };
        if self.validate_folder(&state.binding, &roots).is_err() {
            return Ok(());
        }
        self.reconcile(&mut state)?;
        if next_due(&state, now).is_some_and(|due| due <= now) {
            self.run_locked(&mut state, &roots, &request_id, now, |_| {})?;
        }
        Ok(())
    }

    pub fn run(&self, request_id: &str) -> Result<CloudBackupStatus, String> {
        self.run_with(request_id, |_| {})
    }

    pub fn run_with(
        &self,
        request_id: &str,
        update: impl Fn(CloudProgress),
    ) -> Result<CloudBackupStatus, String> {
        self.ctx.key()?;
        if request_id.is_empty() || request_id.len() > 128 {
            return Err("Invalid backup request.".into());
        }
        let roots = self.probe.roots();
        self.check_profile(&roots)
            .map_err(|problem| problem.message)?;
        let Some(lock) = BackupLock::acquire(&self.ctx.profile, request_id)? else {
            return Err("A backup is already running".into());
        };
        let Some(mut state) = self.read_or_recover(&roots)? else {
            return Err("Set up cloud backup first.".into());
        };
        if state.request_id.as_deref() == Some(request_id) {
            drop(lock);
            return self.status();
        }
        self.run_locked(
            &mut state,
            &roots,
            request_id,
            Utc::now().timestamp(),
            &update,
        )?;
        if state.problem.is_none() {
            update(CloudProgress::Uploading);
        }
        drop(lock);
        self.status()
    }

    fn run_locked(
        &self,
        state: &mut Sidecar,
        roots: &[CloudRoot],
        request_id: &str,
        now: i64,
        update: impl Fn(CloudProgress),
    ) -> Result<(), String> {
        state.last_attempt_at = Some(now);
        state.request_id = Some(request_id.into());
        self.save(state)?;
        match self.publish(state, roots, update) {
            Ok(published) => {
                state.generations.push(published);
                state.problem = None;
                state.last_failure_at = None;
            }
            Err(problem) => {
                state.last_failure_at = Some(now.max(Utc::now().timestamp()));
                state.problem = Some(problem);
            }
        }
        self.save(state)
    }

    fn check_profile(&self, roots: &[CloudRoot]) -> Result<(), CloudProblem> {
        if roots
            .iter()
            .any(|root| self.ctx.profile.starts_with(&root.folder))
        {
            return Err(CloudProblem::new(
                "profileInOneDrive",
                "Your billing data folder is inside OneDrive. Ask for help before backing up.",
                "none",
            ));
        }
        Ok(())
    }

    fn validate_folder<'r>(
        &self,
        binding: &Binding,
        roots: &'r [CloudRoot],
    ) -> Result<&'r CloudRoot, CloudProblem> {
        let root = roots.iter().find(|root| root.id == binding.root_id)
            .ok_or_else(|| CloudProblem::new(
                "accountMissing", "OneDrive account changed or signed out. Sign in again or choose the folder again.", "checkAgain",
            ))?;
        let folder = canonical(&binding.folder).map_err(|_| {
            CloudProblem::new(
                "folderMissing",
                "The backup folder was moved or deleted. Choose the folder again.",
                "chooseFolder",
            )
        })?;
        if folder != binding.folder
            || !folder.is_dir()
            || !folder.starts_with(&root.folder)
            || !self.probe.registered(&root.folder, &folder)
        {
            return Err(CloudProblem::new(
                "outsideOneDrive",
                "This folder is not in your OneDrive. Choose a folder inside OneDrive.",
                "chooseFolder",
            ));
        }
        Ok(root)
    }

    fn publish(
        &self,
        state: &Sidecar,
        roots: &[CloudRoot],
        update: impl Fn(CloudProgress),
    ) -> Result<Published, CloudProblem> {
        self.check_profile(roots)?;
        self.validate_folder(&state.binding, roots)?;
        writable(&state.binding.folder)
            .map_err(|message| CloudProblem::new("folderUnwritable", &message, "chooseFolder"))?;
        let local_size = self.ctx.database.metadata().map_err(io_problem)?.len();
        let minimum = local_size.saturating_mul(2);
        for folder in [&self.ctx.profile, &state.binding.folder] {
            if self
                .probe
                .free_bytes(folder)
                .is_none_or(|bytes| bytes < minimum)
            {
                return Err(CloudProblem::new("diskSpace", "This PC is out of disk space or free space could not be checked. Free some space and try again.", "retry"));
            }
        }
        let staging_path = self
            .ctx
            .profile
            .join(format!(".cloud-backup-{}", uuid::Uuid::new_v4()));
        let workspace = business_folder(state);
        if !short_path(
            &workspace
                .join("0000-00-00_000000_s11_00000000_9999.partial")
                .join(DATABASE_FILE),
        ) {
            return Err(CloudProblem::new(
                "pathLong",
                "The backup folder path is too long. Choose a shorter folder inside OneDrive.",
                "chooseFolder",
            ));
        }
        update(CloudProgress::Saving);
        let snapshot = backups::snapshot_existing(&self.ctx.database, &staging_path)
            .map_err(backup_problem)?;
        update(CloudProgress::Checking);
        let local = Cleanup(staging_path);
        create_directory(&workspace).map_err(backup_problem)?;
        if canonical(&workspace).map_err(backup_problem)? != workspace {
            return Err(backup_problem("The backup workspace folder moved.".into()));
        }
        let manifest = snapshot.manifest;
        let short_hash = manifest
            .database_sha256
            .get(..8)
            .ok_or_else(|| backup_problem("Invalid backup checksum.".into()))?;
        let stamp = format!(
            "{}_s{}_{}",
            Utc::now().format("%Y-%m-%d_%H%M%S"),
            manifest.schema_version,
            short_hash
        );
        let (name, temporary) = reserve_generation(&workspace, &stamp).map_err(backup_problem)?;
        let mut partial = Cleanup(temporary);
        update(CloudProgress::Copying);
        for name in [DATABASE_FILE, MANIFEST_FILE] {
            copy_new(&local.0.join(name), &partial.0.join(name)).map_err(io_problem)?;
        }
        let expected = (manifest.database_sha256.clone(), manifest.database_bytes);
        let actual = backups::hash_file(&partial.0.join(DATABASE_FILE)).map_err(backup_problem)?;
        if actual != expected
            || backups::read_manifest(&partial.0).map_err(backup_problem)? != manifest
        {
            // Keep the verified local stage for retry/inspection. Only our partial copy is cleaned.
            std::mem::forget(local);
            return Err(CloudProblem::new("corruptCopy", "The copy did not pass verification. The local snapshot was kept. Check OneDrive and try again.", "retry"));
        }
        // Account or canonical destination may have changed while files were copying.
        let current_roots = self.probe.roots();
        self.check_profile(&current_roots)?;
        self.validate_folder(&state.binding, &current_roots)?;
        if canonical(&workspace).map_err(backup_problem)? != workspace
            || workspace.join(&name).exists()
        {
            return Err(backup_problem(
                "Backup destination changed before publishing.".into(),
            ));
        }
        fs::rename(&partial.0, workspace.join(&name)).map_err(io_problem)?;
        partial.0.clear();
        Ok(Published {
            name,
            manifest,
            published_at: Utc::now().timestamp(),
            safe_at: None,
            user_confirmed_at: None,
        })
    }

    fn reconcile(&self, state: &mut Sidecar) -> Result<(), String> {
        let workspace = business_folder(state);
        if !workspace.exists() {
            return Ok(());
        }
        if canonical(&workspace)? != workspace {
            return Err("The backup workspace folder moved.".into());
        }
        let newest = state.generations.last().map(|entry| entry.name.clone());
        for entry in
            fs::read_dir(&workspace).map_err(|_| "Cannot inspect the OneDrive backups folder")?
        {
            let Ok(entry) = entry else { continue };
            let name = entry.file_name().to_string_lossy().into_owned();
            if !generation_name(&name)
                || !entry.file_type().is_ok_and(|kind| kind.is_dir())
                || state.generations.iter().any(|saved| saved.name == name)
            {
                continue;
            }
            if newest.as_ref().is_some_and(|known| name < *known) {
                continue;
            }
            let path = entry.path();
            if let Ok(manifest) = self.inspect_local(&path) {
                let published_at = DateTime::parse_from_rfc3339(&manifest.created_at)
                    .map_err(|_| "Invalid creation time")?
                    .timestamp();
                state.generations.push(Published {
                    name,
                    manifest,
                    published_at,
                    safe_at: None,
                    user_confirmed_at: None,
                });
            }
        }
        state
            .generations
            .sort_by(|a, b| (a.published_at, &a.name).cmp(&(b.published_at, &b.name)));
        if state.generations.len() > 24 {
            state.generations.drain(..state.generations.len() - 24);
        }
        Ok(())
    }

    fn inspect_local(&self, path: &Path) -> Result<BackupManifest, String> {
        if !fs::symlink_metadata(path).is_ok_and(|meta| meta.file_type().is_dir())
            || canonical(path)? != path
            || [DATABASE_FILE, MANIFEST_FILE]
                .into_iter()
                .any(|name| self.probe.online_only(&path.join(name)))
        {
            return Err("The backup files are not available locally for verification.".into());
        }
        let manifest = backups::read_manifest(path)?;
        if backups::hash_file(&path.join(DATABASE_FILE))?
            != (manifest.database_sha256.clone(), manifest.database_bytes)
        {
            return Err("The backup copy has changed or is incomplete. Make a new backup.".into());
        }
        Ok(manifest)
    }

    fn prove_newest(
        &self,
        state: &mut Sidecar,
        view: &mut CloudBackupStatus,
        root: &Path,
    ) -> Result<(), String> {
        let Some(entry) = state.generations.last() else {
            return Ok(());
        };
        let dir = business_folder(state).join(&entry.name);
        let root_state = self.probe.flags(root);
        let flags = [
            self.probe.flags(&dir.join(DATABASE_FILE)),
            self.probe.flags(&dir.join(MANIFEST_FILE)),
        ];
        let signal = flags.iter().all(|flag| valid_flag(*flag))
            && (root_state.is_some_and(|flag| flag != u32::MAX && flag & 1 != 0)
                || flags
                    .iter()
                    .any(|flag| flag.is_some_and(|flag| flag & 1 != 0)));
        view.sync_signal = if signal {
            SyncSignal::Available
        } else {
            SyncSignal::Unavailable
        };
        let online_only = [DATABASE_FILE, MANIFEST_FILE]
            .into_iter()
            .any(|name| self.probe.online_only(&dir.join(name)));
        let observed = if online_only
            && [DATABASE_FILE, MANIFEST_FILE]
                .into_iter()
                .all(|name| dir.join(name).is_file())
        {
            CloudBackupState::SavedUnconfirmed
        } else {
            match self.inspect_local(&dir) {
                Ok(manifest) if manifest == entry.manifest => {
                    if signal
                        && [DATABASE_FILE, MANIFEST_FILE]
                            .into_iter()
                            .all(|name| in_sync(self.probe.flags(&dir.join(name))))
                    {
                        CloudBackupState::Safe
                    } else if signal {
                        CloudBackupState::Uploading
                    } else {
                        CloudBackupState::SavedUnconfirmed
                    }
                }
                _ => {
                    view.problem = Some(CloudProblem::new(
                        "generationChanged",
                        "The backup copy has changed or is incomplete. Make a new backup.",
                        "retry",
                    ));
                    CloudBackupState::Problem
                }
            }
        };
        view.newest = Some(generation(state, entry, observed));
        view.state = observed;
        let entry = state
            .generations
            .last_mut()
            .ok_or("Missing newest backup")?;
        if observed == CloudBackupState::Safe {
            entry.safe_at.get_or_insert_with(|| Utc::now().timestamp());
        } else {
            entry.safe_at = None;
        }
        Ok(())
    }

    fn read_or_recover(&self, roots: &[CloudRoot]) -> Result<Option<Sidecar>, String> {
        if let Some(state) = self.read_state(true)? {
            return Ok(Some(state));
        }
        let key = self.ctx.key()?;
        let mut candidates = roots.iter().filter_map(|root| {
            let folder = root.folder.join(DEFAULT_FOLDER);
            let binding = Binding {
                root_id: root.id.clone(),
                folder,
            };
            self.validate_folder(&binding, roots).ok()?;
            let mut state = Sidecar::new(key, binding);
            self.reconcile(&mut state).ok()?;
            (!state.generations.is_empty()).then_some(state)
        });
        let result = candidates.next();
        // Recovery must never guess which account to bind when more than one has data.
        Ok(if candidates.next().is_none() {
            result
        } else {
            None
        })
    }

    fn read_state(&self, archive_bad: bool) -> Result<Option<Sidecar>, String> {
        let path = self.ctx.profile.join(STATE_NAME);
        let meta = match fs::symlink_metadata(&path) {
            Ok(meta) => meta,
            Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
            Err(_) => return Err("Cloud backup settings could not be read.".into()),
        };
        let decoded = if meta.is_file() && meta.len() <= STATE_LIMIT {
            let file = File::open(&path).map_err(|_| "Cloud backup settings could not be read.")?;
            serde_json::from_reader::<_, Sidecar>(file.take(STATE_LIMIT)).ok()
        } else {
            None
        };
        if let Some(state) = decoded.filter(|state| {
            state.version == 1
                && Some(&state.workspace) == self.ctx.business_key.as_ref()
                && state
                    .generations
                    .iter()
                    .all(|entry| generation_name(&entry.name))
        }) {
            return Ok(Some(state));
        }
        if archive_bad {
            fs::rename(
                &path,
                self.ctx
                    .profile
                    .join(format!("{STATE_NAME}.{}.bad", uuid::Uuid::new_v4())),
            )
            .map_err(|_| "Unreadable cloud backup settings could not be preserved.")?;
        }
        Ok(None)
    }

    fn save(&self, state: &Sidecar) -> Result<(), String> {
        let bytes =
            serde_json::to_vec(state).map_err(|_| "Cannot encode the cloud backup state.")?;
        let target = self.ctx.profile.join(STATE_NAME);
        if fs::symlink_metadata(&target).is_ok_and(|meta| !meta.is_file()) {
            return Err("Cloud backup settings must be a regular file.".into());
        }
        let stage = self
            .ctx
            .profile
            .join(format!(".{STATE_NAME}.{}.tmp", uuid::Uuid::new_v4()));
        let save_result = (|| {
            let mut file = OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&stage)?;
            file.write_all(&bytes)?;
            file.sync_all()?;
            drop(file);
            fs::rename(&stage, &target)
        })();
        if save_result.is_err() {
            let _ = fs::remove_file(stage);
        }
        save_result.map_err(|_| "Cloud backup state could not be saved.".into())
    }
}

const DAY: i64 = 24 * 60 * 60;
const RETRY_INTERVAL: i64 = 60 * 60;

fn timing(schedule: CloudSchedule) -> (Option<i64>, i64, i64) {
    match schedule {
        CloudSchedule::Daily => (Some(1), 2, 4),
        CloudSchedule::Every7Days => (Some(7), 9, 14),
        CloudSchedule::Every15Days => (Some(15), 18, 30),
        CloudSchedule::Monthly => (Some(30), 35, 60),
        CloudSchedule::Manual => (None, 7, 15),
    }
}

fn next_due(state: &Sidecar, now: i64) -> Option<i64> {
    let days = timing(state.schedule).0?;
    let published = state.generations.last().map(|record| record.published_at);
    let due = published.map_or(now, |time| time.saturating_add(days * DAY));
    Some(
        state
            .last_failure_at
            .map_or(due, |time| due.max(time.saturating_add(RETRY_INTERVAL))),
    )
}

fn freshness(schedule: CloudSchedule, age: i64) -> (bool, bool) {
    let (_, amber, red) = timing(schedule);
    (age >= amber * DAY, age >= red * DAY)
}

fn iso(timestamp: i64) -> Option<String> {
    DateTime::from_timestamp(timestamp, 0)
        .map(|time| time.to_rfc3339_opts(SecondsFormat::Secs, true))
}

fn empty_status() -> CloudBackupStatus {
    CloudBackupStatus {
        state: CloudBackupState::NotSetUp,
        provider: "onedrive",
        folder: None,
        account_label: None,
        last_safe_at: None,
        last_attempt_at: None,
        newest: None,
        problem: None,
        schedule: CloudSchedule::Daily,
        next_due_at: None,
        sync_signal: SyncSignal::Unavailable,
        history: Vec::new(),
        total_bytes: 0,
        attention: false,
        progress: None,
        user_confirmed_at: None,
    }
}

fn view_from(state: &Sidecar) -> CloudBackupStatus {
    CloudBackupStatus {
        folder: Some(state.binding.folder.clone()),
        schedule: state.schedule,
        last_attempt_at: state.last_attempt_at.and_then(iso),
        ..empty_status()
    }
}

fn generation(state: &Sidecar, entry: &Published, status: CloudBackupState) -> CloudGeneration {
    CloudGeneration {
        name: entry.name.clone(),
        directory: business_folder(state).join(&entry.name),
        created_at: entry.manifest.created_at.clone(),
        published_at: iso(entry.published_at).unwrap_or_else(|| entry.manifest.created_at.clone()),
        database_bytes: entry.manifest.database_bytes,
        state: status,
    }
}

fn business_folder(state: &Sidecar) -> PathBuf {
    state.binding.folder.join(&state.workspace)
}

fn valid_flag(flag: Option<u32>) -> bool {
    flag.is_some_and(|value| value != u32::MAX)
}

pub(crate) fn in_sync(flag: Option<u32>) -> bool {
    flag.is_some_and(|value| value != u32::MAX && value & 9 == 9)
}

pub(crate) fn generation_name(name: &str) -> bool {
    let mut fields = name.split('_');
    let (Some(date), Some(time), Some(schema), Some(hash)) =
        (fields.next(), fields.next(), fields.next(), fields.next())
    else {
        return false;
    };
    date.len() == 10
        && time.len() == 6
        && chrono::NaiveDateTime::parse_from_str(&format!("{date}_{time}"), "%Y-%m-%d_%H%M%S")
            .is_ok()
        && schema
            .strip_prefix('s')
            .and_then(|value| value.parse::<u32>().ok())
            .is_some_and(|value| value > 0)
        && hash.len() == 8
        && hash.bytes().all(|c| c.is_ascii_hexdigit())
        && fields
            .next()
            .is_none_or(|counter| counter.parse::<u16>().is_ok())
        && fields.next().is_none()
}

fn writable(folder: &Path) -> Result<(), String> {
    let probe = folder.join(format!(".xl-write-{}.partial", uuid::Uuid::new_v4()));
    let file = OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(&probe)
        .map_err(|_| {
            format!(
                "Cannot write to {}. Choose the folder again.",
                folder.display()
            )
        })?;
    drop(file);
    fs::remove_file(probe).map_err(|_| "Cannot complete the backup-folder write check.".into())
}

fn canonical(path: &Path) -> Result<PathBuf, String> {
    if !path.is_absolute() {
        return Err("Choose an absolute local folder.".into());
    }
    path.canonicalize()
        .map_err(|_| "Cannot resolve the backup location.".into())
}

fn create_directory(path: &Path) -> Result<(), String> {
    match fs::create_dir(path) {
        Ok(()) => Ok(()),
        Err(error)
            if error.kind() == io::ErrorKind::AlreadyExists
                && fs::symlink_metadata(path).is_ok_and(|meta| meta.file_type().is_dir()) =>
        {
            Ok(())
        }
        Err(_) => Err("Cannot create the OneDrive backup folder.".into()),
    }
}

fn copy_new(src: &Path, dest: &Path) -> io::Result<()> {
    let mut read = File::open(src)?;
    let mut write = OpenOptions::new().write(true).create_new(true).open(dest)?;
    io::copy(&mut read, &mut write)?;
    write.sync_all()
}

fn reserve_generation(parent: &Path, stem: &str) -> Result<(String, PathBuf), String> {
    for counter in 0..1000 {
        let name = if counter == 0 {
            stem.to_owned()
        } else {
            format!("{stem}_{counter:04}")
        };
        let partial = parent.join(format!("{name}.partial"));
        if parent.join(&name).exists() {
            continue;
        }
        match fs::create_dir(&partial) {
            Ok(()) => return Ok((name, partial)),
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => {}
            Err(_) => return Err("Cannot create a staging folder in OneDrive.".into()),
        }
    }
    Err("Too many backups have the same name.".into())
}

fn short_path(path: &Path) -> bool {
    path.to_string_lossy().encode_utf16().count() <= PATH_LIMIT
}

fn folder_bytes(folder: &Path) -> u64 {
    // The backup layout is two directories deep. Never follow arbitrary links.
    fn sum(path: &Path, depth: u8) -> u64 {
        if depth == 0 {
            return 0;
        }
        fs::read_dir(path)
            .into_iter()
            .flatten()
            .flatten()
            .filter_map(|entry| {
                let kind = entry.file_type().ok()?;
                if kind.is_dir() && !entry.file_name().to_string_lossy().ends_with(".partial") {
                    (entry.path().canonicalize().ok().as_ref() == Some(&entry.path()))
                        .then(|| sum(&entry.path(), depth - 1))
                } else if kind.is_file() {
                    entry.metadata().ok().map(|meta| meta.len())
                } else {
                    None
                }
            })
            .fold(0u64, u64::saturating_add)
    }
    sum(folder, 3)
}

fn io_problem(error: io::Error) -> CloudProblem {
    if error.kind() == io::ErrorKind::StorageFull || error.raw_os_error() == Some(112) {
        CloudProblem::new(
            "diskSpace",
            "This PC is out of disk space. Free some space and try again.",
            "retry",
        )
    } else {
        backup_problem(format!("Cannot write the verified OneDrive copy. {error}"))
    }
}

fn backup_problem(message: String) -> CloudProblem {
    CloudProblem::new("backupWrite", &message, "retry")
}

struct Cleanup(PathBuf);

impl Drop for Cleanup {
    fn drop(&mut self) {
        if !self.0.as_os_str().is_empty() && self.0.canonicalize().ok().as_ref() == Some(&self.0) {
            for name in [DATABASE_FILE, MANIFEST_FILE] {
                let _ = fs::remove_file(self.0.join(name));
            }
            let _ = fs::remove_dir(&self.0);
        }
    }
}

pub(crate) struct BackupLock {
    _file: File,
    #[cfg(not(windows))]
    path: PathBuf,
}

impl BackupLock {
    pub(crate) fn acquire(folder: &Path, request_id: &str) -> Result<Option<Self>, String> {
        let path = folder.join(SOURCE_LOCK);
        if fs::symlink_metadata(&path).is_ok_and(|meta| !meta.is_file()) {
            return Err("Backup lock path is not a regular file.".into());
        }
        let mut options = OpenOptions::new();
        options.write(true);
        #[cfg(windows)]
        {
            use std::os::windows::fs::OpenOptionsExt;
            // Exclusive sharing is a kernel-owned lock. A crashed process automatically releases it.
            options.create(true).truncate(false).share_mode(0);
        }
        #[cfg(not(windows))]
        options.create_new(true);
        let mut file = match options.open(&path) {
            Ok(file) => file,
            Err(error)
                if error.kind() == io::ErrorKind::AlreadyExists
                    || error.raw_os_error() == Some(32) =>
            {
                return Ok(None)
            }
            Err(_) => return Err("Cannot acquire the backup lock.".into()),
        };
        file.set_len(0)
            .and_then(|()| write!(file, "{} {request_id}", std::process::id()))
            .map_err(|_| "Cannot record the backup request.".to_string())?;
        Ok(Some(Self {
            _file: file,
            #[cfg(not(windows))]
            path,
        }))
    }
}

#[cfg(not(windows))]
impl Drop for BackupLock {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.path);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_invalid_and_bare_sync_bit() {
        assert!(in_sync(Some(0x9)));
        assert!(in_sync(Some(0x39)));
        for flag in [None, Some(0), Some(1), Some(8), Some(u32::MAX)] {
            assert!(!in_sync(flag));
        }
    }

    #[test]
    fn schedule_uses_elapsed_time_and_publication_with_a_persisted_retry_floor() {
        let now = 2_000_000_000;
        let mut state = Sidecar::new(
            "fixture",
            Binding {
                root_id: "fixture".into(),
                folder: PathBuf::new(),
            },
        );
        state.generations.push(Published {
            name: "2026-11-21_100000_s11_aabbccdd".into(),
            manifest: BackupManifest {
                format_version: 1,
                schema_version: 11,
                created_at: iso(now).unwrap(),
                database_sha256: "a".repeat(64),
                database_bytes: 1,
            },
            published_at: now,
            safe_at: None,
            user_confirmed_at: None,
        });
        for (schedule, delay, amber, red) in [
            (CloudSchedule::Daily, Some(1), 2, 4),
            (CloudSchedule::Every7Days, Some(7), 9, 14),
            (CloudSchedule::Every15Days, Some(15), 18, 30),
            (CloudSchedule::Monthly, Some(30), 35, 60),
            (CloudSchedule::Manual, None, 7, 15),
        ] {
            state.schedule = schedule;
            assert_eq!(next_due(&state, now), delay.map(|days| now + days * DAY));
            assert_eq!(freshness(schedule, amber * DAY - 1), (false, false));
            assert_eq!(freshness(schedule, amber * DAY), (true, false));
            assert_eq!(freshness(schedule, red * DAY), (true, true));
        }
        state.schedule = CloudSchedule::Daily;
        let failed_at = now + DAY;
        state.last_failure_at = Some(failed_at);
        let restored: Sidecar =
            serde_json::from_slice(&serde_json::to_vec(&state).unwrap()).unwrap();
        assert_eq!(
            next_due(&restored, failed_at + 1),
            Some(failed_at + RETRY_INTERVAL)
        );
    }

    #[test]
    fn counter_avoids_colliding_with_final_or_orphaned_partial_folders() {
        let root = tempfile::tempdir().unwrap();
        let stem = "2026-11-21_100000_s11_aabbccdd";
        fs::create_dir(root.path().join(stem)).unwrap();
        fs::create_dir(root.path().join(format!("{stem}_0001.partial"))).unwrap();
        let (name, partial) = reserve_generation(root.path(), stem).unwrap();
        assert_eq!(name, format!("{stem}_0002"));
        assert!(generation_name(&name));
        assert!(!generation_name(&format!("{name}.partial")));
        assert!(partial.is_dir());
    }
}
