//! Fetch and verify signed offer metadata from a trusted release origin.

use super::{
    http::{self, FetchError},
    PreflightError, UpdatePreflight, UpdaterOffer, VerifiedRelease, MAX_DESCRIPTOR_BYTES,
};
use base64::{engine::general_purpose::STANDARD, Engine};
use reqwest::StatusCode;
use semver::Version;
use serde::Deserialize;
use std::{error::Error, fmt, time::Duration};
use url::Url;

const FEED_PATH: &str = "/update-feed/v1";
const FORMAT: &str = "xl-billing-update-feed/v1";
const MAX_FEED_BYTES: usize = 20 * 1024;
const MAX_ENCODED_DESCRIPTOR_BYTES: usize = MAX_DESCRIPTOR_BYTES.div_ceil(3) * 4;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FeedError {
    Unavailable,
    InvalidResponse,
    Unverified(PreflightError),
}

impl From<FetchError> for FeedError {
    fn from(value: FetchError) -> Self {
        match value {
            FetchError::Unavailable => Self::Unavailable,
            FetchError::InvalidResponse => Self::InvalidResponse,
        }
    }
}

impl fmt::Display for FeedError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Unavailable => f.write_str("The update feed is unavailable."),
            Self::InvalidResponse => f.write_str("The update feed response is invalid."),
            Self::Unverified(error) => fmt::Display::fmt(error, f),
        }
    }
}

impl Error for FeedError {}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct FeedEnvelope {
    format: String,
    descriptor_base64: String,
    descriptor_signature: String,
    version: String,
    url: String,
    signature: String,
}

pub struct UpdateFeed {
    verifier: UpdatePreflight,
    endpoint: Url,
}

impl UpdateFeed {
    /// Supply trusted native configuration from the build.
    pub fn new(
        approved_origin: &str,
        channel: &str,
        public_key: &str,
    ) -> Result<Self, PreflightError> {
        let verifier = UpdatePreflight::new(approved_origin, channel, public_key)?;
        let mut endpoint = Url::parse(approved_origin).map_err(|_| PreflightError::InvalidTrust)?;
        endpoint.set_path(FEED_PATH);
        Ok(Self { verifier, endpoint })
    }

    /// Fetch candidate metadata on demand. Downloads and install approval are
    /// separate. An HTTP 204 with no-store indicates no offer.
    pub async fn check(
        &self,
        installed_version: &Version,
        current_schema: u32,
    ) -> Result<Option<VerifiedRelease>, FeedError> {
        let response =
            http::get(self.request_url(installed_version), Duration::from_secs(8)).await?;
        let limit = response_limit(response.status())?;
        let body = http::read_no_store(response, limit.unwrap_or(0)).await?;
        match limit {
            Some(_) => self
                .verify_response(installed_version, current_schema, &body)
                .map(Some),
            None => Ok(None),
        }
    }

    fn request_url(&self, installed_version: &Version) -> Url {
        let mut url = self.endpoint.clone();
        url.query_pairs_mut()
            .append_pair("channel", &self.verifier.channel)
            .append_pair("installedVersion", &installed_version.to_string());
        url
    }

    pub(super) fn verify_response(
        &self,
        installed_version: &Version,
        current_schema: u32,
        body: &[u8],
    ) -> Result<VerifiedRelease, FeedError> {
        if body.len() > MAX_FEED_BYTES {
            return Err(FeedError::InvalidResponse);
        }
        let envelope: FeedEnvelope =
            serde_json::from_slice(body).map_err(|_| FeedError::InvalidResponse)?;
        if envelope.format != FORMAT
            || envelope.descriptor_base64.len() > MAX_ENCODED_DESCRIPTOR_BYTES
        {
            return Err(FeedError::InvalidResponse);
        }
        let descriptor = STANDARD
            .decode(envelope.descriptor_base64)
            .map_err(|_| FeedError::InvalidResponse)?;
        self.verifier
            .verify_release(
                installed_version,
                current_schema,
                &descriptor,
                &envelope.descriptor_signature,
                UpdaterOffer {
                    version: &envelope.version,
                    url: &envelope.url,
                    signature: &envelope.signature,
                },
            )
            .map_err(FeedError::Unverified)
    }
}

