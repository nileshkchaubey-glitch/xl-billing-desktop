# XL Billing Desktop — Controlled Release Playbook

**APPROVED CI ARTIFACT CLEANUP VERIFIED - 17 Nov 2026; baseline 63aab899a7b841a63a9c0f0d57bf1f79813e812f; 0.1.12/schema 11:** Current owner option 1 authorized only remote synthetic-test-evidence IDs 14210098820, 14239269321, 14251121643 and 14249220978. **PASS:** all four DELETE responses HTTP 204 and readbacks HTTP 404; exact before/after inventory difference is only those four IDs. Repository artifact storage changed 109 / 751,824,468 bytes to 105 / 453,854,810 bytes (-297,969,658 bytes). Every other artifact digest/size and the four workflow runs remain. All four complete off-repo Dell ZIP archives at `C:\dev\_evidence-archive\github-ci-quota-20261117` retain matching SHA256; full ZIP CRC recheck PASS before deletion. Archive manifest SHA256 `dab7484867faa913723d0ca88539329c66a0c9603ba1446c2fe9457289360d89`. Final audit `cleanup-deletion-results.json` SHA256 `b85325d297fe21e87d5a478b62e72533a56da010257cf5fd0b060899f5ac2b2d` is beside the archives. Account-wide quota/server recalculation remains **UNVERIFIED**. PDF verifier eda5d27 and installer guard 3da9498 remain locally verified (42/42 Dell guards); no runtime/data change, push, merge, installer execution or new CI. **NEXT:** Seek current owner approval to push the local PDF verifier, installer-preflight test/CI fixes and status commits to the existing PR #13 branch, triggering source-matched synthetic Quality and Windows CI, including installer build/lifecycle on disposable GitHub runners. No merge or Dell/customer installation is included.

**Release status (16 November 2026):** version **0.1.12 / SQLite schema 11** was installed on one customer PC according to the owner; the owner reports functionality, existing data and physical printing **PASS**. This is a **limited owner-reported pilot**, **not** independently certified/general production. It does not authorize additional customer installs.

## Evidence classification

| Check                                                                        | Status                                            | Source                                                                                                                       |
| ---------------------------------------------------------------------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Dell current-source frontend build and architecture                          | **PASS**                                          | 16 Nov local: `npm run build`; `node scripts/check-architecture.mjs`                                                         |
| Dell refreshed NSIS SHA, uninstall/reinstall, native window 2/2              | **PASS (previous directly verified)**             | Ignored `artifacts/owner-qa-0112-refresh-20261115/`                                                                          |
| Dell actual installed WebView2 Sales/Items/Payment-In layout                 | **PASS 3/3 (previous direct)**                    | `NATIVE_UI_READONLY_V2_RESULT.json`                                                                                          |
| Dell profile/SQLite byte-preservation through refresh                        | **PASS (previous direct)**                        | `FINAL_POST_GUI_DATA_CHECK.json`; protected 437-file backup                                                                  |
| Customer install, transaction tests, old data, physical printer              | **PASS — OWNER REPORT ONLY**                      | Owner conversation 15 Nov; exact hardware/log/DB evidence not independently collected                                        |
| Customer installed EXE SHA, invoice/receipt reconciliation, verified restore | **UNVERIFIED**                                    | Do not imply these passed                                                                                                    |
| GitHub Windows GUI / installer / signing                                     | **GUI 20/20 PASS / INSTALLER BLOCKED / UNSIGNED** | 98e4b2e, run 44023820772; installer build PASS, lifecycle blocked by default-workspace guard; evidence uploads fail on quota |
| Dell physical A5 printer test                                                | **SKIPPED**                                       | Owner-waived Dell QA; later **customer** print owner-reported OK                                                             |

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

**One next action:** Seek current owner approval to push the local PDF verifier, installer-preflight test/CI fixes and status commits to the existing PR #13 branch, triggering source-matched synthetic Quality and Windows CI, including installer build/lifecycle on disposable GitHub runners. No merge or Dell/customer installation is included.
