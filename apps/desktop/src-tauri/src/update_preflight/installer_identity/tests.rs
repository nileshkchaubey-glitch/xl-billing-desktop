use super::*;
use crate::update_preflight::{download::verify_bytes, installed_target::tests as fixture};
use sha2::{Digest, Sha256};
use std::{ffi::OsString, fs, io, path::PathBuf, process::Command};

fn quote(value: &Path) -> OsString {
    format!("\"{}\"", value.display()).into()
}

struct InstallFixture {
    root: tempfile::TempDir,
    registration: Registration,
    approval: ApprovedInstallation,
}

impl InstallFixture {
    fn new() -> Self {
        let root = tempfile::tempdir().unwrap();
        let directory = root.path().join(PRODUCT);
        fs::create_dir(&directory).unwrap();
        fs::write(directory.join(EXECUTABLE), b"synthetic app").unwrap();
        fs::write(directory.join(UNINSTALLER), b"synthetic uninstaller").unwrap();
        Self {
            root,
            registration: Registration {
                saved_directory: directory.clone(),
                install_location: quote(&directory),
                display_icon: quote(&directory.join(EXECUTABLE)),
                uninstall_string: quote(&directory.join(UNINSTALLER)),
                binary: EXECUTABLE.into(),
                name: PRODUCT.into(),
                version: env!("CARGO_PKG_VERSION").into(),
                publisher_label: "xlbilling".into(),
            },
            approval: ApprovedInstallation {
                executable_sha256: Sha256::digest(b"synthetic app").into(),
                uninstaller_sha256: Sha256::digest(b"synthetic uninstaller").into(),
            },
        }
    }

    fn directory(&self) -> PathBuf {
        self.root.path().join(PRODUCT)
    }

    fn inspect(&self) -> Result<InstalledApplication, IdentityError> {
        let path = self.directory();
        InstalledApplication::inspect_paths(
            &self.registration,
            &path,
            &path.join(EXECUTABLE),
            &User::current().unwrap(),
            &self.approval,
        )
    }
}

#[test]
fn installed_identity_holds_files_and_checks_installed_hashes() {
    let fixture = InstallFixture::new();
    let path = fixture.directory();
    let held = fixture.inspect().unwrap();
    assert_eq!(held.directory(), path);
    for name in [EXECUTABLE, UNINSTALLER] {
        assert!(fs::OpenOptions::new()
            .write(true)
            .open(path.join(name))
            .is_err());
        assert!(fs::rename(path.join(name), path.join("moved.exe")).is_err());
    }
    assert!(fs::rename(&path, fixture.root.path().join("moved")).is_err());
    drop(held);
    fs::write(path.join(UNINSTALLER), b"tampered uninstaller").unwrap();
    assert_eq!(
        fixture.inspect().err(),
        Some(IdentityError::InstalledBytesChanged)
    );
    fs::write(path.join(UNINSTALLER), b"synthetic uninstaller").unwrap();
    fs::write(path.join(EXECUTABLE), b"tampered app").unwrap();
    assert_eq!(
        fixture.inspect().err(),
        Some(IdentityError::InstalledBytesChanged)
    );
}

#[test]
fn installed_identity_refuses_mismatched_registration_and_real_dev_executable() {
    let mut fixture = InstallFixture::new();
    let directory = fixture.directory();
    let executable = directory.join(EXECUTABLE);
    let running = std::env::current_exe().unwrap();
    assert!(PinnedDirectory::open(running.parent().unwrap()).is_ok());
    assert_eq!(
        fixture.registration.check(&directory, &running),
        Err(IdentityError::UnsupportedInstallation)
    );
    fixture.registration.saved_directory = directory.join("..").join(PRODUCT);
    assert_eq!(
        fixture.registration.check(&directory, &executable),
        Err(IdentityError::UnsupportedInstallation)
    );
    fixture.registration.saved_directory.clone_from(&directory);
    fixture.registration.uninstall_string.push(" /S");
    assert_eq!(
        fixture.inspect().err(),
        Some(IdentityError::InvalidRegistration)
    );
    fixture.registration.uninstall_string = quote(&directory.join(UNINSTALLER));
    fixture.registration.version = "0.1.12".into();
    assert_eq!(
        fixture.inspect().err(),
        Some(IdentityError::InvalidRegistration)
    );
}

#[test]
fn native_paths_refuse_junction_alias_hardlink_and_alternate_stream() {
    let fixture = InstallFixture::new();
    let alias = fixture.root.path().join("alias");
    // Paths are passed as separate arguments, inside a disposable directory.
    let status = Command::new("cmd.exe")
        .args(["/d", "/c", "mklink", "/J"])
        .arg(&alias)
        .arg(fixture.directory())
        .output()
        .unwrap();
    assert!(status.status.success(), "junction fixture creation failed");
    assert!(PinnedDirectory::open(&alias).is_err());
    assert!(PinnedDirectory::open(&alias.join("child")).is_err());
    fs::remove_dir(alias).unwrap();
    let directory = fixture.directory();
    fs::hard_link(directory.join(EXECUTABLE), directory.join("hardlink.exe")).unwrap();
    assert_eq!(fixture.inspect().err(), Some(IdentityError::UnsafePath));
    let pinned = PinnedDirectory::open(&directory).unwrap();
    assert_eq!(
        pinned
            .open_file(
                "xl-billing-desktop.exe:alternate",
                &User::current().unwrap()
            )
            .err(),
        Some(IdentityError::UnsafePath)
    );
}

