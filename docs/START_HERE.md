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

**BLOCKED:** no accessible disposable Windows environment established. Sandbox executable absent; Hyper-V enumeration **Access denied**, though vmms runs; existing VM/account suitability remains UNVERIFIED. No elevation, account/feature change, VM launch or AWS contact. Genuine installer-over-install upgrade; full invoices/payments/allocations/drafts/imported provenance/masters/openings/settings/numbering/backups preservation; restarts; native picker/cancel/corrupt restore/error/retry remain unverified. Never run 0.1.9 against the owner's newer profile.

**Separate UNVERIFIED/MISSING gates:** native Windows 125% DPI and real printer acceptance; unsigned trust/signing policy; clean-machine WebView2/VC++ x64 prerequisites (NSIS skips WebView2 install); customer-owned Drive one-click OAuth and consent test-user/publication policy. Owner must resolve manual fallback rollout versus separately scoped one-click setup. No secrets requested. Older AWS 0.1.1 -> 0.1.4 / Dell 0.1.0 -> 0.1.1 history does not certify this upgrade.

## Validation and preservation

**Historical frozen-source PASS, not rerun:** 126 React tests/19 files; two production-feature Rust count tests; TypeScript/scoped lint/format; nine architecture tests and 78-module guard; dependency/protected-source/diff checks; synthetic browser review at 960/1024/1366/1920 and 1093 CSS px/DPR1.25; production build and independent packaged native/frontend verification. Browser simulation is not native DPI/printing evidence. No unresolved product-test failure in that recorded evidence.

**SKIPPED:** rebuild/repeated suites, accepted finance/crypto/recovery baselines, A5/printing, installation and deployment. **BLOCKED:** genuine upgrade/native acceptance as above. Current audit product tests not run; capability queries denied are environment limits. Agent left installed app/profile, other worktrees and original untracked handoff untouched. Process inventory found Codex/node activity; precise thread/worktree attribution unavailable (CIM denied; no thread-list tool). No push/merge/tag, real-data/credential read or customer-PC access.

Authoritative gate pack: `.cache/customer-release-gate-20261029/RELEASE_GATE_RESULT.md` and `.json`, artifact/signing/environment verification and preservation snapshots. Prior QA/build details remain `.cache/dashboard-approved-20261029/APPROVED_DASHBOARD_SETTINGS_RESULT.md` and Git history.

**One next action:** Owner provides a safe disposable Windows environment for scoped synthetic upgrade/error-path acceptance; any use/start of the existing AWS QA VM requires explicit action-specific authorization because cloud charges may apply.
