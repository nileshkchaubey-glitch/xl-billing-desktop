use super::{
    files::{self, PinnedDirectory, PinnedFile, User},
    package_name, IdentityError,
};
use crate::update_preflight::download::VerifiedDownload;
use std::{io::Write, path::Path};
use uuid::Uuid;

/// Drop the package pin before cleanup, and the package before its directory.
pub(crate) struct NativeStage {
    package: Option<(PinnedFile, files::OwnedEntry)>,
    directory: PinnedDirectory,
    _directory_entry: files::OwnedEntry,
}

impl NativeStage {
    pub(crate) fn create(parent: &StagingDirectory) -> Result<Self, IdentityError> {
        parent.0.revalidate()?;
        let name = format!("XL-Billing-Update-Stage-{}", Uuid::new_v4());
        let entry = parent.0.create_stage_directory(&name)?;
        let directory = PinnedDirectory::open(entry.path())?;
        directory.check_owner(&User::current()?)?;
        directory.matches_owned(&entry)?;
        Ok(Self {
            package: None,
            directory,
            _directory_entry: entry,
        })
    }

    pub(crate) fn path(&self) -> &Path {
        self.directory.path()
    }

    pub(crate) fn preserve(&mut self) {
        if let Some((_, entry)) = &mut self.package {
            entry.preserve();
        }
        self._directory_entry.preserve();
    }

    pub(crate) fn write(&mut self, download: &VerifiedDownload<'_>) -> Result<(), IdentityError> {
        let release = download.release();
        release
            .verify_installer(download.bytes())
            .map_err(|_| IdentityError::PackageBytesChanged)?;
        self.write_package(package_name(download)?, |writer| {
            writer.write_all(download.bytes())
        })?;
        self.revalidate(download)
    }

    fn write_package(
        &mut self,
        name: &str,
        write: impl FnOnce(&mut std::fs::File) -> std::io::Result<()>,
    ) -> Result<(), IdentityError> {
        if self.package.is_some() {
            return Err(IdentityError::UnsafePath);
        }
        let owned = self.directory.write_stage_file(name, write)?;
        let pinned = self.directory.open_file(name, &User::current()?)?;
        pinned.matches_owned(&owned)?;
        self.package = Some((pinned, owned));
        Ok(())
    }

    pub(crate) fn revalidate(&self, download: &VerifiedDownload<'_>) -> Result<(), IdentityError> {
        let user = User::current()?;
        self.directory.revalidate()?;
        self.directory.check_owner(&user)?;
        let (file, owned) = self
            .package
            .as_ref()
            .ok_or(IdentityError::PackageBytesChanged)?;
        file.revalidate(&user)?;
        file.matches_owned(owned)?;
        let release = download.release();
        let bytes = file
            .read_bounded(release.installer_byte_count())
            .map_err(|_| IdentityError::PackageBytesChanged)?;
        release
            .verify_installer(&bytes)
            .map_err(|_| IdentityError::PackageBytesChanged)
    }
}

pub(crate) struct StagingDirectory(PinnedDirectory);

impl StagingDirectory {
    pub(crate) fn local_app_data() -> Result<Self, IdentityError> {
        let user = User::current()?;
        let parent = Self::open(&user.local_app_data()?)?;
        parent.0.check_owner(&user)?;
        Ok(parent)
    }

    pub(crate) fn open(path: &Path) -> Result<Self, IdentityError> {
        PinnedDirectory::open(path).map(Self)
    }

    pub(crate) fn checked_path(&self) -> Result<&Path, IdentityError> {
        self.0.revalidate()?;
        Ok(self.0.path())
    }
}

#[cfg(test)]
mod tests;
