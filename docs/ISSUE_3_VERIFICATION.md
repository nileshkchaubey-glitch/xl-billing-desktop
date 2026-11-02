# Issue #3 — invoice quick creation verification

Draft PR: [#10](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/10), from `feature/invoice-quick-create-prefill` to `feature/rapid-mvp-beta`. Approved scope is the [owner's synthetic-beta instruction](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/3#issuecomment-6229210325). Starting source was `e0d21503affa1aba931f3f3f74ee891fd2908267`. Application source is `5ed2d7d2b681e312a5ab8897af166842d8833ad3`; the final native acceptance-test/build source is `f3d6714f3ddfcd02adda2bc9c04499a0e23d81f6`, with identical production application trees.

## Resulting behavior

Party/Item creation captures the trimmed current invoice search name before blur. The popup Add action and Alt+N open a prefilled dialog; unmatched Enter also creates, while matching Enter retains selection. The separate header Add Party action opens blank. Alt+N is exposed in keyboard help, the Add action and the input's accessible shortcut/hint.

Each dialog initializes once per open. User edits survive rerenders and master refresh, while reopening clears stale fields, errors and busy state. Responses from a previously closed dialog cannot update a later session. Duplicates and existing validation remain enforced.

Cancellation restores the originating search/focus. Item creation updates only its source row and focuses Packs, preserving the other rows' manual values. Party creation advances to the first Item. No contracts, Rust services, migrations, financial calculations, payment allocations, invoice numbering, audit or draft persistence semantics changed. City lookup and authoritative outstanding remain covered.

## Local automated verification

All commands below passed. [Application-level results at `5ed2d7d`](evidence/invoice-quick-create/5ed2d7d/local-verification.json) and [the complete browser rerun at `f3d6714`](evidence/invoice-quick-create/f3d6714/browser-results.json) identify the environment and scope. Application trees are identical between these sources; TypeScript and strict ESLint also passed after the test-only correction.

| Check                                                                                | Result                                      |
| ------------------------------------------------------------------------------------ | ------------------------------------------- |
| TypeScript, ESLint with zero warnings, Prettier, whitespace                          | PASS                                        |
| Architecture guard self-tests and source boundaries                                  | PASS: 2 tests                               |
| Frontend unit/interaction suite                                                      | PASS: 62 tests, 16 files                    |
| Rust automated suite, including migrations and schema-2 backup/restore compatibility | PASS: 59 tests                              |
| Rustfmt and strict Clippy with desktop/custom-protocol/test-support features         | PASS                                        |
| Complete Rust/SQLite-backed Chromium E2E suite, scale enabled                        | PASS: 33, FAIL: 0, skipped: 0               |
| Production frontend and embedded Linux debug desktop builds                          | PASS                                        |
| Linux Tauri GUI/IPC synthetic first-run smoke, integrity and single audit record     | PASS                                        |
| Independent inspection of existing browser PDF bytes using Poppler                   | PASS: 7 PDFs                                |
| Dedicated release Rust scale/lock-recovery drill                                     | PASS: 1 test, 10,000 Items / 5,000 invoices |
| Independent read-only final code review and focused frontend rerun                   | PASS: no actionable findings; 12 tests      |

The default Rust suite's opt-in scale test was run separately with `--release -- --ignored --nocapture`; it was not waived. [Measured release timings](evidence/invoice-quick-create/5ed2d7d/backend-scale.json) and browser timings are observations on this runner, not Windows or owner-device performance certification.

The new Rust-backed scenarios exercise Unicode, pointer and keyboard creation, existing-match selection, blank forms, cancel/reopen, duplicates, failure/retry, same-key draft restart, historical invoice/history preservation and exact stored money: total `75099`, received `1000`, balance `74099` paise. The three-row quantities remain `50`, `7`, `33`; manual rates in other rows remain `999` and `601` paise. Additional 3/7/41-row cases verify visible popup actions above fixed controls and return focus to the originating Packs cell. All existing scrolling, payments, revisions, backup and City cases remain enabled.

## Windows verification

The first [Windows attempt](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/39001144681) at `5ed2d7d` completed **20 PASS, 1 FAIL, 0 BLOCKED**. The added scenario's direct WebDriver click scrolled Item 2 underneath a sticky table header, causing a click-intercept error. All retained native checks passed; installer stages were skipped. [The failure and correction](evidence/invoice-quick-create/5ed2d7d/historical-windows-attempt.json) remain recorded.

The test-only correction adds asserted normal F2/Tab/Rate-Enter navigation to the existing Item 2 before retaining the actual pointer click. It adds a matching Rust-backed browser regression, uses no DOM focus or forced scrolling, and preserves every data/recovery/PDF assertion. Independent follow-up review passed. The second [Windows attempt](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/39002588448) at `5f6433d` also recorded **20 PASS, 1 FAIL, 0 BLOCKED**: parallel old-invoice snapshot reads overlapped commands on the shared WebDriver session and one request failed before the new flow began. [Its diagnostic record](evidence/invoice-quick-create/5f6433d/historical-windows-attempt.json) is retained. `2f228a7` serializes those reads while retaining every invoice comparison; independent review passed again. No production or browser-test changes were needed.

The third [Windows attempt](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/39003173953) at `2f228a7` recorded **20 PASS, 1 FAIL, 0 BLOCKED**. Quick creation, cancellation, validation/retry, originating row, manual values, normal native close/restart and an exact recovered full-draft comparison passed; the subsequent focused Party display-name assertion failed. The existing combobox opens a fresh query on focus. `f3d6714` uses normal Escape/Tab to close that search before checking the selected name, retains the exact name assertion and adds another full-draft comparison. The matching browser regression and independent review pass. [The diagnostic record](evidence/invoice-quick-create/2f228a7/historical-windows-attempt.json) is retained.

The complete [final Windows run](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/39003820885) at `f3d6714` finished successfully, including both native acceptance and independent artifact inspection. The [hosted quality run](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/39003824033) also passed on source-matched application/test trees.

| Windows check                                                                                                  | Verified result                                          |
| -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Native-feature Rust support suite, including migration and backup/restore                                      | PASS: 59 tests                                           |
| Actual embedded Tauri/WebView2 GUI and IPC                                                                     | **21 PASS, 0 FAIL, 0 BLOCKED**                           |
| Retained 3/7/41-row STANDARD/DETAILS keyboard and popup checks                                                 | PASS                                                     |
| Quick-create Party/Item, duplicate and invalid-rate rejection, cancel/reopen, source-row selection/Packs focus | PASS                                                     |
| Exact draft recovery, manual values, old invoices and final invoice `75099` / `1000` / `74099` paise           | PASS                                                     |
| Four keep-draft native closes, observed before session cleanup                                                 | PASS: every exit code 0, no termination signal           |
| Native receivables CSV export and reconciliation                                                               | PASS                                                     |
| NSIS install, restored-profile GUI launch/restart twice, normal close, uninstall preserving database bytes     | PASS                                                     |
| Independent inspection of original Windows A4/A5 PDFs                                                          | PASS: 10 PDFs (6 standard, 2 historical, 2 quick-create) |
| Independent owner artifact source/hash checks and excluded acceptance/debug endpoints                          | PASS: both executables                                   |

See [native results](evidence/invoice-quick-create/f3d6714/windows-native-verification.json), [standard PDF summary](evidence/invoice-quick-create/f3d6714/windows-standard-pdf-summary.json), [installer results](evidence/invoice-quick-create/f3d6714/windows-installer-results.json), [owner byte verification](evidence/invoice-quick-create/f3d6714/windows-owner-verification.json), [workflow steps](evidence/invoice-quick-create/f3d6714/windows-workflow-summary.json) and [artifact metadata](evidence/invoice-quick-create/f3d6714/windows-artifacts.json). The separate Ubuntu job inspected existing Windows bytes with Poppler; no replacement PDFs were generated. Full standard-PDF hashes/geometry remain in the independent-inspection artifact, and its exact six PASS lines are preserved in the summary.

## Windows owner test build

Download [the source-identified owner build](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/39003820885/artifacts/12090647018). It contains the unsigned x64 release installer and standalone executable, embedded frontend, `desktop` feature only. The offline installer requires preinstalled Microsoft WebView2. `BUILD.txt` identifies source `f3d6714f3ddfcd02adda2bc9c04499a0e23d81f6`; checksums were independently recomputed from the uploaded bytes.

| File                                     | Bytes      | SHA256                                                             |
| ---------------------------------------- | ---------- | ------------------------------------------------------------------ |
| `XL Billing Preview_0.1.0_x64-setup.exe` | 3,141,861  | `d02ee70781641e57bdf73f8bfbb338a048a680ae2194c8aac2bf0577e2f3ded0` |
| `XL-Billing-MVP-Beta.exe`                | 12,574,720 | `23a6a2bf7899f22985bb477db54ce1e68c3556810289656e79b87164924212e7` |

[Actual Windows screenshots and native PDF evidence](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/39003820885/artifacts/12090497495) and [independent inspection output](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/39003820885/artifacts/12089479847) remain source-identified artifacts.

The acceptance extension preserves all old checks and adds Party/Item query prefill, cancellation, duplicate and invalid-rate rejection, row-two selection, native close/restart, identical draft recovery, exact invoice totals and additional native A4/A5 PDFs.

## Screenshots and remaining owner checks

- [Party search name prefilled in the dialog](evidence/invoice-quick-create/f3d6714/party-query-prefill.png).
- [Row-two Item prefill and retained name after a rejected negative rate](evidence/invoice-quick-create/f3d6714/row-two-item-prefill.png). The displayed validation message is expected; retry with the corrected rate passes.

Synthetic data only. Physical A4/A5 printers, Windows system print dialog/Microsoft Print to PDF selection and cancellation, true OS DPI scaling, printer/font Unicode glyph output, unsigned executable/security prompts and the actual owner's account/device remain owner gates. Hosted native PDF automation does not certify these. Windows native event-loop responsiveness during an external database lock remains unverified by this harness; the separate core/release lock-timeout and recovery drills passed. No merge, deployment, production release or live-data use is authorized or performed.
