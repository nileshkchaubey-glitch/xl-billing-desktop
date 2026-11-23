# XL Billing Desktop status

Verified repository baseline on 18 November 2026. Check the live remote, branch and exact SHA before working.

| Item             | Verified state                                                                                                                                                                                                                                                                              |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source           | [PR #13](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/13) merged at [`a9867b9`](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/commit/a9867b9332181ab6003214385e8e83a397036810), following validated candidate `fff98f7` with identical application files. |
| Development      | Canonical Dell checkout is `C:\dev\xl-billing-desktop`. Five older worktrees are locked under `C:\dev\_archive\worktrees`. Development targets `main` and tracks `origin/main`.                                                                                                             |
| App and database | App 0.1.12, SQLite schema 11. Verify against [Tauri config](../apps/desktop/src-tauri/tauri.conf.json) and [migration registry](../apps/desktop/src-tauri/src/infrastructure/sqlite.rs).                                                                                                    |
| Customer scope   | Limited 0.1.12 pilot. The owner reports the working app, data and physical printing passed. This is owner-reported device evidence.                                                                                                                                                         |

## Verified CI

At merged SHA `a9867b9`, [Quality](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/44093994973) and [Windows native acceptance](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/44093995167) passed. Windows artifact reinspection was skipped. The [PR #13 review](PR13_FINAL_REVIEW_20261116.md) preserves the earlier candidate investigation. Check GitHub for results on newer SHAs.

On `main` at `b09d85a`, [Windows acceptance failed at installer preflight](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/45041282148). A WP1 credential-cleanup marker in normal Windows app data makes the synthetic test account look used. The [WP1 comparison run](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/45053685408) uses unchanged WP1 application and test files. The proposed fix keeps that cleanup out of synthetic launches and adds a signed-out OneDrive check to both restored-profile launches.

## OneDrive merged functionality

Published `main` merged WP1 in [PR #18](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/18) at [`58ec10f`](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/commit/58ec10fb082c23c0728c93d033cc89036b6439b2). [Quality](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/44926081041) passed on the merge commit. Windows still offers schema 11 encrypted-file recovery before business setup and in Settings. Local Backup remains available in Settings.

[PR #20](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/20) merged WP2–WP5 at `b09d85a`, adding profile-bound OneDrive backup through the local sync folder, automatic scheduling, a cloud status dashboard, and restore as a separate verified local copy. [PR #21](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/21) merged synthetic installer isolation at `123def3`; [Windows acceptance](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/45059740351) passed on that SHA. OneDrive restore is available before business setup and in Settings. See the [backend integration suite](../apps/desktop/src-tauri/tests/cloud_backup.rs), the [dashboard tests](../apps/desktop/src/features/settings/CloudBackup.test.tsx) and the [restore tests](../apps/desktop/src/features/settings/CloudRestore.test.tsx). The candidate handoff records the exact tested SHA. WP6 owner testing on `19620cd` passed upload, first-run restore, reopening the restored workspace, schedule persistence, and backup on close. The automatic Safe check showed a warning even after Windows reported both files in sync. The follow-up makes Windows expose OneDrive metadata during the app's check. The native Dell test used a separate synthetic workspace and confirmed Safe, online-only restore, rejection of an incomplete backup, and the missing-folder prompt. See [PR #20](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/20) for source-matched verification.

## Windows QA bootstrap (local, not published)

The isolated testing bootstrap is under local branch `chore/qa-isolation-bootstrap`
from verified GitHub main `f55b82f3be1687623d7b3a5669b8316c038dc22f`.
It reuses pinned Node 24 and Rust 1.96, prepares a read-only/offline Sandbox
configuration, and adds focused one-worker test commands without changing
production app or CI. On this source, [Quality CI](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/45110931536)
passed; [Windows PR acceptance](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/45106985326)
passed on `ece1fcc`, whose Git tree matches main. Local script verification and
unresolved local Sandbox prerequisites belong in [Windows QA bootstrap](WINDOWS_QA_BOOTSTRAP.md).
No live customer/device acceptance is claimed.

## Delivered capabilities

Invoice entry and numbering, Payment-In and eligible reversals, full-page eligible Sales Edit, guarded Sales/Payment Recycle Bin, Item Trace, City and outstanding in Party lookup, quick-create, Classic/Compact A5 templates, and verified local backup with isolated restore. Sales sorting currently works in-session. See [tasks](TASKS.md) for restart persistence and other follow-ups.

For release evidence and approval gates, use the [release playbook](RELEASE_PLAYBOOK.md). For path ownership and commands, use the [repository map](REPOSITORY_MAP.md) and [development guide](DEVELOPMENT_GUIDE.md).
