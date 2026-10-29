# XL Billing Desktop - Current status

**29 October 2026: release preparation BLOCKED; NOT CUSTOMER-READY; customer release NOT APPROVED.** Repository `nileshkchaubey-glitch/xl-billing-desktop`; worktree `C:\dev\xl-billing-manual-drive-20261028`; branch `release/0.1.10-customer-20261029`; frozen application source `dbdbc708ce28e7f83dead8c70f5dbe812cde1cd4`. This update changes documentation only; exact docs commit is recorded separately in the ignored result.

Owner reports successful installed 0.1.10 owner-test acceptance about 21:52 IST: old data intact, Dashboard and Settings good. **OWNER-REPORTED PASS**; no independent ledger comparison or genuine 0.1.9 -> 0.1.10 upgrade established. Earlier owner-reported Dell encrypted Drive backup/uninstall/data removal/restore PASS is preserved; fresh recovery is not upgrade acceptance.

## New owner-test artifact

Unchanged installer: `C:\dev\xl-billing-manual-drive-20261028\.cache\dashboard-approved-20261029\owner-test-dbdbc708ce28e7f83dead8c70f5dbe812cde1cd4\XL-Billing_0.1.10_dbdbc708ce28e7f83dead8c70f5dbe812cde1cd4_OWNER-TEST_NOT-CUSTOMER-READY_unsigned_x64-setup.exe`

**3,882,286 bytes**; SHA256 `F4E994D26292DDAF3A4785253C73691FFDF0791C8267CB351408ACC0978D3039`; rehash/PE/signature checks **PASS**, version **0.1.10**, **NotSigned**. Identity **XL Billing / in.xlbilling.desktop.preview**; binary **xl-billing-desktop**. Existing build evidence: `VITE_ENABLE_MANUAL_DRIVE_BACKUP=true`; `desktop,manual-drive-backup,custom-protocol`; no `test-support`; no embedded public OAuth client ID (manual setup/fallback). No rebuild, final relabel or execution. Identifier changes need owner decision and migration review.

## Verified predecessor and remaining gates

Original `C:\Users\Nilesh\Downloads\XL-Billing-0.1.9-Owner-Test-3bbbb5d.zip` preserved; **8,875,595 bytes**; SHA256 `DBC303FEE02D3D7B694E332F6DEE9E6512F964B851C58EC156B06FAEED610DD5`. Python ZipFile CRC/testzip and both contained executable hashes **PASS**; safe copy in `.cache/customer-release-gate-20261029/prior-0.1.9/` only.

- NSIS **3,758,967 bytes**, SHA256 `F723530F02FD8F2C47F6E0DF63E2E28DCA18DD530938C8DB0FB04268E4A80D29`.
- Standalone **15,738,880 bytes**, SHA256 `3BDE881BD6560B0DCCDC6B4B8A79AD1A254EA4B43994AFBBA0A9586F1547C83C`.
- Both PE versions **0.1.9**, **NotSigned**. BUILD.txt declares source `3bbbb5db37965c4ce56250065aff2b2fe26fe667`, same identifier, per-user NSIS, Drive disabled/no test-support; matching Git configs reviewed. Manifest provenance is not signed publisher attestation.

**Owner now owns upgrade acceptance:** “I will personally test 0.1.9 to 0.1.10 upgrade after backup. Complete the rest.” Follow [OWNER_0110_UPGRADE_ACCEPTANCE](OWNER_0110_UPGRADE_ACCEPTANCE.md) in a separate disposable Windows user/VM, never the installed Dell user. Genuine installer-over-install upgrade, full profile/imported-provenance preservation and restarts remain **UNVERIFIED / BLOCKED pending owner results**. No environment was established by the agent. Do not downgrade the current installed 0.1.10, even after backup.

**Targeted evidence review DONE / PASS (static review, no execution):** `tests/encrypted_restore.rs` contains three Rust cases covering refused consent, wrong words, tampering/corruption/path hazards, bad manifest/schema/SQLite, verified sibling retries and unchanged archive/no automatic selection. `EncryptedRestore.test.tsx` covers mocked picker cancel, masked/cleared words, duplicate submission prevention, separate restore/activation consent, wrong-word/corrupt error and explicit retry. Existing `rust-recovery-final.log` records 3/3 historical PASS; no new run. This closes automated coverage review, not live native GUI acceptance.

**Runtime/config review DONE / PASS within static limits:** both versions configure per-user NSIS, downgrade rejection and WebView2 skip; generated 0.1.10 installer requests user-level execution and defaults to LocalAppData, with saved-location reuse. Owner must confirm actual private destination. Packaged native PE is x64, imports Windows/UCRT, with no direct VCRUNTIME/MSVCP import; this does not establish all dependencies or customer runtime readiness. No runtime registry/data read or installation performed. Clean-machine startup/WebView2/VC++ x64 availability and native Windows 125% DPI remain **UNVERIFIED**. Existing owner-approved A5 printing is preserved; unchanged printing retest **SKIPPED**, no fresh printer claim.

**Owner decisions outstanding:** package unsigned; signing/SmartScreen trust approach unresolved. Retain `in.xlbilling.desktop.preview` for upgrade continuity. Drive manual flow exists but public OAuth client ID is absent; fresh-PC one-click requires separate configuration and resolved consent/test-user/publication policy. Unsigned/manual Google rollout requires owner approval. No automatic cloud/sync promise or customer installation authority.

## Validation and preservation

**Historical frozen-source PASS, not rerun:** 126 React tests/19 files; two production-feature Rust count tests; TypeScript/scoped lint/format; nine architecture tests and 78-module guard; dependency/protected-source/diff checks; synthetic browser review at 960/1024/1366/1920 and 1093 CSS px/DPR1.25; production build and independent packaged native/frontend verification. Browser simulation is not native DPI/printing evidence. No unresolved product-test failure in that recorded evidence.

**SKIPPED:** repeated tests/builds, A5/Drive/finance/crypto baselines, installation and deployment. **BLOCKED / UNVERIFIED:** owner-only upgrade/preservation/restarts, native GUI failures/retry, native DPI/runtime startup and outstanding rollout decisions. No executed product tests or fresh runtime PASS. Installed app/profile, original untracked handoff and all other worktrees protected. Codex/node activity observed; no thread-list tool available for precise attribution.

Historical gate pack: `.cache/customer-release-gate-20261029/RELEASE_GATE_RESULT.md` and `.json` (preserved, predates this owner delegation). Latest bounded review, exact docs SHA and preservation: ignored `.cache/customer-release-gate-20261029/OWNER_HANDOFF_RESULT.md`. Prior QA/build details remain `.cache/dashboard-approved-20261029/APPROVED_DASHBOARD_SETTINGS_RESULT.md` and Git history.

**One next action:** Owner returns isolated upgrade and native GUI results using [OWNER_0110_UPGRADE_ACCEPTANCE](OWNER_0110_UPGRADE_ACCEPTANCE.md), and approves unsigned/manual Google rollout before customer release.
