# Windows native acceptance

Use a disposable Windows QA account/VM or fresh hosted runner with synthetic fixtures. The harness requires explicit opt-in and refuses an existing business, masters, invoice or draft. It drives the real Tauri WebView2/IPC with matching EdgeDriver. Keep Windows runtime, executable/bridge/driver hashes, revision and profile provenance in evidence. See [owner checks](OWNER_TEST.md).

## Files

`native-acceptance.mjs` is the entry point: it runs the checks in order and writes the report. Shared code and each scenario live in their own files.

| File                                                                                  | What it holds                                                                           |
| ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `native-harness.mjs`                                                                  | Env flags, synthetic fixtures, report, WebDriver session, app start/stop, key helpers   |
| `default-template-acceptance.mjs`                                                     | Settings default template, restart and F9 auto-print                                    |
| `invoice-layout-acceptance.mjs`                                                       | 1 to 40 row page scrolling and unclipped choices                                        |
| `invoice-input-acceptance.mjs`                                                        | Invalid input, unsaved draft and incomplete text across restarts                        |
| `unicode-acceptance.mjs`                                                              | Unicode masters, entry, snapshots and print text                                        |
| `payment-acceptance.mjs`                                                              | Receipts, audited reversal, revision history and cancellation                           |
| `party-lookup-acceptance.mjs`                                                         | City lookup, quick-create from search, balance                                          |
| `backup-restore-acceptance.mjs`                                                       | Customer backup, manual opening, verified isolated restore                              |
| `imported-records-acceptance.mjs`                                                     | Retired import IPC absence and supported imported records                               |
| `master-editing-`, `entry-history-`, `print-final-`, `workspace-tools-acceptance.mjs` | Focused scenarios selected by the flags below                                           |
| `*.test.mjs`                                                                          | Node unit tests of the harness helpers (CI runs `node --test tests/windows/*.test.mjs`) |

To add a check: write an `export const myCheck = async () => {...}` in the matching scenario file, import helpers from `native-harness.mjs`, and add `await check('Plain name', myCheck)` in `native-acceptance.mjs`.

## Run on Windows

