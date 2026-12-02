//! Pure safety policy for automatic updates.
//!
//! This module only *decides*. It performs no network access, no file access
//! and never starts an installer, so it is safe to unit test and cannot change
//! billing data. Updates are **disabled by default**: `UpdateConfig::default()`
//! refuses everything until the owner approves activation, signing and hosting.
//!
//! What this module does NOT do (the native updater/signing layer must):
//! * verify the publisher signature cryptographically (it only requires a
//!   well-formed signature to be present);
//! * download files or run the installer.

use sha2::{Digest, Sha256};
use std::cmp::Ordering;
use std::fmt;

/// Largest feed document accepted. Prevents a hostile or broken feed from
/// exhausting memory.
pub const MAX_MANIFEST_BYTES: usize = 64 * 1024;
/// Platform key used inside the manifest.
pub const WINDOWS_PLATFORM: &str = "windows-x86_64";

// ---------------------------------------------------------------- versions

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct SemVer {
    pub major: u64,
    pub minor: u64,
    pub patch: u64,
}

impl SemVer {
    /// Strict `MAJOR.MINOR.PATCH`. Pre-release and build suffixes are
    /// rejected so a test build can never be offered to the shop.
    pub fn parse(value: &str) -> Result<Self, UpdateRejection> {
        let invalid = || UpdateRejection::InvalidVersion(value.chars().take(32).collect());
        let mut parts = value.split('.');
        let mut next = || -> Result<u64, UpdateRejection> {
            let part = parts.next().ok_or_else(invalid)?;
            let valid = !part.is_empty()
                && part.len() <= 9
                && part.bytes().all(|byte| byte.is_ascii_digit())
                && (part == "0" || !part.starts_with('0'));
            if !valid {
                return Err(invalid());
            }
            part.parse::<u64>().map_err(|_| invalid())
        };
        let version = SemVer {
            major: next()?,
            minor: next()?,
            patch: next()?,
        };
        if parts.next().is_some() {
            return Err(invalid());
        }
        Ok(version)
    }
}

impl fmt::Display for SemVer {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}.{}.{}", self.major, self.minor, self.patch)
    }
}

// --------------------------------------------------------------- rejection

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum UpdateRejection {
    Disabled,
    ManifestTooLarge,
    ManifestMalformed(String),
    InvalidVersion(String),
    NoWindowsPackage,
    InsecureUrl(String),
    HostNotAllowed(String),
    InvalidHash,
    MissingSignature,
    InvalidSize,
    Halted(String),
    VersionBlocked(String),
    Downgrade { current: String, offered: String },
    SchemaDowngrade { current: i64, offered: i64 },
    NeedsIntermediate { required: String },
    DownloadSizeMismatch { expected: u64, actual: u64 },
    DownloadHashMismatch,
}

impl fmt::Display for UpdateRejection {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        use UpdateRejection::*;
        match self {
            Disabled => write!(f, "Automatic updates are switched off."),
            ManifestTooLarge => write!(f, "Update information is too large and was ignored."),
            ManifestMalformed(why) => write!(f, "Update information is not valid: {why}"),
            InvalidVersion(v) => write!(f, "Version \"{v}\" is not a plain MAJOR.MINOR.PATCH number."),
            NoWindowsPackage => write!(f, "This update has no Windows installer."),
            InsecureUrl(why) => write!(f, "Installer address was refused: {why}"),
            HostNotAllowed(host) => write!(f, "Installer host \"{host}\" is not on the approved list."),
            InvalidHash => write!(f, "Installer checksum is missing or malformed."),
            MissingSignature => write!(f, "Installer signature is missing."),
            InvalidSize => write!(f, "Installer size is missing or unreasonable."),
            Halted(reason) => write!(f, "Updates were paused by the publisher: {reason}"),
            VersionBlocked(v) => write!(f, "Version {v} has been withdrawn."),
            Downgrade { current, offered } => write!(
                f,
                "Offered version {offered} is not newer than installed {current}."
            ),
            SchemaDowngrade { current, offered } => write!(
                f,
                "Update would lower the data format ({current} to {offered}); refused to protect billing data."
            ),
            NeedsIntermediate { required } => write!(
                f,
                "Install version {required} first; this update cannot be applied directly."
            ),
            DownloadSizeMismatch { expected, actual } => write!(
                f,
                "Downloaded file size {actual} does not match the expected {expected}."
            ),
            DownloadHashMismatch => write!(f, "Downloaded file checksum does not match."),
        }
    }
}

