# Easy Backup & Restore UI — Local Acceptance

**21 October 2026 — VERIFIED LOCAL FRONTEND MILESTONE. NOT AN INSTALLED RELEASE.**

- Repository: `C:\dev\xl-billing-desktop`; branch: `feature/ui-redesign`.
- Previous frozen Windows 0.1.2 QA HEAD: `ea319b55da6dee849f7ff25a33cd4a2d73966a44`. Frozen artifact build source: `98a361b321e1c2a0b240552cacfd19dfc4bd4f9b`.
- UI-only implementation commit: **`a77171410f39a5ed0c0150c1abfef12e44b06a48`**.
- Owner requested Vyapar-like simple English and fewer confusing concepts in Backup & Restore, plus later easier invoice/import labels. This milestone deliberately addresses **Backup & Restore only**; Invoice/Import UX is a later separate task.

## Visible labels and flow

| Previous text                            | New customer-facing text                   |
| ---------------------------------------- | ------------------------------------------ |
| Create Backup / Create Backup button     | Backup to Computer / Backup Now            |
| Change backup location                   | Change Folder                              |
| Choose Backup to Restore                 | Choose Backup                              |
| Verification passed                      | Backup is ready to restore                 |
| Create Restored Copy                     | Restore Backup                             |
| Open Restored Copy                       | Open Restored Data                         |
| Advanced diagnostics                     | Technical Details                          |
| Long workspace/verification explanations | Short, clear backup/safety/status messages |

Real restore flow remains **Choose Backup → inspect business/date/record counts → explicitly confirm that existing data remains unchanged → Restore Backup (creates verified separate copy) → Open Restored Data**. The explicit safety acknowledgement and activation after verification are intentional. Neither Save nor Restore silently replaces live SQLite.

First use selects a folder; subsequent `Backup Now` uses the remembered folder. The backup uses the original Rust verified snapshot/hash/manifest/recovery logic. Startup and pre-upgrade backups remain enabled. No Drive/cloud integration, local encryption, database mutation, contract/Rust changes or new dependencies.

## Actual results

| Check                                                                                                                           | Result                                                 | Evidence                                                    |
| ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------------- |
| Focused React for LocalBackup, Settings, App                                                                                    | **18 PASS / 3 files**, 0 fail                          | `artifacts/backup-simple-20261021/focused-react.log`        |
| Synthetic Chrome browser via existing local bridge (backup/restore, corruption refusal, isolated recovery, settings navigation) | **3 PASS**, 0 fail                                     | `artifacts/backup-simple-20261021/browser-backup-final.log` |
| `npm run typecheck`                                                                                                             | **PASS**                                               | `artifacts/backup-simple-20261021/typecheck.log`            |
| `npm run lint`                                                                                                                  | **PASS**                                               | `artifacts/backup-simple-20261021/lint.log`                 |
| `npm run test:architecture`                                                                                                     | **8 PASS**                                             | `artifacts/backup-simple-20261021/architecture.log`         |
| `npm run build`                                                                                                                 | **PASS** (Vite frontend only; not a Windows installer) | `artifacts/backup-simple-20261021/build.log`                |
| Scoped Prettier and `git diff --check`                                                                                          | **PASS after formatting**                              | Final local validation                                      |
| Actual installed/native Windows restore with this new UI                                                                        | **NOT RUN**                                            | Needs next source-matched native Windows candidate          |
| Full 217 React / broad browser / Rust suite                                                                                     | **NOT RERUN for this text-only UI task**               | Previous source-specific evidence retained; no new claims   |

Initial browser attempts failed on old hard-coded _success text/heading/checkbox_ selectors (not backup corruption or implementation errors). Assertions were updated to the new visible wording and all **3/3 browser flows passed**; logs/screenshots of earlier failures retained. An initial Prettier warning for two files, later one E2E file, was corrected before the commit.

Browser mode uses a synthetic Rust/SQLite test bridge and Chrome, **not** the actual installed Windows app. No real customer account, data, backups or devices were used; no printer was changed.

## Release integrity and what remains

- The verified 0.1.2 EXE SHA-256 `c8669e31c9d0c412e04a9f5131c2a4bfb8fd9ff1e3bf46f55b8e89e69732b8f9` and installer SHA-256 `debfe4a257ca332cb1f379913c2b406a4453e02bab9bf271e751a9b84153a6fe` are **previous frozen build artifacts** that **do not contain these UI wording changes**. Do not relabel them as updated or overwrite/rebuild an artifact with the same 0.1.2 version. Installed 0.1.1 remains untouched.
- Historical `tests/windows/owner-candidate-acceptance.mjs` is preserved unchanged for the exact 0.1.2 source-hashed acceptance; reusable UI tests were updated for new labels. If a newer version is approved, make a new source-matched acceptance run for the new build.
- **BLOCKED without a disposable Windows environment:** clean install, real 0.1.1→new version upgrade, uninstall/preservation, SmartScreen/security and installed shortcut behaviors. Unsigned install must not bypass protection.
- **Owner-deferred:** cosmetic Dashboard adjustments and actual HP printer A5 paper. Owner has already accepted A5 sizing. Google Drive backups, Sheets, app password and broader invoice UX remain unimplemented/future work.
- The two untracked reference folders are preserved. No push, merge, GitHub Actions, installer execution, updater activation or customer file access.

**ONE recommended next action:** prepare an authorized disposable Windows VM/spare PC for clean-install and upgrade QA; while that is being arranged, owner-approved simple invoice/import terminology can be a separate small local frontend milestone before one final new versioned Windows candidate is built. Avoid repeated 0.1.2 rebuilds or duplicate completed QA.
