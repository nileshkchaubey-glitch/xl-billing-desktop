//! Native workspace selection. Imported-profile shortcuts and test fixtures
//! take precedence over the verified workspace selected through the GUI.
use crate::infrastructure::sqlite;
use serde::{Deserialize, Serialize};
use std::{
    ffi::OsString,
    fs::{self, OpenOptions},
    io::{Read, Write},
    path::{Path, PathBuf},
};

const DATABASE: &str = "xl-billing-test-profile.sqlite3";
const ACTIVE_PROFILE: &str = "xl-active-profile.json";
const MAX_SELECTION_BYTES: u64 = 16 * 1024;

#[cfg(feature = "test-support")]
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct SyntheticMarker {
    format_version: u32,
    synthetic_only: bool,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ProfileSelection {
    format_version: u32,
    directory: PathBuf,
    #[serde(default)]
    source_sha256: String,
    #[serde(default)]
    batch_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    restored_id: Option<String>,
}

pub(crate) struct ExplicitProfile {
    directory: PathBuf,
    imported: bool,
}

pub(crate) fn explicit_profile(
    arguments: impl IntoIterator<Item = OsString>,
) -> Result<Option<ExplicitProfile>, String> {
    let mut arguments = arguments.into_iter();
    let mut selected = None;
    while let Some(argument) = arguments.next() {
        let flag = argument.to_string_lossy();
        if flag.starts_with("--synthetic-profile") || flag.starts_with("--imported-profile") {
            let imported = match flag.as_ref() {
                "--imported-profile" => true,
                "--synthetic-profile" => false,
                _ => return Err("Use a profile flag followed by an absolute directory".into()),
            };
            if selected.is_some() {
                return Err("Specify a profile argument only once".into());
            }
            let directory = PathBuf::from(
                arguments
                    .next()
                    .ok_or("A profile argument requires an absolute profile directory")?,
            );
            if !directory.is_absolute() {
                return Err("A profile argument requires an absolute profile directory".into());
            }
            selected = Some(ExplicitProfile {
                directory,
                imported,
            });
        }
    }
    #[cfg(not(feature = "test-support"))]
    if selected.as_ref().is_some_and(|profile| !profile.imported) {
        return Err("Synthetic profile launch is unavailable. To recover a backup, start XL Billing without profile arguments and use Restore a Backup.".into());
    }
    Ok(selected)
}

/// Scope selection writes to the explicitly opened profile during disposable
/// acceptance/recovery sessions, never to the installed owner's app-data folder.
pub fn selection_directory(
    default_data_directory: PathBuf,
    arguments: impl IntoIterator<Item = OsString>,
) -> Result<PathBuf, String> {
    match explicit_profile(arguments)? {
        Some(profile) => {
            verify_explicit_profile(&profile)?;
            Ok(profile.directory)
        }
        None => Ok(default_data_directory),
    }
}

/// Called only after the GUI-confirmed import has completed. Publication of the
/// small pointer is atomic; the selected and original databases remain untouched.
pub fn activate_imported_profile(
    selection_directory: &Path,
    imported_directory: &Path,
) -> Result<(), String> {
    if !selection_directory.is_absolute()
        || !fs::symlink_metadata(selection_directory)
            .map_err(|_| "Workspace selection folder is unavailable")?
            .file_type()
            .is_dir()
    {
        return Err("Workspace selection folder must be an existing absolute directory".into());
    }
    let (_, marker) = verify_imported_profile(imported_directory)?;
    let directory = imported_directory
        .canonicalize()
        .map_err(|_| "Cannot resolve imported profile directory")?;
    let selection = ProfileSelection {
        format_version: 1,
        directory,
        source_sha256: marker.source_sha256,
        batch_id: marker.batch_id,
        restored_id: None,
    };
    publish_selection(selection_directory, &selection)
}

fn publish_selection(
    selection_directory: &Path,
    selection: &ProfileSelection,
) -> Result<(), String> {
    if !selection_directory.is_absolute()
        || !fs::symlink_metadata(selection_directory)
            .map_err(|_| "Workspace selection folder is unavailable")?
            .file_type()
            .is_dir()
    {
        return Err("Workspace selection folder must be an existing absolute directory".into());
    }
    let bytes = serde_json::to_vec(&selection)
        .map_err(|_| "Cannot encode the selected imported workspace")?;
    if bytes.len() as u64 > MAX_SELECTION_BYTES {
        return Err("Selected profile path is too long".into());
    }
    let destination = selection_directory.join(ACTIVE_PROFILE);
    match fs::symlink_metadata(&destination) {
        Ok(metadata) if !metadata.is_file() => {
            return Err("Workspace selection must be a regular file".into());
        }
        Ok(_) => {}
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(_) => return Err("Cannot inspect workspace selection".into()),
    }
    let temporary =
        selection_directory.join(format!(".xl-active-profile-{}.tmp", uuid::Uuid::new_v4()));
    let write = || -> Result<(), String> {
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)
            .map_err(|_| "Cannot save workspace selection; imported profile is preserved")?;
        file.write_all(&bytes)
            .and_then(|()| file.sync_all())
            .map_err(|_| "Cannot flush workspace selection; imported profile is preserved")?;
        drop(file);
        fs::rename(&temporary, &destination)
            .map_err(|_| "Cannot activate imported workspace; imported profile is preserved")?;
        Ok(())
    };
    let result = write();
    if result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    result
}

