# Task 5 — Dell A4/A5 Print, Display, and Keyboard QA

**Date:** 22 October 2026 (IST)
**Approval:** Owner explicitly authorized Task 5 with synthetic data only. No installation/uninstallation, GitHub push, deployment, real business data or backup mutation.
**Branch / HEAD at start:** `feature/ui-redesign` / `3f4130029f459fbc55d3f23ab94ac4ace79624b1`.

## Result: PARTIAL PASS / BLOCKED hardware and current-source E2E

### PASS — independent historical native WebView2 PDF review

- The existing 20 October Windows native-print run was at source revision `6c5e22fc89f7d8154c3ca58b2597b4591f70555e`; its embedded WebView2 print-support binary was `9827925b46fb66c5848a860aaa87374d9f5731102e5372ba6fa4f3a7a765dac7`. **It is NOT a new build of current HEAD**.
- Copied the historical **fictional-only** 16 PDFs and per-document metadata into a fresh ignored Task 5 evidence folder, verifying exact SHA-256 of each copied file against the original. Original evidence files were not changed.
- New independent, read-only PDF parser checked **16/16 PDF PASS, 21 total pages**, portrait A4 (210x297 mm) and A5 (148x210 mm), non-blank pages, invoice identifiers, printed item descriptions, text bounds inside 10 mm margins (2-pt glyph tolerance), footer/signature and no application chrome. Independent PDFium page count agreed. Sample first pages rendered for visual inspection (including 40-line A5); A5 sample shows readable table and no apparent overlap.
- Historical acceptance independently had 1, 5 and 40 lines, multi-page A5/A4, Unicode and revision/cancel/legacy cases. This review does **not** claim new native output from today's source.
- Ignored local evidence: `artifacts/task5-print-20261022/pdf-recheck.json`, three synthetic PNG samples and `prior-native-synthetic-evidence-copy/`.

### PASS — current source focused checks

- `npx vitest run apps/desktop/src/features/invoices/InvoiceDetail.test.tsx apps/desktop/src/features/invoice-entry/InvoiceEditor.test.tsx --maxWorkers=1 --testTimeout=15000` — **19/19 PASS**, 2 files, exit 0. These include A5 saved-print default, F9 safety, invoice immutable revision selection, keyboard/Tab focus and draft preservation.
- Read-only Dell display probe via `tests/windows/display-environment.ps1`: Windows 11 build 26100, monitor 1920x1080 (usable 1920x1032), **100% / 96 DPI**, separate Windows **accessibility text scale 129%**. Settings unchanged. This is **100% only**: no real OS 125% or 150% acceptance.
- Previously completed Task 4 synthetic WebView2 smoke tested 32/32 navigation, F2 keyboard focus and scrollbar/viewport behavior across simulated screen sizes with source CSS injection. Task 5 did not rerun native-window DPI scaling.

### FAIL/BLOCKED — current-source E2E regression

- `npx playwright test tests/e2e/print-layout.spec.ts` could not complete in this local environment:
  1. First attempt: `cargo` missing from PATH (test environment setup).
  2. Second: bundled Playwright Chromium Headless Shell absent; **no download/installation** attempted.
  3. Third: with existing local Chrome and the approved local native PATH, isolated Vite/test bridge started; `save_business` returned **Test bridge timed out** in `seedMasters`. Test never reached its print-layout assertion. Thus current-source end-to-end A4/A5 layout is **UNVERIFIED**, not passed or diagnosed as a product print defect. Logs and trace are isolated under ignored `artifacts/task5-playwright-*`; no user database was involved.
- `git diff 6c5e22...HEAD` confirms current `InvoiceDetail.tsx` and `InvoiceAmendment.tsx` differ from the historical native-print test source. Reusing historical PDFs is a valuable regression reference but **cannot certify the current new binary**.

### BLOCKED — physical printer and Windows dialog

- `Get-Printer` enumerated **Microsoft Print to PDF** and **OneNote (Desktop)** only. No physical printer/HP Smart Tank driver queue available. Therefore **no real A4/A5 paper printed**; ink, margins, feed, printer scaling, offline/retry and print-dialog end-to-end are **NOT VERIFIED**. User must arrange hardware/driver availability for later supervised acceptance.
- Microsoft Print to PDF's OS dialog was not opened; historical native WebView2 PDF export alone does not prove system print-dialog selection/save/cancel.
- No Windows OS display scaling adjustment was performed; 125/150% remain blocked until an explicitly planned reversible owner-supervised test.
- No verified print/UI product defect found in the supported tests, so **no financial or UI source code was changed** and no build/installer was replaced. Physical/customer pilot release remains **NOT APPROVED**.

**ONE NEXT TASK — requires a new owner approval:** Unblock the physical-print and current-source E2E gates: diagnose/fix the isolated test bridge startup with fictional data and plan the HP Smart Tank printer queue/real A5/A4 test with owner loading paper. A separate explicit approval is required for printer installation or any OS scaling changes; do not install drivers or alter Windows settings under this milestone. Then request a further approval for new Windows installer/security preflight.
