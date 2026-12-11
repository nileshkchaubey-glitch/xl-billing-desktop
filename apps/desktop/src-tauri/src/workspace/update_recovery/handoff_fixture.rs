//! Windows staging rehearsal with disposable paths and signed text fixtures.
//! Production has no trusted NSIS destination/temp resolver or publisher
//! authorization. Keep this rehearsal behind the test boundary.
use super::{
    storage::{final_path, volume_path, Entry, Probe},
    GuardedRecovery,
};
use crate::{
    application::cloud_backup::SyncProbe,
    domain::update_policy::disk_budget,
    infrastructure::cloud_sync_windows::NativeSyncProbe,
    update_preflight::{
        download::VerifiedDownload,
        release_control::{check_fixture_approval, ControlError},
        VerifiedRelease,
    },
    workspace::{restart_checkpoint, update_capacity},
};
use std::{
    collections::BTreeMap,
    fs::{File, OpenOptions},
    io::{Read, Seek, Write},
    os::windows::fs::{MetadataExt, OpenOptionsExt},
    path::{Component, Path, PathBuf, Prefix},
};
use uuid::Uuid;
use windows::Win32::{
    Foundation::{GENERIC_READ, GENERIC_WRITE},
    Storage::FileSystem::{
        DELETE, FILE_ATTRIBUTE_REPARSE_POINT, FILE_FLAG_DELETE_ON_CLOSE,
        FILE_FLAG_OPEN_REPARSE_POINT,
    },
};

const CURRENT: &[u8] = b"Synthetic running application identity\n";
const PACKAGE: &[u8] = include_bytes!("../../../tests/fixtures/update_preflight/package.txt");
const UNKNOWN: &str = "Cannot verify update staging paths.";
const CAPACITY: &str = "Cannot verify update staging capacity.";
const STAGE: &str = "Could not verify the staged update package.";
const OVERHEAD: u64 = 1024 * 1024;

// Pin the supplied spelling from the root down. Checking only the final
// canonical path would miss a junction in the supplied ancestor chain.
struct Directory(Vec<Entry>);

impl Directory {
    fn pin(path: &Path) -> Result<Self, String> {
        let mut parts = path.components();
        match (parts.next(), parts.next()) {
            (Some(Component::Prefix(prefix)), Some(Component::RootDir))
                if matches!(prefix.kind(), Prefix::Disk(_) | Prefix::VerbatimDisk(_)) => {}
            _ => return Err(UNKNOWN.into()),
        }
        let mut path_prefix = path.ancestors().last().ok_or(UNKNOWN)?.to_path_buf();
        let root = Entry::open(&path_prefix, true)?;
        if root.path().parent().is_some() {
            return Err(UNKNOWN.into());
        }
        let mut entries = vec![root];
        for part in parts {
            let Component::Normal(name) = part else {
                return Err(UNKNOWN.into());
            };
            let name_text = name.to_str().ok_or(UNKNOWN)?;
            if name_text.contains(':') || name_text.ends_with(['.', ' ']) {
                return Err(UNKNOWN.into());
            }
            path_prefix.push(name);
            let entry = Entry::open(&path_prefix, true)?;
            if entry.path() != entries.last().ok_or(UNKNOWN)?.path().join(name) {
                return Err(UNKNOWN.into());
            }
            entries.push(entry);
        }
        if path_prefix.as_os_str() != path.as_os_str() {
            return Err(UNKNOWN.into());
        }
        let directory = Self(entries);
        directory.revalidate()?;
        Ok(directory)
    }

    fn revalidate(&self) -> Result<(), String> {
        for entry in &self.0 {
            entry.check_path(true)?;
        }
        Ok(())
    }

    fn path(&self) -> &Path {
        self.0.last().expect("pinned drive root").path()
    }

    fn space(&self, needed: u64) -> Result<(Uuid, u64, u64), String> {
        self.revalidate()?;
        Ok((
            volume_path(self.path())?.1,
            NativeSyncProbe.free_bytes(self.path()).ok_or(CAPACITY)?,
            needed.checked_add(OVERHEAD).ok_or(CAPACITY)?,
        ))
    }
}

