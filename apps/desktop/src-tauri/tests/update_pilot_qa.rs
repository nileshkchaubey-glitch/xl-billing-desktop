use semver::Version;
use std::{fs, path::PathBuf};
use xl_billing_core::update_preflight::{PreflightError, UpdatePreflight, UpdaterOffer};

#[test]
#[ignore = "requires ephemeral Tauri CLI fixtures from the pilot QA runner"]
fn verifies_native_tauri_signatures_with_distinct_qa_keys_and_release_identity() {
    let dir = PathBuf::from(
        std::env::var_os("XL_UPDATER_PILOT_FIXTURES")
            .expect("generate disposable fixtures with tests/windows/tauri-pilot-preflight.ps1"),
    );
    let text = |name: &str| fs::read_to_string(dir.join(name)).unwrap();
    let data = |name: &str| fs::read(dir.join(name)).unwrap();
    let release_key = text("release.key.pub");
    let package_key = text("package.key.pub");
    let package_signature = text("XL-Billing-setup.exe.sig");
    let release_signature = text("release.json.sig");
    let descriptor = data("release.json");
    let bytes = data("XL-Billing-setup.exe");
    let origin = "https://updates.example.test";
    let url = "https://updates.example.test/releases/0.1.15/XL-Billing-setup.exe";
    let offer = |signature| UpdaterOffer {
        version: "0.1.15",
        url,
        signature,
    };
    let current = Version::new(0, 1, 14);
    let policy = UpdatePreflight::new_pilot_qa(origin, &release_key, &package_key).unwrap();

    let verified = policy
        .verify_release(
            &current,
            11,
            &descriptor,
            &release_signature,
            offer(&package_signature),
        )
        .unwrap();
    let identity = verified.pilot_identity().unwrap();
    assert_eq!(identity.source_commit, [0x12; 20]);
    assert_eq!(identity.installed_exe_sha256, [0x34; 32]);
    assert_eq!(identity.installed_uninstaller_sha256, [0x56; 32]);
    assert_eq!(verified.verify_installer(&bytes), Ok(()));

    let mut changed = bytes.clone();
    changed[0] ^= 1;
    assert_eq!(
        verified.verify_installer(&changed),
        Err(PreflightError::InstallerDigestMismatch)
    );
    assert!(UpdatePreflight::new_pilot_qa(origin, &release_key, &release_key).is_err());
    assert!(UpdatePreflight::new(origin, "tauri-pilot-qa", &release_key).is_err());
    let standard = UpdatePreflight::new(origin, "standard", &release_key).unwrap();
    assert!(standard
        .verify_release(
            &current,
            11,
            &descriptor,
            &release_signature,
            offer(&package_signature)
        )
        .is_err());

    let bad_release = text("wrong-release.sig");
    assert_eq!(
        policy
            .verify_release(
                &current,
                11,
                &descriptor,
                &bad_release,
                offer(&package_signature)
            )
            .err(),
        Some(PreflightError::DescriptorSignature),
    );
    let bad_package = text("wrong-package.sig");
    let wrong = policy
        .verify_release(
            &current,
            11,
            &descriptor,
            &release_signature,
            offer(&bad_package),
        )
        .unwrap();
    assert_eq!(
        wrong.verify_installer(&bytes),
        Err(PreflightError::InstallerSignature)
    );
    assert_eq!(
        policy
            .verify_release(
                verified.version(),
                11,
                &descriptor,
                &release_signature,
                offer(&package_signature)
            )
            .err(),
        Some(PreflightError::IneligibleRelease),
    );
}

#[test]
#[ignore = "requires ephemeral Tauri CLI fixtures from the pilot QA runner"]
fn pilot_target_and_uninstaller_must_match_the_same_release() {
    let dir = PathBuf::from(
        std::env::var_os("XL_UPDATER_PILOT_FIXTURES")
            .expect("generate disposable fixtures with tests/windows/tauri-pilot-preflight.ps1"),
    );
    let text = |name: &str| fs::read_to_string(dir.join(name)).unwrap();
    let data = |name: &str| fs::read(dir.join(name)).unwrap();
    let policy = UpdatePreflight::new_pilot_qa(
        "https://updates.example.test",
        &text("release.key.pub"),
        &text("package.key.pub"),
    )
    .unwrap();
    let release = policy
        .verify_release(
            &Version::new(0, 1, 14),
            11,
            &data("target-release.json"),
            &text("target-release.json.sig"),
            UpdaterOffer {
                version: "0.1.15",
                url: "https://updates.example.test/releases/0.1.15/XL-Billing-setup.exe",
                signature: &text("XL-Billing-setup.exe.sig"),
            },
        )
        .unwrap();
    release
        .verify_installer(&data("XL-Billing-setup.exe"))
        .unwrap();
    let target = release
        .verify_installed_target(&data("target.json"), &text("target.json.sig"))
        .unwrap();
    assert!(target.verify_bytes(&data("target.bin")).is_ok());
    assert!(target
        .verify_pilot_uninstaller_bytes(&data("uninstaller.bin"))
        .is_ok());
    assert!(target
        .verify_pilot_uninstaller_bytes(&data("target.bin"))
        .is_err());
    assert!(target.verify_pilot_uninstaller_bytes(&[]).is_err());
    assert_eq!(
        release
            .verify_installed_target(&data("wrong-target.json"), &text("wrong-target.json.sig"))
            .err()
            .as_deref(),
        Some("Installed target digest conflicts with the signed pilot release"),
    );
}
