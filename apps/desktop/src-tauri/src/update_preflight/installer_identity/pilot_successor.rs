//! Read-only proof for an isolated signed updater pilot. This is not
//! authority to launch an installer, transfer workspace ownership, or clear a fence.

use super::{ApprovedInstallation, IdentityError, InstalledApplication};
use crate::update_preflight::{
    download::VerifiedDownload, installed_target::VerifiedInstalledTarget,
};
use semver::Version;
use std::path::Path;

/// Retains the native installation directory and both exact signed files.
/// Does not run either file or change the standard Authenticode installer gate.
#[must_use]
pub struct VerifiedPilotSuccessor(InstalledApplication);

impl VerifiedPilotSuccessor {
    /// The source pin must come from independently reviewed native build
    /// evidence; never derive it from the feed, renderer, or installed files.
    pub fn inspect(
        download: &VerifiedDownload<'_>,
        target: &VerifiedInstalledTarget<'_>,
        approved_source: &[u8; 20],
    ) -> Result<Self, IdentityError> {
        let running = Version::parse(env!("CARGO_PKG_VERSION"))
            .map_err(|_| IdentityError::UnsupportedInstallation)?;
        let approved = approval(download, target, approved_source, &running)?;
        let installed = InstalledApplication::inspect(Some(&approved))?;
        Self::finish(installed, target)
    }

    fn finish(
        installed: InstalledApplication,
        target: &VerifiedInstalledTarget<'_>,
    ) -> Result<Self, IdentityError> {
        if installed.executable.byte_count()? != target.pilot_executable_byte_count() {
            return Err(IdentityError::InstalledBytesChanged);
        }
        Ok(Self(installed))
    }

    pub fn directory(&self) -> &Path {
        self.0.directory()
    }

    pub fn revalidate(&self) -> Result<(), IdentityError> {
        self.0.revalidate()
    }
}

fn approval(
    download: &VerifiedDownload<'_>,
    target: &VerifiedInstalledTarget<'_>,
    approved_source: &[u8; 20],
    running: &Version,
) -> Result<ApprovedInstallation, IdentityError> {
    let release = download.release();
    // Do not combine a signed download and target from independently parsed
    // releases. Both proofs must originate from the same authenticated release.
    if !std::ptr::eq(release, target.release()) || release.version() != running {
        return Err(IdentityError::UnsupportedInstallation);
    }
    let pilot = release
        .pilot_identity()
        .filter(|pilot| *approved_source != [0; 20] && pilot.source_commit == *approved_source)
        .ok_or(IdentityError::InstallationApprovalRequired)?;
    Ok(ApprovedInstallation {
        executable_sha256: pilot.installed_exe_sha256,
        uninstaller_sha256: pilot.installed_uninstaller_sha256,
    })
}

#[cfg(test)]
mod tests {
    use super::super::{Registration, User, EXECUTABLE, PRODUCT, UNINSTALLER};
    use super::*;
    use crate::update_preflight::{
        download::verify_bytes, installed_target::tests as fixture, PilotIdentity,
    };
    use sha2::{Digest, Sha256};
    use std::fs;

    #[test]
    fn accepts_only_one_authenticated_release_exact_build_and_source() {
        let data = fixture::fixtures();
        // Reuse the immutable signed v1 fixture only to exercise the adapter.
        // Pilot signature and v2 manifest parsing have separate Tauri CLI coverage.
        let mut release = fixture::release(&data);
        let installer = b"Synthetic installer fixture only\n";
        let metadata = fixture::field(&data, "metadata").as_bytes();
        let signature = fixture::field(&data, "metadataSignature");
        let exe = fixture::field(&data, "target").as_bytes();
        let source = [0x12; 20];
        let exe_hash: [u8; 32] = Sha256::digest(exe).into();
        let uninstall_hash: [u8; 32] = Sha256::digest(b"synthetic uninstaller").into();
        let version = release.version().clone();

        {
            let download = verify_bytes(&release, installer.to_vec()).unwrap();
            let target = release
                .verify_installed_target(metadata, signature)
                .unwrap();
            assert_eq!(
                approval(&download, &target, &source, &version).err(),
                Some(IdentityError::InstallationApprovalRequired)
            );
        }

        release.pilot_identity = Some(PilotIdentity {
            source_commit: source,
            installed_exe_sha256: exe_hash,
            installed_uninstaller_sha256: uninstall_hash,
        });
        let download = verify_bytes(&release, installer.to_vec()).unwrap();
        let target = release
            .verify_installed_target(metadata, signature)
            .unwrap();
        let verified = approval(&download, &target, &source, &version).unwrap();
        assert_eq!(verified.executable_sha256, exe_hash);
        assert_eq!(verified.uninstaller_sha256, uninstall_hash);
        assert_eq!(target.pilot_executable_byte_count(), exe.len() as u64);

        let root = tempfile::tempdir().unwrap();
        let directory = root.path().join(PRODUCT);
        fs::create_dir(&directory).unwrap();
        let executable = directory.join(EXECUTABLE);
        let uninstaller = directory.join(UNINSTALLER);
        fs::write(&executable, exe).unwrap();
        fs::write(&uninstaller, b"synthetic uninstaller").unwrap();
        let quote = |path: &Path| format!("\"{}\"", path.display()).into();
        let registration = Registration {
            saved_directory: directory.clone(),
            install_location: quote(&directory),
            display_icon: quote(&executable),
            uninstall_string: quote(&uninstaller),
            binary: EXECUTABLE.into(),
            name: PRODUCT.into(),
            version: version.to_string().into(),
            publisher_label: "xlbilling".into(),
        };
        let user = User::current().unwrap();
        let inspect = || {
            InstalledApplication::inspect_paths(
                &registration,
                &directory,
                &executable,
                &user,
                &verified,
            )
        };
        let held = VerifiedPilotSuccessor::finish(inspect().unwrap(), &target).unwrap();
        assert_eq!(held.directory(), directory);
        for path in [&executable, &uninstaller] {
            assert!(fs::OpenOptions::new().write(true).open(path).is_err());
        }
        drop(held);
        fs::write(&uninstaller, b"wrong uninstaller for this exact release").unwrap();
        assert_eq!(inspect().err(), Some(IdentityError::InstalledBytesChanged));

        for wrong_source in [[0; 20], [0x34; 20]] {
            assert_eq!(
                approval(&download, &target, &wrong_source, &version).err(),
                Some(IdentityError::InstallationApprovalRequired)
            );
        }
        for wrong_version in [Version::new(0, 1, 13), Version::new(0, 1, 15)] {
            assert_eq!(
                approval(&download, &target, &source, &wrong_version).err(),
                Some(IdentityError::UnsupportedInstallation)
            );
        }
        let separate = fixture::release(&data);
        let separate_download = verify_bytes(&separate, installer.to_vec()).unwrap();
        assert_eq!(
            approval(&separate_download, &target, &source, &version).err(),
            Some(IdentityError::UnsupportedInstallation)
        );
    }
}
