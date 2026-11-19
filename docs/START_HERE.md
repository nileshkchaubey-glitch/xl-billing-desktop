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

## Unreleased local WP1 candidate

The local WP1 branch removes the retired upload and sign-in flow. It retains schema 11 encrypted recovery on Windows in Business Setup and under Settings → Backup & Restore → Cloud. The first-run screen offers encrypted-file recovery. Folder-based Local Backup remains under Settings after business setup.

Candidate checks use the [offline release guard](../tests/architecture/offline-release.test.mjs) and [Windows encrypted recovery suite](../apps/desktop/src-tauri/tests/encrypted_restore.rs), including the synthetic archive made from the published baseline. The branch handoff records the tested commit and results. Release acceptance remains scoped to the published baseline.

## Delivered capabilities

Invoice entry and numbering, Payment-In and eligible reversals, full-page eligible Sales Edit, guarded Sales/Payment Recycle Bin, Item Trace, City and outstanding in Party lookup, quick-create, Classic/Compact A5 templates, and verified local backup with isolated restore. Sales sorting currently works in-session. See [tasks](TASKS.md) for restart persistence and other follow-ups.

For release evidence and approval gates, use the [release playbook](RELEASE_PLAYBOOK.md). For path ownership and commands, use the [repository map](REPOSITORY_MAP.md) and [development guide](DEVELOPMENT_GUIDE.md).
