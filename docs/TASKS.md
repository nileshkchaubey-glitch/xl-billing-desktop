# XL Billing Desktop - Current tasks

Branch `release/0.1.10-customer-20261029`; frozen application source `dbdbc708ce28e7f83dead8c70f5dbe812cde1cd4`. Exact hashes and authoritative status: [START_HERE](START_HERE.md). Ignored gate pack: `.cache/customer-release-gate-20261029/RELEASE_GATE_RESULT.md` and `.json`.

| Task | Status |
| --- | --- |
| Approved Dashboard/Settings integration and focused QA | DONE: historical PASS; 126 React / two Rust tests and static/browser/build guards; not repeated |
| Latest installed 0.1.10 UI/data preservation | DONE: OWNER-REPORTED PASS about 21:52 IST; old data intact, Dashboard/Settings good |
| Genuine predecessor artifact | DONE: 0.1.9 CRC/manifests/actual bytes/PE/signature verified; source 3bbbb5d; installer SHA256 F723530F02FD8F2C47F6E0DF63E2E28DCA18DD530938C8DB0FB04268E4A80D29; original ZIP preserved |
| Current 0.1.10 owner-test artifact | DONE: unchanged hash/PE verified, NotSigned; no final relabel/rebuild |
| Disposable Windows environment | MISSING / BLOCKED: Sandbox absent; Hyper-V enumeration denied; VM/account suitability UNVERIFIED |
| Genuine 0.1.9 -> 0.1.10 upgrade, full profile preservation and restarts | UNVERIFIED / BLOCKED pending safe environment; owner-reported reinstall/recovery does not prove upgrade |
| Native picker/cancel/corrupt restore/error/retry | UNVERIFIED / BLOCKED pending isolated native acceptance |
| Native 125% DPI / real printing / runtime prerequisites | UNVERIFIED; no fresh device/clean-machine claim |
| Signing/unsigned trust and production identifier policy | MISSING / UNVERIFIED decision; retain current .preview identifier and 0.1.10 |
| Customer-owned Drive one-click / consent policy | MISSING / UNVERIFIED; embedded public client ID absent; manual fallback remains |
| Customer release | MISSING approval; NOT CUSTOMER-READY |

Documentation-only commit authorized; no push/merge/tag. Installed app/profile, untracked handoff and other worktrees protected. No product tests rerun or unresolved executed product failures; existing recovery/finance/printing baselines SKIPPED, historical PASS preserved.

**One next action:** Owner provides a safe disposable Windows environment for scoped synthetic upgrade/error-path acceptance; any use/start of the existing AWS QA VM requires explicit action-specific authorization because cloud charges may apply.
