# Combined premium UI review — owner acceptance pending

19 October 2026, local Windows only. Branch **`feature/ui-redesign`**. Application/source HEAD when prepared: **`734a93113f18b01608262d98e537139dd7d788e5`**, starting from `50d48d7d91ee91444c46d4a516b53a967f9a1601`. Subsequent documentation commits do not change the built application. **All six UI milestones are implemented; STOP for the owner's combined visual review.** This is not approval for installation or customer cutover.

Latest verified local HEAD before this evidence-only update: `1b1fea7d7cb0c51202069ddca071dbaa014e8e48` (one-line native harness selector correction; application unchanged). The delivery message reports the subsequent documentation HEAD.

## Local milestones

| Milestone                | Commit                                     | Result                                                                                                                                                                        |
| ------------------------ | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sales V2                 | `3309439f5f9ec85947f4e2e8261b8d120803fb0a` | Quick dates, All/Due/Paid, detailed filters/view preferences on demand, exact filtered active-invoice summaries, three-dot Open menu, existing 25-row pagination              |
| Payment-In               | `0db97403dad66a1544944225f888416399b52cc6` | Compact entry/allocation/history layout, exact display-only entry summary, authoritative Party due, existing manual receipt/reversal safeguards                               |
| Parties / Items          | `8859aea79077d5b27931759028c674c2b95cb8c4` | Searchable Party selection/detail and reused saved statement; contact/edit/receive/history/City actions; separate Item brand/packing, exact rates and original 100-row paging |
| Reports                  | `a75982c3ee6d0cbce0ccb3105c860b4b5f98b049` | Discoverable report families, compact filters, authoritative results and all-page CSV; existing receipt-ledger navigation                                                     |
| Backup / Settings        | `06b178a7652686fd7643bc1e65f595e6a665f55f` | Backup-first sections, persistent recovery component, genuine status, existing confirmation and explicit isolated-copy activation                                             |
| Cross-screen consistency | `734a93113f18b01608262d98e537139dd7d788e5` | Shared Segoe UI/tokens, navy 176px shell on all routes, consistent controls/tables/focus, human-readable report labels and combined synthetic review checks                   |

Parties reuses the existing Reports implementation through an embedded presentation keyed by Party ID; its source foundation is included in the master-screen commit. The following Reports milestone completes its standalone styling/navigation. A reproduced Edit Item Cancel focus defect was fixed in the shared Modal: native input autofocus can precede Radix's open callback; the opener is now retained. Explicit feature close-focus handlers still take precedence.

Production changes are limited to App composition, shared screen CSS/Modal and the existing Sales, Payments, Party/Item registers, Reports and Settings/LocalBackup components. No Rust, SQLite/schema, IPC, migration, financial-authority, invoice-entry hook, persisted snapshot, numbering, allocation, print stylesheet or updater changes. Approved New Sale's scoped CSS block and feature sources remain unchanged; shared tokens/shell now include it. Both untracked reference directories were preserved; the legacy JSON reference directory was not accessed.

## Actual application screenshots

All files are local in `artifacts/ui-final-review/screenshots/`. These are rendered React/SQLite-bridge screenshots, not static mockups. The seven 1366×768 screens were independently compared with Claude; the identified Party-cell spacing issue was corrected and recaptured. Narrow layouts use contained table/sidebar scrolling and main-page scrolling; not every column or navigation item fits simultaneously.

