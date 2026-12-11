use semver::Version;
use xl_billing_core::update_preflight::{
    PreflightError, UpdatePreflight, UpdaterOffer, VerifiedRelease,
};

const ORIGIN: &str = "https://updates.example.test";
const URL: &str = "https://updates.example.test/releases/0.1.14/XL-Billing-setup.exe";
const PUBLIC_KEY: &str = include_str!("fixtures/update_preflight/public.key");
const DESCRIPTOR: &[u8] = include_bytes!("fixtures/update_preflight/release.json");
const DESCRIPTOR_SIGNATURE: &str = include_str!("fixtures/update_preflight/release.json.sig");
const PACKAGE: &[u8] = include_bytes!("fixtures/update_preflight/package.txt");
const PACKAGE_SIGNATURE: &str = include_str!("fixtures/update_preflight/package.txt.sig");
const WRONG_VERSION: &str = include_str!("fixtures/update_preflight/wrong-version.sig");

fn offer() -> UpdaterOffer<'static> {
    UpdaterOffer {
        version: "0.1.14",
        url: URL,
        signature: PACKAGE_SIGNATURE,
    }
}

fn installed() -> Version {
    Version::new(0, 1, 12)
}

fn trusted_release(checker: &UpdatePreflight) -> Result<VerifiedRelease, PreflightError> {
    checker.verify_release(&installed(), 11, DESCRIPTOR, DESCRIPTOR_SIGNATURE, offer())
}

#[test]
fn accepts_a_tauri_signed_schema_11_candidate_and_exact_installer_bytes() {
    let checker = UpdatePreflight::new(ORIGIN, "spare-pc", PUBLIC_KEY).unwrap();
    let release = trusted_release(&checker).unwrap();
    assert_eq!(release.installer_url().as_str(), URL);
    assert_eq!(release.installer_byte_count(), PACKAGE.len() as u64);
    assert_eq!(release.verify_installer(PACKAGE), Ok(()));
}

#[test]
fn never_trusts_tampered_or_oversized_descriptor_bytes() {
    let checker = UpdatePreflight::new(ORIGIN, "spare-pc", PUBLIC_KEY).unwrap();
    let mut modified = DESCRIPTOR.to_vec();
    modified.push(b' ');
    assert_eq!(
        checker
            .verify_release(&installed(), 11, &modified, DESCRIPTOR_SIGNATURE, offer())
            .err(),
        Some(PreflightError::DescriptorSignature)
    );
    assert_eq!(
        checker
            .verify_release(&installed(), 11, &[0; 8193], DESCRIPTOR_SIGNATURE, offer())
            .err(),
        Some(PreflightError::DescriptorTooLarge)
    );
}

#[test]
fn refuses_ineligible_version_channel_or_workspace_schema() {
    let checker = UpdatePreflight::new(ORIGIN, "spare-pc", PUBLIC_KEY).unwrap();
    for version in [Version::new(0, 1, 14), Version::new(0, 1, 15)] {
        assert_eq!(
            checker
                .verify_release(&version, 11, DESCRIPTOR, DESCRIPTOR_SIGNATURE, offer())
                .err(),
            Some(PreflightError::IneligibleRelease)
        );
    }
    let other_channel = UpdatePreflight::new(ORIGIN, "customer", PUBLIC_KEY).unwrap();
    assert_eq!(
        trusted_release(&other_channel).err(),
        Some(PreflightError::IneligibleRelease)
    );
    assert_eq!(
        checker
            .verify_release(&installed(), 12, DESCRIPTOR, DESCRIPTOR_SIGNATURE, offer())
            .err(),
        Some(PreflightError::UnsupportedSchema)
    );
}

#[test]
fn rejects_unapproved_origin_and_substituted_offer() {
    assert!(matches!(
        UpdatePreflight::new("http://updates.example.test", "spare-pc", PUBLIC_KEY),
        Err(PreflightError::InvalidTrust)
    ));
    let other =
        UpdatePreflight::new("https://another.example.test", "spare-pc", PUBLIC_KEY).unwrap();
    assert_eq!(
        trusted_release(&other).err(),
        Some(PreflightError::InvalidInstallerUrl)
    );
    let checker = UpdatePreflight::new(ORIGIN, "spare-pc", PUBLIC_KEY).unwrap();
    let swapped = UpdaterOffer {
        version: "0.1.15",
        ..offer()
    };
    assert_eq!(
        checker
            .verify_release(&installed(), 11, DESCRIPTOR, DESCRIPTOR_SIGNATURE, swapped)
            .err(),
        Some(PreflightError::OfferMismatch)
    );
}

