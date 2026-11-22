use std::{cell::Cell, ffi::OsString, fs, path::Path, sync::Arc};
use xl_billing_core::{
    application::cloud_backup::{
        CloudBackupState, CloudContext, CloudProgress, CloudRoot, CloudService, SyncProbe,
        DEFAULT_FOLDER,
    },
    application::cloud_restore::{self, CandidateState, CloudRestoreRequests},
    profile,
    workspace::Workspace,
    Backend, BusinessInput,
};

#[derive(Clone, Copy)]
enum Flags {
    Pending,
    ManifestOnly,
    Synced,
    Unavailable,
    Invalid,
}

struct FakeProbe {
    root: CloudRoot,
    flags: Cell<Flags>,
    signed_in: Cell<bool>,
    writable: Cell<bool>,
    free: Cell<u64>,
    online: Cell<bool>,
}

impl SyncProbe for FakeProbe {
    fn roots(&self) -> Vec<CloudRoot> {
        if self.signed_in.get() {
            vec![self.root.clone()]
        } else {
            vec![]
        }
    }

    fn registered(&self, root: &Path, path: &Path) -> bool {
        root == self.root.folder && path.starts_with(root)
    }

    fn flags(&self, path: &Path) -> Option<u32> {
        match self.flags.get() {
            Flags::Unavailable => None,
            _ if path == self.root.folder => Some(3),
            Flags::Pending => Some(0),
            Flags::ManifestOnly if path.ends_with("manifest.json") => Some(9),
            Flags::ManifestOnly => Some(0),
            Flags::Synced => Some(9),
            Flags::Invalid => Some(u32::MAX),
        }
    }

    fn online_only(&self, path: &Path) -> bool {
        self.online.get() && path.ends_with(DB)
    }
    fn free_bytes(&self, _path: &Path) -> Option<u64> {
        Some(self.free.get())
    }
    fn folder_writable(&self, _path: &Path) -> bool {
        self.writable.get()
    }
}

const DB: &str = "xl-billing-test-profile.sqlite3";
const STATE: &str = "cloud-sync-state.json";

fn fixture(parent: &Path) -> (FakeProbe, Backend, CloudContext) {
    let cloud = parent.join("OneDrive synthetic");
    fs::create_dir(&cloud).unwrap();
    let backend = open_profile(&parent.join("profile"));
    let ctx = CloudContext::capture(&backend).unwrap();
    let probe = FakeProbe {
        root: CloudRoot {
            id: "synthetic".into(),
            folder: cloud.canonicalize().unwrap(),
            label: "Personal · fixture".into(),
        },
        flags: Cell::new(Flags::Pending),
        signed_in: Cell::new(true),
        writable: Cell::new(true),
        free: Cell::new(u64::MAX),
        online: Cell::new(false),
    };
    (probe, backend, ctx)
}

fn open_profile(folder: &Path) -> Backend {
    let backend = Backend::open(folder.join(DB)).unwrap();
    backend
        .save_business(BusinessInput {
            name: "Synthetic आशा ગુજરાતી".into(),
            address: "".into(),
            phone: "".into(),
        })
        .unwrap();
    backend
}

#[test]
fn publication_and_safe_require_both_flags_and_matching_disk_bytes() {
    let temp = tempfile::tempdir().unwrap();
    let (probe, _backend, ctx) = fixture(temp.path());
    let service = CloudService::new(&probe, &ctx);
    assert_eq!(service.status().unwrap().state, CloudBackupState::NotSetUp);
    assert!(service.setup("synthetic", None, false).is_err());
    service.setup("synthetic", None, true).unwrap();
    let stage = Cell::new(false);
    let view = service
        .run_with("run-one", |step| {
            if step == CloudProgress::Saving {
                stage.set(true);
                assert_eq!(service.status().unwrap().state, CloudBackupState::BackingUp);
                assert!(service
                    .run("duplicate")
                    .unwrap_err()
                    .contains("already running"));
            }
        })
        .unwrap();
    assert!(stage.get());
    assert_eq!(view.state, CloudBackupState::Uploading);
    let generation = view.newest.unwrap();
    assert!(!generation.name.ends_with(".partial"));
    assert!(generation.directory.join(DB).is_file());
    assert!(generation.directory.join("manifest.json").is_file());
    for (flags, expected) in [
        (Flags::ManifestOnly, CloudBackupState::Uploading),
        (Flags::Invalid, CloudBackupState::SavedUnconfirmed),
        (Flags::Unavailable, CloudBackupState::SavedUnconfirmed),
        (Flags::Synced, CloudBackupState::Safe),
    ] {
        probe.flags.set(flags);
        let view = service.status().unwrap();
        assert_eq!(view.state, expected);
        assert_eq!(
            view.last_safe_at.is_some(),
            expected == CloudBackupState::Safe
        );
    }
    assert_eq!(service.run("run-one").unwrap().history.len(), 1);
    let before = fs::read(generation.directory.join("manifest.json")).unwrap();
    let unrelated = generation.directory.with_file_name("orphan.partial");
    fs::create_dir(&unrelated).unwrap();
    fs::write(generation.directory.join(DB), "corrupted synthetic bytes").unwrap();
    let result = service.status().unwrap();
    assert_eq!(result.state, CloudBackupState::Problem);
    assert!(result.last_safe_at.is_none());
    assert!(unrelated.exists());
    assert_eq!(
        before,
        fs::read(generation.directory.join("manifest.json")).unwrap()
    );
}

