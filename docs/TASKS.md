# XL Billing Desktop tasks

Verify current state in [START_HERE](START_HERE.md) and the linked GitHub issues before taking work. Issue acceptance is separate from authorization to change financial rules or access customer systems.

## Tracked work

| Issue                                                                        | Verified state                                                                                                                                                                                                                                                                                         |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [#14](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/14) | **DONE.** The guidance cleanup was published and the issue is closed.                                                                                                                                                                                                                                  |
| [#15](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/15) | **OPEN, historical.** WP1 retired the Drive staging path. Preserve the workspace-binding investigation history. Closure requires owner approval.                                                                                                                                                       |
| [#16](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/16) | **APPROVAL REQUIRED.** Confirm the financial policy for audited reversal and replacement before any implementation.                                                                                                                                                                                    |
| [#17](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/17) | **ON HOLD** pending owner review. Sales sorting works in-session.                                                                                                                                                                                                                                      |
| [#19](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/19) | **IN PROGRESS.** Dell focused tracing is complete. Intermittent Party-to-Item failure cause and the customer keyboard outage remain unverified. The trace summary is in `C:\dev\xl-billing-issue19-trace\artifacts\issue-19-trace` on Dell. Capture a failing transition before changing app behavior. |

## OneDrive work

- WP1 merged in [PR #18](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/18). Schema 11 encrypted recovery remains available on Windows. Older-schema encrypted recovery requires a separate decision and task.
- WP2–WP5 merged in [PR #20](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/20) at `b09d85a`. The current main includes OneDrive backup, scheduling, dashboard and isolated restore. Source-matched Quality passed; later Windows acceptance and its [PR #21](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/21) follow-up passed.

- Windows acceptance follow-up in merged [PR #21](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/21) checks synthetic restore/restart without a signed-in OneDrive account. The [passing Windows run](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/45059740351) applies to `123def3`; a future release candidate still needs its own exact-SHA gate.

### WP6 acceptance

- Earlier owner and Dell checks covered upload, paused-sync handling, automatic Safe after the metadata follow-up, online-only and incomplete backup handling, the missing-folder prompt, and opening a separate restored workspace. Preserve that evidence in [PR #20](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/20).
- **PASS on Dell.** The 23 November close/restart check reused the synthetic Windows binary built at `98b8633f6ab7aca957bd2dadb45a6f47dd48e0ec`. Its app, contracts and native harness sources match main `f55b82f`. A due backup published before restart in about 0.8 seconds, its snapshot hash matched the manifest, and the seven-day schedule and future due date persisted. The backup showed Uploading at the restart check. Dell evidence is retained in the `C:\dev\xl-billing-wp6-acceptance` worktree.
- **PENDING at owner request.** In the dedicated `XLBillingWP6` Windows test session, restore from OneDrive before business setup into a separate copy. Reconcile invoice numbers, counts and totals, receipts, allocations, outstanding balances, and Party and Item names with the verified synthetic source. Check that reopening keeps the same restored copy. The prior first-run restore did not establish this full reconciliation.

## Windows QA bootstrap

The [Windows QA bootstrap](WINDOWS_QA_BOOTSTRAP.md) documents the pinned tools and isolated test entry point. Sandbox configuration was verified. Running Windows Sandbox on Dell remains optional and requires a separate device decision.

## Future backlog

- **Pending Payment & Dispatch — DRAFT, substantial revision required.** [#24](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/24) Capture the proposed Cash/Credit invoice choice, bulk dispatch, unpaid cash invoices and employee delivery/collection reconciliation. Review the daily workflow and the handover rules before approving scope. Use the existing Party Ledger and Payment-In as the financial source of truth.
- **Automatic updates — DESIGN ONLY.** [#25](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/25) Plan this as a separate release after the proposed manual v0.1.13 stability release. Review signed distribution, explicit install consent, idle-only installation, verified pre-update backup and rollback, an emergency pause, and spare PC → Dell → approved customer acceptance. Follow the [Windows update safety plan](WINDOWS_UPDATE_SAFETY_PLAN.md).
- Purchase-cost snapshots and labelled estimated margin. Preserve unknown historical costs as unknown.
- Supplier purchases, Payment-Out and expense register. Decide numbering, openings, tax treatment and corrections first.
- Optional stock ledger, weighted-average costing and accurate margin. Decide openings, adjustments, tracking defaults and negative-stock behavior.
- Archived cloud backup prototypes cover scheduling/retention, local encrypted outbox, profile binding, independent readback, relay, OAuth and recovery. Keep as future design work pending separate owner approval.
- Wider Windows rollout and off-device recovery verification require representative device evidence and approved release scope.

## Holds and recorded decisions

- Paid Sales edit with active allocations, zero-value Sales delete and Recycle Bin restore require an approved financial policy. Permanent deletion is outside the near-term backlog.
- Imported-original corrections and extra A5 templates were cancelled. Keep immutable originals and the existing Classic/Compact options.
- Preserve staged installers, protected backups and old worktrees. Financial refactors and dependency cleanup were dropped from immediate scope. Keep supported Linux dev scripts.
