use super::*;
use crate::update_preflight::{download::verify_bytes, offer_session::tests::release};
use std::{fs, io, process::Command};

const PACKAGE: &[u8] = include_bytes!("../../../../tests/fixtures/update_preflight/package.txt");

#[test]
fn native_stage_pins_signed_bytes_and_refuses_unsigned_publisher() {
    let root = tempfile::tempdir().unwrap();
    let parent = StagingDirectory::open(root.path()).unwrap();
    let stale = root.path().join("XL-Billing-Update-Stage-0");
    fs::create_dir(&stale).unwrap();
    fs::write(stale.join("previous"), b"previous attempt").unwrap();
    let release = release();
    let download = verify_bytes(&release, PACKAGE.to_vec()).unwrap();
    let mut stage = NativeStage::create(&parent).unwrap();
    let path = stage.path().join(package_name(&download).unwrap());
    stage.write(&download).unwrap();
    assert_eq!(fs::read(&path).unwrap(), PACKAGE);
    assert!(fs::write(&path, b"changed").is_err());
    assert!(fs::rename(&path, root.path().join("renamed")).is_err());
    assert!(fs::rename(stage.path(), root.path().join("moved")).is_err());
    let publisher = super::super::ApprovedPublisher {
        certificate_sha256: [1; 32],
    };
    assert_eq!(
        super::super::VerifiedInstaller::inspect_newer(
            stage.path(),
            &download,
            Some(&publisher),
            &semver::Version::new(0, 1, 13)
        )
        .err(),
        Some(IdentityError::PublisherUntrusted)
    );
    drop(stage);
    assert_eq!(fs::read_dir(root.path()).unwrap().count(), 1);
    assert_eq!(
        fs::read(stale.join("previous")).unwrap(),
        b"previous attempt"
    );
}

#[test]
fn native_stage_cleans_partial_write_and_refuses_tampered_bytes() {
    let root = tempfile::tempdir().unwrap();
    let parent = StagingDirectory::open(root.path()).unwrap();
    let release = release();
    let download = verify_bytes(&release, PACKAGE.to_vec()).unwrap();
    let name = package_name(&download).unwrap();
    let mut stage = NativeStage::create(&parent).unwrap();
    assert_eq!(
        stage.write_package(name, |writer| {
            writer.write_all(&PACKAGE[..4])?;
            Err(io::Error::other("injected disk failure"))
        }),
        Err(IdentityError::StageWriteFailed)
    );
    assert!(!stage.path().join(name).exists());
    let mut tampered = PACKAGE.to_vec();
    tampered[0] ^= 1;
    stage
        .write_package(name, |writer| writer.write_all(&tampered))
        .unwrap();
    assert_eq!(
        stage.revalidate(&download),
        Err(IdentityError::PackageBytesChanged)
    );
    let other = stage.path().join("unrelated.txt");
    fs::write(&other, b"preserve").unwrap();
    drop(stage);
    assert_eq!(fs::read(&other).unwrap(), b"preserve");
    assert_eq!(fs::read_dir(other.parent().unwrap()).unwrap().count(), 1);
}

#[test]
fn native_stage_refuses_identity_swap_even_with_identical_bytes() {
    let root = tempfile::tempdir().unwrap();
    let parent = StagingDirectory::open(root.path()).unwrap();
    let stage = NativeStage::create(&parent).unwrap();
    let name = "swap.exe";
    let path = stage.path().join(name);
    let moved = stage.path().join("original.exe");
    let owned = stage
        .directory
        .write_stage_file(name, |writer| writer.write_all(PACKAGE))
        .unwrap();
    assert_eq!(
        stage
            .directory
            .write_stage_file(name, |_| panic!("existing file"))
            .err(),
        Some(IdentityError::StageWriteFailed)
    );
    fs::rename(&path, &moved).unwrap();
    fs::write(&path, PACKAGE).unwrap();
    let replacement = stage
        .directory
        .open_file(name, &User::current().unwrap())
        .unwrap();
    assert_eq!(
        replacement.matches_owned(&owned),
        Err(IdentityError::UnsafePath)
    );
    drop(replacement);
    drop(owned);
    drop(stage);
    assert_eq!(fs::read(path).unwrap(), PACKAGE);
    assert_eq!(fs::read(moved).unwrap(), PACKAGE);
}

#[test]
fn native_stage_refuses_junctions_and_hardlinks() {
    let root = tempfile::tempdir().unwrap();
    let alias = root.path().join("junction");
    let target = root.path().join("target");
    fs::create_dir(&target).unwrap();
    let output = Command::new("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-Command",
            "$ErrorActionPreference='Stop'; New-Item -ItemType Junction -Path $env:XL_STAGE_ALIAS -Target $env:XL_STAGE_TARGET | Out-Null"])
        .env("XL_STAGE_ALIAS", &alias)
        .env("XL_STAGE_TARGET", &target)
        .output().unwrap();
    assert!(output.status.success(), "{:?}", output.stderr);
    assert!(StagingDirectory::open(&alias).is_err());
    fs::remove_dir(alias).unwrap();
    let parent = StagingDirectory::open(&target).unwrap();
    let stage = NativeStage::create(&parent).unwrap();
    let owned = stage
        .directory
        .write_stage_file("same.exe", |writer| writer.write_all(PACKAGE))
        .unwrap();
    let link = root.path().join("hardlink");
    fs::hard_link(owned.path(), &link).unwrap();
    assert!(stage
        .directory
        .open_file("same.exe", &User::current().unwrap())
        .is_err());
    drop(owned);
    drop(stage);
    assert_eq!(fs::read(link).unwrap(), PACKAGE);
}