impl std::error::Error for UpdateRejection {}

// ------------------------------------------------------------------ config

/// Owner-controlled settings. Everything defaults to the safest value.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UpdateConfig {
    /// Master switch. `false` until the owner approves activation.
    pub enabled: bool,
    /// Lower-case host names the installer may be fetched from. Empty means
    /// nothing is allowed.
    pub allowed_hosts: Vec<String>,
    /// A verified backup must be at least this recent relative to the latest write.
    pub require_backup_after_last_write: bool,
    /// Installer size ceiling (bytes).
    pub max_installer_bytes: u64,
}

impl Default for UpdateConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            allowed_hosts: Vec::new(),
            require_backup_after_last_write: true,
            max_installer_bytes: 200 * 1024 * 1024,
        }
    }
}

// ---------------------------------------------------------------- manifest

#[derive(Debug, Clone, PartialEq, Eq, serde::Deserialize)]
pub struct RawPackage {
    pub url: String,
    pub sha256: String,
    pub signature: String,
    pub size: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, serde::Deserialize)]
pub struct RawManifest {
    pub version: String,
    #[serde(default)]
    pub notes: String,
    /// Data-format (SQLite schema) version the new app will use.
    pub schema_version: i64,
    /// Lowest installed version allowed to upgrade directly to this one.
    #[serde(default)]
    pub min_from_version: Option<String>,
    /// Emergency stop: when true no one may install anything.
    #[serde(default)]
    pub halt: bool,
    #[serde(default)]
    pub halt_reason: String,
    /// Versions the publisher has withdrawn.
    #[serde(default)]
    pub blocked_versions: Vec<String>,
    #[serde(default)]
    pub platforms: std::collections::BTreeMap<String, RawPackage>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Package {
    pub url: String,
    pub sha256: String,
    pub signature: String,
    pub size: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UpdateManifest {
    pub version: SemVer,
    pub notes: String,
    pub schema_version: i64,
    pub min_from_version: Option<SemVer>,
    pub halt: Option<String>,
    pub blocked_versions: Vec<SemVer>,
    pub package: Package,
}

impl UpdateManifest {
    /// Parse and fully validate a feed document for this machine.
    pub fn parse(json: &str, config: &UpdateConfig) -> Result<Self, UpdateRejection> {
        if json.len() > MAX_MANIFEST_BYTES {
            return Err(UpdateRejection::ManifestTooLarge);
        }
        let raw: RawManifest = serde_json::from_str(json)
            .map_err(|error| UpdateRejection::ManifestMalformed(error.to_string()))?;
        let version = SemVer::parse(&raw.version)?;
        let min_from_version = raw
            .min_from_version
            .as_deref()
            .map(SemVer::parse)
            .transpose()?;
        let blocked_versions = raw
            .blocked_versions
            .iter()
            .map(|value| SemVer::parse(value))
            .collect::<Result<Vec<_>, _>>()?;
        if raw.schema_version < 1 {
            return Err(UpdateRejection::ManifestMalformed(
                "schema_version must be 1 or more".into(),
            ));
        }
        let halt = raw.halt.then(|| {
            if raw.halt_reason.trim().is_empty() {
                "no reason given".to_string()
            } else {
                raw.halt_reason.chars().take(200).collect()
            }
        });
        // A halted feed is still valid to read (so we can show the reason),
        // but it has no usable package requirement.
        let package = raw
            .platforms
            .get(WINDOWS_PLATFORM)
            .ok_or(UpdateRejection::NoWindowsPackage)?;
        let package = validate_package(package, config)?;
        Ok(Self {
            version,
            notes: raw.notes.chars().take(2000).collect(),
            schema_version: raw.schema_version,
            min_from_version,
            halt,
            blocked_versions,
            package,
        })
    }
}

fn validate_package(raw: &RawPackage, config: &UpdateConfig) -> Result<Package, UpdateRejection> {
    let url = url::Url::parse(&raw.url)
        .map_err(|_| UpdateRejection::InsecureUrl("not a valid address".into()))?;
    if url.scheme() != "https" {
        return Err(UpdateRejection::InsecureUrl("only https is allowed".into()));
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err(UpdateRejection::InsecureUrl(
            "addresses with embedded credentials are not allowed".into(),
        ));
    }
    if url.fragment().is_some() {
        return Err(UpdateRejection::InsecureUrl("unexpected fragment".into()));
    }
    let host = match url.host() {
        Some(url::Host::Domain(domain)) => domain.to_ascii_lowercase(),
        Some(_) => {
            return Err(UpdateRejection::InsecureUrl(
                "numeric addresses are not allowed".into(),
            ))
        }
        None => return Err(UpdateRejection::InsecureUrl("no host".into())),
    };
    if !config
        .allowed_hosts
        .iter()
        .any(|allowed| allowed.eq_ignore_ascii_case(&host))
    {
        return Err(UpdateRejection::HostNotAllowed(host));
    }
    let sha256 = raw.sha256.trim().to_ascii_lowercase();
    if sha256.len() != 64 || !sha256.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return Err(UpdateRejection::InvalidHash);
    }
    let signature = raw.signature.trim();
    if signature.is_empty() || signature.len() > 4096 {
        return Err(UpdateRejection::MissingSignature);
    }
    if raw.size == 0 || raw.size > config.max_installer_bytes {
        return Err(UpdateRejection::InvalidSize);
    }
    Ok(Package {
        url: url.into(),
        sha256,
        signature: signature.to_string(),
        size: raw.size,
    })
}

// ---------------------------------------------------------------- decision

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum UpdateDecision {
    /// Already on this version or newer.
    UpToDate,
    /// A safe, newer update exists. `migrates` is true when the data format changes.
    Available { version: SemVer, migrates: bool },
}

/// Decide whether `manifest` may be offered to an app on `current` / `current_schema`.
pub fn decide(
    config: &UpdateConfig,
    current: SemVer,
    current_schema: i64,
    manifest: &UpdateManifest,
) -> Result<UpdateDecision, UpdateRejection> {
    if !config.enabled {
        return Err(UpdateRejection::Disabled);
    }
    if let Some(reason) = &manifest.halt {
        return Err(UpdateRejection::Halted(reason.clone()));
    }
    if manifest.blocked_versions.contains(&manifest.version) {
        return Err(UpdateRejection::VersionBlocked(
            manifest.version.to_string(),
        ));
    }
    match manifest.version.cmp(&current) {
        Ordering::Equal => return Ok(UpdateDecision::UpToDate),
        Ordering::Less => {
            return Err(UpdateRejection::Downgrade {
                current: current.to_string(),
                offered: manifest.version.to_string(),
            })
        }
        Ordering::Greater => {}
    }
    if manifest.schema_version < current_schema {
        return Err(UpdateRejection::SchemaDowngrade {
            current: current_schema,
            offered: manifest.schema_version,
        });
    }
    if let Some(minimum) = manifest.min_from_version {
        if current < minimum {
            return Err(UpdateRejection::NeedsIntermediate {
                required: minimum.to_string(),
            });
        }
    }
    Ok(UpdateDecision::Available {
        version: manifest.version,
        migrates: manifest.schema_version > current_schema,
    })
}

// ----------------------------------------------------------- download check

/// Lower-case hex SHA-256 of `bytes`.
pub fn sha256_hex(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

/// Confirm a downloaded installer matches the manifest before it is trusted.
pub fn check_download(bytes: &[u8], package: &Package) -> Result<(), UpdateRejection> {
    let actual = bytes.len() as u64;
    if actual != package.size {
        return Err(UpdateRejection::DownloadSizeMismatch {
            expected: package.size,
            actual,
        });
    }
    if sha256_hex(bytes) != package.sha256 {
        return Err(UpdateRejection::DownloadHashMismatch);
    }
    Ok(())
}

// -------------------------------------------------------------- safety gate

/// Facts about the running app, collected by the application layer. This
/// struct is plain data so the gate stays pure and testable.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InstallFacts {
    /// No save, import, restore or other write is in progress.
    pub workspace_idle: bool,
    /// Drafts still only in memory (not yet saved to the database).
    pub unsaved_drafts: u32,
    /// When the newest verified backup finished (unix seconds). `None` = none exists.
    pub verified_backup_at: Option<i64>,
    /// Time of the latest financial write (unix seconds). `None` = no writes yet.
    pub last_write_at: Option<i64>,
    /// Free bytes on the drive that holds the data and the installer.
    pub free_disk_bytes: u64,
    /// Current database size in bytes.
    pub database_bytes: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum GateBlock {
    Busy,
    UnsavedDrafts(u32),
    NoVerifiedBackup,
    BackupOlderThanLastWrite,
    NotEnoughDisk { needed: u64, free: u64 },
}

impl fmt::Display for GateBlock {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            GateBlock::Busy => write!(f, "Finish the current save or import first."),
            GateBlock::UnsavedDrafts(n) => {
                write!(
                    f,
                    "{n} draft(s) are not saved yet. Save or close them first."
                )
            }
            GateBlock::NoVerifiedBackup => write!(f, "No verified backup exists yet."),
            GateBlock::BackupOlderThanLastWrite => {
                write!(
                    f,
                    "The latest verified backup is older than the latest change."
                )
            }
            GateBlock::NotEnoughDisk { needed, free } => write!(
                f,
                "Not enough free disk space (need {needed} bytes, have {free})."
            ),
        }
    }
}

