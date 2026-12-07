//! On-demand check of release availability at the trusted HTTPS origin.

use super::{
    http::{self, FetchError},
    parse_sha256, VerifiedRelease,
};
use reqwest::StatusCode;
use serde::Deserialize;
use std::{error::Error, fmt, time::Duration};
use url::Url;
use uuid::Uuid;

const CONTROL_PATH: &str = "/update-control/v1";
const FORMAT: &str = "xl-billing-update-control/v1";
const MAX_CONTROL_BYTES: usize = 4096;
pub(crate) const CONTROL_DEADLINE: Duration = Duration::from_secs(8);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ControlError {
    Unavailable,
    NotApproved,
    InvalidResponse,
}

impl fmt::Display for ControlError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::Unavailable => "The update service is unavailable.",
            Self::NotApproved => "This update is paused or no longer approved.",
            Self::InvalidResponse => "The update service response could not be verified.",
        })
    }
}

impl Error for ControlError {}

impl From<FetchError> for ControlError {
    fn from(value: FetchError) -> Self {
        match value {
            FetchError::Unavailable => Self::Unavailable,
            FetchError::InvalidResponse => Self::InvalidResponse,
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Approval {
    format: String,
    nonce: String,
    channel: String,
    version: String,
    descriptor_sha256: String,
    paused: bool,
    revoked: bool,
}

/// Call on explicit update requests and again immediately before installer handoff.
/// A network failure, pause, revocation, or changed release all prevent proceeding.
/// There is no cached approval and the client sends no workspace data.
pub async fn check_release_approval(release: &VerifiedRelease) -> Result<(), ControlError> {
    request_release_approval(release).await.map(drop)
}

pub(crate) async fn request_release_approval(
    release: &VerifiedRelease,
) -> Result<Uuid, ControlError> {
    let nonce = Uuid::new_v4();
    let response = http::get(control_url(release, nonce), CONTROL_DEADLINE).await?;
    check_status(response.status())?;
    let body = http::read_no_store(response, MAX_CONTROL_BYTES).await?;
    verify_approval(&body, nonce, release)?;
    Ok(nonce)
}

fn control_url(release: &VerifiedRelease, nonce: Uuid) -> Url {
    let mut url = release.installer_url().clone();
    url.set_path(CONTROL_PATH);
    url.query_pairs_mut()
        .append_pair("channel", &release.channel)
        .append_pair("nonce", &nonce.to_string());
    url
}

fn check_status(status: StatusCode) -> Result<(), ControlError> {
    match status {
        StatusCode::OK => Ok(()),
        StatusCode::NO_CONTENT => Err(ControlError::NotApproved),
        _ => Err(ControlError::Unavailable),
    }
}

fn verify_approval(
    body: &[u8],
    nonce: Uuid,
    release: &VerifiedRelease,
) -> Result<(), ControlError> {
    if body.len() > MAX_CONTROL_BYTES {
        return Err(ControlError::InvalidResponse);
    }
    let approval: Approval =
        serde_json::from_slice(body).map_err(|_| ControlError::InvalidResponse)?;
    if approval.format != FORMAT
        || approval.nonce != nonce.to_string()
        || approval.channel != release.channel
    {
        return Err(ControlError::InvalidResponse);
    }
    if approval.paused
        || approval.revoked
        || approval.version != release.version.to_string()
        || parse_sha256(&approval.descriptor_sha256) != Some(release.descriptor_sha256)
    {
        return Err(ControlError::NotApproved);
    }
    Ok(())
}

#[cfg(all(test, windows, feature = "desktop", feature = "test-support"))]
pub(crate) fn check_fixture_approval(
    release: &VerifiedRelease,
    exchange: impl FnOnce(Uuid) -> Result<Vec<u8>, ControlError>,
) -> Result<Uuid, ControlError> {
    let nonce = Uuid::new_v4();
    verify_approval(&exchange(nonce)?, nonce, release)?;
    Ok(nonce)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::update_preflight::{UpdatePreflight, UpdaterOffer};
    use semver::Version;
    use serde_json::{json, Value};

    const ORIGIN: &str = "https://updates.example.test";
    const URL: &str = "https://updates.example.test/releases/0.1.14/XL-Billing-setup.exe";
    const VERSION: &str = "0.1.14";
    const CHANNEL: &str = "spare-pc";

    fn trust() -> UpdatePreflight {
        UpdatePreflight::new(
            ORIGIN,
            CHANNEL,
            include_str!("../../tests/fixtures/update_preflight/public.key"),
        )
        .unwrap()
    }

    fn release(trust: &UpdatePreflight) -> VerifiedRelease {
        trust
            .verify_release(
                &Version::new(0, 1, 12),
                11,
                include_bytes!("../../tests/fixtures/update_preflight/release.json"),
                include_str!("../../tests/fixtures/update_preflight/release.json.sig"),
                UpdaterOffer {
                    version: VERSION,
                    url: URL,
                    signature: include_str!(
                        "../../tests/fixtures/update_preflight/package.txt.sig"
                    ),
                },
            )
            .unwrap()
    }

    fn approval(nonce: Uuid, release: &VerifiedRelease) -> Value {
        let hash = release
            .descriptor_sha256
            .iter()
            .fold(String::new(), |mut text, byte| {
                use std::fmt::Write;
                write!(text, "{byte:02x}").unwrap();
                text
            });
        json!({
            "format": FORMAT,
            "nonce": nonce.to_string(),
            "channel": CHANNEL,
            "version": VERSION,
            "descriptorSha256": hash,
            "paused": false,
            "revoked": false
        })
    }

    #[test]
    fn request_stays_at_package_origin_and_uses_a_fresh_nonce() {
        let trust = trust();
        let release = release(&trust);
        let first = control_url(&release, Uuid::new_v4());
        let second = control_url(&release, Uuid::new_v4());
        assert_eq!(first.origin(), release.installer_url().origin());
        assert_eq!(first.path(), CONTROL_PATH);
        assert_eq!(first.query_pairs().count(), 2);
        assert_ne!(first, second);
    }

    #[test]
    fn accepts_only_a_fresh_approval_for_the_exact_release() {
        let trust = trust();
        let release = release(&trust);
        let nonce = Uuid::new_v4();
        let body = approval(nonce, &release);
        assert_eq!(
            verify_approval(body.to_string().as_bytes(), nonce, &release),
            Ok(())
        );
        assert_eq!(
            verify_approval(body.to_string().as_bytes(), Uuid::new_v4(), &release),
            Err(ControlError::InvalidResponse)
        );
        for (field, value) in [
            ("paused", json!(true)),
            ("revoked", json!(true)),
            ("version", json!("0.1.15")),
            ("descriptorSha256", json!("00".repeat(32))),
        ] {
            let mut changed = body.clone();
            changed[field] = value;
            assert_eq!(
                verify_approval(changed.to_string().as_bytes(), nonce, &release),
                Err(ControlError::NotApproved)
            );
        }
        assert_eq!(
            verify_approval(&vec![b' '; MAX_CONTROL_BYTES + 1], nonce, &release),
            Err(ControlError::InvalidResponse)
        );
        let mut changed = body.clone();
        changed["channel"] = json!("customer");
        assert_eq!(
            verify_approval(changed.to_string().as_bytes(), nonce, &release),
            Err(ControlError::InvalidResponse)
        );
        let mut incomplete = body;
        incomplete.as_object_mut().unwrap().remove("paused");
        assert_eq!(
            verify_approval(incomplete.to_string().as_bytes(), nonce, &release),
            Err(ControlError::InvalidResponse)
        );
    }

    #[test]
    fn refuses_no_content_redirects_and_errors() {
        assert_eq!(check_status(StatusCode::OK), Ok(()));
        assert_eq!(
            check_status(StatusCode::NO_CONTENT),
            Err(ControlError::NotApproved)
        );
        for status in [
            StatusCode::FOUND,
            StatusCode::PARTIAL_CONTENT,
            StatusCode::SERVICE_UNAVAILABLE,
        ] {
            assert_eq!(check_status(status), Err(ControlError::Unavailable));
        }
    }
}
