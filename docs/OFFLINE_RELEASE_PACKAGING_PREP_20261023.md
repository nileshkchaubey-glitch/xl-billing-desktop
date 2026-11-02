# XL Billing Desktop — Offline-First final installer preparation (23 October 2026)

## Purpose

Preparation **only**, at owner's request. **NO installer/EXE build, installation, tests, WebDriver, cloud OAuth, customer-data access, push, merge, signing or cleanup performed**. Source: `C:\dev\xl-billing-integration`, clean `feature/f02-f04-integration`, HEAD before this documentation update `63a9648ab40be958c34154f28fa46dbc0dd3b1c0`.

## Existing evidence — reuse, do not rerun

- `edcb584` disables Google UI and production native OAuth/Drive IPC, preserving future test-only cloud code. Never include `test-support` in customer bundling.
- `788c24a` and `docs/OFFLINE_RELEASE_GATE1_BACKUP_PDF_20261023.md`: 50/50 focused React, 22/22 Rust backup/recovery/PDF, 11/11 architecture; typecheck/lint/frontend production build and Windows native checks PASS. These are source/synthetic results; not a newly produced installed PDF/GUI lifecycle pass.
- `e64e2cc`: owner accepted X01 Excel/CSV design. F01-F09, C10, B05, S01, U01 source implementation/other evidence exists; do not reimplement or re-audit these without a relevant defect.

## Packaging inputs confirmed read-only

| Property                           | Verified on Dell                                                                                          | Decision                                                                                                                                                             |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| npm, Cargo, Tauri project versions | All `0.1.8`; owner installed app registry also reports `0.1.8`                                            | **Propose `0.1.9` as next increasing candidate**; owner approval required before editing version or building. All 3 must match.                                      |
| Tauri base bundle                  | `bundle.active=false` in `apps/desktop/src-tauri/tauri.conf.json`                                         | Use existing `apps/desktop/src-tauri/tauri.windows-beta.conf.json` **overlay** for NSIS. Never produce/deploy an unbundled EXE as a customer installer.              |
| NSIS overlay                       | `targets=[nsis]`, `installMode=currentUser`, `allowDowngrades=false`, English UI, Start Menu `XL Billing` | Preserve existing per-user mode for compatibility with installed `0.1.8`.                                                                                            |
| Application identifier             | `in.xlbilling.desktop.preview`                                                                            | **Keep it unchanged** for data-path/upgrade compatibility, despite provisional branding. Any rename needs a reviewed profile/data migration, not a release-day edit. |
| Runtime policy                     | `webviewInstallMode=skip`                                                                                 | WebView2 + required VC++ x64 runtime must already exist; don't assume customer installation succeeds offline on a bare PC.                                           |
| Signing                            | Historical candidate reported unsigned/NotSigned; signing not set up or approved                          | Label any unsigned pilot candidate clearly, disclose Windows SmartScreen publisher warning; do not bypass protection or buy signing.                                 |
| Local free disk                    | About **15.16 GiB** on C: at inspection                                                                   | Adequate for preparation, no disk cleanup yet.                                                                                                                       |
| Production cloud                   | Google Drive excluded from UI and five Tauri commands in normal `desktop` build                           | Do not use `desktop,test-support` for customer release. No live OAuth/Drive QA required for offline scope.                                                           |

## Fastest safe packaging sequence (not executed)

1. **Freeze exactly one release candidate** after owner approves proposed `0.1.9`. Record exact source SHA, git clean state, feature mode `desktop`, existing identifier, config overlay and app-data compatibility. Bump npm/Cargo/Tauri versions together **only after approval**; no feature additions or SaaS branding work. Preserve `0.1.8` evidence, binaries and data.
2. **Build exactly one owner candidate** using existing Tauri Windows NSIS overlay, regular production `desktop` feature **without test-support**, once; generate source/manifest metadata, file sizes, SHA-256 for EXE + Setup, signing status and prerequisite notes. Retain a separate immutable artifact directory. **Requires owner's separate explicit authorization for build.**
3. **Minimum independent safety gate only** (no repeated complete QA suites): on genuinely isolated disposable Windows VM/account, use synthetic data to confirm: ordinary NSIS launch + shortcut, local Backup Now → verified isolated Restore → restart, native A5 Save PDF opens with correct page size/totals, and **0.1.8 → higher `0.1.9` data-preserving upgrade** plus data-safe uninstall/reinstall. One short owner hardware check for intended printer/display/backup media. Preserve failed evidence; never touch real customer/owner database or installed 0.1.8 during this gate.
4. Show exact PASS/FAIL/BLOCKED and SHA-256 to owner. Obtain explicit **pilot/customer deployment approval** before sending/installing on a customer PC. Record unsigned publisher trust/SmartScreen warning if unresolved. Do not silently access, migrate or import customer data.
5. R08 safe disk cleanup **last**, only under owner approval. No GitHub push/merge/update publishing in this preparation.

## Explicit exclusions / outstanding non-release features

Google C01/C03 still source-only, live OAuth HTTP 400 but **out of offline release scope**. Future X02 Sales CSV, SaaS, branding/logo, GST, inventory and cloud restore not part of this installer. Do not block this offline candidate on unapproved features.

## Single next owner gate

**Approve one `0.1.9` offline NSIS owner-test candidate build** when ready. Until then keep working tree and currently installed `0.1.8` unchanged. No legacy QA repetition.
