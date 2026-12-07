use super::*;
use crate::update_preflight::{
    download::verify_bytes, offer_session::tests::release, release_control::check_fixture_approval,
};
use serde_json::json;
use std::{fs, sync::atomic::Ordering};

const PACKAGE: &[u8] = include_bytes!("../../../../tests/fixtures/update_preflight/package.txt");

fn policy(root: &Path, download: &VerifiedDownload<'_>) -> ApprovedNsisCapacity {
    ApprovedNsisCapacity {
        descriptor_sha256: *download.release().descriptor_sha256(),
        reviewed_manifest_sha256: [1; 32],
        stage_peak_bytes: 64 * 1024,
        install_peak_bytes: 64 * 1024,
        temporary: CapacityArea {
            directory: root.into(),
            peak_bytes: 64 * 1024,
        },
        ancillary: vec![CapacityArea {
            directory: root.into(),
            peak_bytes: 64 * 1024,
        }],
    }
}

#[test]
fn native_capacity_groups_split_volumes_without_reusing_free_space_or_charging_stage_twice() {
    let check = |staging_bytes, install_free, temp_free| {
        let roles = [
            ("stage-and-install", install_free, staging_bytes),
            ("stage-and-install", 100, 80),
            ("temp", temp_free, 50),
            ("temp", 60, 10),
        ];
        check_grouped(roles.map(|(id, free, bytes)| {
            Ok((
                update_capacity::Volume {
                    id: id.into(),
                    free,
                },
                bytes,
            ))
        }))
    };
    assert!(check(20, 100, 60).is_ok());
    assert!(check(0, 80, 60).is_ok());
    assert_eq!(check(20, 99, 60), Err(StageError::InsufficientSpace));
    assert_eq!(check(20, 100, 59), Err(StageError::InsufficientSpace));
}

#[test]
fn native_capacity_refuses_missing_or_mismatched_approval_and_grouped_shortfall() {
    let root = tempfile::tempdir().unwrap();
    let dir = StagingDirectory::open(root.path()).unwrap();
    let release = release();
    let download = verify_bytes(&release, PACKAGE.to_vec()).unwrap();
    assert_eq!(
        require_capacity(None, &download).err(),
        Some(StageError::CapacityApprovalRequired)
    );
    let mut capacity = policy(root.path(), &download);
    capacity.descriptor_sha256[0] ^= 1;
    assert_eq!(
        require_capacity(Some(&capacity), &download).err(),
        Some(StageError::CapacityApprovalRequired)
    );
    capacity.descriptor_sha256 = *release.descriptor_sha256();
    assert!(require_capacity(Some(&capacity), &download).is_ok());

    let free = update_capacity::probe(root.path()).unwrap().free;
    capacity.install_peak_bytes = free / 2 + 256 * 1024 * 1024;
    capacity.temporary.peak_bytes = capacity.install_peak_bytes;
    assert_eq!(
        PendingStage::prepare(&dir, root.path(), &capacity, &download).err(),
        Some(StageError::InsufficientSpace)
    );
    assert_eq!(fs::read_dir(root.path()).unwrap().count(), 0);
    assert_eq!(
        check_space(&[(dir, u64::MAX)], (root.path(), 1)),
        Err(StageError::CapacityUnavailable)
    );
}

#[test]
fn native_stage_checks_fresh_control_consent_and_recovery_before_retaining_stage() {
    for case in [
        "approved", "paused", "revoked", "changed", "consent", "backup", "marker",
    ] {
        let fixture = super::super::tests::Fixture::new();
        let selection = fixture.select();
        let consent = fixture.consent();
        let download = verify_bytes(consent.release(), PACKAGE.to_vec()).unwrap();
        let recovery = fixture
            .prepare_with_capacity(&consent, &selection, |_, _, _| Ok(()))
            .unwrap();
        recovery.check_staging(&download, &fixture.storage).unwrap();
        let root = tempfile::tempdir().unwrap();
        let dir = StagingDirectory::open(root.path()).unwrap();
        let capacity = policy(root.path(), &download);
        let stage = PendingStage::prepare(&dir, root.path(), &capacity, &download).unwrap();
        let marker = crate::workspace::restart_checkpoint::checkpoint_path(
            recovery.prepared.database_path(),
        )
        .unwrap();
        let approval = check_fixture_approval(consent.release(), |nonce| {
            let release = consent.release();
            let digest = release
                .descriptor_sha256()
                .iter()
                .map(|byte| format!("{byte:02x}"))
                .collect::<String>();
            let mut response = json!({
                "format": "xl-billing-update-control/v1",
                "nonce": nonce,
                "channel": release.channel(),
                "version": release.version().to_string(),
                "descriptorSha256": digest,
                "paused": case == "paused",
                "revoked": case == "revoked",
            });
            match case {
                "changed" => response["descriptorSha256"] = json!("00".repeat(32)),
                "consent" => {
                    consent
                        .workspace()
                        .generation
                        .fetch_add(1, Ordering::SeqCst);
                }
                "backup" => fixture.storage.inaccessible.set(true),
                "marker" => fs::write(&marker, b"existing marker").unwrap(),
                _ => {}
            }
            Ok(response.to_string().into_bytes())
        });
        let result = stage.finish(&recovery, &fixture.storage, &download, approval, || {
            assert_eq!(case, "approved");
            Ok(())
        });
        let expected = match case {
            "approved" => Ok(()),
            "paused" | "revoked" | "changed" => Err(StageError::Release(ControlError::NotApproved)),
            "marker" => Err(IdentityError::PendingUpdate.into()),
            _ => Err(IdentityError::RecoveryRequired.into()),
        };
        assert_eq!(result, expected, "{case}");
        assert!(consent.workspace().update_jobs.enter().is_err());
        drop(stage);
        assert_eq!(fs::read_dir(root.path()).unwrap().count(), 0, "{case}");
        if case == "marker" {
            assert_eq!(fs::read(marker).unwrap(), b"existing marker");
        } else {
            assert!(!marker.exists());
        }
        drop(recovery);
        assert!(consent.workspace().update_jobs.enter().is_ok());
    }
}