| Screen            | Claude PNG under `xl-billing-ui-reference/ui-reference/png/` | 1366 × 768                                                                      | 1024 × 768                                                                      | 1920 × 1080                                                                      | Reduced logical workspace                                                                                |
| ----------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| New Sale          | `1-New-Sale.png`                                             | [Image](../../../artifacts/ui-final-review/screenshots/new-sale-1366x768.png)   | [Image](../../../artifacts/ui-final-review/screenshots/new-sale-1024x768.png)   | [Image](../../../artifacts/ui-final-review/screenshots/new-sale-1920x1080.png)   | [1093 × 614](../../../artifacts/ui-final-review/screenshots/new-sale-1093x614-browser-125-percent.png)   |
| Sales V2          | `2-Sales.png`                                                | [Image](../../../artifacts/ui-final-review/screenshots/sales-v2-1366x768.png)   | [Image](../../../artifacts/ui-final-review/screenshots/sales-v2-1024x768.png)   | [Image](../../../artifacts/ui-final-review/screenshots/sales-v2-1920x1080.png)   | [1093 × 614](../../../artifacts/ui-final-review/screenshots/sales-v2-1093x614-browser-125-percent.png)   |
| Payment-In        | `3-Payment-received.png`                                     | [Image](../../../artifacts/ui-final-review/screenshots/payment-in-1366x768.png) | [Image](../../../artifacts/ui-final-review/screenshots/payment-in-1024x768.png) | [Image](../../../artifacts/ui-final-review/screenshots/payment-in-1920x1080.png) | [1093 × 614](../../../artifacts/ui-final-review/screenshots/payment-in-1093x614-browser-125-percent.png) |
| Parties           | `4-Parties.png`                                              | [Image](../../../artifacts/ui-final-review/screenshots/parties-1366x768.png)    | [Image](../../../artifacts/ui-final-review/screenshots/parties-1024x768.png)    | [Image](../../../artifacts/ui-final-review/screenshots/parties-1920x1080.png)    | [1093 × 614](../../../artifacts/ui-final-review/screenshots/parties-1093x614-browser-125-percent.png)    |
| Items             | `5-Items.png`                                                | [Image](../../../artifacts/ui-final-review/screenshots/items-1366x768.png)      | [Image](../../../artifacts/ui-final-review/screenshots/items-1024x768.png)      | [Image](../../../artifacts/ui-final-review/screenshots/items-1920x1080.png)      | [1093 × 614](../../../artifacts/ui-final-review/screenshots/items-1093x614-browser-125-percent.png)      |
| Reports           | `6-Reports.png`                                              | [Image](../../../artifacts/ui-final-review/screenshots/reports-1366x768.png)    | [Image](../../../artifacts/ui-final-review/screenshots/reports-1024x768.png)    | [Image](../../../artifacts/ui-final-review/screenshots/reports-1920x1080.png)    | [1093 × 614](../../../artifacts/ui-final-review/screenshots/reports-1093x614-browser-125-percent.png)    |
| Backup / Settings | `7-Backup-Settings.png`                                      | [Image](../../../artifacts/ui-final-review/screenshots/settings-1366x768.png)   | [Image](../../../artifacts/ui-final-review/screenshots/settings-1024x768.png)   | [Image](../../../artifacts/ui-final-review/screenshots/settings-1920x1080.png)   | [1093 × 614](../../../artifacts/ui-final-review/screenshots/settings-1093x614-browser-125-percent.png)   |

Supporting shell captures: [Opening receivables](../../../artifacts/ui-final-review/screenshots/supporting-openings-1366x768.png), [source evidence](../../../artifacts/ui-final-review/screenshots/supporting-archive-1366x768.png), [import](../../../artifacts/ui-final-review/screenshots/supporting-import-1366x768.png). Prior Sales V1 evidence remains unchanged; Sales V2 stress captures are in `artifacts/sales-ui/v2/`.

The 1093×614 captures simulate the available logical workspace from a 1366×768 display at roughly 125%. They are **not DPR emulation or actual Windows display-scaling verification**. Browser viewports at 1024/1366/1920 likewise do not certify OS DPI.

## Verification

| Check                                                                       | Result                                                                                                                                                                                          |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Focused frontend                                                            | PASS: 64 distinct cases across affected Sales, Payments/openings, Party/Item editing, App navigation, Reports/CSV, Settings/backup, Modal, quick-create and New Sale history checks             |
| Focused browser                                                             | PASS: 16 distinct cases across Sales (5), payment/statement workflows (2), combined seven-screen/supporting-route review (8), A4/A5 width regression (1); affected reruns are not counted twice |
| TypeScript / scoped ESLint / Prettier / diff                                | PASS                                                                                                                                                                                            |
| Architecture                                                                | PASS: 8 guard self-tests plus 44-module and Rust-domain boundary checks                                                                                                                         |
| Frontend production build                                                   | PASS; existing Zod annotation warnings and 510.55 kB main-chunk warning remain, without suppression                                                                                             |
| Independent source / visual review                                          | No remaining blocking findings; Party spacing finding corrected                                                                                                                                 |
| Native Windows candidate                                                    | PASS: source-matched build; focused acceptance 2 PASS / 0 FAIL / 0 BLOCKED / 15 unrelated SKIP; separate populated-profile smoke and normal close PASS                                          |
| Full Rust/financial/migration suites, installed lifecycle, physical printer | SKIP: no affected domain change; installer/customer/hardware acceptance remains outside this batch                                                                                              |
| Owner visual approval                                                       | PENDING                                                                                                                                                                                         |

