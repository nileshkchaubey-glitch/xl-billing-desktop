# Final A4/A5 Windows print acceptance

20 October 2026. Owner-authorized local printing review on `feature/ui-redesign`, starting and tested application source **`6c5e22fc89f7d8154c3ca58b2597b4591f70555e`**. No reproduced product print defect: the immutable saved `InvoiceDocument` renderer, production CSS, Rust paise authority, contracts, SQLite and dependencies are unchanged. This milestone adds focused acceptance tooling and evidence only. The final local verification commit is recorded after committing in [delivery identity](../../../artifacts/printing-final/delivery-identity.json).

## Result and source identity

- **Native: 14 PASS / 0 FAIL / 0 BLOCKED / 16 unrelated SKIP.** [Raw report](../../../artifacts/printing-final/native-20261020-122143-e4be0914365a4f27bd08b362b8a2eb73/results.json), [run log](../../../artifacts/printing-final/native-run-5.log), [binary/profile/driver identity](../../../artifacts/printing-final/native-20261020-122143-e4be0914365a4f27bd08b362b8a2eb73/local-run-identity.json).
- **Independent PDF inspection: 16 PDFs / all 21 pages PASS**, including the six required invoices across 11 pages. [Geometry, hashes, financial/content checks](../../../artifacts/printing-final/native-20261020-122143-e4be0914365a4f27bd08b362b8a2eb73/print-final-verification.json), [six-invoice independent report](../../../artifacts/printing-final/native-20261020-122143-e4be0914365a4f27bd08b362b8a2eb73/pdf-verification.json), [visual-review record](../../../artifacts/printing-final/visual-review.json).
- Actual Windows build `10.0.26100`, WebView2 **152.0.4191.53**, matching Microsoft-signed EdgeDriver **152.0.4191.53**, Node **24.22.0**. Unchanged OS **100% / 96 DPI**, accessibility text **129%**, monitor 1920×1080. [Read-only display evidence](../../../artifacts/printing-final/display-environment.json).
- Fresh embedded debug acceptance EXE: `artifacts/printing-final/candidate/xl-billing-print-test.exe`; SHA-256 **`9827925b46fb66c5848a860aaa87374d9f5731102e5372ba6fa4f3a7a765dac7`**. Built with `desktop,test-support` and the existing acceptance config; unsigned, no installer. The copied EXE was preserved before subsequent Rust helper tests.
- All final PDFs use the existing **`acceptance_print_to_pdf` → Windows `ICoreWebView2_7::PrintToPdf`** command in the actual Tauri WebView2. Requested portrait A4/A5, 10 mm margins, backgrounds on, browser headers/footers off. No standalone-browser PDF is counted as native evidence.

## Required PDFs

| Synthetic saved invoice | A4                                                                                                                                  | A5                                                                                                                                  | Exact stored total / received / balance (paise) |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| 1 line                  | [1 page](../../../artifacts/printing-final/native-20261020-122143-e4be0914365a4f27bd08b362b8a2eb73/windows-native-1-lines-A4.pdf)   | [1 page](../../../artifacts/printing-final/native-20261020-122143-e4be0914365a4f27bd08b362b8a2eb73/windows-native-1-lines-A5.pdf)   | `10500 / 5000 / 5500`                           |
| 5 lines                 | [1 page](../../../artifacts/printing-final/native-20261020-122143-e4be0914365a4f27bd08b362b8a2eb73/windows-native-5-lines-A4.pdf)   | [1 page](../../../artifacts/printing-final/native-20261020-122143-e4be0914365a4f27bd08b362b8a2eb73/windows-native-5-lines-A5.pdf)   | `100000 / 5000 / 95000`                         |
| 40 lines                | [3 pages](../../../artifacts/printing-final/native-20261020-122143-e4be0914365a4f27bd08b362b8a2eb73/windows-native-40-lines-A4.pdf) | [4 pages](../../../artifacts/printing-final/native-20261020-122143-e4be0914365a4f27bd08b362b8a2eb73/windows-native-40-lines-A5.pdf) | `800000 / 5000 / 795000`                        |

These invoices were keyboard-entered and saved through real native IPC. Blank/positive Packs, decimal quantities and all 40 distinct descriptions survive printing. The maximum-length unbroken 30-character Unit wraps on A5 without overlapping adjacent money columns. Independent inspection finds each expected Item exactly once, correct printed totals, correct page dimensions and all text within 10 mm margins (2 pt glyph-bearing/rounding tolerance). Column headings repeat on every page containing rows; the business/Party block appears on the first page. Row breaks, final totals, notes, non-GST statement and signature/footer are complete; no application chrome, blank pages, overlap or clipping was observed.

All 21 pages were rasterized from the retained final PDF bytes using bundled PDFium and visually inspected in [four contact sheets and full page images](../../../artifacts/printing-final/native-20261020-122143-e4be0914365a4f27bd08b362b8a2eb73/rendered/). Unicode A5 and the final 40-line A5 page received additional full-size inspection. Hindi, Gujarati, emoji, combining accent and rupee glyphs render visibly without missing-glyph boxes or clipping in this Windows font environment. Exact Unicode snapshots and preview text also passed native assertions. This is a bounded compatibility fixture, not certification of every Unicode character or printer font.

## Preview and saved-document behavior

