# Operator UI polish and Windows display review

20 October 2026. Branch `feature/ui-redesign`, starting HEAD `e9bc70ac943c425c5e2bb646884c244e47e6e559`. Existing operator-polish changes were preserved and completed. The [local delivery identity](../../../artifacts/windows-dpi-review/delivery-identity.json) records the final commit, executable/assets and source-file hashes after committing. Evidence and synthetic profiles remain local; they are not included in the GitHub push.

## Completed presentation changes

- Raised working text to 13–14 px where it was excessively small, retaining Segoe UI, compact rows, colors and existing layout.
- Party statements show saved receipt references when available, or exact invoice-number matches for initial receipts. Unmatched entries show Receipt / Receipt reversal. Expandable details retain the exact record ID and original reference; financial report data and CSV references remain unchanged. Optional metadata lookup covers the visible receipt-date window and returns at most 200 records; missing metadata never blocks the statement or guesses identities. Older reversal-only pages use the safe fallback.
- Payment-In retains its existing submit button/form, validation, idempotency and manual allocations. A fixed Save receipt bar is visible on narrow or short windows, with page clearance and focus scroll margins, including receipt-history disclosures.
- Who owes me explicitly describes its existing invoice/opening-level, as-of-date scope and links to the existing authoritative current Party balances. No Party-wise historical aggregation, aging buckets or receipt totals were invented.
- Fixed a reproduced native New Sale popup defect: `innerWidth` included the classic Windows page-scrollbar strip, so the recent-price popup extended beneath it. The shared positioning hook now clamps width and position to `documentElement.clientWidth`, retaining the fallback. Native before/after screenshots and two focused hook regressions verify the fix.

Rust, SQLite, migrations, contracts, financial calculations, allocations, invoice snapshots, drafts, keyboard/save/print handlers and customer profiles are unchanged. No printing or installer was run for this display review. Existing owner installation and both untracked reference directories were preserved. The owner explicitly authorized the completed feature-branch push with `[skip ci]`; merge and deployment remain unauthorized.

## Actual Windows environment and limits

Read-only Win32 monitor probing, repeated on resume, reports Windows build 26100, one 1920×1080 monitor, 1920×1032 work area, **OS scale 100% / 96 DPI**, and **accessibility text size 129%**. The owned per-monitor-aware Tauri window reports 96 DPI; its fresh isolated WebView2 reports DPR approximately 1.29. These are separate observations, not evidence that Windows display scale is 125%.

Only the owned test window was resized. No CDP viewport/DPR emulation, Windows display/text-size change, real browser storage or existing business profile was used.

| Requested logical viewport | Actual native logical viewport | Native client pixels | Result                                                     |
| -------------------------- | ------------------------------ | -------------------- | ---------------------------------------------------------- |
| 1024×768                   | 1024×768                       | 1320×990             | Seven screens verified                                     |
| 1366×768                   | 1367×768                       | 1761×990             | Seven screens verified at the measured nearest native size |

Fractional native rasterization skipped the exact 1366-pixel CSS width at this unchanged text setting. Filenames and raw geometry record 1367, not an exact 1366 native pass. Exact 1024×768 and 1366×768 browser viewports passed separately; those checks do not certify OS scaling.

**BLOCKED: actual OS 125% across all seven screens.** Only the 100% monitor is available. The owner must select/approve 125% or provide an appropriate Windows environment before that matrix can be executed. The 100% result also retains the owner's 129% accessibility text setting; it is not certification of a text-size-100% configuration.

## Evidence

The source-matched debug/test EXE SHA-256 is `fc41d099ac09cf7c412d1227fe3c4bd533a49fdd783bb028605b8f493bcdb44a`. The build is unsigned, contains acceptance support and is not a customer release or installer. Previous candidate EXEs remain intact.

| Screen     | Native 1024×768, OS 100%                                                                          | Native 1367×768, OS 100%                                                                          |
| ---------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| New Sale   | [Image](../../../artifacts/windows-dpi-review/native-1792428136188/new-sale-1024x768-os100.png)   | [Image](../../../artifacts/windows-dpi-review/native-1792428136188/new-sale-1367x768-os100.png)   |
| Sales      | [Image](../../../artifacts/windows-dpi-review/native-1792428136188/sales-1024x768-os100.png)      | [Image](../../../artifacts/windows-dpi-review/native-1792428136188/sales-1367x768-os100.png)      |
| Payment-In | [Image](../../../artifacts/windows-dpi-review/native-1792428136188/payment-in-1024x768-os100.png) | [Image](../../../artifacts/windows-dpi-review/native-1792428136188/payment-in-1367x768-os100.png) |
| Parties    | [Image](../../../artifacts/windows-dpi-review/native-1792469983324/parties-1024x768-os100.png)    | [Image](../../../artifacts/windows-dpi-review/native-1792428136188/parties-1367x768-os100.png)    |
| Items      | [Image](../../../artifacts/windows-dpi-review/native-1792428136188/items-1024x768-os100.png)      | [Image](../../../artifacts/windows-dpi-review/native-1792428136188/items-1367x768-os100.png)      |
| Reports    | [Image](../../../artifacts/windows-dpi-review/native-1792428136188/reports-1024x768-os100.png)    | [Image](../../../artifacts/windows-dpi-review/native-1792428136188/reports-1367x768-os100.png)    |
| Settings   | [Image](../../../artifacts/windows-dpi-review/native-1792428136188/settings-1024x768-os100.png)   | [Image](../../../artifacts/windows-dpi-review/native-1792428136188/settings-1367x768-os100.png)   |

