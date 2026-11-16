# Dashboard periods, comparison and Windows acceptance

Verified locally on 21 October 2026 in `C:\dev\xl-billing-desktop`, branch `feature/ui-redesign`.

Application/test commit: **`b6e9f23a1b63f480901281003c578ca984f8e173`**, based on `c1df3534ca6e3509b2fb4489805e0e4d1963ae5a`. The later documentation commit is recorded in `artifacts/dashboard/delivery-identity.json`. This is a development milestone, not customer-release or installer acceptance.

## Resulting behavior

- Dashboard opens with **This week**, Monday through India-local today, and **Previous period** comparison against the **complete previous Monday–Sunday**. New Sale remains the application's existing startup workflow.
- Periods: Today, Yesterday, This week, This month, Previous month, This year, Previous year, Financial year and Custom range. Comparison: Off, Previous period, Same period last year and Custom range. Current month/year/FY compare against their complete preceding period. Last-year dates clamp leap days. Custom ranges validate real, ordered dates and a maximum 366-day scope.
- One chart shows both exact scopes and durations. Current unelapsed days are unplotted; the previous week's seven days remain visible. Long ranges use calendar-month buckets. Exact chart values and current/baseline invoice report links are available.
- The sales benchmark shows achieved percentage, remaining percentage and remaining money. The synthetic example is **₹240 / ₹1,000 = 24% achieved, 76% / ₹760 remaining**. Matched, exceeded and nonpositive baseline states avoid misleading growth or fabricated percentages.
- Sales and net cash receipts describe the selected period. Total due includes all historical unpaid invoices and independent opening balances as of **each scope's own end**. Non-cash discounts are distinct from cash.
- The compact dashboard includes recent saved invoices, Receive Payment, F2 New Sale and local business explanations. It explicitly says AI is not connected. No conversational assistant, reminder sending, rate anomaly engine or ranked Item search is claimed.

## Authority and source identity

React calls the typed `BillingApi.dashboard` adapter. A dedicated Rust application projection reuses the existing report dataset in **one SQLite read transaction** for both scopes. Full datasets are aggregated before UI pagination. Checked integer paise and widened integer percentage arithmetic remain authoritative. The report service extraction preserves existing financial report behavior.

No domain billing calculation, numbering/save transaction, schema, migration, dependency lock, provider SDK or customer data changed. Additional maintenance is bounded to dated test assertions, current UI test selectors, an unchanged test-module relocation for strict Clippy and formatter exclusions for owner-supplied read-only reference folders.

The [reconciled verification summary](../../../artifacts/dashboard/verification-summary.json) independently checks the committed source against browser and native manifests, test counts, native EXE, source images and frozen binaries.

| Identity                             | Value                                                                                                           |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| Complete application source manifest | 132 files, including newly added feature files                                                                  |
| Application source SHA-256           | `4fb6764fd353af2effa63539839ba727e0edd13549b904632c866f74a1032f47`                                              |
| Test EXE SHA-256                     | `3ae8aeb7bb132b93d11784a9a27d900d106ce11aad6a7b46fae69192bec21604`                                              |
| Platform                             | Actual Windows build 26100, Node 24.22.0, Rust 1.96.0                                                           |
| Capture provenance                   | Captures record parent HEAD plus the complete working-source digest; post-commit audit confirms the same digest |

## Checks and exact commands

Run from the repository root after `. ./scripts/local-native-env.ps1`. Browser commands use `PLAYWRIGHT_CHROMIUM_PATH=C:\Program Files\Google\Chrome\Application\chrome.exe`.