pub fn database_path(
    default_data_directory: PathBuf,
    arguments: impl IntoIterator<Item = OsString>,
) -> Result<PathBuf, String> {
    startup_profile(default_data_directory, explicit_profile(arguments)?)
        .map(|(database, _, _)| database)
}

/// Resolve the database, selection directory and verified synthetic status together.
pub(crate) fn startup_profile(
    default_data_directory: PathBuf,
    explicit: Option<ExplicitProfile>,
) -> Result<(PathBuf, PathBuf, bool), String> {
    if let Some(profile) = explicit {
        let (database, synthetic) = verify_explicit_profile(&profile)?;
        return Ok((database, profile.directory, synthetic));
    }
    let database = default_database_path(&default_data_directory)?;
    Ok((database, default_data_directory, false))
}

fn default_database_path(default_data_directory: &Path) -> Result<PathBuf, String> {
    let path = default_data_directory.join(ACTIVE_PROFILE);
    let metadata = match fs::symlink_metadata(&path) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return Ok(default_data_directory.join(DATABASE));
        }
        Err(_) => {
            return Err(
                "Cannot inspect the selected workspace; original profile is preserved".into(),
            )
        }
    };
    if !metadata.is_file() || metadata.len() > MAX_SELECTION_BYTES {
        return Err("Selected workspace pointer is invalid; original profile is preserved".into());
    }
    let selection: ProfileSelection = serde_json::from_reader(
        fs::File::open(path)
            .map_err(|_| "Cannot read selected workspace")?
            .take(MAX_SELECTION_BYTES + 1),
    )
    .map_err(|_| "Selected workspace pointer is invalid; original profile is preserved")?;
    if selection.format_version == 2 {
        let (database, marker) = verify_restored_profile(&selection.directory)?;
        if selection.restored_id.as_deref() != Some(&marker.workspace_id) {
            return Err(
                "Restored workspace identity changed; original profile is preserved".into(),
            );
        }
        return Ok(database);
    }
    if selection.format_version != 1 || selection.restored_id.is_some() {
        return Err(
            "Selected workspace version is unsupported; original profile is preserved".into(),
        );
    }
    let (database, marker) = verify_imported_profile(&selection.directory).map_err(|error| {
        format!(
            "Selected imported workspace cannot be opened: {error}. Original profile is preserved."
        )
    })?;
    if selection.source_sha256 != marker.source_sha256 || selection.batch_id != marker.batch_id {
        return Err("Selected workspace identity changed; original profile is preserved".into());
    }
    Ok(database)
}

