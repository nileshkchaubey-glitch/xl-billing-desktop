//! Windows volume budget for update preparation. A separate volume is not
//! evidence of independent recovery media.
use crate::{
    application::cloud_backup::SyncProbe, domain::update_policy::disk_budget,
    infrastructure::cloud_sync_windows::NativeSyncProbe,
};
use std::{fs, os::windows::ffi::OsStrExt, path::Path};
use windows::{
    core::PCWSTR,
    Win32::Storage::FileSystem::{GetVolumeNameForVolumeMountPointW, GetVolumePathNameW},
};

pub(super) struct Volume {
    pub(super) id: String,
    pub(super) free: u64,
}

pub(super) fn probe(path: &Path) -> Result<Volume, String> {
    let path = fs::canonicalize(path).map_err(|_| "Cannot resolve update directory")?;
    if !path.is_dir() {
        return Err("Expected an existing update directory".into());
    }
    let input: Vec<_> = path.as_os_str().encode_wide().chain([0]).collect();
    let mut mount = vec![0; 32_768];
    let mut guid = [0; 64];
    // These APIs read a NUL-terminated path and write into bounded buffers.
    unsafe {
        GetVolumePathNameW(PCWSTR(input.as_ptr()), &mut mount)
            .map_err(|_| "Cannot verify update volume mount point")?;
        GetVolumeNameForVolumeMountPointW(PCWSTR(mount.as_ptr()), &mut guid)
            .map_err(|_| "Cannot verify update volume identity")?;
    }
    let end = guid
        .iter()
        .position(|value| *value == 0)
        .filter(|index| *index != 0)
        .ok_or("Invalid update volume identity")?;
    Ok(Volume {
        id: String::from_utf16(&guid[..end])
            .map_err(|_| "Invalid update volume identity")?
            .to_ascii_lowercase(),
        free: NativeSyncProbe
            .free_bytes(&path)
            .ok_or("Cannot verify available update disk space")?,
    })
}

pub(super) fn check(label: &str, free: u64, needed: u64) -> Result<(), String> {
    if free < needed {
        return Err(format!(
            "Not enough disk space on {label}: need {needed} bytes, available {free} bytes"
        ));
    }
    Ok(())
}

fn check_volumes(
    workspace: Volume,
    installation: Volume,
    installer: u64,
    database: u64,
) -> Result<(), String> {
    let combined = disk_budget(installer, database)
        .map_err(|reason| format!("Cannot calculate update disk budget: {reason:?}"))?;
    if workspace.id == installation.id {
        return check(
            "the shared update volume",
            workspace.free.min(installation.free),
            combined,
        );
    }
    let installer_needed = installer
        .checked_mul(2)
        .ok_or("Cannot calculate installer disk budget")?;
    check(
        "the workspace volume",
        workspace.free,
        combined - installer_needed,
    )?;
    check(
        "the installation volume",
        installation.free,
        installer_needed,
    )
}

pub(super) fn verify_running_installation(
    workspace: &Path,
    installer_bytes: u64,
    database_bytes: u64,
) -> Result<(), String> {
    // The temporary preview derives the destination from the executable that is
    // actually running. No renderer path or remote destination is accepted.
    let exe = std::env::current_exe().map_err(|_| "Cannot locate running application")?;
    let installation = exe.parent().ok_or("Cannot locate installation directory")?;
    check_volumes(
        probe(workspace)?,
        probe(installation)?,
        installer_bytes,
        database_bytes,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn volume(id: &str, free: u64) -> Volume {
        Volume {
            id: id.into(),
            free,
        }
    }

    #[test]
    fn updater_capacity_checks_combined_space_and_path_quota() {
        assert!(check_volumes(volume("c", 80), volume("c", 80), 10, 20).is_ok());
        let error = check_volumes(volume("c", 80), volume("c", 79), 10, 20).unwrap_err();
        assert!(error.contains("shared update volume"));
        assert!(check_volumes(volume("c", 80), volume("c", 80), 0, 20).is_err());
        assert!(check_volumes(volume("c", 80), volume("c", 80), u64::MAX, 20).is_err());
    }

    #[test]
    fn updater_capacity_refuses_either_independent_shortfall() {
        assert!(check_volumes(volume("c", 60), volume("d", 20), 10, 20).is_ok());
        let error = check_volumes(volume("c", 59), volume("d", 100), 10, 20).unwrap_err();
        assert!(error.contains("workspace volume"));
        let error = check_volumes(volume("c", 100), volume("d", 19), 10, 20).unwrap_err();
        assert!(error.contains("installation volume"));
    }

    #[test]
    fn updater_capacity_reads_native_volume_from_existing_paths() {
        let temp = tempfile::tempdir().unwrap();
        let nested = temp.path().join("nested");
        fs::create_dir(&nested).unwrap();
        let root = probe(temp.path()).unwrap();
        let child = probe(&nested).unwrap();
        assert_eq!(root.id, child.id);
        assert!(probe(&nested.join("missing")).is_err());
        assert!(verify_running_installation(temp.path(), 1, 1).is_ok());
    }
}
