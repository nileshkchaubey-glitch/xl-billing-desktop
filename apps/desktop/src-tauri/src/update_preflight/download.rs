//! Bounded, explicitly requested download of a verified release.
//!
//! Downloaded bytes are not an installation authorization. The native
//! coordinator must separately enforce consent, disk and backup ownership,
//! publisher trust and a fresh release-control check before handoff.

use super::{http, release_control, PreflightError, VerifiedRelease};
use reqwest::StatusCode;
use std::{error::Error, fmt, time::Duration};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DownloadError {
    Approval(release_control::ControlError),
    Unavailable,
    InvalidResponse,
    Unverified(PreflightError),
}

impl fmt::Display for DownloadError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Approval(error) => fmt::Display::fmt(error, f),
            Self::Unavailable => f.write_str("The update download is unavailable."),
            Self::InvalidResponse => f.write_str("The update download response is invalid."),
            Self::Unverified(error) => fmt::Display::fmt(error, f),
        }
    }
}

impl Error for DownloadError {}

impl From<http::FetchError> for DownloadError {
    fn from(error: http::FetchError) -> Self {
        match error {
            http::FetchError::Unavailable => Self::Unavailable,
            http::FetchError::InvalidResponse => Self::InvalidResponse,
        }
    }
}

/// Opaque in-memory artifact bound to the exact signed release. No execution,
/// filesystem write, cached approval or production configuration is provided.
pub struct VerifiedDownload<'a> {
    release: &'a VerifiedRelease,
    bytes: Vec<u8>,
}

impl<'a> VerifiedDownload<'a> {
    pub fn release(&self) -> &'a VerifiedRelease {
        self.release
    }

    pub fn bytes(&self) -> &[u8] {
        &self.bytes
    }
}

/// Only call from an explicit, native-authorized update request. The approval
/// here is for download only; recheck it immediately before future handoff.
pub async fn download<'a>(
    consent: &'a super::offer_session::Consent<'_>,
) -> Result<VerifiedDownload<'a>, DownloadError> {
    consent
        .claim_download()
        .map_err(|_| DownloadError::Unavailable)?;
    let release = consent.release();
    release_control::check_release_approval(release)
        .await
        .map_err(DownloadError::Approval)?;
    let response = http::get(release.installer_url().clone(), Duration::from_secs(120)).await?;
    let limit = response_limit(response.status(), response.content_length(), release)?;
    let bytes = http::read_no_store(response, limit).await?;
    consent
        .ensure_current()
        .map_err(|_| DownloadError::Unavailable)?;
    verify_bytes(release, bytes)
}

fn response_limit(
    status: StatusCode,
    length: Option<u64>,
    release: &VerifiedRelease,
) -> Result<usize, DownloadError> {
    if status != StatusCode::OK {
        return Err(DownloadError::Unavailable);
    }
    let size = release.installer_byte_count();
    if length.is_some_and(|length| length != size) {
        return Err(DownloadError::InvalidResponse);
    }
    usize::try_from(size).map_err(|_| DownloadError::InvalidResponse)
}

pub(crate) fn verify_bytes(
    release: &VerifiedRelease,
    bytes: Vec<u8>,
) -> Result<VerifiedDownload<'_>, DownloadError> {
    release
        .verify_installer(&bytes)
        .map_err(DownloadError::Unverified)?;
    Ok(VerifiedDownload { release, bytes })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::update_preflight::{UpdatePreflight, UpdaterOffer};
    use semver::Version;

    const PACKAGE: &[u8] = include_bytes!("../../tests/fixtures/update_preflight/package.txt");

    fn release() -> VerifiedRelease {
        UpdatePreflight::new(
            "https://updates.example.test",
            "spare-pc",
            include_str!("../../tests/fixtures/update_preflight/public.key"),
        )
        .unwrap()
        .verify_release(
            &Version::new(0, 1, 13),
            11,
            include_bytes!("../../tests/fixtures/update_preflight/release.json"),
            include_str!("../../tests/fixtures/update_preflight/release.json.sig"),
            UpdaterOffer {
                version: "0.1.14",
                url: "https://updates.example.test/releases/0.1.14/XL-Billing-setup.exe",
                signature: include_str!("../../tests/fixtures/update_preflight/package.txt.sig"),
            },
        )
        .unwrap()
    }

    #[test]
    fn exact_signed_package_produces_bound_artifact() {
        let release = release();
        let verified = verify_bytes(&release, PACKAGE.to_vec()).unwrap();
        assert!(std::ptr::eq(verified.release(), &release));
        assert_eq!(verified.bytes(), PACKAGE);
    }

    #[test]
    fn incomplete_or_modified_bytes_never_produce_artifact() {
        let release = release();
        assert_eq!(
            verify_bytes(&release, PACKAGE[..PACKAGE.len() - 1].to_vec()).err(),
            Some(DownloadError::Unverified(
                PreflightError::InstallerSizeMismatch
            ))
        );
        let mut changed = PACKAGE.to_vec();
        changed[0] ^= 1;
        assert_eq!(
            verify_bytes(&release, changed).err(),
            Some(DownloadError::Unverified(
                PreflightError::InstallerDigestMismatch
            ))
        );
    }

    #[test]
    fn refuses_redirect_partial_and_wrong_declared_size() {
        let release = release();
        let expected = PACKAGE.len() as u64;
        assert_eq!(
            response_limit(StatusCode::OK, None, &release),
            Ok(PACKAGE.len())
        );
        assert_eq!(
            response_limit(StatusCode::OK, Some(expected), &release),
            Ok(PACKAGE.len())
        );
        for size in [0, expected - 1, expected + 1, u64::MAX] {
            assert_eq!(
                response_limit(StatusCode::OK, Some(size), &release),
                Err(DownloadError::InvalidResponse)
            );
        }
        for status in [
            StatusCode::FOUND,
            StatusCode::PARTIAL_CONTENT,
            StatusCode::NO_CONTENT,
            StatusCode::SERVICE_UNAVAILABLE,
        ] {
            assert_eq!(
                response_limit(status, None, &release),
                Err(DownloadError::Unavailable)
            );
        }
    }
}
