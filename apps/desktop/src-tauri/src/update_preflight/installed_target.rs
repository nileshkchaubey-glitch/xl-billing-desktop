//! Signed installed-target identity, distinct from installer verification.
//! This opt-in verifier does not authorize restart, publisher trust, execution
//! or checkpoint clearance. The release key must come from native trust config.

use super::{parse_sha256, parse_signature, VerifiedRelease, APP_ID, PLATFORM};
use serde::Deserialize;
use sha2::{Digest, Sha256};

const FORMAT: &str = "xl-billing-installed-target/v1";
const FILE_NAME: &str = "xl-billing-desktop.exe";
const MAX_METADATA_BYTES: usize = 4096;
const MAX_TARGET_BYTES: u64 = 64 * 1024 * 1024;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct TargetMetadata {
    format: String,
    app_id: String,
    version: String,
    channel: String,
    platform: String,
    descriptor_sha256: String,
    file_name: String,
    byte_count: u64,
    sha256: String,
}

/// Exact installed-file identity authenticated by the same release key and
/// bound to the exact verified installer descriptor, not merely a version.
pub struct VerifiedInstalledTarget<'a> {
    release: &'a VerifiedRelease,
    byte_count: u64,
    sha256: [u8; 32],
    #[cfg(all(
        windows,
        feature = "desktop",
        feature = "test-support",
        feature = "update-transport"
    ))]
    pub(crate) signed: (String, String),
}

impl VerifiedRelease {
    pub fn verify_installed_target(
        &self,
        metadata: &[u8],
        signature: &str,
    ) -> Result<VerifiedInstalledTarget<'_>, String> {
        if metadata.len() > MAX_METADATA_BYTES {
            return Err("Installed target metadata exceeds its limit".into());
        }
        let parsed = parse_signature(signature).ok_or("Invalid installed target signature")?;
        self.key
            .verify(metadata, &parsed, false)
            .map_err(|_| "Installed target signature verification failed")?;
        let value: TargetMetadata = serde_json::from_slice(metadata)
            .map_err(|_| "Invalid signed installed target metadata")?;
        if value.format != FORMAT
            || value.app_id != APP_ID
            || value.platform != PLATFORM
            || value.version != self.version().to_string()
            || value.channel != self.channel()
            || parse_sha256(&value.descriptor_sha256).as_ref() != Some(self.descriptor_sha256())
            || value.file_name != FILE_NAME
            || !(1..=MAX_TARGET_BYTES).contains(&value.byte_count)
        {
            return Err("Installed target does not match the verified release".into());
        }
        let sha256 = parse_sha256(&value.sha256).ok_or("Invalid installed target digest")?;
        #[cfg(feature = "update-pilot-qa")]
        if let Some(identity) = self.pilot_identity() {
            if sha256 != identity.installed_exe_sha256 {
                return Err(
                    "Installed target digest conflicts with the signed pilot release".into(),
                );
            }
        }
        Ok(VerifiedInstalledTarget {
            release: self,
            byte_count: value.byte_count,
            sha256,
            #[cfg(all(
                windows,
                feature = "desktop",
                feature = "test-support",
                feature = "update-transport"
            ))]
            signed: (
                std::str::from_utf8(metadata)
                    .map_err(|_| "Invalid installed target metadata")?
                    .into(),
                signature.into(),
            ),
        })
    }
}