/// Returns every reason the update must wait. An empty list means it is safe to start.
pub fn safety_gate(
    config: &UpdateConfig,
    package: &Package,
    facts: &InstallFacts,
) -> Vec<GateBlock> {
    let mut blocks = Vec::new();
    if !facts.workspace_idle {
        blocks.push(GateBlock::Busy);
    }
    if facts.unsaved_drafts > 0 {
        blocks.push(GateBlock::UnsavedDrafts(facts.unsaved_drafts));
    }
    match facts.verified_backup_at {
        None => blocks.push(GateBlock::NoVerifiedBackup),
        Some(backup_at) => {
            if config.require_backup_after_last_write
                && facts.last_write_at.is_some_and(|write| backup_at < write)
            {
                blocks.push(GateBlock::BackupOlderThanLastWrite);
            }
        }
    }
    // Installer + a safety copy of the database + headroom for the migration.
    let needed = package
        .size
        .saturating_mul(2)
        .saturating_add(facts.database_bytes.saturating_mul(3));
    if facts.free_disk_bytes < needed {
        blocks.push(GateBlock::NotEnoughDisk {
            needed,
            free: facts.free_disk_bytes,
        });
    }
    blocks
}

// ---------------------------------------------------------- attempt journal

/// Ordered stages of one update attempt. Recorded so an interrupted update
/// can be recovered instead of guessed at after a restart.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum UpdateStage {
    Idle,
    Checked,
    Downloaded,
    Verified,
    BackedUp,
    Installing,
    Succeeded,
    Failed,
    RolledBack,
}

