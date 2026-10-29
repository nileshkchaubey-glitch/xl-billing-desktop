# XL Billing Desktop - Release checklist

**NEW OWNER-TEST NSIS verified; customer release NOT APPROVED.** Frozen application source `4e06d96bfacc7a099d8f1841ea670fea8f454276` on `release/0.1.10-customer-20261029`. Exact absolute installer path, bytes, SHA-256 and detailed check scope: [START_HERE](START_HERE.md#new-owner-test-artifact). Documentation-only handoff follows packaging; source and docs commit identities are recorded separately in `.cache/release-execution-20261029/UI_FINAL_OWNER_TEST_RESULT.md`.

## Current owner authorization and completed gate

Latest action-specific approval supersedes the earlier packaging pause: integrate committed Dashboard/Offline Smart Insights and Backup/Restore Settings, focused synthetic QA, local commits and one NEW 0.1.10 Windows owner-test executable installer. These steps are complete. Owner may personally install/test on Dell only. Agent installation, direct launch/kill of the installed app, customer-PC deployment, push/merge/tag, paid services and real-profile changes remain excluded. Keep A5 source/tests, print styles and accepted finance/Drive crypto/Rust recovery baselines frozen.

- PASS: 114 focused React tests across 16 files, TypeScript, scoped lint/format, nine architecture tests, architecture guard, unchanged dependency manifests and diff checks. Historical unconditional no-Drive architecture assertions excluded; no full-suite claim.
- PASS: Settings synthetic browser review at 1024/1366/1920 and combined Dashboard app-shell review at 960/1024/1366/1920. 640 diagnostic overflow is below native 960 minimum; native pixels/Windows DPI remain unverified.
- PASS: Windows VS tools and Cargo `--offline --locked`; `desktop,manual-drive-backup,custom-protocol`; exact frontend `VITE_ENABLE_MANUAL_DRIVE_BACKUP=true`; no `test-support` or test adapter. Build uses normal `xl-billing-desktop`, **XL Billing / in.xlbilling.desktop.preview / 0.1.10**, and relative `frontendDist: ../dist`.
- PASS: independent NSIS LZMA payload and embedded production assets inspection; new SHA-labelled output folder; Authenticode **NotSigned**. Prior owner-review and Drive Test installers rehashed unchanged. C: free remained above 1.5 GB at observed checkpoints; no cleanup.
- OAuth public Client ID/secret absent: do not invent credentials; one-click OAuth is not preconfigured. Existing manual setup remains; billing stays offline. Current-user offline NSIS expects existing WebView2/VC++.
- FAIL: no unresolved executed product-test failures. The first PowerShell QA runner stopped on stderr warnings; corrected run passed. Existing React act and frontend dependency/chunk-size warnings retained in evidence.

The new installer has not been executed by this run. Static verification is not native acceptance or customer approval.

## Preserved owner recovery acceptance

Owner reports PASS for Dell 0.1.10 install → encrypted Drive backup → uninstall including local-data removal → in-app restore with all business records returned. Screenshots substantiate local connection and restore-success UI; final ledger comparisons and installed binary hash binding were not independently measured. This is fresh recovery. Do not repeat accepted A5, Drive crypto/engine or Rust recovery baselines to duplicate evidence.

## Remaining customer gates

1. **BLOCKED — genuine previous-version in-place upgrade:** establish an exact previous-version installer and verified synthetic pre-upgrade profile in a disposable Windows account/VM. Neither a reinstall nor restored copy proves an upgrade. No verified baseline/disposable environment was established; never use the only owner profile for this drill.
2. Preserve a verified pre-upgrade backup and compare invoices, payments/allocations, masters, settings, numbering, immutable import evidence and checksums across installer-over-existing-install and restarts. Record rollback evidence and exact binary/source hashes; unavailable evidence is BLOCKED.
3. **BLOCKED — native GUI error paths/pixel acceptance:** prior native automation unavailable; current scope protects the installed app from agent launch/access. Later isolated synthetic native picker/cancel/errors/retry and explicit restore-copy/activation acceptance remain distinct from browser/service tests. Owner recovery happy-path PASS remains valid.
4. Customer release/deployment requires separate owner approval after remaining gates. No customer certification, distribution or installation is authorized by this owner-test package.

## Reproduction and rollback

The ignored `ui-final/build-inputs.json`, `build.log`, static verification JSON files and final result bind this artifact to frozen source `4e06d96bfacc7a099d8f1841ea670fea8f454276`. Use `.cache/release-execution-20261029/target` only as the incremental build target; archive each future source package under a new SHA-labelled folder/name and never overwrite historical installers. Keep package version, identity, frontend flag and native features explicit; never enable `test-support`.

No installed profile was altered in this run. Preserve source commits and binaries; any rollback is a reviewed local source change or separately authorized installer action. Never reset protected worktrees, restore over the only original, silently downgrade schema or run older code against a newer profile. Retain dated evidence in Git history.

**One next action:** owner installs the new owner-test NSIS on Dell only and verifies Dashboard/Payment-In/Settings screens; complete a separate genuine prior-version upgrade gate before any customer release.