#[test]
fn interrupted_state_can_be_rebuilt_and_invalid_destinations_remain_ineligible() {
    let temp = tempfile::tempdir().unwrap();
    let (probe, _backend, ctx) = fixture(temp.path());
    let service = CloudService::new(&probe, &ctx);
    assert!(service
        .setup("synthetic", Some(temp.path().to_owned()), true)
        .is_err());
    service.setup("synthetic", None, true).unwrap();
    probe.free.set(0);
    let failed = service.run("disk-full").unwrap();
    assert_eq!(failed.problem.unwrap().code, "diskSpace");
    assert!(failed.newest.is_none());
    probe.free.set(u64::MAX);
    service.run("publish-now").unwrap();
    fs::write(temp.path().join("profile").join(STATE), "malformed").unwrap();
    probe.flags.set(Flags::Unavailable);
    let after_crash = service.status().unwrap();
    assert_eq!(after_crash.state, CloudBackupState::SavedUnconfirmed);
    assert!(after_crash.newest.is_some());
    assert!(fs::read_dir(temp.path().join("profile"))
        .unwrap()
        .flatten()
        .any(|entry| entry.file_name().to_string_lossy().ends_with(".bad")));
    probe.writable.set(false);
    assert_eq!(
        service.status().unwrap().problem.unwrap().code,
        "folderUnwritable"
    );
    probe.writable.set(true);
    probe.signed_in.set(false);
    probe.flags.set(Flags::Synced);
    assert_eq!(
        service.status().unwrap().state,
        CloudBackupState::OneDriveMissing
    );
    probe.signed_in.set(true);
    fs::rename(
        probe.root.folder.join(DEFAULT_FOLDER),
        probe.root.folder.join("moved"),
    )
    .unwrap();
    assert_eq!(
        service.status().unwrap().problem.unwrap().code,
        "folderMissing"
    );
}

#[test]
fn source_binding_does_not_follow_the_other_workspace_or_write_in_onedrive() {
    let temp = tempfile::tempdir().unwrap();
    let (probe, _backend, ctx) = fixture(temp.path());
    let service = CloudService::new(&probe, &ctx);
    service.setup("synthetic", None, true).unwrap();
    let different = open_profile(&temp.path().join("different"));
    let second = CloudContext::capture(&different).unwrap();
    let second_service = CloudService::new(&probe, &second);
    service
        .run_with("bound", |_| {
            assert_eq!(
                second_service.status().unwrap().state,
                CloudBackupState::NotSetUp
            )
        })
        .unwrap();
    assert!(second_service.status().unwrap().newest.is_none());
    let forbidden_folder = probe.root.folder.join("live");
    let live = open_profile(&forbidden_folder);
    let third = CloudContext::capture(&live).unwrap();
    let forbidden = CloudService::new(&probe, &third);
    assert_eq!(
        forbidden.status().unwrap().problem.unwrap().code,
        "profileInOneDrive"
    );
    assert!(forbidden.setup("synthetic", None, true).is_err());
    assert!(!forbidden_folder.join(STATE).exists());
    assert!(!forbidden_folder.join("xl-backup.lock").exists());
}

#[test]
fn due_checks_publish_once_failures_are_throttled_and_manual_never_runs() {
    use xl_billing_core::application::cloud_backup::CloudSchedule;

    let temp = tempfile::tempdir().unwrap();
    let (probe, _backend, ctx) = fixture(temp.path());
    let service = CloudService::new(&probe, &ctx);
    service.setup("synthetic", None, true).unwrap();
    let now = chrono::Utc::now().timestamp();
    service.run_due(now).unwrap();
    service.run_due(now).unwrap();
    let ready = service.status().unwrap();
    assert_eq!(ready.history.len(), 1);
    let due = chrono::DateTime::parse_from_rfc3339(&ready.next_due_at.unwrap())
        .unwrap()
        .timestamp();
    assert!(due > now);

    probe.free.set(0);
    service.run_due(due).unwrap();
    let failed = service.status().unwrap();
    assert_eq!(failed.problem.unwrap().code, "diskSpace");
    let retry = chrono::DateTime::parse_from_rfc3339(&failed.next_due_at.unwrap())
        .unwrap()
        .timestamp();
    assert!(retry >= due + 60 * 60);

    probe.free.set(u64::MAX);
    service.run_due(retry - 1).unwrap();
    assert_eq!(service.status().unwrap().history.len(), 1);
    assert!(service.status().unwrap().problem.is_some());
    service.run_due(retry).unwrap();
    assert_eq!(service.status().unwrap().history.len(), 2);
    let manual = service.set_schedule(CloudSchedule::Manual).unwrap();
    assert!(manual.next_due_at.is_none());
    service.run_due(retry + 60 * 24 * 60 * 60).unwrap();
    assert_eq!(service.status().unwrap().history.len(), 2);
}

