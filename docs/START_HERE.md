# XL Billing Desktop - Current status

**30 October 2026: final unsigned distribution candidate BUILT; scoped package checks PASS.** Owner explicitly approved local packaging, unsigned trust and MANUAL Google Drive for controlled rollout. This does not authorize agent deployment or certify unrun device tests.

Repository `nileshkchaubey-glitch/xl-billing-desktop`; Dell worktree `C:\dev\xl-billing-manual-drive-20261028`; branch `release/0.1.10-customer-20261029`. Frozen application source **`dbdbc708ce28e7f83dead8c70f5dbe812cde1cd4`**; build-time docs HEAD `661c3a379166e8e7eee47b62c9dfb0ef34b57137`. Only the four primary docs changed after the build; final docs commit is recorded in the ignored result.

**30 October repository-hygiene update:** Root README/documentation navigation aligned to frozen 0.1.10; generated outputs remain Git-ignored and historical test evidence preserved. No Cloudflare provider code is present in this release branch; Linux cloud-named scripts are synthetic QA infrastructure. Local-only Dell handoff ignored. Release-branch push is NOT a new installer/customer deployment or native acceptance.

## New final artifact

`C:\dev\xl-billing-manual-drive-20261028\.cache\customer-release-final-20261030\XL-Billing-0.1.10-Customer-Release-UNSIGNED-x64-setup.exe`

**3,888,917 bytes**; SHA256 **`D6EB7602943B96ECE7F8E99034275E167698F30694C9E8A80BD080C0D050DC02`**; Authenticode **NotSigned**. Newly built NSIS, not an old owner-test relabel. Product **XL Billing**, identifier **in.xlbilling.desktop.preview**, version **0.1.10**, native binary **xl-billing-desktop / x64**. Keep `.preview` for continuity. NSIS is current-user, rejects downgrades, skips WebView2 installation. Owner must confirm actual destination; saved install location may be reused.

Distribution README, build inputs/terminal log, independent verification JSON/scripts and `FINAL_RELEASE_RESULT.md` are alongside the installer in `.cache/customer-release-final-20261030/`. No installer or installed app was executed.

## Evidence and remaining owner responsibilities

| Check                                                  | Result and limit                                                                                                                                                                                                                            |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript/Vite + Cargo release + NSIS                 | Fresh PASS; Node 24.22.0, Cargo/Rust 1.96.0, VS x64; offline/locked; one completed NSIS packaging run                                                                                                                                       |
| Independent package verification                       | Fresh PASS: NSIS decompression matches compiled native except expected UNK -> NSS marker; x64/PE product/version; embedded JS/CSS byte identities and expected HTML assets; no development/directory listing or legacy Chrome JSON UI entry |
| Production configuration                               | PASS: `VITE_ENABLE_MANUAL_DRIVE_BACKUP=true`; `desktop,manual-drive-backup,custom-protocol`; no `test-support`; source configs unchanged                                                                                                    |
| Encrypted restore                                      | Existing log 3/3 Rust PASS, not rerun; React mock/typed native bridge and isolated restoration reviewed; live native GUI SKIPPED / owner acceptance                                                                                         |
| Dell prerequisites                                     | Read-only registry PASS for presence: WebView2 152.0.4191.53 and VC++ x64 Installed=1; clean-machine startup SKIPPED / owner acceptance                                                                                                     |
| Genuine 0.1.9 -> 0.1.10 upgrade, preservation/restarts | **OWNER-DEFERRED NOT PASS**, explicit 30 October waiver; owner tests personally; risk accepted for local packaging                                                                                                                          |
| Native 125% DPI and picker/error/retry                 | **SKIPPED / owner device acceptance**, not PASS; historical synthetic browser coverage does not establish this                                                                                                                              |
| Existing QA/printing/Drive/financial baselines         | Historical PASS preserved, not repeated: 126 React/19 files, Rust count tests, 35 browser checks, nine architecture checks; owner-approved A5 unchanged                                                                                     |
| Installation/deployment                                | SKIPPED; installed owner app/profile and customer environments untouched                                                                                                                                                                    |

No known blocking code defect found in the scoped review; no product/package failure remains. First sandbox attempt stopped at esbuild `spawn EPERM` before native packaging; approved retry succeeded. An overbroad verifier initially matched the literal OAuth input placeholder; corrected verifier allows only that exact `placeholder` context and passes. No artifact rebuild was needed.

Unsigned trust verification and manual Drive setup are owner-approved constraints. No configured/embedded public OAuth client ID (the input contains an example placeholder); fresh first-run billing is offline. Manual OAuth configuration/Google consent remains necessary for Drive; no automatic sync or one-click promise. WebView2 must exist or be installed separately from an approved official Microsoft source.

Original owner-test remains **3,882,286 bytes**, SHA256 `F4E994D26292DDAF3A4785253C73691FFDF0791C8267CB351408ACC0978D3039`; 0.1.9 NSIS remains SHA256 `F723530F02FD8F2C47F6E0DF63E2E28DCA18DD530938C8DB0FB04268E4A80D29`. Fresh rehash PASS; original paths in ignored `preserved-installers.json`. Original untracked handoff SHA `41956B1E678854027A496AC97DA878C9663D8C0A9C17C5DFBC583F63182912CC` preserved. Other worktrees unchanged at verification. Codex/node visible; no thread-list tool and process command-line access denied, so exact active-thread attribution unavailable; no overlapping compiler/packager was observed before build.

Historical owner-reported installed UI/data and encrypted Drive recovery PASS remain owner-reported, not independent upgrade evidence. Older dated gate packs/history are preserved and predate this waiver. Owner procedure: [OWNER_0110_UPGRADE_ACCEPTANCE](OWNER_0110_UPGRADE_ACCEPTANCE.md). Never downgrade the installed Dell user; backup/rollback must preserve originals and use isolated copies.

**One next action:** Owner verifies the delivered SHA256 and manages controlled distribution/device acceptance, including the personally deferred upgrade test.
