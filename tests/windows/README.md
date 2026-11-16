# Windows MVP beta native acceptance

The native suite retains payments/reversal, revisions/cancellation, report reconciliation and backup/restore. `installer-acceptance.ps1` is a **subset** installer test: clean per-user installation, two explicit synthetic-profile launch/close cycles and preservation of that restored database on uninstall. It does not certify ordinary-shortcut selection, GUI import, upgrade or preservation of all default profiles/backups. Those cases are in [OWNER_TEST.md](OWNER_TEST.md). Physical printers, system dialogs and real OS DPI remain owner gates.

For local installer acceptance a human provisions a fresh dedicated `xl-billing-qa` account (or `xl-billing-qa-<suffix>`) in a disposable environment. The script requires `-DisposableAccount`, synthetic opt-in, no existing XL Billing registration/default profile, source-matched completed native evidence, an explicitly synthetic restored profile and 7-Zip **before installation**. Directory isolation or an environment flag alone is insufficient. A recognized ephemeral hosted runner can satisfy the account gate; all other prerequisites still apply. Its classification is unit-tested only, with no CI/lifecycle compatibility claim or Actions execution in this task.

```powershell
# Only inside the newly provisioned disposable QA account/VM:
$env:XL_WINDOWS_ACCEPTANCE_SYNTHETIC = '1'
./tests/windows/installer-acceptance.ps1 -DisposableAccount -PreflightOnly -Installer <absolute-setup.exe> -EvidenceDirectory <absolute-completed-native-evidence> -SourceRevision <exact-build-sha>
# Remove -PreflightOnly only after reviewing prerequisites in that environment.
```

Preflight success is labeled `PREFLIGHT_ONLY`, never a lifecycle PASS. A focused `-WorkspaceToolsOnly` report lacks full installed-launch prerequisites and is rejected before installation. The real install/UI/uninstall route still needs an isolated run, including revalidation of its Settings diagnostics navigation. Dependency-free guard/path/evidence regressions launch no installer/application:

```powershell
./tests/windows/installer-preflight.test.ps1 -EvidenceDirectory C:\dev\xl-billing-desktop\artifacts\release-readiness\new-guard-run
```

The retained `scripts/run-local-windows-acceptance.ps1 -SyntheticOnly` runner creates marked profiles with explicit application, bridge and signed EdgeDriver identities. Its historical runs used isolated profiles; the 19 October release task requires a disposable account/VM for new native GUI/lifecycle acceptance and does not authorize the owner account. Native renderer viewport/DPR checks do not establish OS display-scaling acceptance. Never run installer upgrade/uninstall against an existing owner installation.

After the existing billing scenarios pass, `-MigrationOnly` runs fresh GUI setup and the unified Sales/Payments import, independent-debt approval, partial/multi-invoice receipt, audited reversal and restart/recovery scenario. Its report identifies the focused selection and marks other visited checks `SKIP`; it is not a full-suite result. The test verifies the active-profile pointer only inside its explicit synthetic profile. Imported/recovered profiles are inspected through isolated harness relaunches, preserving import provenance. This does not certify a clean installed application or normal-shortcut activation; those remain owner acceptance.

`scripts/verify-local-owner-launch.ps1` checks the release executable against an existing marked synthetic recovery profile, including two normal launch/close cycles and its exact database path. It requires explicit `SourceRevision` and `ExpectedExecutableSha256` build identity. It neither installs nor uninstalls anything and cannot establish installer lifecycle acceptance.

For the Party/Item history feature, `-EntryHistoryOnly` selects native IPC boot plus the focused `entry-history-acceptance.mjs` scenario. It seeds eight synthetic invoices in the runner's fresh marked business profile, checks five-record boundaries and cancellations, automatic/manual/explicit rate selection, keyboard focus, unchanged invoices and close/restart draft persistence. Other visited checks are recorded as `SKIP`. It neither runs an installer nor certifies the separate disposable-account/VM customer-release gates above. The local identity report includes the history harness hash.

`native-acceptance.mjs` drives the embedded **Windows Tauri GUI and its actual
WebView2** through a matching Microsoft Edge WebDriver. CI uses EdgeDriver directly
with verbose diagnostics; the official `tauri-driver` proxy is also supported.
It does not start Vite, use Playwright Chromium, call the browser test
HTTP adapter, or write SQLite directly. Node's built-in `fetch` implements the W3C
WebDriver client; no extra test package is needed.

Run this only on a new disposable Windows profile or a fresh hosted runner. The
suite requires explicit synthetic-fixture opt-in and refuses to seed a database
that contains any existing business, Party, Item, invoice or draft. It never
deletes or resets a profile. Business setup uses the GUI; synthetic master fixture
creation uses the application's real native IPC. All 1, 5 and 40 **distinct Item**
invoice rows, payments at invoice entry, and the restored draft save use real
keyboard events in the GUI. Timing includes WebDriver assertions and should not
be interpreted as a human entry-speed benchmark.

## Run on Windows