fn verify_imported_profile(
    directory: &Path,
) -> Result<(PathBuf, crate::application::legacy::ImportMarker), String> {
    if !directory.is_absolute()
        || !fs::symlink_metadata(directory)
            .map_err(|_| "Imported profile directory is unavailable")?
            .file_type()
            .is_dir()
    {
        return Err("Imported profile directory must exist, be absolute, and not be a link".into());
    }
    let marker = crate::application::legacy::read_import_marker(directory)?;
    let database = directory.join(DATABASE);
    if !fs::symlink_metadata(&database)
        .map_err(|_| "Imported database is missing")?
        .is_file()
    {
        return Err("Imported database must be a regular file".into());
    }
    let c = sqlite::open_file(&database, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    let valid: bool = c.query_row(
        "SELECT EXISTS(SELECT 1 FROM import_batches WHERE id=?1 AND source_sha256=?2 AND synthetic_only=?3)",
        rusqlite::params![marker.batch_id, marker.source_sha256, marker.synthetic_only],
        |r| r.get(0),
    ).map_err(|_| "Imported profile provenance is invalid")?;
    if !valid {
        return Err("Imported profile provenance is invalid".into());
    }
    Ok((database, marker))
}

fn verify_explicit_profile(profile: &ExplicitProfile) -> Result<(PathBuf, bool), String> {
    let directory = &profile.directory;
    if profile.imported {
        let (database, marker) = verify_imported_profile(directory)?;
        return Ok((database, marker.synthetic_only));
    }
    #[cfg(feature = "test-support")]
    return verify_synthetic_profile(directory).map(|database| (database, true));
    #[cfg(not(feature = "test-support"))]
    Err("Synthetic profile launch is unavailable".into())
}

#[cfg(feature = "test-support")]
fn verify_synthetic_profile(directory: &Path) -> Result<PathBuf, String> {
    if !directory.is_absolute() || !directory.is_dir() {
        return Err("The restored test-profile directory must exist and be absolute".into());
    }
    let marker_path = directory.join("xl-synthetic-profile.json");
    let marker_metadata = fs::symlink_metadata(&marker_path)
        .map_err(|_| "Only a verified restore with a synthetic-profile marker can be opened")?;
    if !marker_metadata.is_file() || marker_metadata.len() > 1024 {
        return Err("The synthetic-profile marker is invalid".into());
    }
    let marker: SyntheticMarker = serde_json::from_slice(
        &fs::read(marker_path).map_err(|_| "Cannot read the synthetic-profile marker")?,
    )
    .map_err(|_| "The synthetic-profile marker is invalid")?;
    if marker.format_version != 1 || !marker.synthetic_only {
        return Err("Only a version 1 disposable synthetic profile can be opened".into());
    }
    let database = directory.join(DATABASE);
    if !fs::symlink_metadata(&database)
        .map_err(|_| "The restored database is missing")?
        .is_file()
    {
        return Err("The restored database must be a regular file".into());
    }
    let c = sqlite::open_file(&database, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    let has_imports: bool = c.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='import_batches')",
        [], |r| r.get(0),
    ).map_err(|_| "Cannot verify synthetic profile provenance")?;
    if has_imports {
        let business_data: bool = c
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM import_batches WHERE synthetic_only=0)",
                [],
                |r| r.get(0),
            )
            .map_err(|_| "Cannot verify synthetic profile provenance")?;
        if business_data {
            return Err("A business import cannot be opened as a synthetic profile. Use its imported-profile shortcut.".into());
        }
    }
    Ok(database)
}