#[test]
fn manual_confirmation_persists_without_upgrading_the_sync_state() {
    let temp = tempfile::tempdir().unwrap();
    let (probe, _backend, ctx) = fixture(temp.path());
    let service = CloudService::new(&probe, &ctx);
    service.setup("synthetic", None, true).unwrap();
    probe.flags.set(Flags::Unavailable);
    let stages = std::cell::RefCell::new(Vec::new());
    let result = service
        .run_with("confirm", |stage| stages.borrow_mut().push(stage))
        .unwrap();
    assert_eq!(
        stages.into_inner(),
        [
            CloudProgress::Saving,
            CloudProgress::Checking,
            CloudProgress::Copying,
            CloudProgress::Uploading,
        ]
    );
    assert_eq!(result.state, CloudBackupState::SavedUnconfirmed);
    assert!(service.confirm_seen("old-generation").is_err());
    let confirmed = service.confirm_seen(&result.newest.unwrap().name).unwrap();
    assert!(confirmed.last_safe_at.is_none());
    assert!(confirmed.user_confirmed_at.is_some());
    let reopened = CloudService::new(&probe, &ctx).status().unwrap();
    assert_eq!(reopened.state, CloudBackupState::SavedUnconfirmed);
    assert_eq!(reopened.user_confirmed_at, confirmed.user_confirmed_at);
}

#[test]
fn cloud_restore_lists_partial_and_online_only_without_validating_database_bytes() {
    let temp = tempfile::tempdir().unwrap();
    let (probe, backend, ctx) = fixture(temp.path());
    let service = CloudService::new(&probe, &ctx);
    let custom = probe.root.folder.join("Custom backups");
    fs::create_dir(&custom).unwrap();
    service
        .setup("synthetic", Some(custom.clone()), true)
        .unwrap();
    let backup = service.run("catalog").unwrap().newest.unwrap();
    let roots = probe.roots();
    let sources = service.restore_sources(&roots);
    assert_eq!(sources.len(), 1);
    assert_eq!(sources[0].folder, custom);

    let partial = backup
        .directory
        .with_file_name(format!("{}.partial", backup.name));
    fs::create_dir(&partial).unwrap();
    let manifest = backup.directory.join("manifest.json");
    let manifest_bytes = fs::read(&manifest).unwrap();
    fs::remove_file(&manifest).unwrap();
    assert_eq!(
        cloud_restore::list(&probe, &roots, &sources).candidates[0].state,
        CandidateState::StillSyncing
    );
    assert!(
        cloud_restore::prepare_preview(&probe, &sources, &backup.directory, || Ok(())).is_err()
    );
    fs::write(&manifest, manifest_bytes).unwrap();

    probe.flags.set(Flags::ManifestOnly);
    assert_eq!(
        cloud_restore::list(&probe, &roots, &sources).candidates[0].state,
        CandidateState::StillSyncing
    );
    probe.flags.set(Flags::Synced);
    probe.online.set(true);
    let catalog = cloud_restore::list(&probe, &roots, &sources);
    assert_eq!(catalog.candidates.len(), 1);
    assert_eq!(catalog.candidates[0].state, CandidateState::OnlineOnly);

    let requests = Arc::new(CloudRestoreRequests::default());
    let id = uuid::Uuid::new_v4();
    let download = requests.start(id).unwrap();
    let checks = Cell::new(0);
    let recalled = cloud_restore::prepare_preview(&probe, &sources, &backup.directory, || {
        checks.set(checks.get() + 1);
        if checks.get() == 4 {
            requests.cancel(id);
        }
        download.check()
    });
    assert!(recalled.unwrap_err().contains("cancelled"));
    drop(download);

    let path =
        cloud_restore::prepare_preview(&probe, &sources, &backup.directory, || Ok(())).unwrap();
    assert_eq!(
        backend
            .preview_backup(path.clone())
            .unwrap()
            .business
            .unwrap()
            .name,
        "Synthetic आशा ગુજરાતી"
    );
    fs::write(backup.directory.join(DB), b"bad bytes").unwrap();
    assert_eq!(
        cloud_restore::list(&probe, &roots, &sources).candidates[0].state,
        CandidateState::OnlineOnly
    );
    assert!(backend.preview_backup(path).is_err());
}