Install official [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) and [EdgeDriver](https://developer.microsoft.com/en-us/microsoft-edge/tools/webdriver/) matching WebView2. Optionally install `cargo install tauri-driver --version 2.1.0 --locked`. Build the embedded debug acceptance application using the current Windows workflow's `desktop,test-support` command. For owner binaries use the normal config and `desktop` only.

With `tauri-driver --native-driver C:\tools\msedgedriver.exe` in a separate terminal:

```powershell
$env:TAURI_APPLICATION = (Resolve-Path 'apps/desktop/src-tauri/target/debug/xl-billing-desktop.exe').Path
$env:XL_WINDOWS_ACCEPTANCE_SYNTHETIC = '1'
$env:XL_ACCEPTANCE_NATIVE_PDF = '1'
$env:XL_WINDOWS_EVIDENCE = (Join-Path $env:TEMP 'xl-windows-acceptance')
$env:XL_SOURCE_REVISION = (git rev-parse HEAD)
node tests/windows/native-acceptance.mjs
```

`TAURI_WEBDRIVER_URL` defaults to `http://127.0.0.1:4444`. Use `XL_WEBDRIVER_CAPABILITIES` only for explicit driver diagnosis. Hosted direct attach uses `XL_EDGE_DRIVER_DIRECT=1`, `XL_EDGE_DRIVER_ATTACH=1` and `--config src-tauri/tauri.acceptance.conf.json` for the test-only port 9222.

From the repo root in a local QA account, point to source-matched synthetic executables and a signed matching driver.

```powershell
.\scripts\run-local-windows-acceptance.ps1 -SyntheticOnly -ApplicationPath $application -BridgePath $bridge -EdgeDriverPath $driver
```

See [original local command and evidence reference](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/blob/a9867b9332181ab6003214385e8e83a397036810/tests/windows/README.md) for complete prerequisite and mode detail.

| Focused flags                         | Evidence                                                                                                                                  |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `-MigrationOnly`                      | Synthetic migration diagnostic, allocation/reversal and recovery                                                                          |
| `-EntryHistoryOnly`                   | Five-record bounds, rates, cancel/restart, saved draft                                                                                    |
| `-WorkspaceToolsOnly`                 | Focused workspace evidence                                                                                                                |
| `-InvoiceLayoutOnly`                  | Native viewport/clearance with 1/6/8/15/40 rows                                                                                           |
| `-PrintFinalOnly`                     | 1/5/40 rows, F9, Unicode, restart, 16 A4/A5 PDFs. Run `python tests/windows/verify_print_final.py <evidence>` and inspect rendered pages. |
| `-PrintFinalOnly -A5Only`             | Eight A5 PDFs. Pass `--a5-only` to the verifier.                                                                                          |
| `-PrintFinalOnly -A5Only -A5LongOnly` | Single native 55-item A5 PDF and packing snapshot. Independently inspect glyphs, pagination and totals.                                   |

`scripts/verify-local-owner-launch.ps1` is the explicit-profile executable check for historical candidates and verified synthetic legacy imports. It requires `SourceRevision` and `ExpectedExecutableSha256`. Use the installer subset below for production recovery from v0.1.14 onward.

## Existing-installation upgrade (separate, one-shot scope)

The clean/disposable installer subset below must continue to refuse owner accounts and any existing registration/default workspace. For the 9 December 2026 expressly authorized existing synthetic Dell upgrade, a separate private one-shot workflow checked the exact device/account/SID and installed predecessor, previous hash-authenticated synthetic provenance and all financial/profile identity files, exact current-user registration/shortcut, full profile and installation backup plus a consistent separate recovery copy, and the corrected installer SHA-256. It then verified installed payload, ordinary startup/restart, actual CSV and A5 PDFs, separate-copy restore, original preservation and all-table reconciliation. Private scripts and receipt manifest are retained in the ignored `.cache/existing-0114-20261209/workflow/` directory; scopes are deliberately not generic override flags in the clean installer harness. Never reuse those machine-bound scripts against another account or live data. No installer rerun or clean-account exception is needed for the already completed scope. See [current exact-scope acceptance](../../docs/START_HERE.md#history).

## Installer subset

Provision a dedicated `xl-billing-qa` or `xl-billing-qa-<suffix>` account with no existing installation, default workspace or XL Billing shortcut. Require 7-Zip, source-matched completed native evidence, the original verified synthetic backup and a distinct restored copy from that run. Check prerequisites before removing `-PreflightOnly`.

```powershell
$env:XL_WINDOWS_ACCEPTANCE_SYNTHETIC = '1'
./tests/windows/installer-acceptance.ps1 -DisposableAccount -PreflightOnly -Installer <absolute-setup.exe> -EvidenceDirectory <absolute-completed-native-evidence> -SourceRevision <exact-build-sha>
./tests/windows/installer-preflight.test.ps1 -EvidenceDirectory <new-guard-run>
```

`PREFLIGHT_ONLY` is prerequisite evidence. The automated subset checks clean per-user setup, fixture and malformed-argument refusal, first launch from the installed shortcut, verified GUI restore and selection, and normal shortcut restart. It checks that uninstall preserves the original workspace, selected database, workspace pointer and input backup. Higher-version upgrade, reinstall and physical checks are [owner checks](OWNER_TEST.md).

## Assertions and evidence

Review `results.json`, screenshots, recorded viewport, normal native process exits, standard PDFs and route/expectations JSON. Coverage includes keyboard Sale/receipt, idempotency, exact amounts, historical snapshots, invalid input, Party City/outstanding, dialog focus and partial draft restart. The harness probes W3C print, native-session CDP and restricted native WebView2 PrintToPdf. Unsupported native PDF is BLOCKED, with no substitute browser output. Run `python3 tests/windows/verify_pdf_evidence.py <evidence>` independently with Poppler. Inspect Unicode glyphs separately. See [final print evidence](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/blob/8bf1ca4/docs/archive/historical/PRINT_FINAL_ACCEPTANCE.md).

## Owner checks still requiring access

Actual DPI, Microsoft Print to PDF dialog, print cancellation, physical paper/margins, endpoint prompts, removable backups and install lifecycle require [device acceptance](OWNER_TEST.md). [QA plan](../../docs/QA_PLAN.md) separates the layers.
