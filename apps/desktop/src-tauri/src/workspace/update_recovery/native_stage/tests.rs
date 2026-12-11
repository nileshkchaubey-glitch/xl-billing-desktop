use super::*;
use crate::application::backups::hash_file;
use crate::update_preflight::{
    download::verify_bytes, installed_target::tests as signed, offer_session::tests::release,
    release_control::check_fixture_approval,
};
use crate::workspace::restart_checkpoint::checkpoint_path;
use serde_json::json;
use std::{fs, io::Write, process::Command, sync::atomic::Ordering};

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
        let result = stage.finish(
            &recovery,
            &fixture.storage,
            &download,
            approval.map(drop),
            || {
                assert_eq!(case, "approved");
                Ok(())
            },
        );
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

#[test]
fn native_checkpoint_faults_and_transfer_refusal_keep_the_workspace_protected() {
    use super::super::tests::Fixture;
    for case in [
        "cancel",
        "target",
        "control",
        "stale",
        "recovery",
        "create",
        "partial",
        "readback",
        "interrupted",
        "published",
    ] {
        let fixture = Fixture::new();
        let selection = fixture.select();
        let signed = signed::fixtures();
        let consent = fixture.consent_for(signed::release(&signed));
        let other_release = signed::release(&signed);
        let target_release = if case == "target" {
            &other_release
        } else {
            consent.release()
        };
        let target = target_release
            .verify_installed_target(
                signed::field(&signed, "metadata").as_bytes(),
                signed::field(&signed, "metadataSignature"),
            )
            .unwrap();
        let download = verify_bytes(
            consent.release(),
            b"Synthetic installer fixture only\n".to_vec(),
        )
        .unwrap();
        let mut recovery = fixture
            .prepare_verified(&consent, &selection, &download, |_, _, _| Ok(()))
            .unwrap();
        let root = tempfile::tempdir().unwrap();
        let directory = StagingDirectory::open(root.path()).unwrap();
        let capacity = policy(root.path(), &download);
        let mut pending =
            PendingStage::prepare(&directory, root.path(), &capacity, &download).unwrap();
        let db = recovery.prepared.database_path().to_path_buf();
        let before = hash_file(&db).unwrap();
        let marker = checkpoint_path(&db).unwrap();
        let stage_path = pending.stage.path().to_path_buf();
        let recovery_path = PathBuf::from(&recovery.backup.directory);
        let manifest = recovery.backup.manifest.clone();
        let source = recovery.source.clone();
        let medium = recovery.destination.clone();
        let mut nonce = Uuid::nil();
        let approval = check_fixture_approval(consent.release(), |next| {
            nonce = next;
            let descriptor = if case == "control" {
                "00".repeat(32)
            } else {
                format!(
                    "{:x}",
                    Sha256::digest(signed::field(&signed, "release").as_bytes())
                )
            };
            Ok(json!({
                "format": "xl-billing-update-control/v1", "nonce": nonce,
                "channel": consent.release().channel(), "version": consent.release().version().to_string(),
                "descriptorSha256": descriptor,
                "paused": false, "revoked": false,
            }).to_string().into_bytes())
        });
        let workspace = consent.workspace();
        assert!(workspace.update_jobs.enter().is_err());
        assert!(workspace.update_jobs.reserve().is_err());
        assert_eq!(
            pending.check_transfer(),
            Err(HandoffError::CheckpointRequired)
        );
        let result = match case {
            "cancel" => Ok(()),
            _ => {
                if case == "recovery" {
                    fixture.storage.inaccessible.set(true);
                }
                pending.publish(
                    &mut recovery,
                    &fixture.storage,
                    Publication {
                        current_version: semver::Version::new(0, 1, 13),
                        download: &download,
                        target: &target,
                        approval,
                        approved_at: if case == "stale" {
                            Instant::now() - CONTROL_DEADLINE
                        } else {
                            Instant::now()
                        },
                        identity: CurrentIdentity {
                            directory: root.path(),
                            executable: [2; 32],
                            uninstaller: [3; 32],
                            publisher: [4; 32],
                        },
                    },
                    || Ok(()),
                    |database, record| match case {
                        "create" => Err("Cannot create protected restart record"),
                        "partial" | "readback" => {
                            durable_handoff::publish_with(database, record, |file, bytes| {
                                file.write_all(&bytes[..16])?;
                                file.sync_all()?;
                                if case == "partial" {
                                    return Err(std::io::Error::other("injected write failure"));
                                }
                                Ok(())
                            })
                        }
                        "interrupted" | "published" => {
                            assert_eq!(record.manifest, manifest);
                            let evidence = record.handoff.as_ref().unwrap();
                            assert_eq!(evidence.independent_backup, recovery_path);
                            assert_eq!(evidence.workspace_medium, source);
                            assert_eq!(evidence.recovery_medium, medium);
                            assert_eq!(evidence.control_nonce, nonce.to_string());
                            assert_eq!(evidence.consent_id, consent.id().to_string());
                            assert_eq!(evidence.workspace_generation, consent.generation());
                            assert_eq!(evidence.staged_path.parent(), Some(stage_path.as_path()));
                            assert_eq!(
                                evidence.staged_sha256,
                                <[u8; 32]>::from(Sha256::digest(download.bytes()))
                            );
                            assert_eq!(evidence.current_exe_sha256, [2; 32]);
                            assert_eq!(evidence.current_uninstaller_sha256, [3; 32]);
                            assert_eq!(evidence.publisher_sha256, [4; 32]);
                            assert_eq!(
                                evidence.reviewed_capacity_sha256,
                                capacity.reviewed_manifest_sha256
                            );
                            assert_eq!(
                                evidence.capacity_policy_sha256,
                                <[u8; 32]>::from(Sha256::digest(
                                    serde_json::to_vec(&capacity).unwrap()
                                ))
                            );
                            assert_eq!(record.target_metadata, signed::field(&signed, "metadata"));
                            let file = durable_handoff::publish(database, record)?;
                            assert!(durable_handoff::publish(database, record).is_err());
                            assert!(fs::remove_file(&marker).is_err());
                            competing_startup(&db);
                            if case == "interrupted" {
                                workspace.generation.fetch_add(1, Ordering::SeqCst);
                            }
                            Ok(file)
                        }
                        _ => panic!("Unexpected publication for {case}"),
                    },
                )
            }
        };
        let expected = match case {
            "cancel" | "published" => Ok(()),
            "target" => Err(HandoffError::TargetMismatch),
            "control" => Err(HandoffError::Stage(StageError::Release(
                ControlError::NotApproved,
            ))),
            "stale" => Err(HandoffError::ApprovalExpired),
            "recovery" | "interrupted" => {
                Err(HandoffError::Stage(IdentityError::RecoveryRequired.into()))
            }
            "create" => Err(HandoffError::Publication(
                "Cannot create protected restart record",
            )),
            "partial" => Err(HandoffError::Publication("Cannot flush restart record")),
            "readback" => Err(HandoffError::Publication("Restart record readback failed")),
            _ => unreachable!(),
        };
        assert_eq!(result, expected, "{case}");
        let fenced = matches!(
            case,
            "create" | "partial" | "readback" | "interrupted" | "published"
        );
        assert_eq!(
            pending.check_transfer(),
            Err(match case {
                "published" => HandoffError::TransferAuthorityRequired,
                _ if fenced => HandoffError::CheckpointPending,
                _ => HandoffError::CheckpointRequired,
            })
        );
        drop(pending);
        drop(recovery);
        assert_eq!(stage_path.exists(), fenced, "{case}");
        assert_eq!(workspace.update_jobs.enter().is_err(), fenced, "{case}");
        if fenced {
            assert!(workspace.with_backend(|_| Ok(())).is_err());
            assert!(workspace
                .open_restored_copy(root.path())
                .unwrap_err()
                .contains("checkpoint"));
        }
        assert_eq!(
            hash_file(&db).unwrap(),
            before,
            "changed before SQLite close: {case}"
        );
        drop(consent);
        let _directory = fixture.close_workspace();
        // Closing the original connection may checkpoint its existing WAL.
        // Compare subsequent restart attempts against the closed bytes.
        let closed = hash_file(&db).unwrap();
        if fenced {
            competing_startup(&db);
        }
        assert_eq!(
            hash_file(&db).unwrap(),
            closed,
            "changed on restart: {case}"
        );
        match case {
            "published" | "interrupted" => {
                let (handle, record) = durable_handoff::read_marker(&db).unwrap();
                assert_eq!(
                    record.handoff.as_ref().unwrap().independent_backup,
                    recovery_path
                );
                if case == "published" {
                    use crate::workspace::process_ownership::ProcessLease;
                    let original = fs::read(&marker).unwrap();
                    drop(handle);
                    let version = semver::Version::new(0, 1, 14);
                    let trust = durable_handoff::fixture_trust();
                    assert_eq!(
                        durable_handoff::assess(&db, root.path(), &version, &trust).unwrap_err(),
                        "Native restart approval is required"
                    );
                    let handoff = record.handoff.as_ref().unwrap();
                    let mut approval = durable_handoff::NativeRestartApproval {
                        descriptor_sha256: handoff.descriptor_sha256,
                        reviewed_capacity_sha256: handoff.reviewed_capacity_sha256,
                        capacity_policy_sha256: handoff.capacity_policy_sha256,
                        installation: ApprovedInstallation {
                            executable_sha256: [6; 32],
                            uninstaller_sha256: [7; 32],
                        },
                        publisher: ApprovedPublisher {
                            certificate_sha256: [0; 32],
                        },
                    };
                    assert_eq!(
                        durable_handoff::assess_native(
                            &db,
                            root.path(),
                            &version,
                            &trust,
                            &approval
                        )
                        .err()
                        .unwrap(),
                        "Native restart approval differs from the staged release"
                    );
                    approval.publisher.certificate_sha256 = handoff.publisher_sha256;
                    // A fixture with the signed test release but no Windows publisher can never be a successor.
                    assert!(durable_handoff::assess_native(
                        &db,
                        root.path(),
                        &version,
                        &trust,
                        &approval
                    )
                    .is_err());
                    assert_eq!(fs::read(&marker).unwrap(), original);
                    assert_eq!(hash_file(&db).unwrap(), closed);
                    let fence = db.with_file_name(".xl-workspace-owner.lock");
                    let mut bytes = fs::read(&fence).unwrap();
                    *bytes.last_mut().unwrap() ^= 1;
                    fs::write(fence, bytes).unwrap();
                    assert!(ProcessLease::acquire_for_assessment(&db)
                        .unwrap()
                        .fence_id()
                        .is_some());
                    assert_eq!(
                        durable_handoff::assess(
                            &db,
                            root.path(),
                            &semver::Version::new(0, 1, 14),
                            &durable_handoff::fixture_trust()
                        )
                        .unwrap_err(),
                        "Restart workspace or version mismatch"
                    );
                    assert_eq!(fs::read(&marker).unwrap(), original);
                    assert_eq!(hash_file(&db).unwrap(), closed);
                }
            }
            "partial" | "readback" => {
                assert_eq!(fs::metadata(&marker).unwrap().len(), 16);
                assert!(durable_handoff::read_marker(&db).is_err());
            }
            _ => assert!(!marker.exists(), "{case}"),
        }
    }
}

fn competing_startup(database: &Path) {
    let result = Command::new(std::env::current_exe().unwrap())
        .args([
            "--exact",
            concat!(
                module_path!(),
                "::native_checkpoint_competing_startup_child"
            )
            .trim_start_matches("xl_billing_core::"),
        ])
        .env("XL_SYNTHETIC_CHECKPOINT_DB", database)
        .output()
        .unwrap();
    assert!(result.status.success(), "{result:?}");
    assert!(
        String::from_utf8_lossy(&result.stdout).contains("1 passed"),
        "{result:?}"
    );
}

#[test]
fn native_checkpoint_competing_startup_child() {
    if let Some(database) = std::env::var_os("XL_SYNTHETIC_CHECKPOINT_DB") {
        assert!(crate::Backend::open_owned(PathBuf::from(database)).is_err());
    }
}