impl VerifiedInstalledTarget<'_> {
    pub fn release(&self) -> &VerifiedRelease {
        self.release
    }
    /// Verifies only the bytes of a pilot uninstaller. A native caller must
    /// also pin the file, its parent directory, and the registered installation.
    #[cfg(feature = "update-pilot-qa")]
    pub fn verify_pilot_uninstaller_bytes(&self, bytes: &[u8]) -> Result<(), String> {
        let identity = self
            .release
            .pilot_identity()
            .ok_or("Not a verified pilot release")?;
        if !(1..=MAX_TARGET_BYTES).contains(&(bytes.len() as u64))
            || Sha256::digest(bytes)[..] != identity.installed_uninstaller_sha256
        {
            return Err("Pilot uninstaller size or digest mismatch".into());
        }
        Ok(())
    }

    #[cfg(all(
        target_arch = "x86_64",
        windows,
        feature = "desktop",
        feature = "update-transport",
        feature = "update-pilot-qa"
    ))]
    pub(crate) fn pilot_executable_byte_count(&self) -> u64 {
        self.byte_count
    }
    pub fn verify_bytes(&self, bytes: &[u8]) -> Result<(), String> {
        if bytes.len() as u64 != self.byte_count || Sha256::digest(bytes)[..] != self.sha256 {
            return Err("Installed target size or digest mismatch".into());
        }
        Ok(())
    }
}

#[cfg(windows)]
mod native {
    use super::*;
    use std::{
        fs::{self, File, OpenOptions},
        io::Read,
        os::windows::fs::{MetadataExt, OpenOptionsExt},
        path::Path,
    };

    const REPARSE_POINT: u32 = 0x400;
    const OPEN_REPARSE_POINT: u32 = 0x00200000;
    const SHARE_READ: u32 = 1;

