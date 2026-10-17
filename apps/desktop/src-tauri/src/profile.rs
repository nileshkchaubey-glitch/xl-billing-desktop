//! Explicit reopening of a restored, disposable synthetic profile. This never
//! replaces the default profile or accepts an unmarked business database.
use serde::Deserialize;
use std::{ffi::OsString, path::PathBuf};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct SyntheticMarker {
    format_version: u32,
    synthetic_only: bool,
}

pub fn database_path(
    default_data_directory: PathBuf,
    arguments: impl IntoIterator<Item = OsString>,
) -> Result<PathBuf, String> {
    let mut arguments = arguments.into_iter();
    let mut selected = None;
    let mut imported = false;
    while let Some(argument) = arguments.next() {
        if argument == "--synthetic-profile" || argument == "--imported-profile" {
            if selected.is_some() {
                return Err("Specify --synthetic-profile only once".into());
            }
            imported = argument == "--imported-profile";
            selected = Some(PathBuf::from(arguments.next().ok_or(
                "--synthetic-profile requires an absolute restored test-profile directory",
            )?));
        }
    }
    let Some(directory) = selected else {
        return Ok(default_data_directory.join("xl-billing-test-profile.sqlite3"));
    };
    if !directory.is_absolute() || !directory.is_dir() {
        return Err("The restored test-profile directory must exist and be absolute".into());
    }
    if imported {
        if !std::fs::symlink_metadata(&directory)
            .map_err(|_| "Cannot inspect imported profile directory")?
            .file_type()
            .is_dir()
        {
            return Err("Imported profile directory must not be a link".into());
        }
        let marker = crate::application::legacy::read_import_marker(&directory)?;
        let database = directory.join("xl-billing-test-profile.sqlite3");
        if !std::fs::symlink_metadata(&database)
            .map_err(|_| "Imported database is missing")?
            .is_file()
        {
            return Err("Imported database must be a regular file".into());
        }
        let c = rusqlite::Connection::open_with_flags(
            &database,
            rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
        )
        .map_err(|_| "Cannot verify imported profile")?;
        let valid:bool=c.query_row("SELECT EXISTS(SELECT 1 FROM import_batches WHERE id=?1 AND source_sha256=?2 AND synthetic_only=?3)",rusqlite::params![marker.batch_id,marker.source_sha256,marker.synthetic_only],|r|r.get(0)).map_err(|_|"Imported profile provenance is invalid")?;
        if !valid {
            return Err("Imported profile provenance is invalid".into());
        }
        return Ok(database);
    }
    let marker_path = directory.join("xl-synthetic-profile.json");
    let marker_metadata = std::fs::symlink_metadata(&marker_path)
        .map_err(|_| "Only a verified restore with a synthetic-profile marker can be opened")?;
    if !marker_metadata.is_file() || marker_metadata.len() > 1024 {
        return Err("The synthetic-profile marker is invalid".into());
    }
    let marker: SyntheticMarker = serde_json::from_slice(
        &std::fs::read(marker_path).map_err(|_| "Cannot read the synthetic-profile marker")?,
    )
    .map_err(|_| "The synthetic-profile marker is invalid")?;
    if marker.format_version != 1 || !marker.synthetic_only {
        return Err("Only a version 1 disposable synthetic profile can be opened".into());
    }
    let database = directory.join("xl-billing-test-profile.sqlite3");
    if !std::fs::symlink_metadata(&database)
        .map_err(|_| "The restored database is missing")?
        .is_file()
    {
        return Err("The restored database must be a regular file".into());
    }
    let c = rusqlite::Connection::open_with_flags(
        &database,
        rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
    )
    .map_err(|_| "Cannot verify synthetic profile provenance")?;
    let has_imports:bool=c.query_row("SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='import_batches')",[],|r|r.get(0)).map_err(|_|"Cannot verify synthetic profile provenance")?;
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