Coverage preserves exact paise above JavaScript's safe-number range, pre-pagination filtered totals, cancelled exclusion, imported provenance/non-cash settlement fixtures, source/date/status filters, empty states, keyboard menu/focus restoration, manual mixed invoice/opening allocation, retry/reversal, real statement CSV, master identities and immutable snapshots. Populated browser fixtures are Desktop invoices; imported and non-cash cases use focused frontend fixtures, not a new end-to-end import claim. New Sale browser coverage includes six continuous draft rows, five saved Party invoices/rates, row-only Use, focus dismissal, payment method and draft recovery. Its 14 history regressions retain keyboard/F8/F9 safeguards; print widths remain valid.

Commands used local Node `C:\dev\tools\node-v24.22.0-win-x64`. Targeted Vitest commands selected the above colocated test files with `--maxWorkers=1 --no-file-parallelism`. Final changed-layer rerun selected `Reports.test.tsx` and `InvoiceHistory.test.tsx` (20 PASS). No dependencies were installed.

```powershell
npx playwright test tests/e2e/sales-ui.spec.ts tests/e2e/ui-modernization.spec.ts --config .cache/playwright-sales.config.ts --grep 'Sales visual checkpoint|Sales view preferences|narrow Sales' --workers=1
npx playwright test tests/e2e/rapid-mvp.spec.ts --config .cache/playwright-sales.config.ts --grep 'Payment-In validates allocations' --workers=1
npx playwright test tests/e2e/ui-final-review.spec.ts tests/e2e/rapid-mvp.spec.ts --config .cache/playwright-sales.config.ts --grep 'final review Reports|Party statement filters dates' --workers=1
npx playwright test tests/e2e/ui-final-review.spec.ts tests/e2e/print-layout.spec.ts --config .cache/playwright-sales.config.ts --workers=1
npx playwright test tests/e2e/ui-final-review.spec.ts --config .cache/playwright-sales.config.ts --grep 'final review Payment-In|shared shell' --workers=1
npx playwright test tests/e2e/ui-final-review.spec.ts --config .cache/playwright-sales.config.ts --grep 'final review Parties' --workers=1
npm run typecheck
npm run test:architecture
npm run build
```

Scoped ESLint ran with `--max-warnings 0` on all changed TS/TSX files; Prettier checked them and `workspace.css`. The ignored local Playwright configuration reuses the existing synthetic bridge on port 1431 and runs `npm run dev:test -- --port 1431`; it avoids a Rust bridge rebuild. See [Sales acceptance](SALES_UI_ACCEPTANCE.md) for its configuration shape. Original browser/native/financial transport boundaries are preserved.

Corrected attempts remain documented: an ambiguous Sales group label; unsupported test `exact` options; an incomplete App mock report exposed by the new embedded statement; the reproduced Modal focus defect; a Payment-In selector changed to its exact accessible combobox role; and scoped formatting. An initial synthetic bridge `ECONNRESET` before Sales UI load did not recur in the isolated viewport rerun; its cause was not established, and no application transport code/retry/timeout was changed. Failed traces/screenshots are retained in `artifacts/ui-final-review/attempts/`. Final affected reruns passed; no assertions were weakened.

## Windows review candidate

