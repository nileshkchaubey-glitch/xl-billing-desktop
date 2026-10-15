# Phase 0 / Phase 1A quality gates

All fixtures and generated evidence use fictional businesses, parties, and items. Tests must never read a browser profile, import a legacy export, or open an operator database. Only the new `xl-billing-desktop` checkout is writable.

## Independent layers

1. Rust domain and SQLite integration tests verify the authoritative result: fixed-point quantity/money calculations, unit precision, invalid numeric text, initial receipt allocation, transactional save, immutable historical snapshots, number uniqueness, idempotency, drafts, and restart persistence. Database rows and constraints provide evidence independent of a React calculation.
2. React tests cover typed boundary behavior and user-facing validation where useful. They do not replace Rust validation.
3. Playwright mounts the real application through a test-only adapter under `tests/e2e`. That adapter sends commands to a Rust JSON-line bridge backed by a temporary synthetic SQLite database. It is excluded from production builds. There is no production browser fallback or browser-localStorage database.
4. Browser evidence checks the complete five-line keyboard flow, persistence after reload, draft recovery, initial receipt limits, safe rendering of hostile text, accessibility, desktop layouts, and printable totals. Playwright screenshots and Chromium-generated PDFs are retained as synthetic evidence.

## Phase 1A acceptance matrix

| Requirement                                                                                     | Automated evidence                                                    | Gate                            |
| ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------- |
| Blank Packs, Qty 25, rate 420 paise gives final 25 / amount 10500 paise                         | Rust integration and browser invoice                                  | Required                        |
| Packs 3, Qty 25, rate 420 paise gives final 75 / amount 31500 paise                             | Rust integration and browser invoice                                  | Required                        |
| Reject zero/negative/fractional/exponential Packs, invalid/over-precision Qty, overflow         | Rust numeric tables                                                   | Required                        |
| Decimal quantity uses half-up rounding and checked integer paise                                | Rust boundary cases                                                   | Required                        |
| Overpayment cannot persist a negative balance                                                   | Rust transaction and browser feedback                                 | Required                        |
| Identical request replay creates one invoice; changed payload with reused key is rejected       | Rust replay tests                                                     | Required                        |
| Concurrent independent connections cannot duplicate invoice numbers                             | Rust multithreaded test                                               | Required                        |
| Failed save leaves no partial invoice, lines, receipt, allocation, audit, or consumed sequence  | Rust DB assertions                                                    | Required                        |
| Saved label/rate/quantity snapshots survive restart and master updates                          | Rust reload and browser saved detail                                  | Required                        |
| Draft survives reload and clears only on confirmed invoice save                                 | Rust draft and browser resume                                         | Required                        |
| Five-item invoice entered using keyboard; Enter creates next row                                | Timed Playwright keyboard script                                      | Required                        |
| Persisted and print-view quantities/totals match                                                | Playwright saved detail and print; PDF text extraction when available | Required                        |
| Party/item HTML payload renders as text; no script execution                                    | Browser hostile-name test                                             | Required                        |
| Core screens have no serious/critical axe issues                                                | Playwright axe scan                                                   | Required                        |
| Totals and Save controls fit 1366×768 and 1920×1080                                             | Screenshots and browser geometry                                      | Required                        |
| No production telemetry, HTTP service, UI SQL, `eval`, unsafe HTML, or localStorage persistence | Source review and production build inspection                         | Required                        |
| Windows installer launch, WebView2 keyboard behavior, native print dialog/PDF                   | Windows smoke test                                                    | Unverified until run on Windows |

## Evidence discipline

Commands, dates, platform/tool versions, actual results, and artifact paths belong in `docs/VERIFICATION.md`. A test file existing is not evidence of a passing test. Browser Chromium rendering on Linux does not verify Windows printing or an installable Windows application. Timed browser entry with synthetic data describes this machine only; it is not an owner usability study.

Phase 1A stops after this vertical slice. Payment-In/reversal/edit/cancel reports, complete backup/restore, import/export, large-scale list benchmarks, and live-data rollout remain later gates; their absence must be explicit in the handoff. Restore testing cannot be claimed until the corresponding backup workflow exists.

## Failure handling and review

- Any failed save must leave the form and draft recoverable. Repeating a request must not silently create a duplicate.
- Inspect failing output and correct a diagnosed prerequisite or implementation defect before retrying.
- Review stored totals independently of the preview and distinguish business dates from UTC audit timestamps.
- Do not deploy, merge, migrate real data, or advance beyond Phase 1A as part of QA.
