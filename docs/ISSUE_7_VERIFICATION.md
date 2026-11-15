# Issue #7 verification

Implementation for [Issue #7](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/7) is delivered in [Draft PR #9](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/9), targeting `feature/rapid-mvp-beta`. The existing `feature/party-city-current-balance` branch was fetched and checked out cleanly at the requested starting commit `db66933f39581f63ec5bcc620011223e34035c4c` before implementation. No existing modifications were discarded. All fixtures and profiles are synthetic. No merge, deployment or production import occurred.

Implementation source: `00e1a29e9aa97e1d0fcbb1aeea26c7da135aa928`. Final test/build source: `9e001fc733680c4ac08f64de87a44b4d2f8ee857`; only two acceptance files changed, and production `apps`/`packages` Git tree hashes match the implementation source. Later evidence-only commits, if present, do not change that tested application or harness. Implementation JSON, browser screenshots and independent review are retained under [evidence/party-city/00e1a29](archive/EVIDENCE_INDEX.md#d001). Final hosted source, native Windows, installer and independent artifact results are under [evidence/party-city/9e001fc](archive/EVIDENCE_INDEX.md#d002).

## Resulting behavior and invariants

- Party creation accepts an optional City. Existing Parties have an Edit City action that preserves their ID, name, phone and address. Rust validates trimmed Unicode City at 160 characters and records the before/after update in the same SQLite transaction. Omitted City in older creation requests remains blank; existing duplicate validation behavior is preserved.
- Invoice lookup searches Name or City and shows Name first, then City or “City not provided,” exact Current outstanding, and explicitly labeled Address when supplied. Keyboard selection, active-descendant accessibility, focus return and the anchored popup remain intact. Payment/reversal refreshes use the existing Rust bootstrap reconciliation; there is no independent UI balance store.
- Migration `0003_party_city.sql` adds `city TEXT NOT NULL DEFAULT ''` with a 160-character database limit. Applied migrations 0001/0002 and their checksums are unchanged. Existing-profile upgrades require a verified standalone pre-upgrade safety snapshot. Invalid ledger prefixes and failed snapshots refuse upgrade; a failed migration rolls back both DDL and ledger writes.
- Backup verification recognizes only reviewed schema-1/2/3 migration histories and retains checksum, size, timestamp, integrity, foreign-key and sidecar guards. Older sources stay read-only. Isolated restore verifies the copied original bytes, upgrades only that new copy, verifies schema 3, and records its new checksum separately from `sourceManifest` and `source-manifest.json`. Failed restore removes only newly created destination files. Existing profiles and original backups remain unchanged.
- Financial domain calculations, payment/allocation services, issued invoice rendering and draft persistence implementations are unchanged. Tests compare historical invoices, revisions, allocations, audit, numbering, preferences and raw draft values across upgrade, City edit, restore and restart.

## Automated results

| Check                                                                                    | Result                                                       |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Locked frontend dependencies, typecheck, lint, formatting                                | PASS                                                         |
| Architecture guard regressions and 34 production-module boundaries                       | PASS                                                         |
| Frontend tests                                                                           | 55 PASS, 0 FAIL, 15 files                                    |
| Linux Rust regressions                                                                   | 59 PASS, 0 FAIL; separate opt-in scale test below            |
| Windows Rust regressions in quality job                                                  | 58 PASS, 0 FAIL; Unix-only symlink test is platform-specific |
| Full browser suite with `XL_SCALE_ACCEPTANCE=1`                                          | 29 PASS, 0 FAIL, 0 SKIP                                      |
| Rust formatting and strict Clippy with desktop/custom-protocol/test-support, all targets | PASS                                                         |
| Frontend and embedded Linux debug builds                                                 | PASS                                                         |
| Real Linux Tauri GUI/native IPC smoke, sandbox retained                                  | PASS; schema 3, integrity OK, exactly one Business audit     |
| Release 10,000 Item / 5,000 invoice drill including lock failure and retry               | PASS locally and hosted                                      |
| Independent browser A4/A5 PDF inspections                                                | 7 PASS                                                       |
| Independent specialist source review and focused regressions                             | PASS; 20 PASS, 0 FAIL, 0 ignored                             |

Initial implementation verification: [Quality run 38971877112](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/38971877112), both jobs successful. Final test/build source verification: [Quality run 38975460565](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/38975460565), both jobs successful, including all 29 E2E tests with scale enabled and the strengthened resumed-City keyboard case. Push-triggered duplicates were cancelled by the existing concurrency policy after PR-triggered runs started.

The first local full browser attempt had 28 PASS and 1 FAIL: the five-line keyboard entry page unexpectedly navigated during concurrent integration. The final run used stable source and passed all 29 tests without changing that test or weakening its criteria. A first integration Rust run encountered in-progress fixture compilation errors and future-schema diagnostic ordering; these were corrected while preserving the existing rejection assertion. All final test results above are from successful completed runs.

The independent reviewer found two coverage/recovery gaps during implementation: an explicit genuine schema-2 upgrade → same-ID City edit → restart test, and recovery of generated schema-1 safety snapshots. Both were implemented, tested and rereviewed. No actionable defects remained in the final source review.

[Synthetic Name/City keyboard lookup with exact Rust outstanding (historical image unavailable)](archive/EVIDENCE_INDEX.md#h014)

## Windows native acceptance and test build

The initial Windows run at implementation source `00e1a29` completed **19 PASS, 1 FAIL, 0 BLOCKED**: the new helper appended its City query to an already-focused restored Party name. F2 focuses the existing input; the helper now sends Ctrl+A before typing and asserts the exact query and persisted City after restart. The matching browser regression passes with actual keyboard typing. Application code and all original acceptance criteria are unchanged. The owner build and installer were not produced by that failed attempt.

Final [Windows run 38975456888](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/38975456888) completed successfully at test/build source `9e001fc733680c4ac08f64de87a44b4d2f8ee857`. Both the native/installer job and separate independent inspection job succeeded.

| Windows check                                                                       | Exact result                                                                                                            |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Full actual Tauri/WebView2 GUI and native IPC suite                                 | **20 PASS, 0 FAIL, 0 BLOCKED**                                                                                          |
| City creation/edit, Name/City keyboard search, active descendant and visible option | PASS; Unicode City persisted and old omitted-City requests stayed blank                                                 |
| Current outstanding after receipt/reversal                                          | PASS; ₹80.00 → ₹50.00 → ₹80.00, reconciled by Rust                                                                      |
| City edit with working draft, clean close/restart and save                          | PASS; same Party ID, Qty 50, received ₹10.00; saved total ₹210.00 / balance ₹200.00; original invoice/history unchanged |
| Original 1/5/40-row and full 3/7/41-row layout matrix                               | PASS; STANDARD/DETAILS at both target window sizes, all 12 configurations                                               |
| Native CSV download                                                                 | PASS                                                                                                                    |
| Independent inspection of existing native PDF bytes                                 | 8 PASS: six standard A4/A5 PDFs plus original revision and cancelled Original balance PDFs                              |
| Per-user offline NSIS install; restored-profile launch and restart twice            | PASS; both normal closes exit 0                                                                                         |
| Uninstall and restored synthetic database preservation                              | PASS; database SHA-256 unchanged                                                                                        |
| Installed executable vs exact NSIS payload                                          | PASS; hashes match                                                                                                      |
| Independent owner EXE source, MZ headers, sizes and hashes                          | PASS for installer and standalone executable                                                                            |

Environment: Windows NT `10.0.26100` x64, Node `v24.21.0`, Rust `1.96.0`, actual WebView2 and EdgeDriver `154.0.4258.62`, `headless: false`, native origin `http://tauri.localhost/`, schema 3. No Vite/browser test transport was used for these Windows GUI checks. The separate Ubuntu inspection job downloaded the original Windows artifacts and checked existing PDF/executable bytes without regenerating replacements; its printed JSON is retained in the evidence directory.

**Windows test build:** [download the owner ZIP](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/38975456888/artifacts/12080010460). Unsigned x64 release `0.1.0`, embedded frontend, `desktop` feature only, no acceptance PDF command/debug endpoint. The offline installer requires preinstalled Microsoft WebView2. Artifact expiry: 14 January 2027.

| File                                     | Bytes      | SHA-256                                                            |
| ---------------------------------------- | ---------- | ------------------------------------------------------------------ |
| `XL Billing Preview_0.1.0_x64-setup.exe` | 3,142,566  | `f91ff5cd9a9ccbf81dc161ef4573803f2c27068790a7c991d9519176ba7665c2` |
| `XL-Billing-MVP-Beta.exe`                | 12,574,208 | `ce029939091f8078957cd932db825ec1c8b70edca60a3924f5a79f0596361def` |

[Native screenshots/PDF evidence](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/38975456888/artifacts/12080040372) · [Independent inspection results](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/38975456888/artifacts/12079118375). The hosted results establish automated synthetic acceptance, with the owner-device gates below still separate.

## Remaining risks

The unsigned synthetic-only preview still requires owner-device security approval, actual Windows display scaling, system print/Microsoft Print to PDF dialogs, and physical A4/A5 printer checks. Automated native WebView2 PDF export cannot establish those outcomes. Unicode input is preserved; target fonts and physical glyph output need owner verification. Automatic safety/startup snapshots share the profile disk and are not pruned; monitor disk space and keep separately protected copies. Windows directory-entry power-loss durability remains an existing platform limitation. Schema 3 is not intended to be reopened by an older application; retain the verified pre-upgrade source snapshot for isolated recovery. Real business-data migration and live billing remain outside this task.
