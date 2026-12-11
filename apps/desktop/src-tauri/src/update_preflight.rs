//! Offline verification for a candidate Windows updater release.
//!
//! This module verifies release metadata and staged bytes. Its result does not
//! authorize installation. Consent, Authenticode, the workspace backup gate,
//! and a fresh release-control check belong to the install coordinator.

#[cfg(feature = "update-transport")]
pub mod download;
#[cfg(feature = "update-transport")]
mod http;
pub mod installed_target;
#[cfg(all(
    target_arch = "x86_64",
    windows,
    feature = "desktop",
    feature = "update-transport"
))]
pub mod installer_identity;
#[cfg(all(
    windows,
    feature = "desktop",
    feature = "test-support",
    feature = "update-transport"
))]
pub(crate) mod offer_preview;
#[cfg(feature = "update-transport")]
pub mod offer_session;
#[cfg(feature = "update-transport")]
pub mod release_control;
#[cfg(feature = "update-transport")]
pub mod release_feed;

use base64::{engine::general_purpose::STANDARD, Engine};
use minisign_verify::{PublicKey, Signature};
use semver::Version;
use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::{error::Error, fmt, sync::Arc};
use url::{Host, Origin, Url};

const DESCRIPTOR_FORMAT: &str = "xl-billing-update/v1";
const APP_ID: &str = "in.xlbilling.desktop.preview";
const PLATFORM: &str = "windows-x86_64";
const BRIDGE_SCHEMA: u32 = 11;
const MAX_DESCRIPTOR_BYTES: usize = 8 * 1024;
const MAX_SIGNATURE_TEXT: usize = 2048;
pub const MAX_INSTALLER_BYTES: u64 = 32 * 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PreflightError {
    InvalidTrust,
    DescriptorTooLarge,
    DescriptorSignature,
    InvalidDescriptor,
    IneligibleRelease,
    UnsupportedSchema,
    InvalidInstallerUrl,
    InvalidInstallerSize,
    OfferMismatch,
    InstallerSizeMismatch,
    InstallerDigestMismatch,
    InstallerSignature,
}

impl fmt::Display for PreflightError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::InvalidTrust => "Update trust settings are invalid.",
            Self::DescriptorTooLarge => "The release descriptor exceeds its size limit.",
            Self::DescriptorSignature => "The release descriptor signature could not be verified.",
            Self::InvalidDescriptor => "The signed release descriptor is invalid.",
            Self::IneligibleRelease => {
                "The release does not match this application, version or channel."
            }
            Self::UnsupportedSchema => {
                "This release does not support the current workspace schema."
            }
            Self::InvalidInstallerUrl => {
                "The installer URL is outside the approved release location."
            }
            Self::InvalidInstallerSize => "The signed installer size is outside the allowed range.",
            Self::OfferMismatch => "The updater offer differs from the signed release.",
            Self::InstallerSizeMismatch => "The downloaded installer size does not match.",
            Self::InstallerDigestMismatch => "The downloaded installer hash does not match.",
            Self::InstallerSignature => {
                "The installer signature or its signed version could not be verified."
            }
        })
    }
}

impl Error for PreflightError {}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct SignedDescriptor {
    format: String,
    app_id: String,
    version: String,
    channel: String,
    platform: String,
    source_schema: u32,
    target_schema: u32,
    url: String,
    byte_count: u64,
    sha256: String,
}

/// Values returned by the updater feed for the same release.
pub struct UpdaterOffer<'a> {
    pub version: &'a str,
    pub url: &'a str,
    pub signature: &'a str,
}

/// The origin, channel and public key come from trusted app configuration.
pub struct UpdatePreflight {
    origin: Origin,
    channel: String,
    key: Arc<PublicKey>,
}