Popup [before](../../../artifacts/windows-dpi-review/native-1792427763799/failure-13.png) / [after](../../../artifacts/windows-dpi-review/native-1792428136188/recent-prices-1024-os100.png), [Party dialog](../../../artifacts/windows-dpi-review/native-1792469983324/party-dialog-1024-os100.png), [Item dialog](../../../artifacts/windows-dpi-review/native-1792428136188/item-dialog-1024-os100.png). Browser captures are in `artifacts/windows-dpi-review/browser-supplement/`, including exact 1024/1366 widths and the short Payment-In case.

Native raw reports: [13 cases passed, one subsequently corrected test assertion](../../../artifacts/windows-dpi-review/native-1792428136188/results.json), [focused remaining Party case PASS, 13 previously verified cases SKIP, OS125 BLOCKED](../../../artifacts/windows-dpi-review/native-1792469983324/results.json). Both use the same executable/source identity and record normal close. The combined result is **14 distinct screen/viewport cases PASS**, not a claim that either individual raw run passed all 14.

## Focused validation

| Check                                                     | Outcome                                                                                                                                                                                                                                       |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend behavior                                         | **39 distinct PASS**: Reports/CSV, Payments/openings, invoice history, autocomplete and popup geometry; repeated history cases counted once                                                                                                   |
| Browser UI                                                | **4 distinct PASS**: statements/CSV/Party navigation; Sales/Items/Settings; New Sale/history/draft; Payment-In blank/manual allocations, keyboard last-row access, Save visibility and reconciliation                                         |
| Native Windows                                            | **14 distinct PASS across retained runs** at actual OS100 and recorded text size; menu/focus, dialog cancellation/restoration, scrolling, six-row draft, five prices, Escape, last-row/action clearance and source-matched IPC/profile health |
| TypeScript / scoped ESLint / scoped Prettier / diff       | PASS                                                                                                                                                                                                                                          |
| Architecture                                              | PASS: 8 guard self-tests, 44 production TypeScript modules and Rust-domain boundaries                                                                                                                                                         |
| Frontend/native test build                                | PASS; existing Zod annotation and 512.24 kB main-chunk warnings remain                                                                                                                                                                        |
| Actual OS125                                              | BLOCKED for owner participation                                                                                                                                                                                                               |
| Full financial/Rust suites, printing, installed lifecycle | Not rerun; outside this UI-only change                                                                                                                                                                                                        |

Earlier failures are retained, not rewritten: incorrect test DTO/locator assumptions were corrected; an oversized combined browser case was split without increasing its timeout; repeated-focus Payment geometry used a no-op `.focus()` and was changed to genuine penultimate-field → Tab navigation; one isolated browser attempt timed out before page load and passed on the resumed isolated recheck. Native harness setup initially assumed DPR 1, then exact CSS pixel representability; actual monitor/text/renderer measurements replaced those assumptions. A 99.8758% table-cell border intersection was not clipped financial text: the corrected test verifies the entire Balance text range after horizontal scrolling and passed. The genuine popup clipping defect was fixed and verified natively. An automatic approval-review usage-limit failure prevented one recheck; that infrastructure block cleared on resume.

Commands used existing local Node 24 and dependencies. Passed suites were retained rather than rerun wholesale:

```powershell
npx vitest run apps/desktop/src/features/reports/Reports.test.tsx apps/desktop/src/features/reports/reportExport.test.ts apps/desktop/src/features/payments/Payments.test.tsx apps/desktop/src/features/payments/Payments.opening.test.tsx apps/desktop/src/features/invoice-entry/InvoiceHistory.test.tsx --maxWorkers=1 --no-file-parallelism
npx vitest run apps/desktop/src/components/useAutocompletePopup.test.tsx apps/desktop/src/components/Autocomplete.test.tsx apps/desktop/src/features/invoice-entry/InvoiceHistory.test.tsx --maxWorkers=1 --no-file-parallelism
npx playwright test tests/e2e/operator-polish.spec.ts --config .cache/playwright-sales.config.ts --workers=1 --reporter=list
npx playwright test tests/e2e/operator-polish.spec.ts --config .cache/playwright-sales.config.ts --grep 'Payment-In save' --workers=1 --reporter=list
npx playwright test tests/e2e/operator-polish.spec.ts --config .cache/playwright-sales.config.ts --grep 'readable New Sale' --workers=1 --reporter=list
npm run typecheck
npm run test:architecture
# Scoped eslint/prettier included all changed TS/TSX/MJS/CSS and this report.
. ./scripts/local-native-env.ps1
$env:CARGO_TARGET_DIR=(Resolve-Path '.cache/rate-native-e07cc80').Path
npm run tauri -- build --debug --features desktop,test-support --no-bundle --config src-tauri/tauri.acceptance.conf.json
$env:XL_WINDOWS_ACCEPTANCE_SYNTHETIC='1'
$env:XL_DPI_APPLICATION=(Resolve-Path '.cache/rate-native-e07cc80/debug/xl-billing-desktop.exe').Path
node tests/windows/ui-display-review.mjs
$env:XL_UI_REVIEW_MATCH='Parties 1024'
node tests/windows/ui-display-review.mjs
```

The native harness currently requires the observed OS100 environment and creates fresh synthetic data, isolated WebView storage and evidence on every run. It is not installer acceptance. **One next task:** owner visual review and provision/approve actual 125% display acceptance. No merge, deployment or customer cutover is authorized.
