# Windows native acceptance

Use a disposable Windows QA account/VM or fresh hosted runner with synthetic fixtures. The harness requires explicit opt-in and refuses an existing business, masters, invoice or draft. It drives the real Tauri WebView2/IPC with matching EdgeDriver. Keep Windows runtime, executable/bridge/driver hashes, revision and profile provenance in evidence. See [owner checks](OWNER_TEST.md).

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

`scripts/verify-local-owner-launch.ps1` checks two normal launch/close cycles of a release EXE pointed at a marked synthetic recovery profile. Provide `SourceRevision` and `ExpectedExecutableSha256`. This is an executable check.

## Installer subset

Provision a dedicated `xl-billing-qa` or `xl-billing-qa-<suffix>` account with no existing installation/default profile. Require 7-Zip, source-matched full native evidence and marked restored profile. Check prerequisites before removing `-PreflightOnly`.

```powershell
$env:XL_WINDOWS_ACCEPTANCE_SYNTHETIC = '1'
./tests/windows/installer-acceptance.ps1 -DisposableAccount -PreflightOnly -Installer <absolute-setup.exe> -EvidenceDirectory <absolute-completed-native-evidence> -SourceRevision <exact-build-sha>
./tests/windows/installer-preflight.test.ps1 -EvidenceDirectory <new-guard-run>
```

`PREFLIGHT_ONLY` is prerequisite evidence. The automated install subset covers clean per-user setup, two explicit synthetic-profile launches and preservation of the selected restored database on uninstall. Ordinary shortcut, higher-version upgrade and complete profile preservation are [owner checks](OWNER_TEST.md).

## Assertions and evidence

Review `results.json`, screenshots, recorded viewport, normal native process exits, standard PDFs and route/expectations JSON. Coverage includes keyboard Sale/receipt, idempotency, exact amounts, historical snapshots, invalid input, Party City/outstanding, dialog focus and partial draft restart. The harness probes W3C print, native-session CDP and restricted native WebView2 PrintToPdf. Unsupported native PDF is BLOCKED, with no substitute browser output. Run `python3 tests/windows/verify_pdf_evidence.py <evidence>` independently with Poppler. Inspect Unicode glyphs separately. See [final print evidence](../../docs/archive/historical/PRINT_FINAL_ACCEPTANCE.md).

## Owner checks still requiring access

Actual DPI, Microsoft Print to PDF dialog, print cancellation, physical paper/margins, endpoint prompts, removable backups and install lifecycle require [device acceptance](OWNER_TEST.md). [QA plan](../../docs/QA_PLAN.md) separates the layers.