struct Paths {
    workspace: Directory,
    destination: Directory,
    installer_temp: Directory,
    staging: Directory,
    current: Entry,
}

impl Paths {
    fn inspect(root: &Path, workspace: &Path) -> Result<Self, String> {
        let destination = Directory::pin(&root.join("destination"))?;
        let current = destination.path().join("synthetic-current.txt");
        let current_entry = Entry::open(&current, false)?;
        if current_entry.path() != current {
            return Err(UNKNOWN.into());
        }
        let result = Self {
            workspace: Directory::pin(workspace)?,
            destination,
            installer_temp: Directory::pin(&root.join("installer-temp"))?,
            staging: Directory::pin(&root.join("staging"))?,
            current: current_entry,
        };
        result.check_current()?;
        Ok(result)
    }

    fn check_current(&self) -> Result<(), String> {
        self.current.check_path(false)?;
        let mut bytes = Vec::new();
        let mut file = self.current.handle();
        file.rewind().map_err(|_| UNKNOWN)?;
        file.take(CURRENT.len() as u64 + 1)
            .read_to_end(&mut bytes)
            .map_err(|_| UNKNOWN)?;
        if bytes != CURRENT {
            return Err("The synthetic current application identity changed.".into());
        }
        Ok(())
    }

    fn check_space(&self, workspace: &Path, package: u64, database: u64) -> Result<(), String> {
        if final_path(Entry::open(workspace, true)?.handle())? != self.workspace.path() {
            return Err(UNKNOWN.into());
        }
        let budget = disk_budget(package, database).map_err(|_| CAPACITY)?;
        let install = package.checked_mul(2).ok_or(CAPACITY)?;
        // Existing three-copy workspace budget plus separate installer
        // destination, extraction/temp and staging charges. These fixture
        // estimates cannot bound the behavior of an unapproved NSIS package.
        check_grouped([
            self.workspace.space(budget - install)?,
            self.destination.space(install)?,
            self.installer_temp.space(install)?,
            self.staging.space(package)?,
        ])?;
        self.check_current()
    }
}

fn check_grouped(roles: [(Uuid, u64, u64); 4]) -> Result<(), String> {
    let mut volumes = BTreeMap::new();
    for (volume, free, needed) in roles {
        let (least_free, total) = volumes.entry(volume).or_insert((free, 0u64));
        *least_free = (*least_free).min(free);
        *total = total.checked_add(needed).ok_or(CAPACITY)?;
    }
    for (free, total) in volumes.into_values() {
        update_capacity::check("an update staging volume", free, total)?;
    }
    Ok(())
}

struct StageFile {
    handle: File,
    path: PathBuf,
}

impl StageFile {
    fn create(directory: &Directory, id: Uuid) -> Result<Self, String> {
        directory.revalidate()?;
        let path = directory
            .path()
            .join(format!("XL-Billing-Stage-{id}.fixture"));
        // An exclusive handle prevents other opens. Delete-on-close removes
        // only this newly created file, even on early return or process exit.
        let handle = OpenOptions::new()
            .write(true)
            .create_new(true)
            .access_mode(GENERIC_READ.0 | GENERIC_WRITE.0 | DELETE.0)
            .share_mode(0)
            .custom_flags((FILE_FLAG_OPEN_REPARSE_POINT | FILE_FLAG_DELETE_ON_CLOSE).0)
            .open(&path)
            .map_err(|_| STAGE)?;
        Ok(Self { handle, path })
    }

    fn flush(&mut self, bytes: &[u8]) -> Result<(), String> {
        self.handle
            .write_all(bytes)
            .and_then(|_| self.handle.sync_all())
            .map_err(|_| STAGE.into())
    }

    fn verify(&mut self, release: &VerifiedRelease, directory: &Directory) -> Result<(), String> {
        directory.revalidate()?;
        let metadata = self.handle.metadata().map_err(|_| STAGE)?;
        if !metadata.is_file()
            || metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT.0 != 0
            || metadata.len() != release.installer_byte_count()
            || final_path(&self.handle)? != self.path
            || self.path.parent() != Some(directory.path())
        {
            return Err(STAGE.into());
        }
        let mut bytes = Vec::new();
        self.handle.rewind().map_err(|_| STAGE)?;
        (&mut self.handle)
            .take(release.installer_byte_count() + 1)
            .read_to_end(&mut bytes)
            .map_err(|_| STAGE)?;
        release.verify_installer(&bytes).map_err(|_| STAGE.into())
    }
}

