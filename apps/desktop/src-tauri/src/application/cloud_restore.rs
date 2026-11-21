//! Inspect OneDrive metadata without recalling database files. Restore only
//! selected, verified snapshots through the existing separate-copy path.
use super::{
    backups::{self, BackupResult, DATABASE_FILE, MANIFEST_FILE},
    cloud_backup::{generation_name, in_sync, CloudRoot, SyncProbe},
    Backend,
};
use chrono::NaiveDateTime;
use serde::Serialize;
use std::{
    fs::{self, File},
    io::{self, Read},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    time::{Duration, Instant},
};

const FILES: [&str; 2] = [MANIFEST_FILE, DATABASE_FILE];
const DOWNLOAD_TIMEOUT: Duration = Duration::from_secs(90);
pub const DOWNLOAD_TIMEOUT_MESSAGE: &str =
    "The OneDrive download took too long. Check your connection and try again.";

#[derive(Clone, Debug)]
pub struct SourceFolder {
    pub folder: PathBuf,
    pub root: CloudRoot,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum CandidateState {
    Ready,
    OnlineOnly,
    StillSyncing,
    Unavailable,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Candidate {
    pub name: String,
    pub directory: PathBuf,
    pub account_label: String,
    pub created_at: String,
    pub database_bytes: Option<u64>,
    pub state: CandidateState,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Listing {
    pub signed_in: bool,
    pub candidates: Vec<Candidate>,
}

fn workspace_name(name: &str) -> bool {
    name.len() == 64 && name.bytes().all(|byte| byte.is_ascii_hexdigit())
}

fn direct_directory(path: &Path) -> bool {
    fs::symlink_metadata(path).is_ok_and(|metadata| metadata.is_dir())
        && path.canonicalize().is_ok_and(|canonical| canonical == path)
}

fn directories(path: &Path, valid_name: fn(&str) -> bool) -> impl Iterator<Item = PathBuf> {
    fs::read_dir(path)
        .into_iter()
        .flatten()
        .filter_map(move |entry| {
            let entry = entry.ok()?;
            let name = entry.file_name();
            let path = entry.path();
            (name.to_str().is_some_and(valid_name) && direct_directory(&path)).then_some(path)
        })
}

fn file_state(probe: &dyn SyncProbe, root: &Path, directory: &Path) -> CandidateState {
    let files = FILES.map(|name| directory.join(name));
    for file in &files {
        match fs::symlink_metadata(file) {
            Ok(metadata) if metadata.is_file() => {}
            Err(error) if error.kind() == io::ErrorKind::NotFound => {
                return CandidateState::StillSyncing;
            }
            _ => return CandidateState::Unavailable,
        }
    }
    let flags = files.each_ref().map(|file| probe.flags(file));
    let placeholder =
        |flag: Option<u32>| flag.is_some_and(|value| value != u32::MAX && value & 1 != 0);
    let known = |flag: Option<u32>| flag.is_some_and(|value| value != u32::MAX);
    let signal = flags.iter().copied().all(known)
        && (flags.iter().copied().any(placeholder) || placeholder(probe.flags(root)));
    if flags
        .iter()
        .copied()
        .any(|flag| placeholder(flag) && !in_sync(flag))
        || (signal && flags.into_iter().any(|flag| !in_sync(flag)))
    {
        return CandidateState::StillSyncing;
    }
    if files.iter().any(|file| probe.online_only(file)) {
        return CandidateState::OnlineOnly;
    }
    CandidateState::Ready
}

pub fn list(probe: &dyn SyncProbe, roots: &[CloudRoot], folders: &[SourceFolder]) -> Listing {
    let mut candidates = Vec::new();
    for source in folders {
        for workspace in directories(&source.folder, workspace_name) {
            for directory in directories(&workspace, generation_name) {
                let mut state = file_state(probe, &source.root.folder, &directory);
                let manifest_file = directory.join(MANIFEST_FILE);
                let manifest =
                    if matches!(state, CandidateState::Ready | CandidateState::OnlineOnly)
                        && !probe.online_only(&manifest_file)
                    {
                        match backups::read_manifest(&directory) {
                            Ok(manifest) => Some(manifest),
                            Err(_) => {
                                state = CandidateState::Unavailable;
                                None
                            }
                        }
                    } else {
                        None
                    };
                let Some(name) = directory.file_name().and_then(|name| name.to_str()) else {
                    continue;
                };
                let Some(time) = name
                    .get(..17)
                    .and_then(|stamp| NaiveDateTime::parse_from_str(stamp, "%Y-%m-%d_%H%M%S").ok())
                else {
                    continue;
                };
                candidates.push(Candidate {
                    name: name.to_owned(),
                    account_label: source.root.label.clone(),
                    created_at: manifest.as_ref().map_or_else(
                        || time.and_utc().to_rfc3339(),
                        |manifest| manifest.created_at.clone(),
                    ),
                    database_bytes: manifest.as_ref().map(|manifest| manifest.database_bytes),
                    directory,
                    state,
                });
            }
        }
    }
    candidates.sort_by(|a, b| {
        b.created_at
            .cmp(&a.created_at)
            .then(a.directory.cmp(&b.directory))
    });
    Listing {
        signed_in: !roots.is_empty(),
        candidates,
    }
}

fn selected_source<'a>(
    folders: &'a [SourceFolder],
    directory: &Path,
) -> Result<&'a SourceFolder, String> {
    let parent = directory
        .parent()
        .ok_or("Select an available OneDrive backup.")?;
    if !directory
        .file_name()
        .and_then(|name| name.to_str())
        .is_some_and(generation_name)
        || !parent
            .file_name()
            .and_then(|name| name.to_str())
            .is_some_and(workspace_name)
        || !direct_directory(directory)
        || !direct_directory(parent)
    {
        return Err("Select an available OneDrive backup.".into());
    }
    folders
        .iter()
        .find(|source| parent.parent() == Some(&source.folder))
        .ok_or_else(|| "The OneDrive backup folder changed. Find the backup again.".into())
}

pub fn prepare_preview(
    probe: &dyn SyncProbe,
    folders: &[SourceFolder],
    directory: &Path,
    check_cancel: impl Fn() -> Result<(), String>,
) -> Result<String, String> {
    check_cancel()?;
    let source = selected_source(folders, directory)?;
    match file_state(probe, &source.root.folder, directory) {
        CandidateState::Ready => {}
        CandidateState::OnlineOnly => {
            for name in FILES {
                let file = directory.join(name);
                if probe.online_only(&file) {
                    recall(&file, &check_cancel)?;
                }
            }
        }
        CandidateState::StillSyncing => {
            return Err("This backup is still syncing. Check again later.".into())
        }
        CandidateState::Unavailable => {
            return Err("This backup cannot be read. Choose another backup.".into())
        }
    }
    check_cancel()?;
    selected_source(folders, directory)?;
    Ok(directory
        .to_str()
        .ok_or("The backup path cannot be displayed.")?
        .to_owned())
}

fn recall(path: &Path, check_cancel: &impl Fn() -> Result<(), String>) -> Result<(), String> {
    let unavailable = "OneDrive could not download this file. Check your connection and try again.";
    check_cancel()?;
    let input = File::open(path);
    check_cancel()?;
    let mut input = input.map_err(|_| unavailable)?;
    let mut buffer = [0u8; 64 * 1024];
    loop {
        let read = input.read(&mut buffer);
        check_cancel()?;
        if read.map_err(|_| unavailable)? == 0 {
            return Ok(());
        }
    }
}

fn ensure_local(path: &Path, roots: &[CloudRoot]) -> Result<PathBuf, String> {
    let path = path
        .canonicalize()
        .map_err(|_| "The local AppData folder is unavailable.")?;
    if roots.iter().any(|root| path.starts_with(&root.folder)) {
        return Err(
            "Choose a PC with a local AppData folder outside OneDrive to restore this backup."
                .into(),
        );
    }
    Ok(path)
}

fn create_local_directory(path: &Path) -> Result<(), String> {
    match fs::create_dir(path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == io::ErrorKind::AlreadyExists && direct_directory(path) => {
            Ok(())
        }
        Err(_) => Err("Cannot create the local restored workspace folder.".into()),
    }
}

pub fn restored_container(app_data: &Path, roots: &[CloudRoot]) -> Result<PathBuf, String> {
    let parent = ensure_local(
        app_data
            .parent()
            .ok_or("The local AppData folder is unavailable.")?,
        roots,
    )?;
    let base = parent.join(
        app_data
            .file_name()
            .ok_or("The local AppData folder is unavailable.")?,
    );
    create_local_directory(&base)?;
    let copies = base.join("restored-workspaces");
    create_local_directory(&copies)?;
    ensure_local(&copies, roots)
}

pub fn create_copy(
    backend: &Backend,
    probe: &dyn SyncProbe,
    folders: &[SourceFolder],
    directory: &Path,
    app_data: &Path,
    expected_sha256: String,
    confirmed: bool,
) -> Result<BackupResult, String> {
    if !confirmed {
        return Err("Confirm that you want a separate restored workspace".into());
    }
    let source = selected_source(folders, directory)?;
    match file_state(probe, &source.root.folder, directory) {
        CandidateState::Ready => {}
        CandidateState::StillSyncing => {
            return Err("This backup is still syncing. Check again later.".into())
        }
        CandidateState::OnlineOnly => {
            return Err(
                "This backup is online-only. Preview it again to download its files.".into(),
            )
        }
        CandidateState::Unavailable => {
            return Err("This backup cannot be read. Choose another backup.".into())
        }
    }
    let copies = restored_container(app_data, &probe.roots())?;
    let directory = directory
        .to_str()
        .ok_or("The backup path cannot be displayed.")?;
    backend.restore_backup_copy_to(
        directory.to_owned(),
        expected_sha256,
        confirmed,
        Some(&copies),
    )
}

#[derive(Default)]
pub struct CloudRestoreRequests {
    active: Mutex<Option<Arc<DownloadRequest>>>,
}

struct DownloadRequest {
    id: uuid::Uuid,
    cancelled: AtomicBool,
    started: Instant,
}

impl CloudRestoreRequests {
    pub fn start(self: &Arc<Self>, id: uuid::Uuid) -> Result<Download, String> {
        let mut active = self
            .active
            .lock()
            .map_err(|_| "Cannot start the OneDrive download.")?;
        if active.is_some() {
            return Err(
                "OneDrive is finishing another download request. Try again shortly.".into(),
            );
        }
        let request = Arc::new(DownloadRequest {
            id,
            cancelled: AtomicBool::new(false),
            started: Instant::now(),
        });
        *active = Some(Arc::clone(&request));
        Ok(Download {
            requests: Arc::clone(self),
            request,
        })
    }

    pub fn cancel(&self, id: uuid::Uuid) {
        if let Ok(active) = self.active.lock() {
            if let Some(request) = active.as_ref().filter(|request| request.id == id) {
                request.cancelled.store(true, Ordering::Relaxed);
            }
        }
    }
}

pub struct Download {
    requests: Arc<CloudRestoreRequests>,
    request: Arc<DownloadRequest>,
}

impl Download {
    pub fn check(&self) -> Result<(), String> {
        if self.request.cancelled.load(Ordering::Relaxed) {
            return Err("OneDrive download cancelled.".into());
        }
        if self.request.started.elapsed() >= DOWNLOAD_TIMEOUT {
            return Err(DOWNLOAD_TIMEOUT_MESSAGE.into());
        }
        Ok(())
    }
}

impl Drop for Download {
    fn drop(&mut self) {
        if let Ok(mut active) = self.requests.active.lock() {
            *active = None;
        }
    }
}