Built application source **`734a93113f18b01608262d98e537139dd7d788e5`**. [EXE](../../../artifacts/ui-final-review/candidate-734a931-20261019-152202-bf891482/xl-billing-ui-review.exe), 19,043,328 bytes; SHA-256 **`40c490dfb9846bea6217efef54d417f57e2a7a60c9bbca54d100669f5787c9c1`**. This is an unsigned debug synthetic test EXE (`desktop,test-support`, loopback debugging), not a production release or installer. [Build log](../../../artifacts/ui-final-review/candidate-734a931-20261019-152202-bf891482/build.log) and [source/asset identity](../../../artifacts/ui-final-review/candidate-734a931-20261019-152202-bf891482/identity.json) are retained. The prior New Sale candidate still hashes to `b1229263670d16628f794f9a3e1b28c481afae822cfa9a66513b6e5df1f3bb47`.

```powershell
. .\scripts\local-native-env.ps1
$env:CARGO_TARGET_DIR='C:\dev\xl-billing-desktop\.cache\rate-native-e07cc80'
$env:CARGO_NET_OFFLINE='true'
npm run tauri -- build --debug --features desktop,test-support --no-bundle --config src-tauri/tauri.acceptance.conf.json
```

Focused native acceptance used `scripts/run-local-windows-acceptance.ps1 -SyntheticOnly -WorkspaceToolsOnly` with this copied EXE, the existing bridge and Microsoft-signed EdgeDriver. [Native results](../../../artifacts/ui-final-review/native/results.json) and [identity](../../../artifacts/ui-final-review/native/local-run-identity.json) record the successful run at `artifacts/windows-local-20261019-152830-fc42914874d846df915c074daac20d40`. Actual GUI coverage includes native picker selection/cancellation, positive and zero Party openings, manual opening payment/reversal, remembered backup location, verification/corruption rejection, isolated restore, explicit in-app switch, restart and original backup preservation. Outstanding evidence: `123457 → 100000 → 123457` paise after a `23457` receipt and reversal. The first native attempt stopped at the stale `+ Add Party` register selector; only that test selector changed to `Add Party` in `1b1fea7`. New Sale's existing `+ Add Party` selector remains unchanged. The failed run and its images are preserved separately.

A fresh **synthetic review profile** was prepared through the existing Rust bridge, with no SQL mutation or real-data import: 8 invoices, 8 Parties, 8 Items, manual opening/receipt history, a 6-row draft and an actual verified backup. [Profile identity](../../../artifacts/ui-final-review/candidate-734a931-20261019-152202-bf891482/profile-identity.json) records integrity `ok`, zero foreign-key violations and schema 6. Preparation's final health query initially used the wrong test-command name; it was corrected without reseeding or overwriting records. Native launch verified the exact database path, resumed six rows, recorded a genuine automatic startup backup and closed normally while keeping the draft. [Ready-profile native check](../../../artifacts/ui-final-review/candidate-734a931-20261019-152202-bf891482/ready-profile-native-check.json), [actual native screenshot](../../../artifacts/ui-final-review/candidate-734a931-20261019-152202-bf891482/ready-profile-new-sale-native.png).

For owner review, run this exact command; choose **Resume draft**, then review the screens:

```powershell
& 'C:\dev\xl-billing-desktop\artifacts\ui-final-review\candidate-734a931-20261019-152202-bf891482\xl-billing-ui-review.exe' --synthetic-profile 'C:\dev\xl-billing-desktop\artifacts\ui-final-review\candidate-734a931-20261019-152202-bf891482\synthetic-review-profile'
```

**DPI scope:** the owned native window API returned 96 DPI, while WebView2 reported DPR approximately 1.29 and a 1060×596 viewport, with no CDP viewport/DPR emulation applied in that smoke check. These observations are retained separately; they do not establish the configured Windows display percentage or certify a 100%/125% layout matrix. No Windows display setting was changed. Actual OS-scaling matrix, physical A4/A5 printing, installed shortcuts/upgrade/uninstall and customer pilot remain owner gates.

## Boundaries and next action

See [UI deviations](../../UI_DEVIATIONS.md) for honest differences from the mockups: existing extra navigation destinations, invoice-only summary scope, manual allocations/openings/Other mode, no unsupported Party New Sale preselection/year totals, real Reports/ledger capabilities, no fake backup scheduling/history/retention, and contained scrolling at reduced sizes.

**One owner action:** review all screens together and approve or request bounded visual corrections. Do not begin new features, installer installation or customer pilot automatically. No push, merge, PR, Actions, deployment, signing, updater activation, real customer data or owner-installation changes occurred.
