//! Read-only prerequisites for a future Windows NSIS handoff.
//! Policies must come from owner-approved native configuration. Keep the
//! workspace/recovery reservation and require fresh release control separately.
mod files;
#[cfg(feature = "update-pilot-qa")]
mod pilot_successor;
#[cfg(feature = "update-pilot-qa")]
pub use pilot_successor::VerifiedPilotSuccessor;
mod publisher;
mod registration;
#[cfg(feature = "test-support")]
pub(crate) mod staging;
#[cfg(test)]
mod tests;

use super::{download::VerifiedDownload, VerifiedRelease};
use files::{PinnedDirectory, PinnedFile, User};
use registration::Registration;
use semver::Version;
use std::{fmt, path::Path};

const PRODUCT: &str = "XL Billing";
const EXECUTABLE: &str = "xl-billing-desktop.exe";
const UNINSTALLER: &str = "uninstall.exe";
const MAX_INSTALLED_BYTES: u64 = 64 * 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum IdentityError {
    InstallationApprovalRequired,
    PublisherApprovalRequired,
    UnsupportedScope,
    MissingRegistration,
    AmbiguousRegistration,
    InvalidRegistration,
    UnsupportedInstallation,
    UnsafePath,
    WrongOwner,
    InstalledBytesChanged,
    PackageBytesChanged,
    PublisherUntrusted,
    PublisherMismatch,
    RecoveryRequired,
    PendingUpdate,
    StageWriteFailed,
}

impl fmt::Display for IdentityError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::InstallationApprovalRequired => "Installation approval required.",
            Self::PublisherApprovalRequired => "Publisher approval required.",
            Self::UnsupportedScope => "Use a normal Windows user session.",
            Self::MissingRegistration => "Installation registration is missing.",
            Self::AmbiguousRegistration => "Multiple installation records found.",
            Self::InvalidRegistration => "Installation records do not match.",
            Self::UnsupportedInstallation => "This installation is unsupported.",
            Self::UnsafePath => "Cannot verify the update path.",
            Self::WrongOwner => "The update path has a different owner.",
            Self::InstalledBytesChanged => "Installed files do not match.",
            Self::PackageBytesChanged => "The update file does not match.",
            Self::PublisherUntrusted => "Windows could not verify the publisher.",
            Self::PublisherMismatch => "The update publisher is different.",
            Self::RecoveryRequired => "Verify the recovery copy first.",
            Self::PendingUpdate => "An earlier update needs attention.",
            Self::StageWriteFailed => "Could not save the update file.",
        })
    }
}

impl std::error::Error for IdentityError {}

/// Exact payload hashes for the owner-approved, currently installed NSIS
/// release. Provision these from trusted release evidence, never from the
/// current files, renderer, registration or update feed.
pub struct ApprovedInstallation {
    pub executable_sha256: [u8; 32],
    pub uninstaller_sha256: [u8; 32],
}

/// SHA-256 of the exact DER-encoded Authenticode leaf certificate approved by
/// the owner. Certificate rotation requires an independently approved pin.
pub struct ApprovedPublisher {
    pub certificate_sha256: [u8; 32],
}

/// Holds the independently verified registry destination and installed files
/// against ordinary rename, deletion and file writes for the life of the guard.
#[must_use]
pub struct InstalledApplication {
    directory: PinnedDirectory,
    executable: PinnedFile,
    uninstaller: PinnedFile,
    #[cfg(feature = "test-support")]
    approved: ApprovedInstallation,
}

impl InstalledApplication {
    #[cfg(feature = "test-support")]
    pub(crate) fn approved(&self) -> &ApprovedInstallation {
        &self.approved
    }

    pub fn inspect(approved: Option<&ApprovedInstallation>) -> Result<Self, IdentityError> {
        let approved = approved
            .filter(|value| {
                value.executable_sha256 != [0; 32] && value.uninstaller_sha256 != [0; 32]
            })
            .ok_or(IdentityError::InstallationApprovalRequired)?;
        let user = User::current()?;
        let registration = Registration::read(&user)?;
        let running =
            std::env::current_exe().map_err(|_| IdentityError::UnsupportedInstallation)?;
        let result = Self::inspect_paths(
            &registration,
            &user.local_app_data()?.join(PRODUCT),
            &running,
            &user,
            approved,
        )?;
        result.revalidate()?;
        Ok(result)
    }

    /// The only supported handoff destination in this batch is the standard
    /// Tauri current-user installation under the LocalAppData known folder.
    pub fn directory(&self) -> &Path {
        self.directory.path()
    }

    pub fn revalidate(&self) -> Result<(), IdentityError> {
        let user = User::current()?;
        let running =
            std::env::current_exe().map_err(|_| IdentityError::UnsupportedInstallation)?;
        Registration::read(&user)?.check(&user.local_app_data()?.join(PRODUCT), &running)?;
        if running.as_os_str() != self.executable.path().as_os_str() {
            return Err(IdentityError::UnsupportedInstallation);
        }
        self.directory.revalidate()?;
        for file in [&self.executable, &self.uninstaller] {
            file.revalidate(&user)?;
        }
        self.directory.check_owner(&user)
    }

