# Offline Smart Item Search — Local Acceptance

**Status:** VERIFIED for the bounded offline New Sale Item-search milestone on the owner's Dell Windows 11 PC, 21 October 2026. **Not a production release, installed-app update or native Windows UI acceptance.**

- Repo: `C:\dev\xl-billing-desktop`; branch: `feature/ui-redesign`.
- Source/base before search: `84ae7929a70c09f245f86855cc659fc834772cac` (owner future roadmap documents); verified source implementation commit: **`691ac58ef18b443c35939579479444d4a98a6ba8`**.
- History: ChatGPT launched the Codex CLI task at approximately 12:13 IST using Remote Desktop Commander. Codex authored the initial implementation/tests but its approval/usage limit interrupted verification. ChatGPT independently inspected current source, corrected one test assumption, formatted one E2E test, ran local checks, reviewed the relevant diff and made the local implementation commit. There was no competing implementation.
- Owner-authorized scope: local-only code/tests and synthetic QA. No push, merge, installer execution, cloud connection, paid service, actual customer data, or OS/account settings changed. Protected untracked `XL_Billing_Legacy_JSON_Codex_Reference/` and `xl-billing-ui-reference/` remain untouched.

## Resulting behavior

- The New Sale **Item** autocomplete uses a small typed `ItemSearch` port and synchronous `createLocalItemSearch` adapter over the current catalog. Its suggested IDs refer only to existing Items.
- Deterministic ranking: exact full name, leading name prefix, complete query tokens in any order, token-prefix matching, then one bounded spelling edit. Matches are capped at **30**, with stable normalized-name/ID tie order.
- Numeric amounts/sizes and recognized units require exact tokens: `250ml`, `500ml`, `250g`, `2500ml` are not silently equated. Unicode/NFC names are preserved; no phonetic/transliteration guess, alias invention or implicit catalog merge.
- Actual Party search keeps its prior substring behavior; search suggestions do not auto-select Items or touch rates, drafts, invoices, payments or financial rules.
- Explicit Item selection continues through existing editor handlers and last Party rate/history. Enter, Tab, Shift+Tab, Arrow, Escape, Alt+N, mouse choice and quick-create flow are preserved. Existing delayed rate responses cannot overwrite manual rates.
- No new service/model, SDK, network dependency, schema change, Rust business rule, transport/contract change or permission.

## Independent verification — current implementation commit source

| Check                                                        | Outcome                                                                 | Evidence                                                                                      |
| ------------------------------------------------------------ | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Focused React lookup/editor/history/quick-create             | **52 PASS / 5 files**                                                   | `artifacts/smart-item-search/independent-qa-20261021/react-focused.log`                       |
| **Entire** frontend React/Vitest suite                       | **217 PASS / 37 files**, 0 known fail                                   | `artifacts/smart-item-search/independent-qa-20261021/react-full.log` (`FRONTEND_FULL_EXIT=0`) |
| Real Chromium browser against synthetic Rust/SQLite bridge   | **1 PASS / 0 FAIL**, Chrome installed on this Windows PC                | `artifacts/smart-item-search/independent-qa-20261021/browser-chrome.log` (`BROWSER_EXIT=0`)   |
| Keyboard/Party/manual rate/draft-restart/explicit ID         | PASS in focused React and Chrome scenario                               | Same logs and `tests/e2e/smart-item-search.spec.ts`                                           |
| Popup visibility at 1024x768 / 1366x768 / 1920x1080          | PASS in Chrome viewport checks (browser simulation, not native scaling) | `artifacts/smart-item-search/search-{1024,1366,1920}.png`                                     |
| `npm run typecheck`                                          | PASS, exit 0                                                            | `independent-qa-20261021/typecheck.log`                                                       |
| `npm run lint`                                               | PASS, exit 0                                                            | `independent-qa-20261021/lint.log`                                                            |
| `npm run test:architecture`                                  | 8 PASS, exit 0                                                          | `independent-qa-20261021/architecture.log`                                                    |
| `npm run build`                                              | PASS, exit 0                                                            | `independent-qa-20261021/build.log`                                                           |
| Scoped `npx prettier --check` for all eight changed files    | PASS following one test-only formatting fix                             | Console output at verification; initial style warning is retained in `quality-results.txt`    |
| `git diff --check`, staged source-file diff check            | PASS                                                                    | Pre-commit validation                                                                         |
| Deterministic synthetic 300/3000/10000 Item lookup benchmark | PASS measurement (not native/UI performance certification)              | `independent-qa-20261021/benchmark.log`                                                       |

The standalone **Node 24.22.0 Windows** pure-search benchmark measured 160 samples each, after warmup. P95 times: 300 Items **0.95 ms**, 3000 Items **5.51 ms**, 10000 Items **16.40 ms**. These are workload-specific local observations, not latency guarantees.

### Earlier failures and their resolution

1. An initial Vitest launch reported `spawn EPERM` under restricted tooling; a subsequent Windows execution actually ran the tests.
2. Two initial new UI tests counted unrelated payment-select `option` elements. Scoping assertions to the Item `listbox` resolved them.
3. A subsequent full React run had one false-negative assertion: normal autosaving of the already-dirty, unchanged invoice draft was mistaken for search-induced mutation. The **test only** now asserts any background save preserves unchanged Item ID, manual rate and idempotency key. The existing 550-ms draft autosave and financial code were not altered. Final **217/217 PASS**.
4. Initial Playwright invocation failed because its default headless Chromium executable was absent. The independent run set `PLAYWRIGHT_CHROMIUM_PATH` to the already-installed Chrome executable; **1/1 PASS**. No browser installation was performed.
5. One Playwright test file failed Prettier due to formatting; the file was formatted, all eight scoped files then passed Prettier. Earlier failure remains recorded.
6. The frontend build produced nonfatal Zod annotation and >500kB chunk warnings; compilation succeeded. Neither warning establishes a search defect.

### Platform limits and unresolved release gates

- No Rust code, financial transaction code, SQLite migration, IPC/contract or production packaging code changed. The prior Rust/Windows financial acceptance remains historical evidence and was **not rerun** for this frontend-only slice.
- Only the new targeted browser E2E scenario was executed in this milestone, not the entire 115-scenario browser matrix.
- **Actual native Tauri/WebView2 keyboard focus and Windows OS125 scaling were not freshly tested against a new native EXE.** The browser/React results are not re-labelled as native acceptance.
- The existing installed 0.1.1 Windows application is an older frozen candidate; it does **not** include the newly committed Dashboard and Smart Item Search. No new installer was produced or installed.
- Owner has accepted A5 page sizing, while physical HP LaserJet 1020 Plus paper/headers-and-footers settings remain deferred/unverified. Fresh clean-Windows prerequisites, unsigned installer/SmartScreen behavior, live customer data migration/reconciliation, owner visual final review and explicit pilot approval remain pending.
- Owner-requested future Google Drive backup, Google Sheets/Apps Script and app password features are in `docs/FUTURE_UPDATE_BACKLOG.md` only. None was activated.

**Recommended ONE next action:** Scope and build the next **versioned Windows release candidate from a clean committed source**, then run targeted actual native focus/printing and clean-Windows install/security/data-preservation acceptance on a disposable environment before any customer pilot. Preserve the current installed app and original business data. No GitHub push/merge/deploy/customer installation until owner authorization.
