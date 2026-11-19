//! One-time removal of the retired app credential, scoped to this Windows user.
use std::{fs, io, path::Path};
use windows::{
    core::{w, HRESULT},
    Win32::{
        Foundation::{ERROR_GEN_FAILURE, ERROR_NOT_FOUND},
        Security::Credentials::{CredDeleteW, CRED_TYPE_GENERIC},
    },
};

const COMPLETION_MARKER: &str = "legacy-credential-cleanup-v1.completed";

pub(crate) fn run(local_data: &Path) {
    let result = cleanup_once(local_data, || {
        // The application owns this single, fixed Credential Manager target.
        unsafe {
            CredDeleteW(
                w!("XL-Billing-Desktop.Google-Drive.OAuth.v1"),
                CRED_TYPE_GENERIC,
                None,
            )
        }
    });
    if let Err(code) = result {
        eprintln!("Legacy credential cleanup failed ({code})");
    }
}

fn cleanup_once(
    local_data: &Path,
    delete: impl FnOnce() -> windows::core::Result<()>,
) -> Result<(), u32> {
    let marker = local_data.join(COMPLETION_MARKER);
    if marker.try_exists().map_err(io_code)? {
        return Ok(());
    }

    match delete() {
        Ok(()) => {}
        Err(error) if error.code() == HRESULT::from_win32(ERROR_NOT_FOUND.0) => {}
        Err(error) => return Err(error.code().0 as u32),
    }

    fs::create_dir_all(local_data).map_err(io_code)?;
    fs::write(marker, []).map_err(io_code)
}

fn io_code(error: io::Error) -> u32 {
    error
        .raw_os_error()
        .map_or(ERROR_GEN_FAILURE.0, |code| code as u32)
}

#[cfg(test)]
mod tests {
    use super::*;
    use windows::{core::Error, Win32::Foundation::ERROR_ACCESS_DENIED};

    #[test]
    fn deleted_and_absent_credentials_both_complete_cleanup() {
        for outcome in [
            Ok(()),
            Err(Error::from_hresult(HRESULT::from_win32(ERROR_NOT_FOUND.0))),
        ] {
            let temp = tempfile::tempdir().unwrap();
            let local_data = temp.path().join("app-data");
            assert_eq!(cleanup_once(&local_data, || outcome), Ok(()));
            assert!(local_data.join(COMPLETION_MARKER).is_file());
            assert_eq!(
                cleanup_once(&local_data, || panic!(
                    "completed cleanup must not delete again"
                )),
                Ok(())
            );
        }
    }

    #[test]
    fn other_errors_return_only_the_code_and_allow_retry() {
        let temp = tempfile::tempdir().unwrap();
        let code = HRESULT::from_win32(ERROR_ACCESS_DENIED.0);
        assert_eq!(
            cleanup_once(temp.path(), || Err(Error::from_hresult(code))),
            Err(code.0 as u32)
        );
        assert!(!temp.path().join(COMPLETION_MARKER).exists());
        assert_eq!(cleanup_once(temp.path(), || Ok(())), Ok(()));
        assert!(temp.path().join(COMPLETION_MARKER).is_file());
    }
}