| Command                                                                                                                                                                | Verified result and evidence                                                                                                                      |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`                                                                                                                                                    | PASS; `artifacts/dashboard/recheck-typecheck.log`                                                                                                 |
| `npm run lint`                                                                                                                                                         | PASS; `recheck-lint.log`; final native-runner edit also passes scoped ESLint                                                                      |
| `npm run test:architecture`                                                                                                                                            | 8 guard self-tests and source boundaries PASS; `completion-architecture.log`                                                                      |
| `npm test -- --maxWorkers=1 --no-file-parallelism`                                                                                                                     | **193 / 35 files PASS**; `final-frontend.log`                                                                                                     |
| `cargo test --locked --manifest-path apps/desktop/src-tauri/Cargo.toml -- --test-threads=1`                                                                            | **141 PASS, 0 FAIL, 1 intentionally ignored performance case**; `recheck-rust-full.log`                                                           |
| `npm run test:e2e`                                                                                                                                                     | Initial **112 PASS / 3 FAIL / 1 opt-in performance SKIP**; original log and failure artifacts retained                                            |
| `npx playwright test tests/e2e/compatibility/party-city.spec.ts tests/e2e/entry-history.spec.ts tests/e2e/new-sale-ui.spec.ts tests/e2e/dashboard.spec.ts --workers=1` | **7 PASS**, including all 3 previously failed scenarios. Combined coverage is **115 distinct PASS / 1 SKIP**, not a claim of one clean full rerun |
| `npm run build`                                                                                                                                                        | PASS; `final-build.log`. Existing Vite annotation/chunk-size warnings remain                                                                      |
| `npm run format:check`                                                                                                                                                 | PASS after excluding the two preserved reference folders; `completion-format.log`                                                                 |
| `cargo fmt --manifest-path apps/desktop/src-tauri/Cargo.toml --check`                                                                                                  | PASS; `completion-rustfmt.log`                                                                                                                    |
| `cargo clippy --locked --manifest-path apps/desktop/src-tauri/Cargo.toml --features desktop,custom-protocol,test-support --all-targets -- -D warnings`                 | PASS; `completion-clippy.log`                                                                                                                     |
| `npm run tauri -- build --debug --features desktop,test-support --config src-tauri/tauri.acceptance.conf.json --no-bundle`                                             | Fresh test-only Windows build PASS; `final-native-build.log`                                                                                      |
| `node tests/windows/dashboard-acceptance.mjs`                                                                                                                          | **8 native cases PASS** in the original matrix; see native reconciliation below                                                                   |
| `node tests/windows/dashboard-acceptance.mjs --restart-only`                                                                                                           | Repaired final workflow **1 PASS / 0 FAIL / 8 unrelated SKIP**, normal close exit 0; `native-restart-verified.log`                                |
| `node artifacts/dashboard/verify-completion.mjs`                                                                                                                       | Post-commit provenance/reconciliation audit PASS; `verification-audit.log`                                                                        |

Native commands require `XL_WINDOWS_ACCEPTANCE_SYNTHETIC=1` and `XL_DASHBOARD_APPLICATION=C:\dev\xl-billing-desktop\apps\desktop\src-tauri\target\debug\xl-billing-desktop.exe`. Every run creates a new marked synthetic profile; no existing profile is reset.

Completed machine-readable command results are [rechecks](../../../artifacts/dashboard/recheck-completed.json), [strict/native rerun results](../../../artifacts/dashboard/completion-checks.json) and [final restart status](../../../artifacts/dashboard/native-restart-verified.json). The initial rolling `final-checks.json` stopped updating after a file lock; it is **not** the final status. Actual child exit codes are retained in `initial-driver-output.log`.

## Native and visual evidence

- [Browser evidence](../../../artifacts/dashboard/benchmark-browser-1792559228285/identity.json): Chrome plus real Rust/SQLite bridge, exact 1366×768 and 1024×768, DPR 1. Full Dashboard, chart and toolbar crops, invalid custom range, exceeded/Off and empty captures. Renderer/console errors: **0**.
- [Original actual Tauri/WebView2 matrix](../../../artifacts/dashboard/native-1792559126875/results.json): **8 PASS / 2 original FAIL**. Successful cases cover both native widths, custom validation/cancel, both historical report scopes, 24%/100%/160%/zero-baseline/Off, exact values, invoice open, empty state and local explanation. OS **100% / 96 DPI**, accessibility text **129%**, DPR approximately **1.29**. Requested 1366×768 measures **1367×768 CSS** (1763×991 image pixels); 1024×768 measures exactly (1321×991 image pixels). No viewport or DPI emulation.
- [Final focused restart](../../../artifacts/dashboard/native-1792559894270/results.json): **1 PASS / 0 FAIL / 8 SKIP**, same application digest and exact EXE. Verifies F2, dirty-navigation guard, stored Party ID, keep-draft close, restart, resume, Escape restoring the selected Party name from focused search, explicit discard and normal close. Renderer/console errors: **0**.
- A later full matrix attempt is retained at `native-1792559522817`: the observed monitor had changed from 1920×1080 to **1024×768 physical**, so the required native client could not fit. No display setting was changed by this work. The final restart-only run measures **798×581 CSS**, and makes **no layout acceptance claim**. The same-source earlier matrix remains the layout evidence.
- The source and implementation were opened together for full-view and focused comparisons. [Project-root design QA](../../../design-qa.md) records the two repaired P2 layout/typography findings and final evidence. Source images are retained byte-for-byte with SHA-256 in `artifacts/dashboard/design-references-20261021/`.

## Resolved failures

1. Two Rust post-mutation assertions used 20 October as-of dates while reversals/cancellations occurred on 21 October. Only current-state assertions now use the current India-local cutoff; historical-cutoff coverage remains. Focused 9-case and full 141-case suites pass.
2. Party register tests used old Add/cell selectors. They now select the actual Party button and retain Unicode City, snapshot and balance assertions. The empty Item-history test now checks the real empty backend response and continued Rate focus. Entry-history tests explicitly wait for popup/Use focus before keyboard selection; all three desktop widths pass. No production entry/rate behavior changed.
3. Strict all-target Clippy found an existing test module before later functions. The unchanged test was moved to the end. Formatter initially included read-only supplied references; only their paths were excluded, leaving their bytes untouched.
4. The original native restart expected the selected name while the existing focused Party control intentionally entered blank search mode. Stored Party ID and history were retained. The runner now verifies persisted identity, then Escape restores the selected name. Its first focused retry also exposed a test connection-readiness race; the runner now waits for Tauri IPC injection. The final focused workflow passes. The original failed report and subsequent environment/readiness failure reports remain available.
5. Initial visual review found insufficient above-fold room for the third recent row and shrunken SVG labels. Dashboard spacing was compacted and SVG geometry now follows measured width with stable label size. Post-fix browser/native screenshots and font-size assertions pass.

## Remaining limits and one next coding task

This dashboard is verified in the bounded development scope. Owner visual acceptance remains pending. No installer was created or installed, no installed app was updated, no push/merge/deploy occurred and no customer data was accessed. Frozen production EXE/NSIS hashes remain unchanged; see the summary's `frozen` records.

Physical HP A5 with headers/footers off, fresh-Windows/prerequisite/unsigned-warning acceptance and owner customer-pilot approval remain separate gates. Actual OS125 remains owner-deferred. This milestone does not repeat physical disk-loss/power-loss, printer or installer acceptance.

**ONE NEXT CODING TASK:** implement offline ranked Item search in New Sale under [AI_INTEGRATION.md](../../AI_INTEGRATION.md): exact/prefix/token matching before bounded typo tolerance, meaningful size/unit tokens, existing IDs and explicit user selection, preserving Party lookup, keyboard order, last-rate/history and drafts. Provider/model choice, credentials and outbound business data remain undecided and inactive.