#[test]
fn rejects_incomplete_or_changed_package_bytes_and_a_mislabelled_signature() {
    let checker = UpdatePreflight::new(ORIGIN, "spare-pc", PUBLIC_KEY).unwrap();
    let release = trusted_release(&checker).unwrap();
    assert_eq!(
        release.verify_installer(&PACKAGE[..PACKAGE.len() - 1]),
        Err(PreflightError::InstallerSizeMismatch)
    );
    let mut modified = PACKAGE.to_vec();
    modified[0] ^= 1;
    assert_eq!(
        release.verify_installer(&modified),
        Err(PreflightError::InstallerDigestMismatch)
    );
    let wrong_offer = UpdaterOffer {
        signature: WRONG_VERSION,
        ..offer()
    };
    let wrong = checker
        .verify_release(
            &installed(),
            11,
            DESCRIPTOR,
            DESCRIPTOR_SIGNATURE,
            wrong_offer,
        )
        .unwrap();
    assert_eq!(
        wrong.verify_installer(PACKAGE),
        Err(PreflightError::InstallerSignature)
    );
    let other_signature = UpdaterOffer {
        signature: DESCRIPTOR_SIGNATURE,
        ..offer()
    };
    let wrong = checker
        .verify_release(
            &installed(),
            11,
            DESCRIPTOR,
            DESCRIPTOR_SIGNATURE,
            other_signature,
        )
        .unwrap();
    assert_eq!(
        wrong.verify_installer(PACKAGE),
        Err(PreflightError::InstallerSignature)
    );
}

#[test]
fn trust_configuration_refuses_noncanonical_and_non_dns_origins() {
    for origin in [
        "https://127.0.0.1",
        "https://[::1]",
        "https://localhost",
        "https://updates.example.test.",
        "https://updates.example.test:8443",
        "https://@updates.example.test",
        "https://updates.example.test/./",
        "https://updates.example.test/?x=1",
    ] {
        assert!(
            matches!(
                UpdatePreflight::new(origin, "spare-pc", PUBLIC_KEY),
                Err(PreflightError::InvalidTrust)
            ),
            "{origin}"
        );
    }
    for channel in ["", "spare pc", "../spare-pc", "spare_pc"] {
        assert!(
            matches!(
                UpdatePreflight::new(ORIGIN, channel, PUBLIC_KEY),
                Err(PreflightError::InvalidTrust)
            ),
            "{channel}"
        );
    }
}

#[test]
fn verified_metadata_is_bound_to_channel_version_and_descriptor_bytes() {
    let checker = UpdatePreflight::new(ORIGIN, "spare-pc", PUBLIC_KEY).unwrap();
    let release = trusted_release(&checker).unwrap();
    use sha2::{Digest, Sha256};
    let expected: [u8; 32] = Sha256::digest(DESCRIPTOR).into();
    assert_eq!(release.version(), &Version::new(0, 1, 14));
    assert_eq!(release.channel(), "spare-pc");
    assert_eq!(release.descriptor_sha256(), &expected);
    let preview = Version::parse("0.1.13-rc.1").unwrap();
    assert_eq!(
        checker
            .verify_release(&preview, 11, DESCRIPTOR, DESCRIPTOR_SIGNATURE, offer())
            .err(),
        Some(PreflightError::IneligibleRelease)
    );
    let swapped = UpdaterOffer {
        url: "https://updates.example.test/releases/0.1.14/Other-setup.exe",
        ..offer()
    };
    assert_eq!(
        checker
            .verify_release(&installed(), 11, DESCRIPTOR, DESCRIPTOR_SIGNATURE, swapped)
            .err(),
        Some(PreflightError::OfferMismatch)
    );
}
