# XL Billing Desktop status

Published baseline verified on 23 November 2026. Resolve the current branch and exact SHA before working.

| Item             | Verified state                                                                                                                                                                                                                                                |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source           | GitHub main [`f55b82f3be1687623d7b3a5669b8316c038dc22f`](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/commit/f55b82f3be1687623d7b3a5669b8316c038dc22f) includes [PR #22](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/22). |
| Development      | Canonical Dell checkout is `C:\dev\xl-billing-desktop`. The isolated QA worktree is `C:\dev\xl-billing-qa-setup`. Five older worktrees are locked under `C:\dev\_archive\worktrees`.                                                                          |
| App and database | App 0.1.12, SQLite schema 11. See [Tauri config](../apps/desktop/src-tauri/tauri.conf.json) and [migration registry](../apps/desktop/src-tauri/src/infrastructure/sqlite.rs).                                                                                 |
| Customer scope   | Limited 0.1.12 pilot. Working app, data and physical printing were owner-reported. See the open keyboard incident in [#19](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/19).                                                            |

## Verified CI

[Quality](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/45110931536) passed on `f55b82f`. [Windows PR acceptance](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/45106985326) passed on `ece1fcc`, which has the same Git tree. PR artifact reinspection was skipped. A release candidate still needs a passing Windows run on its exact source SHA.

[Windows acceptance](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/45059740351) also passed on merge `123def3` after [PR #21](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/21) isolated synthetic launches from normal app data. Earlier acceptance and the PR #13 investigation are preserved in [the final review](PR13_FINAL_REVIEW_20261116.md).

## OneDrive merged functionality

Published `main` merged WP1 in [PR #18](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/18) at [`58ec10f`](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/commit/58ec10fb082c23c0728c93d033cc89036b6439b2). [Quality](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/44926081041) passed on the merge commit. Windows still offers schema 11 encrypted-file recovery before business setup and in Settings. Local Backup remains available in Settings.

[PR #20](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/20) merged WP2–WP5 at `b09d85a`, adding profile-bound OneDrive backup through the local sync folder, automatic scheduling, a cloud status dashboard, and restore as a separate verified local copy. [PR #21](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/21) merged synthetic installer isolation at `123def3`; [Windows acceptance](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/45059740351) passed on that SHA. OneDrive restore is available before business setup and in Settings. See the [backend integration suite](../apps/desktop/src-tauri/tests/cloud_backup.rs), the [dashboard tests](../apps/desktop/src/features/settings/CloudBackup.test.tsx) and the [restore tests](../apps/desktop/src/features/settings/CloudRestore.test.tsx). The candidate handoff records the exact tested SHA. WP6 owner testing on `19620cd` passed upload, first-run restore, reopening the restored workspace, schedule persistence, and backup on close. The automatic Safe check showed a warning even after Windows reported both files in sync. The follow-up makes Windows expose OneDrive metadata during the app's check. The native Dell test used a separate synthetic workspace and confirmed Safe, online-only restore, rejection of an incomplete backup, and the missing-folder prompt. See [PR #20](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/20) for source-matched verification.

## Dell verification

- **Keyboard incident [#19](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/19) remains open.** The earlier desktop loops passed 9/10 on `58ec10f` and 7/10 on `123def3` (application built at tree-identical `98b8633`). Four runs left focus in Party. The focused follow-up captured five successful transitions, with trusted Enter on Party followed by focus on Item 1. EdgeDriver acknowledged dispatch on earlier failures. The cause of the Dell failure and any link to the reported customer outage remain unverified. Keep local traces free of typed text and business data.
- **WP6 close and restart passed.** A due backup published into a dedicated OneDrive test folder before the app restarted. The local snapshot SHA-256 matched its manifest and the seven-day schedule and next due date persisted. Close took about 0.8 seconds. Sync still showed Uploading at the restart check. The first-run record reconciliation remains pending.
- The [Windows QA bootstrap](WINDOWS_QA_BOOTSTRAP.md) is available from the development guide. The setup uses pinned tools and prepares an offline, read-only Sandbox configuration. Actual Sandbox execution was not run.

## Selected UI direction

The Option 3 navigation and Sales worktree is based on main `21255af733b4e34fd8d0dd251f22ffed67bca275`. It adds grouped screen search, visible Sales view controls, common register styling and a Pending Payments view over issued invoices with a saved balance. The view opens existing Payment-In and Aging. See [Tasks](TASKS.md) for the remaining installer scope.

At the tested local commit `81d5551`, the frontend build and 438 tests passed on Linux. Dell passed 14 architecture tests, TypeScript and 28 focused UI tests. Visual preview was unavailable and native Windows screen verification is pending.

## Delivered capabilities

Invoice entry and numbering, Payment-In and eligible reversals, full-page eligible Sales Edit, guarded Sales/Payment Recycle Bin, Item Trace, City and outstanding in Party lookup, quick-create, Classic/Compact A5 templates, and verified local backup with isolated restore. Sales sorting currently works in-session. See [tasks](TASKS.md) for restart persistence and other follow-ups.

For release evidence and approval gates, use the [release playbook](RELEASE_PLAYBOOK.md). For path ownership and commands, use the [repository map](REPOSITORY_MAP.md) and [development guide](DEVELOPMENT_GUIDE.md).