const RESTORED_MARKER: &str = "xl-restored-profile.json";
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct RestoredMarker {
    format_version: u32,
    workspace_id: String,
    business_id: Option<String>,
    source_manifest: crate::application::backups::BackupManifest,
}
/// Written only after the isolated copy passes checksum, schema and integrity checks.
pub(crate) fn mark_restored_profile(
    directory: &Path,
    manifest: &crate::application::backups::BackupManifest,
) -> Result<(), String> {
    let c = sqlite::open_file(
        &directory.join(DATABASE),
        rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
    )?;
    let marker = RestoredMarker {
        format_version: 1,
        workspace_id: uuid::Uuid::new_v4().to_string(),
        business_id: crate::infrastructure::queries::business(&c)?.map(|b| b.id),
        source_manifest: manifest.clone(),
    };
    let bytes =
        serde_json::to_vec(&marker).map_err(|_| "Cannot encode restored workspace identity")?;
    OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(directory.join(RESTORED_MARKER))
        .and_then(|mut f| f.write_all(&bytes).and_then(|()| f.sync_all()))
        .map_err(|_| "Cannot save restored workspace identity".to_string())
}
fn verify_restored_profile(directory: &Path) -> Result<(PathBuf, RestoredMarker), String> {
    if !directory.is_absolute()
        || !fs::symlink_metadata(directory)
            .map_err(|_| "Restored workspace is unavailable")?
            .file_type()
            .is_dir()
    {
        return Err("Restored workspace must be an existing absolute directory, not a link".into());
    }
    let path = directory.join(RESTORED_MARKER);
    let metadata =
        fs::symlink_metadata(&path).map_err(|_| "Only a verified restored copy can be opened")?;
    if !metadata.is_file() || metadata.len() > MAX_SELECTION_BYTES {
        return Err("Restored workspace identity is invalid".into());
    }
    let marker: RestoredMarker = serde_json::from_reader(
        fs::File::open(path)
            .map_err(|_| "Cannot read restored workspace identity")?
            .take(MAX_SELECTION_BYTES + 1),
    )
    .map_err(|_| "Restored workspace identity is invalid")?;
    if marker.format_version != 1 || uuid::Uuid::parse_str(&marker.workspace_id).is_err() {
        return Err("Restored workspace identity is unsupported".into());
    }
    let database = directory.join(DATABASE);
    if !fs::symlink_metadata(&database)
        .map_err(|_| "Restored database is missing")?
        .is_file()
    {
        return Err("Restored database must be a regular file".into());
    }
    let c = sqlite::open_file(&database, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    let version = c
        .query_row("SELECT max(version) FROM schema_migrations", [], |r| {
            r.get(0)
        })
        .map_err(crate::infrastructure::sqlite::error)?;
    crate::infrastructure::sqlite::validate_database_version(&c, version)?;
    if marker.business_id.is_some()
        && crate::infrastructure::queries::business(&c)?.map(|b| b.id) != marker.business_id
    {
        return Err("Restored business identity changed".into());
    }
    // Imported source identity remains separately verified by its original marker.
    if directory
        .join(crate::application::legacy::IMPORT_MARKER)
        .exists()
    {
        verify_imported_profile(directory)?;
    }
    Ok((database, marker))
}
pub fn activate_restored_profile(
    selection_directory: &Path,
    directory: &Path,
) -> Result<PathBuf, String> {
    let (database, marker) = verify_restored_profile(directory)?;
    publish_selection(
        selection_directory,
        &ProfileSelection {
            format_version: 2,
            directory: directory
                .canonicalize()
                .map_err(|_| "Cannot resolve restored workspace")?,
            source_sha256: String::new(),
            batch_id: String::new(),
            restored_id: Some(marker.workspace_id),
        },
    )?;
    Ok(database)
}

pub(crate) fn verified_restored_database(directory: &Path) -> Result<PathBuf, String> {
    verify_restored_profile(directory).map(|(database, _)| database)
}

/// Repeated GUI restores share a verified container instead of nesting a new
/// restored-workspaces directory inside every previously restored business.
pub(crate) fn restored_container(directory: &Path) -> Result<Option<PathBuf>, String> {
    if !directory
        .join(RESTORED_MARKER)
        .try_exists()
        .map_err(|error| format!("Cannot inspect restored workspace identity: {error}"))?
    {
        return Ok(None);
    }
    verify_restored_profile(directory)?;
    let container = directory
        .parent()
        .ok_or("Restored workspace container is missing")?;
    let expected_name = container
        .file_name()
        .and_then(std::ffi::OsStr::to_str)
        .is_some_and(|name| {
            if cfg!(windows) {
                name.eq_ignore_ascii_case("restored-workspaces")
            } else {
                name == "restored-workspaces"
            }
        });
    if !expected_name {
        return Ok(None);
    }
    if !fs::symlink_metadata(container)
        .map_err(|error| format!("Cannot inspect restored workspace container: {error}"))?
        .file_type()
        .is_dir()
    {
        return Err("Restored workspace container must be a real directory, not a link".into());
    }
    Ok(Some(container.to_path_buf()))
}