// The file closes before the recovery reservation is released. Neither the
// pathname nor a launchable handle crosses the rehearsal boundary.
struct StagedFixture<'a, P> {
    file: StageFile,
    paths: &'a Paths,
    recovery: GuardedRecovery<'a, P>,
}

impl<'a, P> StagedFixture<'a, P> {
    fn prepare(
        paths: &'a Paths,
        recovery: GuardedRecovery<'a, P>,
        download: &VerifiedDownload<'_>,
        probe: &impl Probe<Payload = P>,
        exchange: impl FnOnce(Uuid) -> Result<Vec<u8>, ControlError>,
    ) -> Result<Self, String> {
        let release = recovery.consent.release();
        if !std::ptr::eq(release, download.release()) || download.bytes() != PACKAGE {
            return Err("The signed fixture does not match the recovery consent.".into());
        }
        recovery.revalidate(probe)?;
        check_boundary(paths, &recovery)?;
        let mut file = StageFile::create(&paths.staging, Uuid::new_v4())?;
        file.flush(download.bytes())?;
        file.verify(release, &paths.staging)?;
        check_fixture_approval(release, exchange).map_err(|error| error.to_string())?;
        let mut staged = Self {
            file,
            paths,
            recovery,
        };
        staged.revalidate(probe)?;
        // The existing marker requires signed installed-target metadata and
        // trusted handoff authority. This rehearsal cannot publish it.
        Ok(staged)
    }

    fn revalidate(&mut self, probe: &impl Probe<Payload = P>) -> Result<(), String> {
        self.recovery.revalidate(probe)?;
        check_boundary(self.paths, &self.recovery)?;
        self.file
            .verify(self.recovery.consent.release(), &self.paths.staging)?;
        self.recovery.consent.ensure_current()
    }
}

fn check_boundary<P>(paths: &Paths, recovery: &GuardedRecovery<'_, P>) -> Result<(), String> {
    let database = recovery.prepared.database_path();
    restart_checkpoint::ensure_clear(database)?;
    paths.check_space(
        database.parent().ok_or(UNKNOWN)?,
        recovery.consent.release().installer_byte_count(),
        recovery.prepared.snapshot().manifest.database_bytes,
    )
}

mod tests {
    use super::*;
    use crate::update_preflight::{
        download::verify_bytes,
        offer_session::{tests::release as separate_release, Consent},
    };
    use crate::workspace::update_recovery::tests::Fixture;
    use serde_json::{json, Value};
    use std::{fs, process::Command, sync::atomic::Ordering};

    struct Scenario {
        recovery: Fixture,
        selection: super::super::Selection<PathBuf>,
        root: tempfile::TempDir,
    }

    impl Scenario {
        fn new() -> Self {
            let root = tempfile::tempdir().unwrap();
            for name in ["destination", "installer-temp", "staging"] {
                fs::create_dir(root.path().join(name)).unwrap();
            }
            fs::write(
                root.path().join("destination/synthetic-current.txt"),
                CURRENT,
            )
            .unwrap();
            let recovery = Fixture::new();
            let selection = recovery.select();
            Self {
                recovery,
                selection,
                root,
            }
        }

        fn paths(&self) -> Paths {
            Paths::inspect(self.root.path(), self.recovery.workspace.path()).unwrap()
        }

