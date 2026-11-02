# Phase 0 / Phase 1A quality gates

Use synthetic businesses, parties, Items, invoices, and profiles exclusively. Never open an operator database, import a legacy export, or clear an existing business profile for testing. Only `xl-billing-desktop` is writable; legacy repositories remain read-only.

## Independent verification layers

1. Rust domain/SQLite tests establish authoritative money, quantity, rounding, numbering, replay, transaction, snapshot, allocation, draft, and restart behavior. Inspect persisted rows and rollback effects independently of React previews.
2. React interaction tests cover input validation, focus, delayed requests, persistence queues, close guards, and failure recovery. Architecture guard tests check source-boundary policy. Neither replaces Rust validation or native acceptance.
3. Playwright uses an explicit test-only adapter and Rust JSON-line bridge over temporary SQLite. It covers keyboard entry, restart, recovery, hostile text, accessibility, desktop geometry, and print layout. Production has no browser database fallback or test server.
4. Native Linux smoke exercises an actual Tauri window and business-save IPC. Native Windows acceptance exercises actual Tauri/WebView2, keyboard input, IPC, restart, preview, and native PDF output. Browser rendering alone does not establish either native result.
5. Owner-device testing covers Windows 10/11, display scaling, system print dialogs, installation, and physical printers. Automated native PDF output does not certify these interactions.

## Required regression matrix

| Requirement                                                                              | Appropriate evidence                                               |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Blank Packs: Qty 25 × 420 paise = 10500; Packs 3: final Qty 75 and 31500 paise           | Rust integration and saved browser/native invoice                  |
| Reject invalid Packs/Qty/precision, half-up ties, checked money overflow and overpayment | Rust boundary tables and relevant UI feedback                      |
| Identical replay creates one invoice; changed payload with reused key is rejected        | Rust replay tests                                                  |
| Concurrent connections cannot duplicate FY numbers                                       | Rust concurrent transaction test                                   |
| Failure leaves no partial rows, consumed number, audit fragments, or cleared draft       | Rust database assertions, including late draft-delete failure      |
| Immutable snapshots survive master changes/restart; corrupt saved totals are rejected    | Rust snapshot/reload/corruption tests                              |
| Raw incomplete draft survives restart and clears only after successful issue             | Editor lifecycle, Rust draft, browser and native restart tests     |
| Busy/dirty close guards await draft flush; failed flush remains recoverable              | Controlled frontend regressions and native close/restart           |
| Keyboard-only entry with 1, 5 and 40 Items; focus/Enter/F2/F8/F9 behavior                | Browser scenarios plus actual Windows native acceptance            |
| Persisted and A4/A5 print-view quantities/totals agree                                   | Browser/native preview, native PDFs and independent PDF inspection |
| Safe customer text and Unicode round trips with English application controls             | Hostile-text tests and isolated compatibility suites               |
| Core screens have no serious/critical axe issues; Save/totals fit desktop geometry       | Browser accessibility and 1366×768 / 1920×1080 layout checks       |
| Local production assets, narrow native access, no UI SQL/storage or test transport       | Source review, architecture guard and production build inspection  |

## Platform evidence and remaining gates

[Phase 1A acceptance](PHASE1A_ACCEPTANCE.md) retains historical results at application commit `d3ab8bb`: 14 automated Windows Tauri/WebView2 checks and six independently inspected A4/A5 PDFs. It also links the successful optimized Windows build. These observed results apply to that source, not automatically to a later architecture refactor.

The strengthened harness exposed a missing native destroy permission, now corrected. [Fresh architecture verification](ARCHITECTURE_VERIFICATION.md) records 15 passing Windows checks at `7e7c1fa`, both clean process exits before cleanup, the isolated Unicode scenario, six independently inspected standard PDFs and the owner artifact. This result remains separate from owner hardware acceptance.

| Platform behavior                                                                    | Evidence status / required next evidence                                                        |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Automated Windows GUI, IPC, 1/5/40 keyboard entry, restart, A4/A5 preview/native PDF | PASS at `7e7c1fa`; see architecture verification                                                |
| Normal dirty-close process exit and added Unicode scenario                           | PASS at `7e7c1fa`; two clean exits and Unicode restart verified                                 |
| Owner's Windows 10/11 hardware and display scaling                                   | Owner/device access required                                                                    |
| System Print, Save & Print and Microsoft Print to PDF dialogs                        | Owner interactive Windows check required                                                        |
| Physical A4/A5 output, margins and printer drivers                                   | Physical printer access required                                                                |
| Installer installation/upgrade/uninstall                                             | Installer artifact and separate acceptance required; current build commands produce executables |

## Evidence and failure discipline

Record commands, date, source SHA, OS/runtime, profile provenance, outcomes, CI links and artifact paths in a report for the actual run. Preserve [original verification](VERIFICATION.md) and historical `docs/evidence/`; do not overwrite them to imply a new pass. Generated E2E output is a run artifact, not proof until inspected. Timings from synthetic automation describe that environment, not an owner usability study.

Diagnose failures before retrying. A failed save must retain recoverable input/draft; retries must not create duplicates. A native close check must distinguish application exit from test cleanup or forced termination. Report failures, blocked checks, skips and unrun checks plainly.

Phase 1A excludes general Payment-In/reversal/edit/cancel workflows, complete backup/restore, import/export, large-scale benchmarks and live-data rollout. Do not merge, deploy, migrate real data, connect AI providers, or advance the milestone as part of QA. Backup/restore cannot pass until its approved workflow and recovery drills exist.
