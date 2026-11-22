# XL Billing Desktop tasks

Verify current state in [START_HERE](START_HERE.md) and the linked GitHub issues before taking work. Issue acceptance is separate from authorization to change financial rules or access customer systems.

## Tracked work

| Issue                                                                        | Scope                                                                                                                                                                                     |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [#14](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/14) | Repository guidance and status reconciliation. This documentation change addresses it. Use GitHub for the final delivery state.                                                           |
| [#15](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/15) | Open historical workspace-binding investigation. WP1 removes the affected staging path. Read the issue when reviewing OneDrive workspace binding. Any issue closure needs owner approval. |
| [#16](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/16) | Design audited Payment-In edit as reversal and replacement of an eligible receipt. Owner approval of financial semantics is required before implementation.                               |
| [#17](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/17) | **ON HOLD** pending owner review. Revisit Sales sort persistence before approving any schema change.                                                                                      |

## OneDrive work

- WP1 merged in [PR #18](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/18). Schema 11 encrypted recovery remains available on Windows. Older-schema encrypted recovery requires a separate decision and task.
- The WP2–WP5 feature branch implements OneDrive backup, scheduling, the cloud dashboard, and isolated recovery. Review the draft PR and its source-matched checks before considering merge.

- Windows acceptance follow-up for [PR #20](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/20) checks the installed synthetic restore and restart without a signed-in OneDrive account. Require a passing Windows acceptance run on the fix before any owner installer or customer build.

### WP6 owner checklist

Use a test workspace and a test folder on the Dell.

1. Open Settings > Backup & Restore > Cloud. Set up OneDrive and choose a schedule.
2. Pause OneDrive and select Back up now. Check that the backup stays out of Safe while billing still works.
3. Resume OneDrive. Check that the database and manifest appear in OneDrive, then select Check again. Check one scheduled backup too.
4. Rename only the test folder. Check that the app shows the problem and offers Choose folder. Put the folder back.
5. Run Restore from OneDrive before business setup. Check that a partly synced backup cannot be picked and that an online-only backup downloads on request.
6. Restore a separate local copy and open it. Restart the app and check that the same copy opens. Compare invoice counts, totals, receipts, allocations, outstanding balances, and party and item names with the original.

The Dell owner run on `19620cd` confirmed upload, manual confirmation, restore and restart, schedule persistence, backup on close, and continued billing while OneDrive was paused. Automatic Safe stayed yellow after both files were in sync. The follow-up fixes how Windows exposes the metadata used for this check. Track verification in [PR #20](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/20).

## Future backlog

- Purchase-cost snapshots and labelled estimated margin. Preserve unknown historical costs as unknown.
- Supplier purchases, Payment-Out and expense register. Decide numbering, openings, tax treatment and corrections first.
- Optional stock ledger, weighted-average costing and accurate margin. Decide openings, adjustments, tracking defaults and negative-stock behavior.
- Archived cloud backup prototypes cover scheduling/retention, local encrypted outbox, profile binding, independent readback, relay, OAuth and recovery. Keep as future design work pending separate owner approval.
- Wider Windows rollout and off-device recovery verification require representative device evidence and approved release scope.

## Holds and recorded decisions

- Paid Sales edit with active allocations, zero-value Sales delete and Recycle Bin restore require an approved financial policy. Permanent deletion is outside the near-term backlog.
- Imported-original corrections and extra A5 templates were cancelled. Keep immutable originals and the existing Classic/Compact options.
- Preserve staged installers, protected backups and old worktrees. Financial refactors and dependency cleanup were dropped from immediate scope. Keep supported Linux dev scripts.