    /// File identity result retaining a read-only Windows handle which denies
    /// write/delete sharing. Not a process identity or installation authority.
    #[must_use]
    pub struct VerifiedTargetFile<'a> {
        target: &'a VerifiedInstalledTarget<'a>,
        _file: File,
    }
    impl VerifiedTargetFile<'_> {
        pub fn release(&self) -> &VerifiedRelease {
            self.target.release()
        }
    }
    impl VerifiedInstalledTarget<'_> {
        /// The directory must be supplied by a trusted native installation
        /// resolver, never by remote metadata or a renderer. No execution.
        pub fn verify_file<'a>(
            &'a self,
            directory: &Path,
        ) -> Result<VerifiedTargetFile<'a>, String> {
            if !directory.is_absolute() {
                return Err("Expected an absolute installed directory".into());
            }
            let meta =
                fs::symlink_metadata(directory).map_err(|_| "Installed directory unavailable")?;
            if !meta.is_dir() || meta.file_attributes() & REPARSE_POINT != 0 {
                return Err("Invalid installed directory".into());
            }
            let directory =
                fs::canonicalize(directory).map_err(|_| "Cannot resolve installed directory")?;
            let mut file = OpenOptions::new()
                .read(true)
                .share_mode(SHARE_READ)
                .custom_flags(OPEN_REPARSE_POINT)
                .open(directory.join(FILE_NAME))
                .map_err(|_| "Cannot open installed target safely")?;
            let meta = file
                .metadata()
                .map_err(|_| "Cannot inspect installed target")?;
            if !meta.is_file()
                || meta.file_attributes() & REPARSE_POINT != 0
                || meta.len() != self.byte_count
            {
                return Err("Invalid installed target file or size".into());
            }
            let mut digest = Sha256::new();
            let mut total = 0u64;
            let mut buffer = [0u8; 64 * 1024];
            loop {
                let n = file
                    .read(&mut buffer)
                    .map_err(|_| "Cannot read installed target")?;
                if n == 0 {
                    break;
                }
                total = total
                    .checked_add(n as u64)
                    .ok_or("Installed target length overflow")?;
                if total > self.byte_count {
                    return Err("Installed target size mismatch".into());
                }
                digest.update(&buffer[..n]);
            }
            if total != self.byte_count || digest.finalize()[..] != self.sha256 {
                return Err("Installed target size or digest mismatch".into());
            }
            Ok(VerifiedTargetFile {
                target: self,
                _file: file,
            })
        }
    }
}
#[cfg(windows)]
pub use native::VerifiedTargetFile;

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::update_preflight::{UpdatePreflight, UpdaterOffer};
    use semver::Version;
    use serde_json::Value;

    pub(crate) fn fixtures() -> Value {
        serde_json::from_str(include_str!(
            "../../tests/fixtures/installed_target/signed.json"
        ))
        .unwrap()
    }
    pub(crate) fn field<'a>(fixture: &'a Value, name: &str) -> &'a str {
        fixture[name].as_str().unwrap()
    }
    pub(crate) fn release(f: &Value) -> VerifiedRelease {
        let result = UpdatePreflight::new(
            "https://updates.example.test",
            "spare-pc",
            field(f, "publicKey"),
        )
        .unwrap()
        .verify_release(
            &Version::new(0, 1, 13),
            11,
            field(f, "release").as_bytes(),
            field(f, "releaseSignature"),
            UpdaterOffer {
                version: "0.1.14",
                url: "https://updates.example.test/releases/0.1.14/XL-Billing-setup.exe",
                signature: field(f, "installerSignature"),
            },
        )
        .unwrap();
        result
            .verify_installer(b"Synthetic installer fixture only\n")
            .unwrap();
        result
    }
    #[test]
    fn installed_target_exact_signed_release_and_bytes() {
        let f = fixtures();
        let release = release(&f);
        let target = release
            .verify_installed_target(
                field(&f, "metadata").as_bytes(),
                field(&f, "metadataSignature"),
            )
            .unwrap();
        assert!(std::ptr::eq(target.release(), &release));
        let bytes = field(&f, "target").as_bytes();
        target.verify_bytes(bytes).unwrap();
        assert!(target.verify_bytes(&bytes[..bytes.len() - 1]).is_err());
        let mut changed = bytes.to_vec();
        changed[0] ^= 1;
        assert!(target.verify_bytes(&changed).is_err());
    }
    #[test]
    fn installed_target_refuses_tampering_and_signed_wrong_release_or_name() {
        let f = fixtures();
        let release = release(&f);
        let original = field(&f, "metadata");
        let signature = field(&f, "metadataSignature");
        assert!(release
            .verify_installed_target(format!("{original} ").as_bytes(), signature)
            .is_err());
        assert!(release
            .verify_installed_target(original.as_bytes(), field(&f, "releaseSignature"))
            .is_err());
        assert!(release
            .verify_installed_target(&vec![b' '; MAX_METADATA_BYTES + 1], signature)
            .is_err());
        let digest: Value = serde_json::from_str(original).unwrap();
        let wrong_release = original.replace(
            digest["descriptorSha256"].as_str().unwrap(),
            &"0".repeat(64),
        );
        let wrong_name = original.replace(FILE_NAME, "../xl-billing-desktop.exe");
        let wrong_version = original.replace("\"version\":\"0.1.14\"", "\"version\":\"0.1.15\"");
        for (metadata, sig) in [
            (wrong_release, "wrongReleaseSignature"),
            (wrong_name, "wrongNameSignature"),
            (wrong_version, "wrongVersionSignature"),
        ] {
            let result = release.verify_installed_target(metadata.as_bytes(), field(&f, sig));
            assert_eq!(
                result.err().as_deref(),
                Some("Installed target does not match the verified release")
            );
        }
    }
    #[cfg(windows)]
    #[test]
    fn installed_target_native_file_identity_retains_read_only_handle() {
        let f = fixtures();
        let release = release(&f);
        let target = release
            .verify_installed_target(
                field(&f, "metadata").as_bytes(),
                field(&f, "metadataSignature"),
            )
            .unwrap();
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(FILE_NAME);
        assert!(target.verify_file(dir.path()).is_err());
        std::fs::write(&path, field(&f, "target")).unwrap();
        let held = target.verify_file(dir.path()).unwrap();
        assert!(std::ptr::eq(held.release(), &release));
        assert!(std::fs::OpenOptions::new().write(true).open(&path).is_err());
        assert!(std::fs::rename(&path, dir.path().join("other.exe")).is_err());
        drop(held);
        let mut bytes = std::fs::read(&path).unwrap();
        bytes[0] ^= 1;
        std::fs::write(&path, &bytes).unwrap();
        assert!(target.verify_file(dir.path()).is_err());
        assert!(target.verify_file(std::path::Path::new(".")).is_err());
    }
}