- Native keyboard Paper size selection switches A4/A5, the preview class and `@page` size before export; every expected saved row is present and the table fits the document.
- F9 saves exactly one synthetic invoice, clears its draft and requests printing once. Manual Print requests again, and the preview remains usable. These request assertions intercept `window.print`; they do **not** operate or cancel an actual Windows print dialog.
- Three saved invoices are byte-for-byte equivalent as DTOs after a full native restart. SQLite health is `ok`, schema 6, zero foreign-key violations in the new synthetic profile.
- A real unpaid amendment creates revision 2 (`12600` paise). Selecting revision 1 makes **Print revision 1** target the saved `10500`-paise document; both A4/A5 PDFs exclude the latest amount. Returning to latest and cancelling yields revision 3 with **CANCELLED — no amount is due** and **Original balance**, without a misleading Balance due demand.
- Fictional serialized legacy records are imported into a new isolated synthetic profile. Active/cancelled A4/A5 documents preserve historical descriptions, source provenance, unresolved-Item disclosure, source-paid/source-balance and Cash received wording. Imported cancellation shows **Active amount due ₹0.00** and the cancellation warning. No customer file was read.

## Commands and validation

Run from the repository root; source `. ./scripts/local-native-env.ps1` for Node/Rust/MSVC. Existing dependencies were reused; no dependency installation or package changes.

```powershell
$env:CARGO_TARGET_DIR=(Resolve-Path '.cache/rate-native-e07cc80').Path
npm run tauri -- build --debug --features desktop,test-support --no-bundle --config src-tauri/tauri.acceptance.conf.json
# Preserve the resulting EXE under artifacts/printing-final/candidate before tests.
./scripts/run-local-windows-acceptance.ps1 -SyntheticOnly -PrintFinalOnly -ApplicationPath (Resolve-Path artifacts/printing-final/candidate/xl-billing-print-test.exe).Path -BridgePath (Resolve-Path apps/desktop/src-tauri/target/debug/billing-bridge.exe).Path -EdgeDriverPath (Resolve-Path .cache/windows-tools/xl-edge-driver/msedgedriver.exe).Path
npx vitest run apps/desktop/src/features/invoices/InvoiceDetail.test.tsx apps/desktop/src/features/invoice-entry/InvoiceEditor.test.tsx --maxWorkers=1 --no-file-parallelism
npx playwright test tests/e2e/print-layout.spec.ts --output artifacts/printing-final/browser-results
cargo test --locked --manifest-path apps/desktop/src-tauri/Cargo.toml --features desktop,test-support --lib printing_acceptance -- --nocapture
npm run typecheck
npm run test:architecture
npx eslint tests/windows/native-acceptance.mjs tests/windows/print-final-acceptance.mjs --max-warnings 0
npx prettier --check tests/windows/native-acceptance.mjs tests/windows/print-final-acceptance.mjs docs/PRINT_FINAL_ACCEPTANCE.md docs/CURRENT_HANDOFF.md docs/CHATGPT_READY_TO_USE_CONTROL.md tests/windows/README.md
cargo fmt --manifest-path apps/desktop/src-tauri/Cargo.toml --check
```

All final commands PASS: **16 frontend, 1 browser print-layout, 1 Rust PDF-helper safety regression, 8 architecture guards**, TypeScript, scoped lint/format, frontend/native build and rustfmt. Browser regression uses the existing synthetic Rust/SQLite bridge and verifies the long-unit/large-money A4/A5 layout; it is supplementary, not native transport proof. The frontend suite covers saved revision selection, failure/retry and F8/F9 safeguards. No full financial/recovery or installer suite was repeated for this acceptance-tooling-only change.

Independent read/render commands, using the existing bundled Python/runtime rather than adding packages:

```powershell
$runtime='C:/Users/Nilesh/.cache/codex-runtimes/codex-primary-runtime/dependencies'
$env:PATH="$runtime/native/poppler/Library/bin;$env:PATH"
$evidence='artifacts/printing-final/native-20261020-122143-e4be0914365a4f27bd08b362b8a2eb73'
& "$runtime/python/python.exe" tests/windows/verify_pdf_evidence.py $evidence
& "$runtime/python/python.exe" tests/windows/verify_print_final.py $evidence
```

Earlier attempts remain under `artifacts/printing-final/`: initial sandbox `spawn EPERM` errors required reviewed subprocess/GUI access; native runs 1–4 exposed harness assumptions, not print defects (old reverse-Tab expectation, native-seeded masters not reloaded into React, and nonexistent `InvoiceSummary.partyId`). The corrected final run above is clean. The independent reader initially encountered XML serialization of complex-script control mappings; the new reviewer reads word geometry directly instead. PDF bytes were not changed. Retained pdfplumber FontBBox warnings do not establish glyph failure; the PDFium images were visually checked. Existing Vite annotation/chunk-size warnings remain. No historical failure log was rewritten as a pass.

## Blocked owner checks and one next task

**Actual A4/A5 paper output: BLOCKED.** Read-only [printer inventory](../../../artifacts/printing-final/printers.json) exposes only Microsoft Print to PDF and OneNote; no physical printer is available. Paper feed, intended driver scaling/margins, offline handling and physical cancellation/retry remain untested.

**Windows system dialog / Microsoft Print to PDF selection, filename saving, real cancellation/retry and focus recovery: BLOCKED for interactive owner acceptance.** Native API export and intercepted print requests do not prove those paths. Actual OS125 remains owner-deferred; this evidence is at 100% scale only. No installation, owner-installation change, customer data, push, merge, deployment or live use occurred.

**One next task:** owner-assisted synthetic A4/A5 system-dialog and intended physical-printer acceptance using this candidate. After that gate, the separately scoped full financial/recovery and isolated-account installer lifecycle checks remain pending; they are not authorized to start automatically here.