For the owner-authorized final print-only review, use
`scripts/run-local-windows-acceptance.ps1 -SyntheticOnly -PrintFinalOnly` with
explicit source-matched application, bridge and Microsoft-signed driver paths.
It creates a new marked synthetic profile under ignored `artifacts/printing-final`,
never resets an existing profile, and prefers the existing test-support WebView2
PDF API. It covers keyboard-entered 1/5/40-line A4/A5 invoices, F9 print requests,
restart snapshots, Unicode, historical revisions and imported/cancelled wording.
`verify_print_final.py <evidence-directory>` independently checks all 16 PDFs and
renders every page using existing bundled Python readers; inspect those PNGs
before declaring visual acceptance. See [final print acceptance](../../docs/archive/historical/PRINT_FINAL_ACCEPTANCE.md)
for exact commands, current evidence and blocked physical/system-dialog gates.

For the owner's A5-first scope, add `-A5Only` and inspect the resulting eight
A5 PDFs with `python tests/windows/verify_print_final.py <evidence> --a5-only`.
The default dual-paper mode remains available for older evidence reproduction.

For the separately owner-approved isolated long-invoice QA adapter, add
`-A5LongOnly -PrintFinalOnly -A5Only` to the synthetic runner with the explicit
application, bridge and signed driver paths above. After fresh-profile startup,
this selects one native IPC-created 55-distinct-item invoice (577500 paise due),
enables the existing Packing Summary only in that profile, restarts and opens
the saved invoice through Sales. It checks ordered WebView rows/packing text,
invoice identity and total-once, then exports one real native WebView A5 PDF.
The adapter accommodates the current fixed-A5 renderer without changing the
historical selector-based cases. Evidence includes `a5-55-packing-snapshot.json`,
a screenshot, `windows-native-a5-55-packing-A5.pdf`, its route/expectations JSON
and `results.json`. Unavailable native export is BLOCKED. The historical
eight/sixteen-PDF verifier does not apply to this single-case output; independent
PDF pagination, glyph and visual inspection remains required. Syntax validation
alone is not native acceptance.

The retained Windows workflow is a historical automation reference; do not
dispatch it for local-only work. For a local disposable test account:

