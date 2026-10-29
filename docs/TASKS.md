# XL Billing Desktop - Current tasks

Branch `release/0.1.10-customer-20261029`; frozen application source `dbdbc708ce28e7f83dead8c70f5dbe812cde1cd4`. Exact artifacts and limits: [START_HERE](START_HERE.md). **BLOCKED; NOT CUSTOMER-READY; customer release NOT APPROVED.**

| Task | Status |
| --- | --- |
| Approved Dashboard/Settings integration and QA | DONE: historical frozen-source PASS, not repeated |
| Installed 0.1.10 UI/data safety | DONE: OWNER-REPORTED PASS; old data safe, Dashboard/Settings approved; not predecessor upgrade proof |
| Verified 0.1.9 / unchanged 0.1.10 artifacts | DONE: recorded CRC/hash/PE/signature evidence preserved; both unsigned; no copy/relabel/rebuild |
| Restore automated coverage review | DONE: three Rust tests plus React mock scenarios cover cancel, wrong words/corruption, retry, isolation and activation consent; historical recovery 3/3 PASS, no rerun |
| Runtime/identity/installer static review | DONE: per-user NSIS, saved-location check required, WebView2 skip, x64/UCRT imports; retain .preview / XL Billing / 0.1.10 / xl-billing-desktop |
| Owner acceptance procedure | DONE: [OWNER_0110_UPGRADE_ACCEPTANCE](OWNER_0110_UPGRADE_ACCEPTANCE.md), synthetic/disposable user or VM only |
| Genuine 0.1.9 -> 0.1.10 upgrade, full preservation/imported proof, restarts | UNVERIFIED / BLOCKED pending owner execution/results; never downgrade current Dell user |
| Live native picker/cancel/corrupt restore/error/retry and activation | UNVERIFIED / BLOCKED pending owner isolated GUI results; mocks are not native evidence |
| Native 125% DPI / clean-machine runtime startup | UNVERIFIED pending owner results; local config/import inspection is not customer-PC acceptance |
| A5 owner-approved printing / Drive / finance baselines | PRESERVED; unchanged retests SKIPPED; no fresh device/cloud claim |
| Signing/unsigned SmartScreen trust | MISSING owner decision/acceptance; package remains unsigned |
| Manual Google rollout / one-click OAuth / consent policy | MISSING owner decision; public client ID absent, fresh-PC one-click unavailable without separate setup/policy resolution |
| Customer release/install | BLOCKED; separate owner permission required after acceptance and rollout decisions |

Documentation-only local commit authorized; no push/merge/tag. Tests/builds not rerun. Installed app/profile, untracked handoff and other worktrees protected. Historical gate pack remains unchanged; latest review/docs SHA: `.cache/customer-release-gate-20261029/OWNER_HANDOFF_RESULT.md`.

**One next action:** Owner returns isolated upgrade and native GUI results using [OWNER_0110_UPGRADE_ACCEPTANCE](OWNER_0110_UPGRADE_ACCEPTANCE.md), and approves unsigned/manual Google rollout before customer release.
