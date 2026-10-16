# Rapid MVP beta verification

Final application/test source: `d9bd00e0afc08100f589fea43656de0ad499506c`. Branch `feature/rapid-mvp-beta`; [Draft PR #6](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/6) targets `feature/repository-architecture-agents`. Initial clean source `d44cf366b44dc11754fb63ed882c65397cf5ab5e` was verified after fetching/checking out the requested branch, before any implementation.

All records, profiles, backups and screenshots are synthetic. No merge, deployment or live-use approval.

## Implemented beta flows

| Flow            | Resulting behavior                                                                                                                                    |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Payment-In      | Party/business-scoped partial and multi-invoice allocations; exact totals, list/detail, immutable audit and independent receipt reversal              |
| Invoice history | Unpaid amendments/cancellation with optimistic revisions, historical snapshot reprints, reserved numbers and searchable cancelled documents           |
| Reports         | Party statements, receivables, aging and sales; date/Party/as-of filters, pages, exact reconciled totals and consistent CSV                           |
| Recovery        | SQLite-consistent verified manual/startup snapshots; checksum/schema/integrity/FK validation; restore/reopen only into a new marked synthetic profile |
| Desktop UX      | Persisted density and entry/sales presets, keyboard workflows, paginated Item rendering and asynchronous native database workers                      |
| Windows beta    | Offline per-user NSIS installer with embedded frontend; acceptance-only/debug features excluded from owner executables                                |

## Local source verification

Host: Linux x86_64, Node 24.19.0, Rust 1.96.0; Chromium 154 for browser tests, WebKitGTK for native Linux smoke. Frontend/browser/build/native smoke were rerun at final source `d9bd00e`; Rust checks and measurements initially passed at `215746d`, with no subsequent Rust changes. Final hosted quality and Windows jobs rerun their Rust suites.

| Command                                                                                                                                | Observed result                                                                                        |
| -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `npm ci`                                                                                                                               | PASS, locked dependencies installed                                                                    |
| `npm run typecheck`                                                                                                                    | PASS                                                                                                   |
| `npm run lint`                                                                                                                         | PASS, no warnings                                                                                      |
| `npm run test:architecture`                                                                                                            | PASS, guard self-tests and 33 production modules                                                       |
| `npm test`                                                                                                                             | PASS, 46 tests across 12 files                                                                         |
| `cargo test --locked --manifest-path apps/desktop/src-tauri/Cargo.toml`                                                                | PASS, 46 tests; explicit scale benchmark ignored here and run separately                               |
| `cargo clippy --locked --manifest-path apps/desktop/src-tauri/Cargo.toml --all-targets --features desktop,test-support -- -D warnings` | PASS                                                                                                   |
| `XL_SCALE_ACCEPTANCE=1 npm run test:e2e`                                                                                               | PASS, all 14 browser-to-Rust/SQLite scenarios, including scale and four new workflow scenarios         |
| `python3 tests/e2e/verify_pdf_evidence.py`; separate Poppler reprint inspection                                                        | PASS, seven existing Chromium PDFs plus original/cancelled reprints independently inspected by Poppler |
| `npm run build`                                                                                                                        | PASS, production frontend; dependency annotation-removal notices only                                  |
| `npm run desktop:build:test`                                                                                                           | PASS, final embedded Linux executable                                                                  |
| `npm run test:native`                                                                                                                  | PASS, actual Linux Tauri GUI business creation through IPC, SQLite integrity and audit checked         |
| `npm run format:check`, `cargo fmt --manifest-path apps/desktop/src-tauri/Cargo.toml --check`, `git diff --check`                      | PASS                                                                                                   |
| `cargo test --locked --release --manifest-path apps/desktop/src-tauri/Cargo.toml --test performance -- --ignored --nocapture`          | PASS, 10k Items / 5k invoices with lock/retry reconciliation                                           |

The sandbox initially denied the Linux read-only WebKit namespace UID map; the reviewed namespace run passed without disabling WebKit sandboxing. Earlier browser failures during live edits/test-authoring are not counted as passing runs. The final 14-scenario run used frozen source and passed. Browser bridge evidence is not native Windows evidence.

## Financial and recovery evidence

Rust regressions cover genuine v1 upgrade/checksum/failed migration rollback, legacy initial receipts, multi-invoice and partial receipt matching, cross-Party/duplicate allocation rejection, same-key/two-connection races, late audit rollback/retry, reversal overflow, revision guards/history and non-reused numbering. Legacy original-history reconstruction excludes later independent receipts. Exact known legacy Windows CRLF v1 checksums upgrade without rewriting the ledger; all other checksum mismatches remain refused. Cancelled records stay searchable and reopen after restart, contribute zero current receivables, and retain original document figures labelled Original balance with no amount due. Reports dated before cancellation reconstruct the issued revision. Historical print selection uses the selected saved snapshot; the original ₹105 PDF remains unchanged after amendment to ₹126. Recorded India-local amendment/reversal dates constrain backdated replacements, including future-dated receipt reversal.

Reports cover future-date exclusion, cancelled invoices, historic revisions/reversal dates, statement opening balance, exact totals across pages and dataset-token drift detection. CSV escapes customer text/formulas and preserves exact decimal paise. UI tests cover failed-save retry identity, signed money, draft ordering, busy navigation and persisted entry presets/keyboard order.

Eight focused backup tests plus the finance-history restore regression verify live WAL snapshot fidelity, finance/history restore and whole-database byte fidelity into a fresh profile, restart, no overwrite, explicit confirmation, checksum/schema/migration/integrity/FK rejection, sidecar/link refusal, source failure cleanup and startup snapshot status/failure. Original migration v1 is unchanged and has a golden SHA assertion.

## Scale measurements

Measurement source `215746d` (before the final cancelled-document label correction): 100 Parties, 10,000 Items, 5,000 one-line invoices created through audited APIs. These are this runner's measurements, not owner hardware budgets.

- Release Rust: reopen median 22.24 ms; bootstrap median 19.89 ms / p95 22.18 ms; invoice save median 0.63 ms / p95 0.91 ms; post-save bootstrap median 18.74 ms. A separate writer caused a safe error after 5010.49 ms; draft retained, retry/replay produced no duplicate or number gap, integrity/FK checks passed.
- Chromium + Vite development/debug bridge, one UI sample: boot 2086 ms, autocomplete 101 ms, save/refresh 841 ms, Item register open 168 ms and search 143 ms. Only 100 of 10k rows render per page; search covers all records. Earlier unbounded-render sample was 4439 ms open / 1693 ms search, motivating pagination. Independent samples and changing runner load prevent treating this as a controlled benchmark or owner-device guarantee.

Raw [backend measurements](evidence/rapid-mvp-beta/215746d/backend-scale.json), [browser measurements](evidence/rapid-mvp-beta/215746d/browser-scale.json), and [browser PDF inspection](evidence/rapid-mvp-beta/215746d/browser-pdf-verification.json).

## Windows verification — PASS

Tested source: `d9bd00e0afc08100f589fea43656de0ad499506c`. [Native GUI/PDF/installer workflow](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/38909841222) and [quality CI](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/38909850194) both completed successfully. Runner: Windows NT 10.0.26100 x64, Node v24.21.0, WebView2/EdgeDriver 154.0.4258.62, Rust 1.96.0. Actual native GUI; not headless and no browser HTTP business adapter.

| Check                                                         | Observed result                                                                                                                                                                      |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Windows native formatting, strict Clippy and Rust regressions | PASS, 46 tests; scale benchmark separately executed in quality CI                                                                                                                    |
| Actual Tauri GUI/native IPC                                   | PASS, 18 checks, 0 FAIL, 0 BLOCKED                                                                                                                                                   |
| Keyboard invoicing / close / restart                          | PASS, 1/5/40 lines, exact totals, duplicate-save protection, invalid-input retention, saved snapshots and complete/incomplete draft recovery; clean-close exit codes 0               |
| Phase 1B native flows                                         | PASS, multi-invoice receipt/reversal/restart, unpaid revision/history/cancel/reopen, reports and genuine downloaded CSV                                                              |
| Phase 1C native recovery                                      | PASS, schema-2 verified backup/manifest, isolated restore, integrity/FK checks and unchanged live profile                                                                            |
| Independent native PDF inspection                             | PASS, all six 1/5/40-line A4/A5 PDFs plus original-revision and cancelled A4 PDFs; existing Windows bytes inspected with Poppler on a separate Ubuntu job, no replacement generation |
| Owner release installer                                       | PASS, unsigned per-user offline NSIS install; installed bytes equal independently extracted exact NSIS payload; acceptance/debug feature strings absent                              |
| Installed owner executable                                    | PASS, restored business and actual database path visible through Windows UI Automation on two launches; normal close and restart, both exit 0                                        |
| Uninstall/data preservation                                   | PASS, executable removed and restored database SHA256 unchanged before/after uninstall                                                                                               |
| Independent owner artifact inspection                         | PASS, source identity, MZ executable headers and both published SHA256 entries match actual downloaded bytes                                                                         |

The native GUI PDF route recorded **W3C Print Page on Windows WebView2**. This is native renderer output; it does not operate the Windows system print dialog or a physical printer. The native CSV was actually downloaded (1,223 bytes; SHA256 `74a6699366d7f2eade0700c355bc5b39a516fca5786fe06d82e56e08124b9243`).

Hosted evidence: [GUI/PDF/screenshots](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/38909841222/artifacts/12051335533), [independent inspection JSON](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/38909841222/artifacts/12051525206). Extracted exact workflow JSON is retained as [native/reprint environment and results](evidence/rapid-mvp-beta/d9bd00e/windows-mvp-reprint-verification.json), [installer lifecycle](evidence/rapid-mvp-beta/d9bd00e/windows-installer-results.json), [owner byte verification](evidence/rapid-mvp-beta/d9bd00e/windows-owner-verification.json), and [artifact metadata/digests](evidence/rapid-mvp-beta/d9bd00e/windows-artifacts.json). The cloud workspace could not directly download private artifact ZIPs; inspection ran independently inside GitHub Actions using the uploaded bytes. Windows screenshot files are available in the artifact; local visual inspection is not claimed.

## Windows test build

[Download Windows MVP owner-test ZIP](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/38909841222/artifacts/12051490168) (GitHub access required; artifact expiry currently 14 January 2027). Contains embedded release version 0.1.0 x64, installer, standalone executable, `BUILD.txt`, `SHA256SUMS.txt`, and synthetic owner checklist. Installer requires preinstalled WebView2; see the [current owner checklist](../tests/windows/OWNER_TEST.md) for prerequisites and Windows Command Prompt restore launch instructions. This is a beta test artifact, not a published release.

| File                                     | Bytes      | SHA256                                                             |
| ---------------------------------------- | ---------- | ------------------------------------------------------------------ |
| `XL Billing Preview_0.1.0_x64-setup.exe` | 3,114,485  | `91ccb50b4478125b1fc34ea6c51a65d65b3ff46c909b5753b91d74fe81110c0a` |
| `XL-Billing-MVP-Beta.exe`                | 12,435,968 | `93012f0a481eedb306f208e70fbde5608e4a7aab898d34c3c607fd75c868094d` |

The installed NSIS executable SHA256 is `8eaca4465ec1665ba67a1f50b727f0f9c07153b64966373ebb468010bebac848`; it matches its extracted payload. Tauri patches bundle metadata, so it legitimately differs from the standalone executable. The owner ZIP digest is `e01b2cd2749a4dd797fc23a42511bb0a1f2f99cc115a5103a37147b04ce95f4e`.

## Defects resolved during verification

- Historical selection originally printed the latest invoice; the selected immutable snapshot is now the actual print target and independently verified at ₹105.00 after amendment to ₹126.00.
- Cancelled invoices were inaccessible in the Sales history after restart; they are searchable/reopenable with zero current debt. Cancelled documents retain original figures under Original balance and state no amount is due.
- Legacy Windows Git CRLF altered the v1 checksum. SQL LF bytes are pinned, and only the exact known historical Windows checksum is accepted alongside the reviewed LF checksum, preserving the migration ledger.
- Native button matching now ignores decorative icons/keyboard hints; installer identity compares exact extracted NSIS payload bytes rather than the separately patched standalone file. Neither fix weakens financial or lifecycle assertions.
- Native Linux schema evidence now reads version 2 from the ledger; the earlier hardcoded evidence field is identified as historical in the evidence index.

## Screenshots

[Payment-In](evidence/rapid-mvp-beta/215746d/payment-in-browser.png), [Party statement](evidence/rapid-mvp-beta/215746d/statement-browser.png), [revision history](evidence/rapid-mvp-beta/215746d/revision-history-browser.png), [verified backup/restore](evidence/rapid-mvp-beta/215746d/backup-restore-browser.png). These are actual browser-to-Rust integration screenshots at source `215746d`; native Windows screenshots are retained in the hosted evidence artifact and are not represented as locally visually reviewed.

Final-source [Linux native screenshot](evidence/rapid-mvp-beta/d9bd00e/native-linux-smoke.png), [ledger-derived smoke result](evidence/rapid-mvp-beta/d9bd00e/native-linux-smoke.json), and [original/cancelled browser PDF inspection](evidence/rapid-mvp-beta/d9bd00e/browser-reprint-verification.json) are retained separately. The cancelled reprint retains the original ₹126.00 amount under Original balance and states no amount is due; the original issued reprint remains ₹105.00.

## Remaining owner gates

Follow the [owner checklist](../tests/windows/OWNER_TEST.md) and [limits](KNOWN_LIMITATIONS.md). Physical A4/A5 printers, Windows system print/Microsoft Print to PDF dialogs, actual OS 100/125/150% scaling, unsigned installer/security behavior on the owner device and final approval remain separate. Windows event-loop responsiveness during an externally held database lock is not measured by the native harness; core lock/retry integrity is tested separately, and native database commands run on workers. Startup backups stay on the same disk and are never pruned; restore never replaces an existing profile. No production data, sync, GST, inventory or ledger is included. Automated restore fixtures validate finance/history and whole-database copying; nondefault restored preferences are not separately seeded and remain an explicit owner-checklist comparison. Quick-create search-name prefill remains deferred behind core acceptance.