    fn inspect_paths(
        registration: &Registration,
        supported: &Path,
        running: &Path,
        user: &User,
        approved: &ApprovedInstallation,
    ) -> Result<Self, IdentityError> {
        registration.check(supported, running)?;
        let directory = PinnedDirectory::open(supported)?;
        directory.check_owner(user)?;
        let executable = directory.open_file(EXECUTABLE, user)?;
        let uninstaller = directory.open_file(UNINSTALLER, user)?;
        for (file, hash) in [
            (&executable, approved.executable_sha256),
            (&uninstaller, approved.uninstaller_sha256),
        ] {
            if file.sha256(MAX_INSTALLED_BYTES)? != hash {
                return Err(IdentityError::InstalledBytesChanged);
            }
        }
        Ok(Self {
            directory,
            executable,
            uninstaller,
            #[cfg(feature = "test-support")]
            approved: ApprovedInstallation {
                executable_sha256: approved.executable_sha256,
                uninstaller_sha256: approved.uninstaller_sha256,
            },
        })
    }
}

/// Holds the exact staged NSIS bytes verified against the signed download and
/// the Windows-verified publisher. This does not launch or grant handoff.
#[must_use]
pub struct VerifiedInstaller {
    directory: PinnedDirectory,
    file: PinnedFile,
    publisher: ApprovedPublisher,
}

impl VerifiedInstaller {
    #[cfg(feature = "test-support")]
    pub(crate) fn publisher_pin(&self) -> [u8; 32] {
        self.publisher.certificate_sha256
    }

    /// The native stage coordinator supplies its own staging path after
    /// closing all writer handles. The file name comes from the signed release.
    pub fn inspect(
        staging: &Path,
        download: &VerifiedDownload<'_>,
        publisher: Option<&ApprovedPublisher>,
    ) -> Result<Self, IdentityError> {
        let current = Version::parse(env!("CARGO_PKG_VERSION"))
            .map_err(|_| IdentityError::UnsupportedInstallation)?;
        Self::inspect_newer(staging, download, publisher, &current)
    }

    fn inspect_newer(
        staging: &Path,
        download: &VerifiedDownload<'_>,
        publisher: Option<&ApprovedPublisher>,
        current: &Version,
    ) -> Result<Self, IdentityError> {
        let publisher = ApprovedPublisher::require(publisher)?;
        let user = User::current()?;
        let directory = PinnedDirectory::open(staging)?;
        directory.check_owner(&user)?;
        let release = download.release();
        if release.version() <= current {
            return Err(IdentityError::UnsupportedInstallation);
        }
        let name = package_name(download)?;
        let file = directory.open_file(name, &user)?;
        let verified = Self {
            directory,
            file,
            publisher: ApprovedPublisher {
                certificate_sha256: publisher.certificate_sha256,
            },
        };
        verified.check_download(download)?;
        verified.revalidate()?;
        verified.check_download(download)?;
        Ok(verified)
    }

    /// Successor-side read-only verification of the persisted staged package.
    /// Unlike initial inspection the release must equal the running build,
    /// not be newer. The sealed checkpoint is not itself publisher approval.
    pub(crate) fn inspect_restart(
        staged_path: &Path,
        release: &VerifiedRelease,
        publisher: Option<&ApprovedPublisher>,
    ) -> Result<Self, IdentityError> {
        let publisher = ApprovedPublisher::require(publisher)?;
        let running = Version::parse(env!("CARGO_PKG_VERSION"))
            .map_err(|_| IdentityError::UnsupportedInstallation)?;
        if release.version() != &running {
            return Err(IdentityError::UnsupportedInstallation);
        }
        let name = release
            .installer_url()
            .path_segments()
            .and_then(Iterator::last)
            .ok_or(IdentityError::PackageBytesChanged)?;
        if staged_path.file_name().and_then(|value| value.to_str()) != Some(name) {
            return Err(IdentityError::PackageBytesChanged);
        }
        let user = User::current()?;
        let directory =
            PinnedDirectory::open(staged_path.parent().ok_or(IdentityError::UnsafePath)?)?;
        directory.check_owner(&user)?;
        let file = directory.open_file(name, &user)?;
        let verified = Self {
            directory,
            file,
            publisher: ApprovedPublisher {
                certificate_sha256: publisher.certificate_sha256,
            },
        };
        verified.check_release(release)?;
        verified.revalidate()?;
        verified.check_release(release)?;
        Ok(verified)
    }

    fn check_release(&self, release: &VerifiedRelease) -> Result<(), IdentityError> {
        let bytes = self
            .file
            .read_bounded(release.installer_byte_count())
            .map_err(|_| IdentityError::PackageBytesChanged)?;
        release
            .verify_installer(&bytes)
            .map_err(|_| IdentityError::PackageBytesChanged)
    }

    pub fn revalidate(&self) -> Result<(), IdentityError> {
        let user = User::current()?;
        self.directory.revalidate()?;
        self.directory.check_owner(&user)?;
        self.file.revalidate(&user)?;
        publisher::check_pin(publisher::trusted_leaf(&self.file)?, &self.publisher)?;
        self.file.revalidate(&user)
    }

    fn check_download(&self, download: &VerifiedDownload<'_>) -> Result<(), IdentityError> {
        let bytes = self
            .file
            .read_bounded(download.release().installer_byte_count())
            .map_err(|_| IdentityError::PackageBytesChanged)?;
        if bytes != download.bytes() {
            return Err(IdentityError::PackageBytesChanged);
        }
        Ok(())
    }
}

impl ApprovedPublisher {
    pub(crate) fn require(value: Option<&Self>) -> Result<&Self, IdentityError> {
        value
            .filter(|identity| identity.certificate_sha256 != [0; 32])
            .ok_or(IdentityError::PublisherApprovalRequired)
    }
}

fn package_name<'a>(download: &VerifiedDownload<'a>) -> Result<&'a str, IdentityError> {
    download
        .release()
        .installer_url()
        .path_segments()
        .and_then(|mut segments| segments.next_back())
        .ok_or(IdentityError::PackageBytesChanged)
}
