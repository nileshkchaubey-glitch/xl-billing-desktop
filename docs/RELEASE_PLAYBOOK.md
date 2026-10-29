# XL Billing Desktop - Release checklist

**NEW approved-design OWNER-TEST NSIS verified; customer release NOT APPROVED.** Frozen application source `dbdbc708ce28e7f83dead8c70f5dbe812cde1cd4` on `release/0.1.10-customer-20261029`. Exact installer path, bytes and SHA-256: [START_HERE](START_HERE.md#new-owner-test-artifact). Source/docs commit IDs and verification details: `.cache/dashboard-approved-20261029/APPROVED_DASHBOARD_SETTINGS_RESULT.md`.

## Completed owner scope

Latest action-specific approval covers exact finished Dashboard/Settings feature commits, focused synthetic QA, local integration commits and one NEW 0.1.10 unsigned Dell owner-test installer. Owner personally installs/tests on Dell only. Agent installation, installed-app launch/kill/profile changes, customer-PC deployment, push/merge/tag, paid services and real-data changes remain excluded.

- PASS: 126 focused React tests/19 files, two new Rust DashboardPoint count tests under exact production native features; TypeScript, scoped lint/format, nine architecture tests, architecture/dependency/protected-source guards. No Invoice Entry/print/A5, financial-rule, schema or backup-engine changes; non-settings CSS identical to base.
- PASS: synthetic browser review/captures at 960/1024/1366/1920 plus reduced-logical-width/DPR 1.25 simulation. Exact tooltips, keyboard, baseline/zeros, panel heights and Settings category access checked. Browser evidence does not establish native pixels or OS-DPI acceptance.
- PASS: trusted VS and Cargo `--offline --locked`; normal `xl-billing-desktop`; **XL Billing / in.xlbilling.desktop.preview / 0.1.10**; exact `VITE_ENABLE_MANUAL_DRIVE_BACKUP=true`; `desktop,manual-drive-backup,custom-protocol`; no `test-support`. Relative `frontendDist: ../dist` embeds fresh production assets.
- PASS: independent NSIS solid-LZMA/native payload and embedded JS/CSS/index checks, generated identifier/version and PE metadata; SHA-256 and Authenticode **NotSigned** verified. Unique source folder; old `4e06d96`, candidate and Drive Test installers rehashed unchanged. Disk above 1.5 GB at checkpoints.
- FAIL: no unresolved product-test failures; corrected browser harness and diff-check driver warnings documented in START_HERE/evidence.
- SKIPPED: accepted recovery, frozen A5/printing/finance/Drive crypto baselines, broad suites, full architecture compatibility, installation/customer deployment. Native APIs in UI tests are mocked.

Public OAuth client configuration absent; no credentials invented. Existing manual setup remains. Current-user offline NSIS expects existing WebView2/VC++. Installer not executed by agent; static verification is not device acceptance.

## Remaining customer gates

1. BLOCKED — genuine previous-version in-place upgrade: exact previous installer and verified synthetic profile in a disposable Windows account/VM are missing. Reinstall/restore is not upgrade evidence. Never use the only owner profile.
2. Preserve verified pre-upgrade backup; later compare invoices, payments/allocations, masters, settings, numbering, immutable import evidence and checksums across actual installer-over-install and restarts. Record rollback and binary/source hashes.
3. BLOCKED — native GUI error paths/pixels/OS-DPI: installed owner app/profile protected. Later isolated synthetic picker/cancel/error/retry and restore-copy activation evidence remain separate from browser/service tests.
4. Customer release/deployment requires separate owner approval after gates. Existing owner-reported Dell backup/uninstall/data-removal/restore PASS is preserved without repetition; ledger comparison remains owner-reported, fresh recovery only.

## Reproduction and preservation

Ignored `build-inputs.json`, `build.log`, `artifact.json`, verification JSON and result bind the package to frozen source. Keep `.cache/release-execution-20261029/target` as incremental build output; archive future installers in distinct SHA-labelled paths. Never overwrite prior packages, reset protected worktrees, restore over the only original or run older source against newer schema. Historical evidence remains in Git; source and documentation commits are separate.

**One next action:** Owner personally installs the NEW owner-test package on Dell only and checks Dashboard tooltips/actions and Settings categories/backup hub.