impl UpdatePreflight {
    pub fn new(
        approved_origin: &str,
        channel: &str,
        tauri_public_key: &str,
    ) -> Result<Self, PreflightError> {
        let origin = Url::parse(approved_origin).map_err(|_| PreflightError::InvalidTrust)?;
        // Require a canonical DNS HTTPS origin, not a URL with path or credentials.
        if !is_release_url(&origin)
            || origin.path() != "/"
            || (approved_origin != origin.as_str()
                && approved_origin != origin.as_str().trim_end_matches('/'))
            || channel.is_empty()
            || channel.len() > 64
            || !channel
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'-')
        {
            return Err(PreflightError::InvalidTrust);
        }
        let key_text = decode_tauri_text(tauri_public_key).ok_or(PreflightError::InvalidTrust)?;
        let key = PublicKey::decode(&key_text).map_err(|_| PreflightError::InvalidTrust)?;
        Ok(Self {
            origin: origin.origin(),
            channel: channel.to_owned(),
            key: Arc::new(key),
        })
    }

    /// Verify the signature over the original JSON bytes before reading any release fields.
    pub fn verify_release(
        &self,
        installed_version: &Version,
        current_schema: u32,
        descriptor_bytes: &[u8],
        descriptor_signature: &str,
        offer: UpdaterOffer<'_>,
    ) -> Result<VerifiedRelease, PreflightError> {
        if descriptor_bytes.len() > MAX_DESCRIPTOR_BYTES {
            return Err(PreflightError::DescriptorTooLarge);
        }
        let signature =
            parse_signature(descriptor_signature).ok_or(PreflightError::DescriptorSignature)?;
        self.key
            .verify(descriptor_bytes, &signature, false)
            .map_err(|_| PreflightError::DescriptorSignature)?;
        let descriptor: SignedDescriptor = serde_json::from_slice(descriptor_bytes)
            .map_err(|_| PreflightError::InvalidDescriptor)?;
        let version =
            Version::parse(&descriptor.version).map_err(|_| PreflightError::InvalidDescriptor)?;
        if descriptor.format != DESCRIPTOR_FORMAT
            || descriptor.app_id != APP_ID
            || descriptor.platform != PLATFORM
            || descriptor.channel != self.channel
            || !version.pre.is_empty()
            || !version.build.is_empty()
            || !installed_version.pre.is_empty()
            || !installed_version.build.is_empty()
            || !version.cmp_precedence(installed_version).is_gt()
        {
            return Err(PreflightError::IneligibleRelease);
        }
        if current_schema != BRIDGE_SCHEMA
            || descriptor.source_schema != current_schema
            || descriptor.target_schema != current_schema
        {
            return Err(PreflightError::UnsupportedSchema);
        }
        let url = Url::parse(&descriptor.url).map_err(|_| PreflightError::InvalidInstallerUrl)?;
        if !is_release_url(&url)
            || url.as_str() != descriptor.url
            || url.origin() != self.origin
            || !is_installer_path(&url, &version)
        {
            return Err(PreflightError::InvalidInstallerUrl);
        }
        if !(1..=MAX_INSTALLER_BYTES).contains(&descriptor.byte_count) {
            return Err(PreflightError::InvalidInstallerSize);
        }
        let sha256 = parse_sha256(&descriptor.sha256).ok_or(PreflightError::InvalidDescriptor)?;
        if offer.version != descriptor.version || offer.url != descriptor.url {
            return Err(PreflightError::OfferMismatch);
        }
        let installer_signature =
            parse_signature(offer.signature).ok_or(PreflightError::InstallerSignature)?;
        Ok(VerifiedRelease {
            key: Arc::clone(&self.key),
            channel: self.channel.clone(),
            descriptor_sha256: Sha256::digest(descriptor_bytes).into(),
            version,
            url,
            byte_count: descriptor.byte_count,
            sha256,
            installer_signature,
            #[cfg(all(windows, feature = "desktop", feature = "test-support"))]
            signed: SignedReleaseBytes {
                descriptor: std::str::from_utf8(descriptor_bytes)
                    .map_err(|_| PreflightError::InvalidDescriptor)?
                    .into(),
                descriptor_signature: descriptor_signature.into(),
                installer_signature: offer.signature.into(),
            },
        })
    }
}

/// Signed release information. The installer bytes still need verification.
pub struct VerifiedRelease {
    key: Arc<PublicKey>,
    channel: String,
    descriptor_sha256: [u8; 32],
    version: Version,
    url: Url,
    byte_count: u64,
    sha256: [u8; 32],
    installer_signature: Signature,
    #[cfg(all(windows, feature = "desktop", feature = "test-support"))]
    pub(crate) signed: SignedReleaseBytes,
}

#[cfg(all(windows, feature = "desktop", feature = "test-support"))]
pub(crate) struct SignedReleaseBytes {
    pub descriptor: String,
    pub descriptor_signature: String,
    pub installer_signature: String,
}

impl VerifiedRelease {
    pub fn version(&self) -> &Version {
        &self.version
    }

    pub fn channel(&self) -> &str {
        &self.channel
    }

