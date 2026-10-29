# XL Billing Desktop - Release checklist

**29 October 2026: BLOCKED; NOT CUSTOMER-READY; customer release NOT APPROVED.** Branch `release/0.1.10-customer-20261029`; frozen application source `dbdbc708ce28e7f83dead8c70f5dbe812cde1cd4`. Exact installer/ZIP hashes and current status: [START_HERE](START_HERE.md). Authoritative ignored evidence: `.cache/customer-release-gate-20261029/RELEASE_GATE_RESULT.md` and `.json`; documentation SHA recorded there separately.

## Evidence accepted within its limits

- Latest installed 0.1.10 acceptance: OWNER-REPORTED PASS (old data intact; Dashboard/Settings good, about 21:52 IST). Earlier Drive backup/uninstall/data-removal/restore acceptance preserved; ledger comparisons owner-reported. Neither establishes genuine predecessor upgrade.
- Predecessor found and verified: 0.1.9 source `3bbbb5db37965c4ce56250065aff2b2fe26fe667`; installer **3,758,967 bytes**, SHA256 `F723530F02FD8F2C47F6E0DF63E2E28DCA18DD530938C8DB0FB04268E4A80D29`; ZIP CRC and both executable manifest hashes PASS. Original Downloads ZIP unchanged; safe ignored copy only. PE 0.1.9 / NotSigned; manifest/Git identity in.xlbilling.desktop.preview, per-user NSIS, Drive disabled/no test-support.
- Current package **3,882,286 bytes**, SHA256 `F4E994D26292DDAF3A4785253C73691FFDF0791C8267CB351408ACC0978D3039`, PE 0.1.10 / NotSigned reverified. Existing build evidence binds source, fresh assets and native payload: `VITE_ENABLE_MANUAL_DRIVE_BACKUP=true`; `desktop,manual-drive-backup,custom-protocol`; no `test-support`; binary xl-billing-desktop. No rebuild or final relabel.
- Historical source QA PASS retained without rerun: 126 React, two Rust count tests, typecheck/scoped lint/format/architecture guards, synthetic responsive/keyboard review and production package verification. Browser DPR simulation is not native DPI acceptance. Broad suites, finance/crypto/recovery and A5/printing repetition SKIPPED; no product-test failures executed in this audit.

## Remaining customer gates

1. **BLOCKED:** establish safe disposable Windows environment and scoped authorization. Sandbox executable absent; Get-VM access denied (vmms running); available/safe VM/accounts UNVERIFIED. No privilege/security changes or cloud launch. Older AWS 0.1.1 -> 0.1.4 and Dell 0.1.0 -> 0.1.1 evidence cannot certify this pair.
2. **UNVERIFIED / BLOCKED:** genuine 0.1.9 install with synthetic profile -> verified backup -> 0.1.10 installer-over-install -> restarts. Compare every invoice/payment/allocation/draft/imported immutable provenance/master/opening/setting/numbering/backup and retain checksums/rollback evidence. Never use the owner profile or run old code against newer schema.
3. **UNVERIFIED / BLOCKED:** isolated native picker/cancel/corrupt restore/error/retry and safe restored-copy activation. Owner success reports and mocked browser/service tests do not cover native failures.
4. **UNVERIFIED:** actual Windows 125% DPI, physical printer/A5 and clean-machine WebView2/VC++ x64 prerequisite behavior. NSIS skips WebView2 installation; existing runtimes expected. No fresh printing/device claim.
5. **MISSING / UNVERIFIED decisions:** signing or explicit unsigned trust rollout acceptance; customer-owned Google Drive manual fallback versus one-click (no embedded public OAuth client ID), Google consent test-user/publication policy. Do not request OAuth secrets/passwords. Preserve XL Billing / in.xlbilling.desktop.preview / 0.1.10; identifier changes require owner decision and migration analysis.
6. Complete required evidence and obtain separate customer release/deployment approval. Never stamp CUSTOMER-READY or relabel/copy the owner-test artifact as final while gates remain.

Installed owner app/profile, originals and all worktrees remain protected. This scope permits read-only audit, ignored artifact copy/evidence and four-doc local commit only; no installation, app launch/kill, account/feature change, customer-PC access, profile/business-data/credential read, cloud start, push/merge/tag or deployment.

**One next action:** Owner provides a safe disposable Windows environment for scoped synthetic upgrade/error-path acceptance; any use/start of the existing AWS QA VM requires explicit action-specific authorization because cloud charges may apply.