1. Install the official [Tauri Windows prerequisites](https://v2.tauri.app/start/prerequisites/).
2. Optionally install `tauri-driver` with `cargo install tauri-driver --version 2.1.0 --locked` and download
   the [Microsoft Edge WebDriver](https://developer.microsoft.com/en-us/microsoft-edge/tools/webdriver/)
   matching the installed **WebView2 runtime**. Keep TLS and checksum verification
   enabled. See [Tauri manual WebDriver setup](https://v2.tauri.app/develop/tests/webdriver/manual-setup/).
3. Install dependencies with `npm ci`. Build an embedded frontend desktop
   executable with features `desktop,test-support` and debug assertions, using
   the acceptance workflow's build command. No Vite server is needed.
4. Start `tauri-driver --native-driver C:\\tools\\msedgedriver.exe` in another
   terminal. Keep its output as part of the evidence.
5. Set these environment variables and run the harness:

```powershell
$env:TAURI_APPLICATION = (Resolve-Path 'apps/desktop/src-tauri/target/debug/xl-billing-desktop.exe').Path
$env:XL_WINDOWS_ACCEPTANCE_SYNTHETIC = '1'
$env:XL_ACCEPTANCE_NATIVE_PDF = '1'
$env:XL_WINDOWS_EVIDENCE = (Join-Path $env:RUNNER_TEMP 'xl-windows-acceptance')
node tests/windows/native-acceptance.mjs
```

`TAURI_WEBDRIVER_URL` optionally changes the default `http://127.0.0.1:4444`.
`XL_WEBDRIVER_CAPABILITIES` optionally adds a JSON object of capabilities for
diagnosing a driver-specific problem; the default supplies only
`tauri:options.application`. Avoid headless or separate browser capabilities.
Record the exact source revision in `XL_SOURCE_REVISION` outside GitHub Actions.

CI sets `XL_EDGE_DRIVER_DIRECT=1` and `XL_EDGE_DRIVER_ATTACH=1`. The acceptance
config explicitly exposes debugging on loopback port 9222, starts the owned Tauri
process and attaches EdgeDriver to that WebView2. This avoids relying on runtime
inheritance of EdgeDriver's browser-argument environment variable. The harness
stops its owned process and waits for the endpoint to disappear between restarts.
This config is used only with `--config src-tauri/tauri.acceptance.conf.json`;
the separate owner build uses the default config and has no debugging endpoint.

The `desktop,test-support` executable is solely for acceptance and contains a
restricted Windows PDF-export command. Build the owner test executable separately
with **only** the `desktop` feature. The identifier remains the preview namespace. Verified legacy import is
implemented, but these synthetic tests do not authorize customer-data access,
import or cutover.

## Assertions and evidence

The harness writes `results.json`, actual GUI PNG screenshots, six standard PDFs
for 1/5/40 rows on A4/A5, and a separate Unicode-compatibility A4 PDF when supported.
Each PDF has a companion JSON recording the native route and expected contents.
Download the fresh Windows evidence artifact and inspect the six standard PDFs
independently on a machine with Poppler:

```sh
python3 tests/windows/verify_pdf_evidence.py /path/to/downloaded/windows-evidence
```

This reads the existing Windows files without regenerating them. A `%PDF-` header
alone does not establish dimensions, pagination or complete contents. The standard
checker does not certify Unicode glyph rendering; visually inspect the separate
compatibility output and test the intended fonts/printer.

Coverage includes:

- GUI first run, actual native IPC, database integrity and synthetic fixture provenance.
- F2 Party search, Enter selection, Packs/Qty/Rate Tab order, Shift+Tab backward
  navigation without accepting a partial Item search, Enter for next row,
  visible focus on every row, F8 saving and repeated F8 duplicate protection.
- Packs × Qty, exact Rust-authoritative amounts, initial received/balance, and
  historical Party/Item/business snapshots for 1, 5 and 40 distinct Items.
- 1366×768 and 1920×1080 native window sizes, actual inner viewport recorded,
  content-driven item table, main-page row scrolling, reachable summary and pinned
  save controls without page overflow. The focused `-InvoiceLayoutOnly` local runner
  checks 1/6/8/15/40 rows in STANDARD and DETAILS. WebView2's observed DPR and actual
  viewport are recorded; resizing a native window does not certify every OS DPI setting.
- Zero/fractional/negative Packs, zero/invalid-precision Qty, negative rate,
  impossible calendar date and overpayment rejection without record creation.
- Full application restart and identical saved invoices; dirty native-close
  protection, continue editing, keep-draft-and-close, restart, restored focus and
  values, and saving the restored draft with atomic clearance. A separate restart
  preserves incomplete date/quantity/rate/discount/received text and the latest
  notes, rejects an invalid save, then saves after correction.
- Both keep-draft-and-close checks require the harness-owned native process to
  exit with code zero and no termination signal before session deletion or forced
  cleanup. `normalCloseExits` records that evidence. A disappearing window alone
  cannot satisfy the assertion; non-owned process mode is blocked for this check.
- An isolated compatibility scenario creates Unicode masters through native IPC,
  selects them through the English GUI, saves exact snapshots, verifies print
  text/A4 export, and reloads the same invoice after a full restart. Ordinary
  workflow fixtures remain English.
- Issue #7 creates a synthetic Party with structured Unicode City through the
  GUI, updates it through Edit City, and uses Name/City keyboard lookup with
  visible options and a valid active-descendant relationship. Legacy creation
  without City remains blank. A real GUI receipt and audited reversal must
  immediately refresh the Rust-authoritative dropdown balance from ₹80 to ₹50
  and back to ₹80. The scenario then changes City while a draft exists, closes
  normally, restarts, verifies exact draft identity/quantity/money and current
  City, and saves without changing the previously issued invoice or history.
- Current-schema backups explicitly require schema 6. Genuine schema-2 upgrade,
  isolated restore, source-byte preservation and failure/rollback regressions
  run in the Windows Rust support-regressions step; the GUI harness does not
  fabricate an old schema or write directly to SQLite.
- Issue #3 creates Unicode Party/Item names from the live invoice search query
  through pointer, unmatched Enter and Alt+N. It verifies blank header creation,
  duplicate rejection, validation/retry, fresh dialog defaults after cancellation,
  return focus and selection of only the originating Item row. A native normal
  close/restart must recover the same three-row draft and untouched manual values;
  saving must yield exactly ₹750.99 total, ₹10.00 received and ₹740.99 balance
  without changing prior invoices. Its additional A4/A5 native PDFs are inspected
  by `verify_mvp_reprints.py` alongside the retained revision/cancellation PDFs.
- A4/A5 in-app preview and actual Windows WebView2 PDF output. The harness first
  probes W3C `/print`, then CDP `Page.printToPDF` **on the same native WebView2
  session**, and finally the restricted `test-support` native WebView2
  `PrintToPdf` command. It records unsupported routes; it never substitutes a
  standalone browser PDF and calls that native acceptance. The 40th Item has a
  maximum-length unbroken unit to check A5 table overflow.

Any failed assertion is `FAIL`; unavailable native PDF capability is `BLOCKED`.
Both produce a nonzero exit and preserve partial evidence. A suite that was
written or syntax-checked but never executed on Windows is **not** a Windows PASS.

## Owner checks still requiring access

The automated native WebView2 PDF export does not operate the Windows system
print dialog or select the **Microsoft Print to PDF** printer. An owner must
verify that dialog, filename/location selection, cancellation and PDF output.
Physical A4/A5 printers must also be checked for paper selection, scaling, page
breaks/repeated headers, Gujarati/Hindi glyphs, all 40 rows, final totals,
signature area and margins. Test installation, launch/relaunch and uninstall on
the actual target Windows account and device, including any endpoint-security
or unsigned-executable warning. Keep all these tests synthetic.