/// Whether the journal may move from `from` to `to`. Any stage may fail;
/// the installer can only start after download, verification and backup.
pub fn stage_allowed(from: UpdateStage, to: UpdateStage) -> bool {
    use UpdateStage::*;
    matches!(
        (from, to),
        (Idle, Checked)
            | (Checked, Downloaded)
            | (Downloaded, Verified)
            | (Verified, BackedUp)
            | (BackedUp, Installing)
            | (Installing, Succeeded)
            | (Installing, RolledBack)
            | (Failed, RolledBack)
            | (Failed, Idle)
            | (Succeeded, Idle)
            | (RolledBack, Idle)
            | (Checked, Failed)
            | (Downloaded, Failed)
            | (Verified, Failed)
            | (BackedUp, Failed)
            | (Installing, Failed)
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    const HASH: &str = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"; // sha256("abc")

    fn config() -> UpdateConfig {
        UpdateConfig {
            enabled: true,
            allowed_hosts: vec!["updates.example.in".into()],
            ..UpdateConfig::default()
        }
    }

    fn feed(version: &str, extra: &str) -> String {
        format!(
            r#"{{"version":"{version}","schema_version":11,"platforms":{{"windows-x86_64":
            {{"url":"https://updates.example.in/xl-{version}.exe","sha256":"{HASH}","signature":"c2ln","size":3}}}}{extra}}}"#
        )
    }

    fn v(text: &str) -> SemVer {
        SemVer::parse(text).unwrap()
    }

    fn manifest(version: &str, extra: &str) -> UpdateManifest {
        UpdateManifest::parse(&feed(version, extra), &config()).unwrap()
    }

    // ---- versions
    #[test]
    fn semver_orders_numerically_not_as_text() {
        assert!(v("0.1.10") > v("0.1.9"));
        assert!(v("0.2.0") > v("0.1.99"));
        assert_eq!(v("1.0.0").to_string(), "1.0.0");
    }

    #[test]
    fn semver_rejects_everything_but_plain_numbers() {
        for bad in [
            "",
            "1",
            "1.2",
            "1.2.3.4",
            "1.2.3-beta",
            "1.2.3+b",
            "01.2.3",
            "1.2.x",
            " 1.2.3",
            "1..3",
            "-1.2.3",
            "1.2.9999999999",
        ] {
            assert!(SemVer::parse(bad).is_err(), "{bad:?} must be rejected");
        }
    }

    // ---- manifest
    #[test]
    fn good_feed_parses() {
        let m = manifest("0.1.14", "");
        assert_eq!(m.version, v("0.1.14"));
        assert_eq!(m.package.sha256, HASH);
        assert_eq!(m.package.size, 3);
    }

    #[test]
    fn disabled_by_default_and_allowlist_empty_by_default() {
        let c = UpdateConfig::default();
        assert!(!c.enabled);
        assert!(c.allowed_hosts.is_empty());
        // With no approved host even a well-formed feed is refused.
        let error = UpdateManifest::parse(&feed("0.1.14", ""), &c).unwrap_err();
        assert!(matches!(error, UpdateRejection::HostNotAllowed(_)));
    }

    #[test]
    fn rejects_http_credentials_ip_and_foreign_hosts() {
        let cases = [
            ("http://updates.example.in/a.exe", "https"),
            ("https://user:pw@updates.example.in/a.exe", "credentials"),
            ("https://10.0.0.5/a.exe", "numeric"),
            ("https://[::1]/a.exe", "numeric"),
            ("https://updates.example.in/a.exe#x", "fragment"),
            ("ftp://updates.example.in/a.exe", "https"),
            ("not a url", "valid"),
        ];
        for (url, _) in cases {
            let json = feed("0.1.14", "").replace("https://updates.example.in/xl-0.1.14.exe", url);
            assert!(
                matches!(
                    UpdateManifest::parse(&json, &config()),
                    Err(UpdateRejection::InsecureUrl(_))
                ),
                "{url} must be refused"
            );
        }
        let other = feed("0.1.14", "").replace("updates.example.in", "evil.example.com");
        assert!(matches!(
            UpdateManifest::parse(&other, &config()),
            Err(UpdateRejection::HostNotAllowed(_))
        ));
    }

    #[test]
    fn host_match_ignores_case() {
        let json = feed("0.1.14", "").replace("updates.example.in", "UPDATES.Example.IN");
        assert!(UpdateManifest::parse(&json, &config()).is_ok());
    }

    #[test]
    fn rejects_bad_hash_signature_and_size() {
        let bad_hash = feed("0.1.14", "").replace(HASH, "xyz");
        assert_eq!(
            UpdateManifest::parse(&bad_hash, &config()).unwrap_err(),
            UpdateRejection::InvalidHash
        );
        let no_sig = feed("0.1.14", "").replace(r#""signature":"c2ln""#, r#""signature":"  ""#);
        assert_eq!(
            UpdateManifest::parse(&no_sig, &config()).unwrap_err(),
            UpdateRejection::MissingSignature
        );
        let zero = feed("0.1.14", "").replace(r#""size":3"#, r#""size":0"#);
        assert_eq!(
            UpdateManifest::parse(&zero, &config()).unwrap_err(),
            UpdateRejection::InvalidSize
        );
        let huge = feed("0.1.14", "").replace(r#""size":3"#, r#""size":99999999999"#);
        assert_eq!(
            UpdateManifest::parse(&huge, &config()).unwrap_err(),
            UpdateRejection::InvalidSize
        );
    }

    #[test]
    fn rejects_oversized_malformed_and_platformless_feeds() {
        let big = " ".repeat(MAX_MANIFEST_BYTES + 1);
        assert_eq!(
            UpdateManifest::parse(&big, &config()).unwrap_err(),
            UpdateRejection::ManifestTooLarge
        );
        assert!(matches!(
            UpdateManifest::parse("{not json", &config()),
            Err(UpdateRejection::ManifestMalformed(_))
        ));
        let none = r#"{"version":"0.1.14","schema_version":11,"platforms":{}}"#;
        assert_eq!(
            UpdateManifest::parse(none, &config()).unwrap_err(),
            UpdateRejection::NoWindowsPackage
        );
        let bad_schema =
            feed("0.1.14", "").replace(r#""schema_version":11"#, r#""schema_version":0"#);
        assert!(matches!(
            UpdateManifest::parse(&bad_schema, &config()),
            Err(UpdateRejection::ManifestMalformed(_))
        ));
    }

    // ---- decision
    #[test]
    fn disabled_config_refuses_everything() {
        let m = manifest("0.1.14", "");
        let off = UpdateConfig::default();
        assert_eq!(
            decide(&off, v("0.1.13"), 11, &m),
            Err(UpdateRejection::Disabled)
        );
    }

    #[test]
    fn newer_version_is_offered_and_same_is_up_to_date() {
        let m = manifest("0.1.14", "");
        assert_eq!(
            decide(&config(), v("0.1.13"), 11, &m),
            Ok(UpdateDecision::Available {
                version: v("0.1.14"),
                migrates: false
            })
        );
        assert_eq!(
            decide(&config(), v("0.1.14"), 11, &m),
            Ok(UpdateDecision::UpToDate)
        );
    }

    #[test]
    fn older_version_is_a_refused_downgrade() {
        let m = manifest("0.1.12", "");
        assert!(matches!(
            decide(&config(), v("0.1.13"), 11, &m),
            Err(UpdateRejection::Downgrade { .. })
        ));
    }

    #[test]
    fn lowering_the_data_format_is_refused() {
        let m = manifest("0.1.14", "");
        assert_eq!(
            decide(&config(), v("0.1.13"), 12, &m),
            Err(UpdateRejection::SchemaDowngrade {
                current: 12,
                offered: 11
            })
        );
    }

    #[test]
    fn higher_schema_is_flagged_as_migrating() {
        let json = feed("0.1.14", "").replace(r#""schema_version":11"#, r#""schema_version":12"#);
        let m = UpdateManifest::parse(&json, &config()).unwrap();
        assert_eq!(
            decide(&config(), v("0.1.13"), 11, &m),
            Ok(UpdateDecision::Available {
                version: v("0.1.14"),
                migrates: true
            })
        );
    }

    #[test]
    fn halt_switch_blocks_even_a_valid_newer_update() {
        let m = manifest("0.1.14", r#","halt":true,"halt_reason":"data bug found""#);
        assert_eq!(
            decide(&config(), v("0.1.13"), 11, &m),
            Err(UpdateRejection::Halted("data bug found".into()))
        );
        let silent = manifest("0.1.14", r#","halt":true"#);
        assert_eq!(
            decide(&config(), v("0.1.13"), 11, &silent),
            Err(UpdateRejection::Halted("no reason given".into()))
        );
    }

    #[test]
    fn withdrawn_version_is_refused() {
        let m = manifest("0.1.14", r#","blocked_versions":["0.1.14"]"#);
        assert!(matches!(
            decide(&config(), v("0.1.13"), 11, &m),
            Err(UpdateRejection::VersionBlocked(_))
        ));
    }

    #[test]
    fn min_from_version_forces_an_intermediate_install() {
        let m = manifest("0.1.15", r#","min_from_version":"0.1.14""#);
        assert_eq!(
            decide(&config(), v("0.1.13"), 11, &m),
            Err(UpdateRejection::NeedsIntermediate {
                required: "0.1.14".into()
            })
        );
        assert!(decide(&config(), v("0.1.14"), 11, &m).is_ok());
    }

    // ---- download
    #[test]
    fn download_must_match_size_and_hash() {
        let m = manifest("0.1.14", "");
        assert_eq!(check_download(b"abc", &m.package), Ok(()));
        assert_eq!(
            check_download(b"abcd", &m.package),
            Err(UpdateRejection::DownloadSizeMismatch {
                expected: 3,
                actual: 4
            })
        );
        assert_eq!(
            check_download(b"abd", &m.package),
            Err(UpdateRejection::DownloadHashMismatch)
        );
    }

    #[test]
    fn sha256_matches_known_vector() {
        assert_eq!(sha256_hex(b"abc"), HASH);
    }

    // ---- gate
    fn facts() -> InstallFacts {
        InstallFacts {
            workspace_idle: true,
            unsaved_drafts: 0,
            verified_backup_at: Some(2_000),
            last_write_at: Some(1_000),
            free_disk_bytes: 10_000_000_000,
            database_bytes: 50_000_000,
        }
    }

    #[test]
    fn healthy_machine_passes_the_gate() {
        let m = manifest("0.1.14", "");
        assert!(safety_gate(&config(), &m.package, &facts()).is_empty());
    }

    #[test]
    fn gate_reports_every_problem_not_just_the_first() {
        let m = manifest("0.1.14", "");
        let blocks = safety_gate(
            &config(),
            &m.package,
            &InstallFacts {
                workspace_idle: false,
                unsaved_drafts: 2,
                verified_backup_at: None,
                last_write_at: Some(1_000),
                free_disk_bytes: 1,
                database_bytes: 50_000_000,
            },
        );
        assert!(blocks.contains(&GateBlock::Busy));
        assert!(blocks.contains(&GateBlock::UnsavedDrafts(2)));
        assert!(blocks.contains(&GateBlock::NoVerifiedBackup));
        assert!(blocks
            .iter()
            .any(|b| matches!(b, GateBlock::NotEnoughDisk { .. })));
    }

    #[test]
    fn backup_older_than_last_write_blocks() {
        let m = manifest("0.1.14", "");
        let mut f = facts();
        f.verified_backup_at = Some(500);
        f.last_write_at = Some(1_000);
        assert_eq!(
            safety_gate(&config(), &m.package, &f),
            vec![GateBlock::BackupOlderThanLastWrite]
        );
        // A brand-new shop with no writes only needs a backup to exist.
        f.last_write_at = None;
        assert!(safety_gate(&config(), &m.package, &f).is_empty());
    }

    #[test]
    fn disk_requirement_cannot_overflow() {
        let m = manifest("0.1.14", "");
        let mut f = facts();
        f.database_bytes = u64::MAX;
        f.free_disk_bytes = u64::MAX - 1;
        assert!(safety_gate(&config(), &m.package, &f)
            .iter()
            .any(|b| matches!(b, GateBlock::NotEnoughDisk { .. })));
    }

    // ---- journal
    #[test]
    fn installer_cannot_start_before_backup() {
        use UpdateStage::*;
        assert!(stage_allowed(BackedUp, Installing));
        for from in [Idle, Checked, Downloaded, Verified] {
            assert!(!stage_allowed(from, Installing), "{from:?} -> Installing");
        }
        assert!(!stage_allowed(Idle, Succeeded));
        assert!(stage_allowed(Installing, RolledBack));
        assert!(stage_allowed(Succeeded, Idle));
        assert!(!stage_allowed(Succeeded, Installing));
    }
}