#[test]
fn cloud_restore_copies_outside_cloud_and_activates_only_after_safety_snapshot() {
    let temp = tempfile::tempdir().unwrap();
    let (probe, _source, ctx) = fixture(temp.path());
    probe.flags.set(Flags::Synced);
    let service = CloudService::new(&probe, &ctx);
    service.setup("synthetic", None, true).unwrap();
    let backup = service.run("restore").unwrap().newest.unwrap();
    let original_db = fs::read(backup.directory.join(DB)).unwrap();
    let original_manifest = fs::read(backup.directory.join("manifest.json")).unwrap();

    let active_dir = probe.root.folder.join("existing workspace");
    let active = open_profile(&active_dir);
    active
        .save_business(BusinessInput {
            name: "Synthetic currently selected".into(),
            address: "".into(),
            phone: "".into(),
        })
        .unwrap();
    let active_path = active.health().unwrap().database_path;
    let active_bytes = fs::read(&active_path).unwrap();
    let roots = probe.roots();
    let context = CloudContext::capture(&active).unwrap();
    let sources = CloudService::new(&probe, &context).restore_sources(&roots);
    let path =
        cloud_restore::prepare_preview(&probe, &sources, &backup.directory, || Ok(())).unwrap();
    let preview = active.preview_backup(path).unwrap();
    let app_data = temp.path().join("AppData").join("XL Billing");
    fs::create_dir(app_data.parent().unwrap()).unwrap();
    assert!(cloud_restore::create_copy(
        &active,
        &probe,
        &sources,
        &backup.directory,
        &app_data,
        preview.manifest.database_sha256.clone(),
        false
    )
    .is_err());
    let restored = cloud_restore::create_copy(
        &active,
        &probe,
        &sources,
        &backup.directory,
        &app_data,
        preview.manifest.database_sha256,
        true,
    )
    .unwrap();
    let directory = Path::new(&restored.directory);
    assert!(directory.starts_with(app_data.canonicalize().unwrap().join("restored-workspaces")));
    assert!(!directory.starts_with(&probe.root.folder));
    assert_eq!(fs::read(directory.join(DB)).unwrap(), original_db);
    assert_eq!(fs::read(&active_path).unwrap(), active_bytes);
    assert_eq!(
        active.bootstrap().unwrap().business.unwrap().name,
        "Synthetic currently selected"
    );

    let workspace = Workspace::new(active, app_data.clone());
    let obstacle = directory.join("verified-backups");
    fs::write(&obstacle, b"synthetic safety backup failure").unwrap();
    assert!(workspace
        .open_restored_copy(directory)
        .unwrap_err()
        .contains("safety backup failed"));
    assert_eq!(
        workspace
            .with_backend(|db| db.health())
            .unwrap()
            .database_path,
        active_path
    );
    assert!(!app_data.join("xl-active-profile.json").exists());
    fs::remove_file(obstacle).unwrap();
    workspace.open_restored_copy(directory).unwrap();
    drop(workspace);

    let selected = profile::database_path(app_data, Vec::<OsString>::new()).unwrap();
    assert_eq!(
        selected.canonicalize().unwrap(),
        directory.join(DB).canonicalize().unwrap()
    );
    let restarted = Backend::open(selected).unwrap();
    assert_eq!(
        restarted.bootstrap().unwrap().business.unwrap().name,
        "Synthetic आशा ગુજરાતી"
    );
    assert_eq!(fs::read(backup.directory.join(DB)).unwrap(), original_db);
    assert_eq!(
        fs::read(backup.directory.join("manifest.json")).unwrap(),
        original_manifest
    );
}

#[test]
fn cloud_restore_from_unconfigured_workspace_finds_default_folder() {
    let temp = tempfile::tempdir().unwrap();
    let (probe, _source, ctx) = fixture(temp.path());
    probe.flags.set(Flags::Synced);
    let service = CloudService::new(&probe, &ctx);
    service.setup("synthetic", None, true).unwrap();
    let backup = service.run("backup").unwrap().newest.unwrap();
    let empty = Backend::open(temp.path().join("new-pc").join(DB)).unwrap();
    let fresh = CloudContext::capture(&empty).unwrap();
    let roots = probe.roots();
    let found = cloud_restore::list(
        &probe,
        &roots,
        &CloudService::new(&probe, &fresh).restore_sources(&roots),
    );
    assert_eq!(found.candidates.len(), 1);
    assert_eq!(found.candidates[0].directory, backup.directory);
    assert_eq!(found.candidates[0].state, CandidateState::Ready);
}
