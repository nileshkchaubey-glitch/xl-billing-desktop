# XL Billing Desktop roadmap

Start with [Roadmap issue #26](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/26) and the [live Issues list](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues). Verify the current source and evidence in [START_HERE](START_HERE.md). Before taking work, check the linked issue, related pull requests and approval scope under [AGENTS](../AGENTS.md).

## Tracked work

| Open issue                                                                                          | Status               | Next step                                                                                                                                                                                                                                                                                        |
| --------------------------------------------------------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [#19 Keyboard incident](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/19)      | **Investigation**    | The owner verified all four physical keys in a synthetic Dell profile on installed 0.1.12. Verify the exact release candidate on Windows. Pilot build equivalence and the customer cause are unverified. Earlier Dell evidence is in `C:\dev\xl-billing-issue19-trace\artifacts\issue-19-trace`. |
| [#24 Payment & Dispatch](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/24)     | **Draft revision**   | Review the real dispatch, collection and handover workflow before approving scope. Use Party Ledger and Payment-In for balances and receipts.                                                                                                                                                    |
| [#25 Automatic updates](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/25)      | **Deferred**         | Signed automatic updates stay in the separate development workstream. See the [update safety plan](WINDOWS_UPDATE_SAFETY_PLAN.md).                                                                                                                                                               |
| [#16 Payment-In Edit](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/16)        | **Approval needed**  | Approve the audited reversal and replacement policy before implementation.                                                                                                                                                                                                                       |
| [#17 Sales sort persistence](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/17) | **On hold**          | Dell confirmed the selected sort resets on Sales reopen and app restart. Persistence remains on hold pending owner review.                                                                                                                                                                       |
| [#15 Retired Drive staging](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/15)  | **Historical, open** | WP1 removed the staging path. Preserve the investigation history. Closure requires owner approval.                                                                                                                                                                                               |

## Option 3 desktop UI

The owner selected the Searchable Sales Register direction. Reuse the [UI foundation](UI_UX_BLUEPRINT.md) and [existing dashboard comparison](archive/historical/DASHBOARD_ACCEPTANCE.md).

- First implementation slice: grouped searchable navigation, visible Sales filters and column controls, shared register styling and Pending Payments with saved invoice balances, invoice-specific Payment-In and direct Aging access.
- Dashboard customization adds Line, Bar and Table views and optional Sales trend, Smart Insights and Recent invoices sections. The app keeps these choices for the current session.
- Due-date follow-up in Pending Payments shows saved dates and lets users filter overdue, due today, upcoming and missing dates.
- Items register review completed on Dell. Search covers name, brand, unit and packing, with Clear and Escape focus recovery and full wrapping for long labels.
- Parties register review completed on Dell. The shared search matches name, city and phone with keyboard clearing and focus recovery.
- Selected Party row subtitles now use the shared readable text color. The browser check covers contrast, history and Payment-In preselection.
- Payment-In receipt history keyboard scrolling completed on Dell. Tab enters the visible focus region and continues to the receipt allocation controls.
- Reports pagination keyboard focus completed on Dell. Next and Previous keep the results heading focused through loading and after the page arrives. Reuse Daily Collections, Party Outstanding, Aging and Smart Insights for future report improvements.
- [Dispatch and handover](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/24) remains a draft workflow. Use the existing collection ledger and avoid duplicating payment records.
- Edit Invoice passed Dell layout and revision checks in two native window sizes.
- Billing Focus Mode starts with the purple rail in New Sale and Edit Invoice. The owner approved the native normal and compact screenshots.
- Billing entry fixes fit the remove control inside the grid and add consistent save and print keyboard shortcuts. The owner approved the matching Windows screenshots on 25 November 2026.

## Operating policy (owner approved 30 November 2026)

- Complete related approved fixes autonomously, consolidate affected tests/builds and update docs once per batch. Do not repeat completed checks or interrupt active billing/Codex work.
- Internal release: verified local evidence first; consolidate hosted CI when quota permits. Require explicit exact-device and outstanding-risk acceptance before live rollout. Commercial/general distribution retains full gates.
- HOLD: trusted publisher signing for owner-only use, physical pendrive fault tests and automatic updater. Preserve all unverified scope.
- Policy reconciled with Dell release evidence in an isolated worktree; no app, schema or workflow changes. See [AGENTS](../AGENTS.md), [QA plan](QA_PLAN.md) and [release gates](RELEASE_PLAYBOOK.md).

## Release and acceptance

- **Quick-create and backup/import native acceptance — PASS on 49c3388.** The [25 November Windows run](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/45617812400) passed all 20 native GUI/IPC scenarios after the Dell and AWS test corrections. Preserve exact financial and recovery assertions.

- **0.1.13 Windows startup — PASS on 49c3388.** The hosted native suite started and completed after the WebView2 isolation follow-up.
- **Installed lifecycle - scoped Dell PASS on 3e4a37b.** Dedicated standard-user baseline install, upgrade, preserve-data uninstall and reinstall passed; local recovery, scaling and missing-folder/permission faults also passed. See [source-matched acceptance](RELEASE_0113_ACCEPTANCE.md). Hosted synthetic lifecycle subsequently passed; physical removable-volume faults, a standalone clean-user 0.1.13 lifecycle and non-default upgrade remain separate unverified scopes.

| Work                                          | Status                                                       | Next step                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --------------------------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0.1.12 · controlled pilot                     | **Customer baseline**                                        | Schema 11. The protected installer identity and recovery gates are in the [release playbook](RELEASE_PLAYBOOK.md).                                                                                                                                                                                                                                                                                                                                                                                       |
| 0.1.13 manual stability and backup release    | **Corrected build and focused native UI PASS; rollout HOLD** | [PR #30](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/30): 60/60 browser matrix, PDF 7/7, checker 14/14, audited scale PASS. Corrected 60bbd3e Dell NSIS candidate, two normal payload launches and focused rail/autosave/Enter/draft reconciliation PASS. Actual disposable-user installer lifecycle and corrected hosted Quality/Windows gates pending. QA account offline. Preserve prior evidence; do not install old package. Signing, removable fault checks and updater HOLD. |
| OneDrive WP6 first-run restore                | **Scoped Dell PASS**                                         | Exact-candidate locally staged first-run restore and nine-table restart reconciliation passed; cross-device and custom-folder-only recovery remain unverified.                                                                                                                                                                                                                                                                                                                                           |
| Wider Windows rollout and off-device recovery | **Pending**                                                  | Require representative device evidence and approved release scope.                                                                                                                                                                                                                                                                                                                                                                                                                                       |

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

- Windows acceptance follow-up in merged [PR #21](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/21) checks synthetic restore/restart without a signed-in OneDrive account. The [passing Windows run](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/45059740351) applies to `123def3`; commercial/general release still requires its own exact-SHA hosted gate; internal use follows the separate release playbook.

### WP6 acceptance

- Earlier owner and Dell checks covered upload, paused-sync handling, automatic Safe after the metadata follow-up, online-only and incomplete backup handling, the missing-folder prompt, and opening a separate restored workspace. Preserve that evidence in [PR #20](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/20).
- **PASS on Dell.** The 23 November close/restart check reused the synthetic Windows binary built at `98b8633f6ab7aca957bd2dadb45a6f47dd48e0ec`. Its app, contracts and native harness sources match main `f55b82f`. A due backup published before restart in about 0.8 seconds, its snapshot hash matched the manifest, and the seven-day schedule and future due date persisted. The backup showed Uploading at the restart check. Dell evidence is retained in the `C:\dev\xl-billing-wp6-acceptance` worktree.
- **Scoped PASS on 26 November.** Installed candidate `3e4a37b` restored a locally staged, verified synthetic OneDrive generation before business setup in the regular Dell synthetic profile, then reopened the same selected copy with nine matching tables. The earlier dedicated-session request and cross-device/custom-folder-only recovery were not independently exercised. See [candidate acceptance](RELEASE_0113_ACCEPTANCE.md).

## Windows QA bootstrap

The [Windows QA bootstrap](WINDOWS_QA_BOOTSTRAP.md) documents the pinned tools and isolated test entry point. Sandbox configuration was verified. Running Windows Sandbox on Dell remains optional and requires a separate device decision.

## Future backlog

- Propose a friendly startup recovery message for database schema incompatibility, retaining fail-closed behavior and untouched data. The installed 0.1.13 diagnostic currently appears in a setup panic; no friendly dialog was verified. Separate approval required; not a frozen-candidate change.

- [#28 Appearance themes](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/28) is deferred until after v0.1.13. Keep Option 3 as the sole appearance for this release.

The tracked proposals are [Pending Payment & Dispatch](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/24) and [Automatic updates](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/25). The ideas below are still in planning.

- Purchase-cost snapshots and labelled estimated margin. Preserve unknown historical costs as unknown.
- Supplier purchases, Payment-Out and expense register. Decide numbering, openings, tax treatment and corrections first.
- Optional stock ledger, weighted-average costing and accurate margin. Decide openings, adjustments, tracking defaults and negative-stock behavior.
- Archived cloud backup prototypes cover scheduling/retention, local encrypted outbox, profile binding, independent readback, relay, OAuth and recovery. Keep as future design work pending separate owner approval.

## Holds and recorded decisions

- Paid Sales edit with active allocations, zero-value Sales delete and Recycle Bin restore require an approved financial policy. Permanent deletion is outside the near-term backlog.
- Imported-original corrections and extra A5 templates were cancelled. Keep immutable originals and the existing Classic/Compact options.
- Preserve staged installers, protected backups and old worktrees. Financial refactors and dependency cleanup were dropped from immediate scope. Keep supported Linux dev scripts.