fn response_limit(status: StatusCode) -> Result<Option<usize>, FeedError> {
    match status {
        StatusCode::OK => Ok(Some(MAX_FEED_BYTES)),
        StatusCode::NO_CONTENT => Ok(None),
        _ => Err(FeedError::Unavailable),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{json, Value};

    const ORIGIN: &str = "https://updates.example.test";
    const CHANNEL: &str = "spare-pc";
    const PUBLIC_KEY: &str = include_str!("../../tests/fixtures/update_preflight/public.key");
    const DESCRIPTOR: &[u8] = include_bytes!("../../tests/fixtures/update_preflight/release.json");
    const VERSION: &str = "0.1.14";
    const URL: &str = "https://updates.example.test/releases/0.1.14/XL-Billing-setup.exe";

    fn envelope() -> Value {
        json!({
            "format": FORMAT,
            "descriptorBase64": STANDARD.encode(DESCRIPTOR),
            "descriptorSignature": include_str!("../../tests/fixtures/update_preflight/release.json.sig"),
            "version": VERSION,
            "url": URL,
            "signature": include_str!("../../tests/fixtures/update_preflight/package.txt.sig"),
        })
    }

    #[test]
    fn request_uses_the_pinned_origin_and_only_channel_and_public_version() {
        let feed = UpdateFeed::new(ORIGIN, CHANNEL, PUBLIC_KEY).unwrap();
        let url = feed.request_url(&Version::new(0, 1, 12));
        assert_eq!(url.origin(), feed.verifier.origin);
        assert_eq!(url.path(), FEED_PATH);
        assert_eq!(
            url.query(),
            Some("channel=spare-pc&installedVersion=0.1.12")
        );
        for origin in [
            "http://updates.example.test",
            "https://updates.example.test:8443",
            "https://updates.example.test/path",
            "https://updates.example.test/?extra=1",
        ] {
            assert!(matches!(
                UpdateFeed::new(origin, CHANNEL, PUBLIC_KEY),
                Err(PreflightError::InvalidTrust)
            ));
        }
    }

    #[test]
    fn only_complete_metadata_or_no_offer_status_is_accepted() {
        assert_eq!(response_limit(StatusCode::OK), Ok(Some(MAX_FEED_BYTES)));
        assert_eq!(response_limit(StatusCode::NO_CONTENT), Ok(None));
        for status in [
            StatusCode::FOUND,
            StatusCode::TEMPORARY_REDIRECT,
            StatusCode::PARTIAL_CONTENT,
            StatusCode::NOT_MODIFIED,
            StatusCode::SERVICE_UNAVAILABLE,
        ] {
            assert_eq!(response_limit(status), Err(FeedError::Unavailable));
        }
    }

    #[test]
    fn valid_envelope_yields_verified_package_identity() {
        let feed = UpdateFeed::new(ORIGIN, CHANNEL, PUBLIC_KEY).unwrap();
        let body = envelope().to_string();
        let release = feed
            .verify_response(&Version::new(0, 1, 12), 11, body.as_bytes())
            .unwrap();
        assert_eq!(release.version.to_string(), VERSION);
        assert_eq!(release.installer_url().as_str(), URL);
        release
            .verify_installer(include_bytes!(
                "../../tests/fixtures/update_preflight/package.txt"
            ))
            .unwrap();
        assert!(matches!(
            feed.verify_response(&Version::new(0, 1, 14), 11, body.as_bytes()),
            Err(FeedError::Unverified(PreflightError::IneligibleRelease))
        ));
    }

    #[test]
    fn malformed_or_substituted_feed_cannot_produce_an_offer() {
        let feed = UpdateFeed::new(ORIGIN, CHANNEL, PUBLIC_KEY).unwrap();
        assert!(matches!(
            feed.verify_response(&Version::new(0, 1, 13), 11, &vec![b' '; MAX_FEED_BYTES + 1]),
            Err(FeedError::InvalidResponse)
        ));
        for (field, replacement, error) in [
            ("format", json!("unexpected"), FeedError::InvalidResponse),
            ("descriptorBase64", json!("!"), FeedError::InvalidResponse),
            (
                "descriptorBase64",
                json!("A".repeat(MAX_ENCODED_DESCRIPTOR_BYTES + 4)),
                FeedError::InvalidResponse,
            ),
            (
                "descriptorBase64",
                json!(STANDARD.encode([DESCRIPTOR, b" "].concat())),
                FeedError::Unverified(PreflightError::DescriptorSignature),
            ),
            (
                "url",
                json!("https://different.example.test/installer-setup.exe"),
                FeedError::Unverified(PreflightError::OfferMismatch),
            ),
            (
                "version",
                json!("0.1.15"),
                FeedError::Unverified(PreflightError::OfferMismatch),
            ),
            (
                "signature",
                json!("!"),
                FeedError::Unverified(PreflightError::InstallerSignature),
            ),
        ] {
            let mut body = envelope();
            body[field] = replacement;
            assert!(
                matches!(feed.verify_response(&Version::new(0, 1, 12), 11, body.to_string().as_bytes()), Err(found) if found == error),
                "{field}"
            );
        }
    }
}