    pub fn descriptor_sha256(&self) -> &[u8; 32] {
        &self.descriptor_sha256
    }

    pub fn installer_url(&self) -> &Url {
        &self.url
    }

    /// The downloader must enforce this limit on incoming bytes.
    pub fn installer_byte_count(&self) -> u64 {
        self.byte_count
    }

    #[cfg(all(windows, feature = "desktop", feature = "update-transport"))]
    pub(crate) fn installer_sha256(&self) -> [u8; 32] {
        self.sha256
    }

    pub fn verify_installer(&self, bytes: &[u8]) -> Result<(), PreflightError> {
        if bytes.len() as u64 != self.byte_count {
            return Err(PreflightError::InstallerSizeMismatch);
        }
        if Sha256::digest(bytes)[..] != self.sha256 {
            return Err(PreflightError::InstallerDigestMismatch);
        }
        self.key
            .verify(bytes, &self.installer_signature, false)
            .map_err(|_| PreflightError::InstallerSignature)?;
        let mut versions = self
            .installer_signature
            .trusted_comment()
            .split('\t')
            .filter_map(|field| field.strip_prefix("version:"));
        let expected = self.version.to_string();
        if versions.next() != Some(expected.as_str()) || versions.next().is_some() {
            return Err(PreflightError::InstallerSignature);
        }
        Ok(())
    }
}

fn is_release_url(url: &Url) -> bool {
    url.scheme() == "https"
        && matches!(url.host(), Some(Host::Domain(host)) if host.contains('.') && !host.ends_with('.') && host.split('.').all(|label| !label.is_empty() && !label.starts_with('-') && !label.ends_with('-') && label.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')))
        && url.port_or_known_default() == Some(443)
        && url.username().is_empty()
        && url.password().is_none()
        && url.query().is_none()
        && url.fragment().is_none()
}

fn is_installer_path(url: &Url, version: &Version) -> bool {
    let prefix = format!("/releases/{version}/");
    url.path().strip_prefix(&prefix).is_some_and(|name| {
        name.ends_with("-setup.exe")
            && name.len() > "-setup.exe".len()
            && name.len() <= 128
            && name
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
    })
}

fn decode_tauri_text(encoded: &str) -> Option<String> {
    if encoded.len() > MAX_SIGNATURE_TEXT {
        return None;
    }
    let encoded = encoded.trim();
    String::from_utf8(STANDARD.decode(encoded).ok()?).ok()
}

fn parse_signature(encoded: &str) -> Option<Signature> {
    Signature::decode(&decode_tauri_text(encoded)?).ok()
}

fn parse_sha256(text: &str) -> Option<[u8; 32]> {
    if text.len() != 64 || !text.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return None;
    }
    let mut hash = [0; 32];
    for (i, byte) in hash.iter_mut().enumerate() {
        *byte = u8::from_str_radix(&text[i * 2..i * 2 + 2], 16).ok()?;
    }
    Some(hash)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_single_canonical_release_filename_is_accepted() {
        let version = Version::new(0, 1, 14);
        let valid = Url::parse("https://updates.example.test/releases/0.1.14/XL-Billing-setup.exe")
            .unwrap();
        assert!(is_release_url(&valid));
        assert!(is_installer_path(&valid, &version));
        for path in [
            "/releases/0.1.14/nested/XL-Billing-setup.exe",
            "/releases/0.1.14/XL%2fBilling-setup.exe",
            "/releases/0.1.14/XL%5cBilling-setup.exe",
            "/releases/0.1.14/-setup.exe",
            "/releases/0.1.15/XL-Billing-setup.exe",
            "/releases/0.1.14/XL-Billing.zip",
        ] {
            let url = Url::parse(&format!("https://updates.example.test{path}")).unwrap();
            assert!(!is_installer_path(&url, &version), "{path}");
        }
        for address in [
            "https://127.0.0.1/",
            "https://[::1]/",
            "https://localhost/",
            "https://updates.example.test./",
            "https://updates.example.test:8443/",
            "https://user@updates.example.test/",
            "https://updates.example.test/?x=1",
            "https://updates.example.test/#x",
        ] {
            assert!(!is_release_url(&Url::parse(address).unwrap()), "{address}");
        }
    }

    #[test]
    fn signature_input_is_bounded_before_trimming() {
        assert!(decode_tauri_text(&" ".repeat(MAX_SIGNATURE_TEXT + 1)).is_none());
    }
}
