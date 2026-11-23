# XL Billing Desktop roadmap

Start with [Roadmap issue #26](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/26) and the [live Issues list](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues). Verify the current source and evidence in [START_HERE](START_HERE.md). Before taking work, check the linked issue, related pull requests and approval scope under [AGENTS](../AGENTS.md).

## Tracked work

| Open issue                                                                                          | Status               | Next step                                                                                                                                                                                                                                           |
| --------------------------------------------------------------------------------------------------- | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [#19 Keyboard incident](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/19)      | **Investigation**    | Capture a failing Party-to-Item transition on Dell with synthetic data. Customer root cause is unverified. Dell evidence is in `C:\dev\xl-billing-issue19-trace\artifacts\issue-19-trace`.                                                          |
| [#24 Payment & Dispatch](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/24)     | **Draft revision**   | Review the real dispatch, collection and handover workflow before approving scope. Use Party Ledger and Payment-In for balances and receipts.                                                                                                       |
| [#25 Automatic updates](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/25)      | **Design only**      | Review signed distribution, consent, idle install, verified backup, rollback, emergency pause and spare PC → Dell → approved customer testing. Proposed as a separate release. See the [Windows update safety plan](WINDOWS_UPDATE_SAFETY_PLAN.md). |
| [#16 Payment-In Edit](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/16)        | **Approval needed**  | Approve the audited reversal and replacement policy before implementation.                                                                                                                                                                          |
| [#17 Sales sort persistence](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/17) | **On hold**          | Sales sorting works in-session. Wait for owner review before revisiting restart persistence.                                                                                                                                                        |
| [#15 Retired Drive staging](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/15)  | **Historical, open** | WP1 removed the staging path. Preserve the investigation history. Closure requires owner approval.                                                                                                                                                  |

## Option 3 desktop UI

The owner selected the Searchable Sales Register direction. Reuse the [UI foundation](UI_UX_BLUEPRINT.md) and [existing dashboard comparison](archive/historical/DASHBOARD_ACCEPTANCE.md).

- First implementation slice: grouped searchable navigation, visible Sales filters and column controls, shared register styling and Pending Payments with saved invoice balances, invoice-specific Payment-In and direct Aging access.
- Remaining installer scope: configurable dashboard sections and Line/Bar/Table chart formats, due-date follow-up in Pending Payments, and a review of the reusable table pattern on Items, Parties, Payment-In and Reports. Reuse Daily Collections, Party Outstanding, Aging and Smart Insights for report improvements.
- [Dispatch and handover](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/24) remains a draft workflow. Use the existing collection ledger and avoid duplicating payment records.
- Complete the agreed UI scope and verify Windows on the exact candidate revision before building its installer. See [Release Playbook](RELEASE_PLAYBOOK.md).

## Release and acceptance

| Work                                          | Status                       | Next step                                                                                                                                             |
| --------------------------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0.1.12 · controlled pilot                     | **Customer baseline**        | Schema 11. The protected installer identity and recovery gates are in the [release playbook](RELEASE_PLAYBOOK.md).                                    |
| 0.1.13 · manual stability and backup release  | **Proposed**                 | Freeze the scope and source SHA. Pass exact-candidate Windows acceptance and verified recovery, agree publisher signing, and obtain rollout approval. |
| OneDrive WP6 first-run restore                | **Pending at owner request** | Reconcile restored records against a verified synthetic source, then reopen the same restored copy.                                                   |
| Wider Windows rollout and off-device recovery | **Pending**                  | Require representative device evidence and approved release scope.                                                                                    |

## Implemented

These capabilities are present in the repository. The release section records customer acceptance.

| Area                     | Implemented capabilities                                                                                                                                                     | Evidence                                                                                                                                                                                                                                                                                                                     |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Core billing             | Offline keyboard-first invoice entry, numbering, drafts, Sales register, statements and balances.                                                                            | [PR #1](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/1) · [PR #13](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/13)                                                                                                                                                                  |
| Party and Item setup     | City and outstanding in Party lookup, quick-create and CSV exchange.                                                                                                         | [PR #9](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/9) · [PR #10](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/10)                                                                                                                                                                  |
| Receipts and corrections | Payment-In, allocations, eligible reversals and Sales Edit, guarded Sales/Payment Recycle Bin and Item Trace.                                                                | [#4](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/4) · [PR #13](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/13)                                                                                                                                                                   |
| Print and local recovery | Classic/Compact A5, offline verified local backup and isolated restore.                                                                                                      | [PR #13](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/13) · [Start Here](START_HERE.md)                                                                                                                                                                                                                  |
| Cloud backup             | OneDrive scheduling, sync status and verified separate-copy restore. Google Drive upload and sign-in retired. Supported schema 11 encrypted-file recovery remains available. | [PR #18](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/18) · [PR #20](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/20) · [WP6 acceptance](#wp6-acceptance)                                                                                                                            |
| Engineering and QA       | Repository guidance, Windows synthetic isolation, trimmed CI triggers and isolated QA bootstrap.                                                                             | [#14](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/14) · [PR #21](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/21) · [PR #22](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/22) · [PR #23](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/23) |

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

The tracked proposals are [Pending Payment & Dispatch](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/24) and [Automatic updates](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/25). The ideas below are still in planning.

- Purchase-cost snapshots and labelled estimated margin. Preserve unknown historical costs as unknown.
- Supplier purchases, Payment-Out and expense register. Decide numbering, openings, tax treatment and corrections first.
- Optional stock ledger, weighted-average costing and accurate margin. Decide openings, adjustments, tracking defaults and negative-stock behavior.
- Archived cloud backup prototypes cover scheduling/retention, local encrypted outbox, profile binding, independent readback, relay, OAuth and recovery. Keep as future design work pending separate owner approval.

## Holds and recorded decisions

- Paid Sales edit with active allocations, zero-value Sales delete and Recycle Bin restore require an approved financial policy. Permanent deletion is outside the near-term backlog.
- Imported-original corrections and extra A5 templates were cancelled. Keep immutable originals and the existing Classic/Compact options.
- Preserve staged installers, protected backups and old worktrees. Financial refactors and dependency cleanup were dropped from immediate scope. Keep supported Linux dev scripts.
