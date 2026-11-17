# Premium Sales Register — local acceptance

19 October 2026. Branch `feature/ui-redesign`; verified application/test commit **`62b4e26e4891c17df9fd38e188a7534dee06911d`**, starting from `4d1da43cea789ea8bfbc03a98ae154813448dadc`. Local Windows development with synthetic records only. **STOP for owner Sales visual review before Payment-In or any other screen.**

## Implemented scope

- Sales-only navy shell, clean header with prominent New Sale, focused search, compact labelled filters and table, exact right-aligned amounts, Paid / Part paid / Unpaid / Cancelled badges, and direct View action using the existing invoice-detail handler.
- Retained invoice/Party search, source/status/date filters, BigInt sorting, stable pagination (25 rows), saved column/density defaults and local overrides, imported labels, cancelled safeguards and existing detail/amendment flows. Long Party names wrap; wide tables scroll within their labelled keyboard-focusable region, with sticky headings and View column.
- No summary cards: invoice cash allocations and due are authoritative fields, but generic business Received/Due cards could misrepresent non-cash settlement, standalone receipts and independent opening debt. No fabricated CSV action; Reports/CSV remain unchanged.
- Only production edits: `SalesRegister.tsx` and a Sales-scoped `@media screen` block in `workspace.css`. Existing New Sale CSS from its reference marker onward is identical to the starting commit. Invoice Entry, app composition, Rust, contracts, SQLite, financial rules, print styles and other screens have no diff.

Read-only references: the owner's `2-Sales.png`, `Sales.dc.html` and Sales section of `UI_DESIGN_SPEC.md` under the existing UI reference folder. Both untracked reference folders were preserved; the legacy JSON reference directory was not accessed. No customer records, installed application, remote repository or installer changed.

## Verified checks

| Check                                                                            | Final result                                                             |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Sales frontend regressions                                                       | PASS: 6 tests                                                            |
| Focused browser checks                                                           | PASS: 5 unique cases; final three-viewport rerun also passed             |
| TypeScript                                                                       | PASS                                                                     |
| Architecture                                                                     | PASS: 8 guard self-tests and production boundary checks                  |
| Scoped ESLint / Prettier / diff whitespace                                       | PASS                                                                     |
| Frontend production build                                                        | PASS; existing nonfatal Zod annotation and >500 kB chunk warnings remain |
| Independent read-only Sales safety review                                        | No blocking findings                                                     |
| Full financial/migration suites, native acceptance, installer, physical printing | SKIP: no affected native/domain boundary; outside this UI milestone      |
| Owner Sales visual approval                                                      | PENDING; next checkpoint                                                 |

Frontend coverage includes mixed imported/Desktop search/filter/pagination, exact large-paise Total/Due sorting, unchanged IDs on View, source labels, cancelled status, authoritative cash versus non-cash settlement and column/density behavior. Browser coverage uses 28 synthetic persisted Desktop invoices and exercises all three viewports, long Party names, exact large amounts, source/status/date filters, search/empty/reset states, pagination, horizontal keyboard access, Columns menu focus restoration, density, invoice-link and View opening. Automated accessibility checks found no serious/critical violations in the tested Sales states.

Imported populated rows and non-cash settlements were verified in frontend fixtures; the browser fixture contains Desktop invoices only. Its Imported filter correctly shows an empty result. This is not a new end-to-end migration acceptance claim.

Commands from the repository root, using local Node `C:\dev\tools\node-v24.22.0-win-x64` on PATH:

```powershell
npx vitest run apps/desktop/src/features/sales/SalesRegister.test.tsx --maxWorkers=1 --no-file-parallelism
npm run typecheck
npm run test:architecture
npm run build
npx eslint apps/desktop/src/features/sales/SalesRegister.tsx apps/desktop/src/features/sales/SalesRegister.test.tsx tests/e2e/sales-ui.spec.ts tests/e2e/ui-modernization.spec.ts --max-warnings 0
npx prettier --check apps/desktop/src/features/sales/SalesRegister.tsx apps/desktop/src/features/sales/SalesRegister.test.tsx apps/desktop/src/design-system/workspace.css tests/e2e/sales-ui.spec.ts tests/e2e/ui-modernization.spec.ts
git diff --check
```

Browser runs reused the existing test-only `billing-bridge.exe` through an ignored local `.cache/playwright-sales.config.ts`: base Playwright configuration, test directory `../tests/e2e`, base URL `http://127.0.0.1:1431`, server command `npm run dev:test -- --port 1431`, no server reuse, 30-second server startup budget. This avoided an unnecessary native bridge rebuild. Each case resets only the bridge's disposable synthetic workspace.

```powershell
# Before application edits; screenshots captured before subsequent test assertions:
$env:XL_SALES_CAPTURE_STAGE='before'
npx playwright test tests/e2e/sales-ui.spec.ts --config .cache/playwright-sales.config.ts --grep 'Sales visual checkpoint' --workers=1

# After application edits (capture stage unset, defaults to after):
npx playwright test tests/e2e/sales-ui.spec.ts tests/e2e/ui-modernization.spec.ts --config .cache/playwright-sales.config.ts --grep 'Sales visual checkpoint|Sales view preferences|narrow Sales' --workers=1

# Final rerun after explicit Party-search/source-filter assertions were added:
npx playwright test tests/e2e/sales-ui.spec.ts --config .cache/playwright-sales.config.ts --grep 'Sales visual checkpoint' --workers=1
```

Earlier attempts: the baseline captured all three screenshots but reported 1 pass / 2 failures because a test incorrectly required horizontal overflow at wide viewports. The assertion was corrected to require it at 1024 and handle fitting tables at larger sizes; traces/screenshots remain under `artifacts/sales-ui/baseline-first-attempt`. Initial TypeScript also caught four synthetic fixture spreads with an optional imported field; fixtures now supply explicit boolean values. Both issues were corrected, with the affected final checks passing. No application timeout or financial assertion was weakened.

## Actual screenshots and review limits

| Browser viewport | Before                                                      | After                                                     |
| ---------------- | ----------------------------------------------------------- | --------------------------------------------------------- |
| 1024 × 768       | [Before](../../../artifacts/sales-ui/before/sales-1024.png) | [After](../../../artifacts/sales-ui/after/sales-1024.png) |
| 1366 × 768       | [Before](../../../artifacts/sales-ui/before/sales-1366.png) | [After](../../../artifacts/sales-ui/after/sales-1366.png) |
| 1920 × 1080      | [Before](../../../artifacts/sales-ui/before/sales-1920.png) | [After](../../../artifacts/sales-ui/after/sales-1920.png) |

All six screenshots were captured from the actual React application and visually inspected. Additional [large exact amount](../../../artifacts/sales-ui/after/sales-wide-amount-1024.png) and [narrow long-content](../../../artifacts/sales-ui/after/sales-long-content.png) images were inspected. Evidence stays local under ignored `artifacts/`.

At 1024, Detailed columns require contained horizontal scrolling; keyboard access exposes the full large amount and status. Page scrolling remains available where controls extend below the viewport. These are browser logical viewport tests, not Windows OS DPI or installed WebView2 acceptance. No new EXE/installer was requested or produced; earlier native candidates predate this Sales change. New Sale's owner-approved five checks remain prior evidence, not newly repeated claims. Reports/CSV and existing financial/native acceptance suites were not repeated.

**One next action:** owner compares Sales screenshots and approves or requests Sales-only polish. Wait for that decision before another screen; no release/cutover approval is implied.
