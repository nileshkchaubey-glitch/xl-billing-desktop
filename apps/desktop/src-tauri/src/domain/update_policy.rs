//! Pure pre-handoff policy, adapted from the Claude safety core.
//!
//! These are requirements for a future native coordinator, not an install API.
//! Facts must come from Rust-held locks and verified artifacts, never from UI
//! claims. No network, filesystem, installer, persistence or startup wiring.

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub struct InstallFacts {
    pub enabled: bool,
    pub consent_matches_verified_offer: bool,
    pub descriptor_and_installer_verified: bool,
    pub fresh_release_approval: bool,
    pub exclusive_workspace: bool,
    pub unsaved_drafts: u32,
    /// Native verification of a snapshot taken after the latest write while
    /// exclusive ownership is held; a timestamp alone is not proof.
    pub fresh_verified_backup: bool,
    pub separate_recovery_verified: bool,
    pub current_schema: u32,
    pub target_schema: u32,
    pub installer_bytes: u64,
    pub database_bytes: u64,
    /// Budget for installer staging, backup and migration headroom on one volume.
    /// A future multi-volume coordinator must also verify each destination.
    pub free_disk_bytes: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GateBlock {
    Disabled,
    ConsentMismatch,
    UnverifiedRelease,
    ApprovalUnavailable,
    WorkspaceBusy,
    UnsavedDrafts,
    MissingFreshBackup,
    MissingRecoveryCopy,
    UnsupportedSchema,
    InvalidSize,
    DiskBudgetOverflow,
    NotEnoughDisk { needed: u64, free: u64 },
}

/// Conservative same-volume budget: two installer copies and three database
/// copies. Overflow or unknown/zero sizes fail closed.
pub fn disk_budget(installer: u64, database: u64) -> Result<u64, GateBlock> {
    if installer == 0 || database == 0 {
        return Err(GateBlock::InvalidSize);
    }
    installer
        .checked_mul(2)
        .and_then(|size| database.checked_mul(3).and_then(|db| size.checked_add(db)))
        .ok_or(GateBlock::DiskBudgetOverflow)
}

/// Same-schema bridge only. No schema upgrade or downgrade is approved.
pub fn safety_gate(facts: &InstallFacts) -> Vec<GateBlock> {
    let mut blocks = Vec::new();
    for (blocked, reason) in [
        (!facts.enabled, GateBlock::Disabled),
        (
            !facts.consent_matches_verified_offer,
            GateBlock::ConsentMismatch,
        ),
        (
            !facts.descriptor_and_installer_verified,
            GateBlock::UnverifiedRelease,
        ),
        (
            !facts.fresh_release_approval,
            GateBlock::ApprovalUnavailable,
        ),
        (!facts.exclusive_workspace, GateBlock::WorkspaceBusy),
        (facts.unsaved_drafts != 0, GateBlock::UnsavedDrafts),
        (!facts.fresh_verified_backup, GateBlock::MissingFreshBackup),
        (
            !facts.separate_recovery_verified,
            GateBlock::MissingRecoveryCopy,
        ),
        (
            facts.current_schema != 11 || facts.target_schema != facts.current_schema,
            GateBlock::UnsupportedSchema,
        ),
    ] {
        if blocked {
            blocks.push(reason);
        }
    }
    match disk_budget(facts.installer_bytes, facts.database_bytes) {
        Err(reason) => blocks.push(reason),
        Ok(needed) if facts.free_disk_bytes < needed => blocks.push(GateBlock::NotEnoughDisk {
            needed,
            free: facts.free_disk_bytes,
        }),
        Ok(_) => {}
    }
    blocks
}

/// An in-memory ordering model. A durable restart checkpoint and post-restart
/// reconciliation are separate requirements; HandoffReady never means installed.
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub enum UpdateStage {
    #[default]
    Idle,
    Checked,
    Consented,
    Downloaded,
    Verified,
    BackedUp,
    HandoffReady,
    Failed,
}

#[derive(Debug, PartialEq, Eq)]
pub enum TransitionError {
    OutOfOrder,
    Blocked(Vec<GateBlock>),
}

#[derive(Debug, Default)]
pub struct UpdateAttempt {
    stage: UpdateStage,
}

impl UpdateAttempt {
    pub fn stage(&self) -> UpdateStage {
        self.stage
    }

    /// The final transition requires freshly collected native facts. A failed
    /// attempt cannot be resumed; start a new attempt and repeat verification.
    pub fn advance(
        &mut self,
        next: UpdateStage,
        facts: &InstallFacts,
    ) -> Result<(), TransitionError> {
        use UpdateStage::*;
        let allowed = matches!(
            (self.stage, next),
            (Idle, Checked)
                | (Checked, Consented)
                | (Consented, Downloaded)
                | (Downloaded, Verified)
                | (Verified, BackedUp)
                | (BackedUp, HandoffReady)
                | (
                    Idle | Checked | Consented | Downloaded | Verified | BackedUp,
                    Failed
                )
        );
        if !allowed {
            return Err(TransitionError::OutOfOrder);
        }
        if next == HandoffReady {
            let blocks = safety_gate(facts);
            if !blocks.is_empty() {
                return Err(TransitionError::Blocked(blocks));
            }
        }
        self.stage = next;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ready() -> InstallFacts {
        InstallFacts {
            enabled: true,
            consent_matches_verified_offer: true,
            descriptor_and_installer_verified: true,
            fresh_release_approval: true,
            exclusive_workspace: true,
            unsaved_drafts: 0,
            fresh_verified_backup: true,
            separate_recovery_verified: true,
            current_schema: 11,
            target_schema: 11,
            installer_bytes: 10,
            database_bytes: 20,
            free_disk_bytes: 80,
        }
    }

    fn backed_up() -> UpdateAttempt {
        let mut attempt = UpdateAttempt::default();
        for stage in [
            UpdateStage::Checked,
            UpdateStage::Consented,
            UpdateStage::Downloaded,
            UpdateStage::Verified,
            UpdateStage::BackedUp,
        ] {
            attempt.advance(stage, &ready()).unwrap();
        }
        attempt
    }

    #[test]
    fn default_is_disabled_and_unknown_facts_block_handoff() {
        let blocks = safety_gate(&InstallFacts::default());
        assert!(blocks.contains(&GateBlock::Disabled));
        assert!(blocks.contains(&GateBlock::InvalidSize));
        assert!(blocks.contains(&GateBlock::MissingFreshBackup));
        assert!(blocks.contains(&GateBlock::MissingRecoveryCopy));
        assert!(blocks.contains(&GateBlock::UnverifiedRelease));
    }

    #[test]
    fn every_native_fact_is_required() {
        type GateCase = (fn(&mut InstallFacts), GateBlock);
        let cases: [GateCase; 9] = [
            (|f| f.enabled = false, GateBlock::Disabled),
            (
                |f| f.consent_matches_verified_offer = false,
                GateBlock::ConsentMismatch,
            ),
            (
                |f| f.descriptor_and_installer_verified = false,
                GateBlock::UnverifiedRelease,
            ),
            (
                |f| f.fresh_release_approval = false,
                GateBlock::ApprovalUnavailable,
            ),
            (|f| f.exclusive_workspace = false, GateBlock::WorkspaceBusy),
            (|f| f.unsaved_drafts = 1, GateBlock::UnsavedDrafts),
            (
                |f| f.fresh_verified_backup = false,
                GateBlock::MissingFreshBackup,
            ),
            (
                |f| f.separate_recovery_verified = false,
                GateBlock::MissingRecoveryCopy,
            ),
            (|f| f.target_schema = 12, GateBlock::UnsupportedSchema),
        ];
        for (alter, expected) in cases {
            let mut facts = ready();
            alter(&mut facts);
            assert_eq!(safety_gate(&facts), vec![expected]);
        }
        assert!(safety_gate(&ready()).is_empty());
    }

    #[test]
    fn bridge_refuses_downgrade_and_unknown_schema() {
        for (current, target) in [(11, 10), (11, 12), (12, 12), (0, 0)] {
            let facts = InstallFacts {
                current_schema: current,
                target_schema: target,
                ..ready()
            };
            assert!(safety_gate(&facts).contains(&GateBlock::UnsupportedSchema));
        }
    }

    #[test]
    fn disk_budget_checks_boundary_and_overflow() {
        assert_eq!(disk_budget(10, 20), Ok(80));
        assert_eq!(disk_budget(0, 20), Err(GateBlock::InvalidSize));
        assert_eq!(disk_budget(10, 0), Err(GateBlock::InvalidSize));
        assert_eq!(disk_budget(u64::MAX, 1), Err(GateBlock::DiskBudgetOverflow));
        assert_eq!(disk_budget(1, u64::MAX), Err(GateBlock::DiskBudgetOverflow));
        assert_eq!(
            disk_budget(u64::MAX / 2, 1),
            Err(GateBlock::DiskBudgetOverflow)
        );
        let facts = InstallFacts {
            free_disk_bytes: 79,
            ..ready()
        };
        assert_eq!(
            safety_gate(&facts),
            vec![GateBlock::NotEnoughDisk {
                needed: 80,
                free: 79
            }]
        );
        assert!(safety_gate(&ready()).is_empty());
    }

    #[test]
    fn out_of_order_handoff_is_refused() {
        let mut attempt = UpdateAttempt::default();
        for stage in [
            UpdateStage::Consented,
            UpdateStage::Downloaded,
            UpdateStage::Verified,
            UpdateStage::BackedUp,
            UpdateStage::HandoffReady,
        ] {
            assert_eq!(
                attempt.advance(stage, &ready()),
                Err(TransitionError::OutOfOrder)
            );
        }
        assert_eq!(attempt.stage(), UpdateStage::Idle);
    }

    #[test]
    fn recheck_at_handoff_blocks_revocation_or_changed_workspace() {
        let mut attempt = backed_up();
        let facts = InstallFacts {
            fresh_release_approval: false,
            fresh_verified_backup: false,
            exclusive_workspace: false,
            ..ready()
        };
        assert_eq!(
            attempt.advance(UpdateStage::HandoffReady, &facts),
            Err(TransitionError::Blocked(vec![
                GateBlock::ApprovalUnavailable,
                GateBlock::WorkspaceBusy,
                GateBlock::MissingFreshBackup,
            ]))
        );
        assert_eq!(attempt.stage(), UpdateStage::BackedUp);
    }

    #[test]
    fn handoff_ready_is_terminal_not_installation_success() {
        let mut attempt = backed_up();
        attempt
            .advance(UpdateStage::HandoffReady, &ready())
            .unwrap();
        assert_eq!(attempt.stage(), UpdateStage::HandoffReady);
        assert_eq!(
            attempt.advance(UpdateStage::HandoffReady, &ready()),
            Err(TransitionError::OutOfOrder)
        );
        assert_eq!(
            attempt.advance(UpdateStage::Idle, &ready()),
            Err(TransitionError::OutOfOrder)
        );
    }

    #[test]
    fn failed_attempt_cannot_resume() {
        let mut attempt = backed_up();
        attempt.advance(UpdateStage::Failed, &ready()).unwrap();
        assert_eq!(
            attempt.advance(UpdateStage::HandoffReady, &ready()),
            Err(TransitionError::OutOfOrder)
        );
        assert_eq!(
            attempt.advance(UpdateStage::Checked, &ready()),
            Err(TransitionError::OutOfOrder)
        );
    }
}