        fn backup<'a>(
            &'a self,
            paths: &Paths,
            consent: &'a Consent<'a>,
        ) -> GuardedRecovery<'a, PathBuf> {
            self.recovery
                .prepare_with_capacity(consent, &self.selection, |workspace, package, database| {
                    paths.check_space(workspace, package, database)
                })
                .unwrap()
        }

        fn staged_files(&self) -> usize {
            fs::read_dir(self.root.path().join("staging"))
                .unwrap()
                .count()
        }
    }

    fn approval(release: &VerifiedRelease, nonce: Uuid) -> Value {
        let digest: String = release
            .descriptor_sha256()
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect();
        json!({
            "format": "xl-billing-update-control/v1",
            "nonce": nonce.to_string(),
            "channel": release.channel(),
            "version": release.version().to_string(),
            "descriptorSha256": digest,
            "paused": false,
            "revoked": false
        })
    }

    #[test]
    fn signed_stage_holds_reservation_and_does_not_publish_marker() {
        let scenario = Scenario::new();
        let paths = scenario.paths();
        let consent = scenario.recovery.consent();
        let download = verify_bytes(consent.release(), PACKAGE.to_vec()).unwrap();
        let recovery = scenario.backup(&paths, &consent);
        let marker =
            restart_checkpoint::checkpoint_path(recovery.prepared.database_path()).unwrap();
        let staged = StagedFixture::prepare(
            &paths,
            recovery,
            &download,
            &scenario.recovery.storage,
            |nonce| {
                assert_eq!(scenario.staged_files(), 1);
                assert!(!marker.exists());
                Ok(approval(consent.release(), nonce).to_string().into_bytes())
            },
        )
        .unwrap();
        assert!(OpenOptions::new()
            .write(true)
            .open(&staged.file.path)
            .is_err());
        assert!(fs::rename(
            &staged.file.path,
            paths.staging.path().join("renamed.fixture")
        )
        .is_err());
        assert!(consent.workspace().update_jobs.enter().is_err());
        assert!(!marker.exists());
        drop(staged);
        assert_eq!(scenario.staged_files(), 0);
        assert!(consent.workspace().update_jobs.enter().is_ok());
        assert!(scenario
            .recovery
            .prepare_with_capacity(&consent, &scenario.recovery.select(), |_, _, _| {
                panic!("consent replay must not reach capacity checks")
            })
            .is_err());
    }

    #[test]
    fn stage_refuses_wrong_consent_and_preserves_existing_marker() {
        let scenario = Scenario::new();
        let paths = scenario.paths();
        let consent = scenario.recovery.consent();
        let release = separate_release();
        let wrong = verify_bytes(&release, PACKAGE.to_vec()).unwrap();
        let recovery = scenario.backup(&paths, &consent);
        assert!(StagedFixture::prepare(
            &paths,
            recovery,
            &wrong,
            &scenario.recovery.storage,
            |_| { panic!("a mismatched consent must not reach release control") }
        )
        .is_err());
        assert_eq!(scenario.staged_files(), 0);
        drop(consent);

        let consent = scenario.recovery.consent();
        let download = verify_bytes(consent.release(), PACKAGE.to_vec()).unwrap();
        let recovery = scenario.backup(&paths, &consent);
        let marker =
            restart_checkpoint::checkpoint_path(recovery.prepared.database_path()).unwrap();
        fs::write(&marker, b"existing checkpoint").unwrap();
        assert!(StagedFixture::prepare(
            &paths,
            recovery,
            &download,
            &scenario.recovery.storage,
            |_| { panic!("an existing marker must block before release control") }
        )
        .is_err());
        assert_eq!(fs::read(&marker).unwrap(), b"existing checkpoint");
        assert_eq!(scenario.staged_files(), 0);
    }

    #[test]
    fn stage_cleans_up_after_release_refusal_or_guard_loss() {
        for failure in [
            "revoked",
            "descriptorSha256",
            "nonce",
            "unavailable",
            "guard",
            "stale",
        ] {
            let scenario = Scenario::new();
            let paths = scenario.paths();
            let consent = scenario.recovery.consent();
            let download = verify_bytes(consent.release(), PACKAGE.to_vec()).unwrap();
            let recovery = scenario.backup(&paths, &consent);
            assert!(
                StagedFixture::prepare(
                    &paths,
                    recovery,
                    &download,
                    &scenario.recovery.storage,
                    |nonce| {
                        let mut response = approval(consent.release(), nonce);
                        match failure {
                            "revoked" => response["revoked"] = json!(true),
                            "descriptorSha256" => {
                                response["descriptorSha256"] = json!("00".repeat(32))
                            }
                            "nonce" => response["nonce"] = json!(Uuid::new_v4().to_string()),
                            "unavailable" => return Err(ControlError::Unavailable),
                            "guard" => scenario.recovery.storage.inaccessible.set(true),
                            "stale" => {
                                consent
                                    .workspace()
                                    .generation
                                    .fetch_add(1, Ordering::SeqCst);
                            }
                            _ => unreachable!(),
                        }
                        Ok(response.to_string().into_bytes())
                    }
                )
                .is_err(),
                "{failure}"
            );
            assert_eq!(scenario.staged_files(), 0, "{failure}");
            assert!(consent.workspace().update_jobs.enter().is_ok(), "{failure}");
        }
    }

    #[test]
    fn stage_rejects_partial_and_tampered_bytes_without_touching_existing_files() {
        let scenario = Scenario::new();
        let paths = scenario.paths();
        let release = separate_release();
        let id = Uuid::new_v4();
        let existing = paths
            .staging
            .path()
            .join(format!("XL-Billing-Stage-{id}.fixture"));
        fs::write(&existing, b"keep").unwrap();
        assert!(StageFile::create(&paths.staging, id).is_err());
        assert_eq!(fs::read(&existing).unwrap(), b"keep");
        let mut changed = PACKAGE.to_vec();
        changed[0] ^= 1;
        for bytes in [&PACKAGE[..PACKAGE.len() - 1], &changed] {
            let mut stage = StageFile::create(&paths.staging, Uuid::new_v4()).unwrap();
            stage.flush(bytes).unwrap();
            assert!(stage.verify(&release, &paths.staging).is_err());
        }
        let interrupted = StageFile::create(&paths.staging, Uuid::new_v4()).unwrap();
        let path = interrupted.path.clone();
        drop(interrupted);
        assert!(!path.exists());
        assert_eq!(scenario.staged_files(), 1);
    }

    #[test]
    fn stage_paths_refuse_wrong_identity_and_reparse_ancestors() {
        let scenario = Scenario::new();
        let root = scenario.root.path();
        assert!(Directory::pin(Path::new(".")).is_err());
        assert!(Directory::pin(&root.join("missing")).is_err());
        assert!(Directory::pin(&root.join("staging.")).is_err());
        {
            let paths = scenario.paths();
            assert!(fs::rename(root.join("staging"), root.join("moved")).is_err());
            assert!(fs::write(paths.current.path(), b"wrong identity").is_err());
        }
        let alias = root.join("junction");
        let result = Command::new("powershell.exe")
            .args(["-NoProfile", "-NonInteractive", "-Command",
                "$ErrorActionPreference='Stop'; New-Item -ItemType Junction -Path $env:XL_FIXTURE_JUNCTION -Target $env:XL_FIXTURE_ROOT | Out-Null"])
            .env("XL_FIXTURE_JUNCTION", &alias)
            .env("XL_FIXTURE_ROOT", root)
            .output()
            .unwrap();
        assert!(result.status.success(), "{:?}", result.stderr);
        assert!(Directory::pin(&alias).is_err());
        assert!(Directory::pin(&alias.join("staging")).is_err());
        fs::remove_dir(alias).unwrap();
        fs::write(
            root.join("destination/synthetic-current.txt"),
            b"wrong identity",
        )
        .unwrap();
        assert!(Paths::inspect(root, scenario.recovery.workspace.path()).is_err());
    }

    #[test]
    fn stage_space_aggregates_shared_and_split_volume_roles() {
        let a = Uuid::from_u128(1);
        let b = Uuid::from_u128(2);
        assert!(check_grouped([(a, 100, 30), (a, 100, 20), (a, 100, 40), (a, 100, 10)]).is_ok());
        assert!(check_grouped([(a, 99, 30), (a, 100, 20), (a, 100, 40), (a, 100, 10)]).is_err());
        assert!(check_grouped([(a, 40, 30), (b, 60, 20), (b, 60, 40), (a, 40, 10)]).is_ok());
        assert!(check_grouped([(a, 39, 30), (b, 99, 20), (b, 99, 40), (a, 40, 10)]).is_err());
        assert!(check_grouped([(a, 99, 30), (b, 59, 20), (b, 99, 40), (a, 99, 10)]).is_err());
        assert!(check_grouped([(a, u64::MAX, u64::MAX), (a, 9, 1), (b, 9, 1), (b, 9, 1)]).is_err());
    }
}