#[test]
fn native_owner_uses_windows_token_and_security_descriptor() -> io::Result<()> {
    let user = User::current().unwrap();
    let temp = tempfile::tempdir()?;
    let owned = PinnedDirectory::open(temp.path()).unwrap();
    owned.check_owner(&user).unwrap();
    // A Windows system volume root is not owned by this standard-user token.
    let system_root = user.local_app_data().unwrap();
    let root = system_root
        .ancestors()
        .find(|path| path.parent().is_none())
        .unwrap();
    // Use a directory below the volume root with an OS-assigned owner. Its
    // actual path comes from the machine, rather than a test-owned fixture.
    let windows_dir = root.join("Windows");
    assert_eq!(
        PinnedDirectory::open(&windows_dir)
            .unwrap()
            .check_owner(&user),
        Err(IdentityError::WrongOwner)
    );
    Ok(())
}

#[test]
fn publisher_checks_signed_download_before_native_trust_and_rejects_unsigned() {
    let data = fixture::fixtures();
    let release = fixture::release(&data);
    let package = b"Synthetic installer fixture only\n";
    let downloaded = verify_bytes(&release, package.to_vec()).unwrap();
    let stage = tempfile::tempdir().unwrap();
    let path = stage.path().join("XL-Billing-setup.exe");
    let approval = ApprovedPublisher {
        certificate_sha256: [1; 32],
    };
    assert_eq!(
        InstalledApplication::inspect(None).err(),
        Some(IdentityError::InstallationApprovalRequired)
    );
    assert_eq!(
        VerifiedInstaller::inspect(stage.path(), &downloaded, None).err(),
        Some(IdentityError::PublisherApprovalRequired)
    );
    fs::write(&path, vec![0; package.len()]).unwrap();
    assert_eq!(
        VerifiedInstaller::inspect_newer(
            stage.path(),
            &downloaded,
            Some(&approval),
            &Version::new(0, 1, 13)
        )
        .err(),
        Some(IdentityError::PackageBytesChanged)
    );
    fs::write(&path, package).unwrap();
    assert_eq!(
        VerifiedInstaller::inspect_newer(
            stage.path(),
            &downloaded,
            Some(&approval),
            &Version::new(0, 1, 13)
        )
        .err(),
        Some(IdentityError::PublisherUntrusted)
    );
    assert_eq!(
        publisher::check_pin([2; 32], &approval),
        Err(IdentityError::PublisherMismatch)
    );
    assert!(publisher::check_pin([1; 32], &approval).is_ok());
}

#[test]
fn restart_stage_checks_exact_successor_version_signed_bytes_and_native_publisher() {
    let data = fixture::fixtures();
    let release = fixture::release(&data);
    let stage = tempfile::tempdir().unwrap();
    let path = stage.path().join("XL-Billing-setup.exe");
    let publisher = ApprovedPublisher {
        certificate_sha256: [1; 32],
    };
    let package = b"Synthetic installer fixture only\n";
    fs::write(&path, package).unwrap();
    assert_eq!(
        VerifiedInstaller::inspect_restart(&path, &release, None).err(),
        Some(IdentityError::PublisherApprovalRequired)
    );
    // The retained signed fixture models the old 0.1.13 -> 0.1.14 release.
    // Its bytes are signed by the fixture release key but not a Windows publisher.
    let running = Version::parse(env!("CARGO_PKG_VERSION")).unwrap();
    if running == *release.version() {
        let wrong = stage.path().join("other.exe");
        fs::write(&wrong, package).unwrap();
        assert_eq!(
            VerifiedInstaller::inspect_restart(&wrong, &release, Some(&publisher)).err(),
            Some(IdentityError::PackageBytesChanged)
        );
        fs::write(&path, vec![0; package.len()]).unwrap();
        assert_eq!(
            VerifiedInstaller::inspect_restart(&path, &release, Some(&publisher)).err(),
            Some(IdentityError::PackageBytesChanged)
        );
        fs::write(&path, package).unwrap();
        assert_eq!(
            VerifiedInstaller::inspect_restart(&path, &release, Some(&publisher)).err(),
            Some(IdentityError::PublisherUntrusted)
        );
        let download = verify_bytes(&release, package.to_vec()).unwrap();
        assert_eq!(
            VerifiedInstaller::inspect(stage.path(), &download, Some(&publisher)).err(),
            Some(IdentityError::UnsupportedInstallation)
        );
    } else {
        assert_eq!(
            VerifiedInstaller::inspect_restart(&path, &release, Some(&publisher)).err(),
            Some(IdentityError::UnsupportedInstallation)
        );
    }
}
