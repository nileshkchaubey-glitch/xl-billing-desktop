# Phase 1A Windows print acceptance review

Review target: Draft PR #1, original commit `b44fd75`. Only fictional records are
used. This review does not authorize Phase 1B, merging, deployment or data import.

## Confirmed defect and regression

The Unit master accepts up to 30 characters. The print table treated every column
from Packs onward as an unbreakable numeric field, including Unit. A valid
synthetic 30-character unit (`W` repeated 30 times), Packs `99999`, Qty `9999999`
and rate `4.20` produced a **636.34 px** table inside the **483 px** A5 print
content area. The browser therefore reduced the entire invoice to accommodate
the overflow.

The Unit column now wraps text while the financial columns retain their numeric
format. The same A5 case produces a **483 px** table and **483 px** document
width. Stored quantities and totals remain unchanged.

Regression command:

```sh
source scripts/native-env.sh
npx playwright test tests/e2e/print-layout.spec.ts
```

Result in this Linux cloud environment: **1 passed**, both A4 and A5 content
widths checked using the real Rust/SQLite test adapter. The test emits two PDF
samples into its Playwright output directory. This is a layout regression test,
not Windows acceptance evidence.

## Windows renderer and automation boundary

The Windows acceptance runner must start `xl-billing-desktop.exe` and interact
with its actual WebView2 via a matching Microsoft Edge WebDriver. A standalone
Edge/Chromium page, a Linux PDF or a Rust command bridge is insufficient evidence
for Windows desktop IPC or printing.

Microsoft documents both WebView2 launch and attach automation. The EdgeDriver
and WebView2 Runtime versions must match. EdgeDriver does **not** automate native
Windows UI such as the operating system's Print dialog. A WebDriver screenshot
of the application invoice is evidence of its preview; it does not prove that
the operating system's print preview or Microsoft Print to PDF dialog works.

The acceptance harness may probe WebDriver `/print` and the Edge CDP endpoint
with `Page.printToPDF` in the same application session. Those commands are not
assumed to work in WebView2: a rejected command must be recorded, not replaced by
a standalone browser run and reported as native success.

The test-support-only `acceptance_print_to_pdf` command uses the supported
WebView2 `ICoreWebView2_7::PrintToPdf` API as the native fallback. It prints the
current application WebView2 document using `ICoreWebView2Environment6` print
settings. A4 is 210 × 297 mm; A5 is 148 × 210 mm; requested margins are 10 mm;
backgrounds are enabled and browser headers/footers are disabled. The callback
must report success and the file must have a PDF signature before the command
returns success. PDF parsing and visual inspection are still necessary to check
the resulting content.

This helper is compiled only for Windows desktop builds with `test-support`.
It provides no generic filesystem capability. Its filename is restricted to
`invoice-*.pdf` containing ASCII letters, digits and hyphens; output is confined
to application data's `acceptance-prints` directory. Existing files are rejected
using an atomic reservation. COM objects stay on the WebView2 GUI thread, while
the bounded callback wait runs on a blocking worker. Owner test builds exclude
this helper.

## Required Windows evidence and remaining manual checks

The Windows run must retain six native PDFs for keyboard-entered **1, 5 and 40**
line invoices on **A4 and A5**, plus screenshots, native IPC persistence results,
the exact executable revision and SHA-256, Runtime/driver versions and PDF
export route. Each PDF needs independent dimension, line completeness, repeated
header, financial total and application-chrome checks. Pagination may differ
with the Windows font stack; matching a Linux page count is not an acceptance
criterion.

An automated native API export establishes Windows WebView2 PDF rendering only
after that run passes. It does not exercise Microsoft Print to PDF or the native
system dialog. The following still require an interactive Windows session or
owner hardware/printer access:

- Open Print invoice and Save & Print, select A4/A5 in the Windows print UI,
  cancel and retry, and confirm focus returns to a usable application control.
- Select Microsoft Print to PDF, save to an owner-selected path, then inspect
  every page and verify totals match the stored invoice.
- Check Windows display scaling (100%, 125%, 150%) and the owner's installed
  fonts at 1366 × 768 and 1920 × 1080, including non-Latin synthetic names.
- Print physical A4/A5 sheets using the intended printer and driver; inspect
  margins, row/page breaks, repeated column headings, rupee glyph, legibility,
  signature/footer and long names. Check offline printer and cancellation
  recovery. Physical printer output cannot be certified from CI PDFs.

Windows run results belong in the acceptance evidence/report. This document's
Linux regression result must not be read as a passing Windows runtime result.

## Official sources consulted

- [Microsoft: automate and test WebView2 apps with Edge WebDriver](https://learn.microsoft.com/en-us/microsoft-edge/webview2/how-to/webdriver)
  — launch/attach approaches, matching versions and native UI limitation.
- [Microsoft: printing from WebView2 apps](https://learn.microsoft.com/en-us/microsoft-edge/webview2/how-to/print)
  — ShowPrintUI, native PrintToPdf, custom print settings and completion handling.
- [Microsoft: use the Chrome DevTools Protocol in WebView2 apps](https://learn.microsoft.com/en-us/microsoft-edge/webview2/how-to/chromium-devtools-protocol)
  — CDP integration; no assumption that every CDP printing command is supported.
- [Tauri PlatformWebview API](https://docs.rs/tauri/latest/tauri/webview/struct.PlatformWebview.html)
  — Windows controller/environment access through `with_webview`.

The implementation was checked against the resolved local source for Tauri 2,
`webview2-com` 0.39.1, and `windows-core` 0.62. Windows compilation and execution
remain separate verification steps.
