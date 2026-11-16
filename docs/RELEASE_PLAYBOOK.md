# XL Billing Desktop — Controlled Release Playbook

**PR #13 LOCAL PREP — 16 Nov 2026; branch chore/repo-cleanup-20261116, UI 901bf1b, E2E d1eaf98:** **PASS (Dell):** React 72/72 files, 442/442 tests; TypeScript/Vite frontend build; Rust 199 passed, 0 failed, 2 ignored; Clippy all-targets exit 0/0 warnings; previously architecture 12/12, formatting, ESLint, 29 focused Playwright and 7 synthetic A5 PDF checks. **GitHub Draft PR #13 (a5ae3f4, older remote head):** Windows build and other core/web steps PASS; full Playwright E2E 88 passed/31 failed, downstream PDF/performance skipped. **NOT RUN on the current local changes:** full Playwright and Windows native W3C. The full 340-file PR source review is INCOMPLETE; merge remains BLOCKED. The three scoped commits are local only; no push, merge, installer or customer access. **NEXT:** owner approval for a normal push to Draft PR #13, followed by source/CI review; merge needs separate approval.

**Release status (16 November 2026):** version **0.1.12 / SQLite schema 11** was installed on one customer PC according to the owner; the owner reports functionality, existing data and physical printing **PASS**. This is a **limited owner-reported pilot**, **not** independently certified/general production. It does not authorize additional customer installs.

## Evidence classification

| Check                                                                        | Status                                | Source                                                                                |
| ---------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------- |
| Dell current-source frontend build and architecture                          | **PASS**                              | 16 Nov local: `npm run build`; `node scripts/check-architecture.mjs`                  |
| Dell refreshed NSIS SHA, uninstall/reinstall, native window 2/2              | **PASS (previous directly verified)** | Ignored `artifacts/owner-qa-0112-refresh-20261115/`                                   |
| Dell actual installed WebView2 Sales/Items/Payment-In layout                 | **PASS 3/3 (previous direct)**        | `NATIVE_UI_READONLY_V2_RESULT.json`                                                   |
| Dell profile/SQLite byte-preservation through refresh                        | **PASS (previous direct)**            | `FINAL_POST_GUI_DATA_CHECK.json`; protected 437-file backup                           |
| Customer install, transaction tests, old data, physical printer              | **PASS — OWNER REPORT ONLY**          | Owner conversation 15 Nov; exact hardware/log/DB evidence not independently collected |
| Customer installed EXE SHA, invoice/receipt reconciliation, verified restore | **UNVERIFIED**                        | Do not imply these passed                                                             |
| Clean-user Windows native W3C and publisher signing                          | **NOT RUN / UNSIGNED**                | GitHub remote CI ran separately; Playwright E2E failed 31 cases, not native W3C proof |
| Dell physical A5 printer test                                                | **SKIPPED**                           | Owner-waived Dell QA; later **customer** print owner-reported OK                      |

No current full-suite result should be invented from old isolated runs. See [QA_PLAN](QA_PLAN.md) and [RISK_REGISTER](RISK_REGISTER.md).

## Protected release identity

- Repo: `nileshkchaubey-glitch/xl-billing-desktop`; **application source** `c15c8457e4fe6264342c3e82404d47d53f439b44`.
- Verified _local_ customer pilot candidate EXE: `artifacts/customer-0112-candidate-20261115/XL-Billing-0.1.12-Customer-Pilot-CANDIDATE-UNSIGNED-x64-setup.exe`.
- Bytes: **3,824,796**; SHA256: `ED0292616E7D5B70680E8A5B79C58A4968F87B91D4D0A40F24910E9810C9D182`.
- NSIS install mode `currentUser`; app identifier `in.xlbilling.desktop.preview`; WebView2 runtime required. The old 0.1.10 rollback Git branch/worktree remains protected.
- **The customer candidate is unsigned.** A matching hash proves file integrity, **not publisher authenticity or financial acceptance**. Do not instruct anyone to disable SmartScreen/Defender.

## Gate before ANY new customer-device upgrade

1. **Owner permission for the exact device and operation** (not inherited from the pilot). Confirm version/user/app identifier and offline use; never run installer as a different Windows account.
2. Close the old app. Collect/verifiably copy the old database/profile and **immutable pre-upgrade backup** to separate media. Confirm a workable isolated rollback/recovery plan and original evidence.
3. Record invoice numbers/counts, money totals, Party/Item Unicode data, receipts, allocations, outstanding and latest transaction before upgrade. Keep imported original invoices/receipts immutable.
4. Check intended source and SHA256 against the actual received EXE. Confirm native Windows/printing/backup/restore requirements. Avoid destructive uninstall of the only original profile.
5. Upgrade only after the owner explicitly accepts the migration/test scope. Never run 0.1.10 against a schema-11 profile. Migrations are additive and checked in Rust/SQLite.
6. Compare all recorded financial data after upgrade and restart; verify Save, Edit where eligible, guarded Delete, Payment-In, backup and physical A5 print. Record device/runtime/version/hash and **PASS/FAIL** per operation.
7. If anything differs, **stop writes**, preserve both profiles and evidence, and use a pre-verified backup in a separately prepared recovery environment. No automatic destructive rollback.

## General-release gate (not passed)

Required before claiming general rollout: representative clean-user Windows installation, full source-matched Rust/React/browser/Windows native W3C tests and CI; invoice/payment/backup/print regression, real hardware print checks, signed/publisher trust decision and explicit owner rollout authorization. The controlled pilot does not waive these automatically.

## Documentation-only maintenance

C1 retired 149 historical evidence files with a verified off-repo ZIP, Git history and [link-safe index](archive/EVIDENCE_INDEX.md). C3 alone was permanently deleted under explicit owner approval. Four C2 old installer EXEs stay staged and recoverable; the customer 0.1.12 installer, current native release/debug cache, non-EXE QA reports and two protected Dell backup originals remain. No push, merge, customer deployment, new build or financial change.

**One next action:** obtain specific owner approval to push these three local commits to the existing Draft PR #13 branch; review fresh GitHub Actions and the remaining full-PR source delta before requesting separate merge approval. No push, merge, installer or customer operation now.
