# XL Billing Desktop — Controlled Release Playbook

**APPROVED PUSH + FRESH CI REVIEWED - 17 Nov 2026; source 43dbb21c8b40fe8214d40bdc546bfa122a6368cb; 0.1.12/schema 11:** Owner option 1 authorized seven commits through 43dbb21 and source-matched synthetic CI. PR #13 remote HEAD verified; merge not performed. **Quality 44070265195:** architecture/format/typecheck/lint, React 444/444, Rust/Clippy and Linux/frontend + Windows builds **PASS**. Browser **116 PASS / 3 FAIL**: 1366x768 at 150% simulated scaling, STANDARD 1/8 rows and DETAILS 1 row; invoice-scroll.spec.ts:383 expected scrollY 274, received 315. Stable-frame correction is not reliably accepted on CI; root cause **UNVERIFIED**. Independent browser PDF inspection and scale-performance drill **SKIPPED**. **Windows 44070259291:** prerequisite guards 41 PASS / 1 explicit hosted-runner owner-probe SKIP; native Rust **PASS**, GUI/IPC **20/20 PASS**; installer build and disposable-runner install, restored-profile two launches/restart, uninstall and exact DB-hash preservation **PASS**. Both workflows finish **FAIL**: Quality also has browser failures; all three evidence/owner uploads fail on storage quota, dependent Windows artifact download fails and independent PDF/owner inspection is **BLOCKED**; zero artifacts created. Service reports quota recalculation every 6-12 hours; repo-only inventory remains separate from account quota. Source-matched logs and `ci-43dbb21-review.json` (SHA256 `b3ce068675bed04c67eebb472756d9786640108d048fb9ea2c424bc45076a9f3`) are retained in ignored Dell `artifacts/scroll-review-20261117`. Protected off-repo CI archives remain; no app/financial rule, Dell/customer install or further deletion changed. **NEXT:** Diagnose only the three failing 150%-simulated-scaling invoice-scroll cases with focused synthetic focus/scroll/layout traces. Preserve the exact no-recenter assertion and distinguish application behavior from test timing before proposing a correction; no further push, merge or installer execution is authorized.

**Release status (16 November 2026):** version **0.1.12 / SQLite schema 11** was installed on one customer PC according to the owner; the owner reports functionality, existing data and physical printing **PASS**. This is a **limited owner-reported pilot**, **not** independently certified/general production. It does not authorize additional customer installs.

## Evidence classification

| Check                                                                        | Status                                              | Source                                                                                                                                                                     |
| ---------------------------------------------------------------------------- | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dell current-source frontend build and architecture                          | **PASS**                                            | 16 Nov local: `npm run build`; `node scripts/check-architecture.mjs`                                                                                                       |
| Dell refreshed NSIS SHA, uninstall/reinstall, native window 2/2              | **PASS (previous directly verified)**               | Ignored `artifacts/owner-qa-0112-refresh-20261115/`                                                                                                                        |
| Dell actual installed WebView2 Sales/Items/Payment-In layout                 | **PASS 3/3 (previous direct)**                      | `NATIVE_UI_READONLY_V2_RESULT.json`                                                                                                                                        |
| Dell profile/SQLite byte-preservation through refresh                        | **PASS (previous direct)**                          | `FINAL_POST_GUI_DATA_CHECK.json`; protected 437-file backup                                                                                                                |
| Customer install, transaction tests, old data, physical printer              | **PASS — OWNER REPORT ONLY**                        | Owner conversation 15 Nov; exact hardware/log/DB evidence not independently collected                                                                                      |
| Customer installed EXE SHA, invoice/receipt reconciliation, verified restore | **UNVERIFIED**                                      | Do not imply these passed                                                                                                                                                  |
| GitHub Windows GUI / installer / signing                                     | **GUI 20/20 + EPHEMERAL LIFECYCLE PASS / UNSIGNED** | 43dbb21, run 44070259291: build, two installed launches, uninstall and synthetic DB-byte preservation PASS; workflow FAIL on quota uploads, independent inspection BLOCKED |
| Dell physical A5 printer test                                                | **SKIPPED**                                         | Owner-waived Dell QA; later **customer** print owner-reported OK                                                                                                           |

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

C1 retired 149 historical evidence files with a verified off-repo ZIP, Git history and [link-safe index](archive/EVIDENCE_INDEX.md). C3 alone was permanently deleted under explicit owner approval. Four C2 old installer EXEs stay staged and recoverable; the customer 0.1.12 installer, current native release/debug cache, non-EXE QA reports and two protected Dell backup originals remain. That historical cleanup did not authorize release operations. The current separately approved push/ephemeral CI is recorded above; customer deployment and financial changes remain outside scope.

**One next action:** Diagnose only the three failing 150%-simulated-scaling invoice-scroll cases with focused synthetic focus/scroll/layout traces. Preserve the exact no-recenter assertion and distinguish application behavior from test timing before proposing a correction; no further push, merge or installer execution is authorized.
