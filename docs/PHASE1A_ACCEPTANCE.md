# Phase 1A acceptance review

Review target: [Draft PR #1](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/1), original commit `b44fd757169b886522d27cede02915df4bd1b203`. All records are synthetic. Phase 1B has not started. Nothing was merged, deployed, imported or changed in the legacy repositories.

## Confirmed defects at the review target

| Finding                                                                                                        | Correction and regression                                                                                                                                                                                                                                                      |
| -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Shift+Tab in a filtered Party/Item picker selected a result and moved forward.                                 | Shift+Tab now follows backward focus order without selecting. Frontend regression and actual Windows keyboard scenario cover the behavior.                                                                                                                                     |
| A delayed last-rate response could overwrite a surviving row after deletion reused a row index/request number. | Selection requests now use monotonic identities. A controlled delayed-response regression proves that the surviving Item and rate remain correct.                                                                                                                              |
| Invalid/incomplete date or monetary text stopped draft serialization, leaving later edits unpersisted.         | Optional raw editor state preserves text and notes in SQLite drafts. Final invoice validation remains strict and canonical fingerprints omit draft metadata. Frontend, Rust file-restart and end-to-end regressions cover legacy drafts, recovery and correction before issue. |
| A valid 30-character Unit widened A5 output; large totals could also overflow with different fonts.            | Unit/notes wrap, totals can move to another line, and financial values stay intact. A4/A5 regressions measure the entire document at printable width using maximum-length synthetic input.                                                                                     |

The original commit therefore **fails acceptance**. Corrections and acceptance automation are subsequent commits on the same draft PR.

The first complete Windows GUI run also confirmed two further defects:

- Successful save unmounted the editor before its final `saving=false` effect released the parent's busy flag. Navigation stayed disabled and the next New Sale was ignored. The saved transition now releases that flag explicitly. A regression saves two invoices consecutively and checks navigation without restarting.
- The maximum-length Unit extended across Rate/Amount in the entry grid. Unit text now wraps inside its fixed column. A text-geometry regression checks its actual bounds, and the Windows layout scenario checks every Unit cell.

## Automated evidence

Architecture-review follow-up: the historical harness below cleaned up the process before proving a normal draft-close exit. Stronger acceptance at `4e70dc6` exposed a missing Tauri window-destroy permission. The correction and 15 passing checks at `7e7c1fa`, including two clean exits before cleanup, are recorded in [current architecture verification](ARCHITECTURE_VERIFICATION.md). Historical artifacts/results below remain intact; use the new report for normal-close acceptance.

Application/test commit: `d3ab8bbbaf85b27d80034ef14c86132214bd966a`. **Automated Windows acceptance: PASS — 14 checks, zero failures or blocked checks.** Full owner/device sign-off remains pending the manual checks below. Original `b44fd75` is not accepted without the documented fixes.

Executed on 15 October 2026, 22:28:49–22:30:00 Asia/Kolkata, in an interactive GitHub-hosted **Windows Server 2025** desktop, OS build `10.0.26100`, WebView2/EdgeDriver `154.0.4258.62`, Node `24.21.0`, Rust `1.96.0`. This establishes actual Windows Tauri/WebView2 behavior on that VM; it does not certify an owner's Windows 10/11 device or printer.

[Successful Windows workflow](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/38772872941), [real output](evidence/windows-phase1a/acceptance.txt), [full assertions and timing](evidence/windows-phase1a/results.json), [runtime/driver verification](evidence/windows-phase1a/platform.json), [independent PDF checks and hashes](evidence/windows-phase1a/pdf-verification.json).

[Quality CI](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/38772878663) also passed at that application commit: Linux core/web/end-to-end and the optimized Windows desktop build. The evidence/documentation follow-up changes no application code; all binary and test claims above identify their exact tested source.

| Check                                                             | Observed result                                                                                                                                                                                                                       |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript, ESLint, formatting, frontend build                    | PASS                                                                                                                                                                                                                                  |
| Frontend tests                                                    | PASS — 15 tests                                                                                                                                                                                                                       |
| Rust integration tests                                            | PASS — 18 tests; exact money, rollback, numbering, concurrency, snapshots, draft recovery                                                                                                                                             |
| Full-feature Clippy                                               | PASS with warnings denied                                                                                                                                                                                                             |
| Browser-to-Rust end-to-end                                        | PASS — 8 tests; this is separate from native Windows evidence                                                                                                                                                                         |
| Actual Linux Tauri smoke                                          | PASS — real native IPC business save, integrity and one audit event                                                                                                                                                                   |
| Windows native Rust tests                                         | PASS — 18 integration tests plus one acceptance-export path guard                                                                                                                                                                     |
| Actual Windows GUI/IPC, keyboard 1/5/40, validation and restart   | PASS — all 14 native checks; 1366×768 and 1920×1080, zero Unit overlaps, exact invoice totals, repeated F8 creates one record, invalid saves retain input, full restart preserves snapshots, valid/incomplete drafts recover and save |
| A4/A5 native Windows PDF rendering and independent PDF inspection | PASS — all 6 PDFs; paper dimensions, all rows exactly once, totals/Received/balance, repeated headings, 10 mm text margins, no app chrome                                                                                             |

Windows automation must use the embedded Tauri executable and its actual WebView2 with Microsoft EdgeDriver. Fixture masters are created through native IPC after proving the profile is empty; invoice rows use keyboard events. It does not launch a browser test adapter or write SQL. A restricted PDF command is compiled only into the Windows acceptance executable; the separate owner executable excludes it.

The observed PDF route was **W3C Print Page on the same Windows WebView2** for all six documents. The native COM fallback was compiled/tested but was not used. Independent inspection ran `python3 tests/windows/verify_pdf_evidence.py <downloaded Windows evidence directory>` with Poppler on Linux; that command inspected the existing Windows-generated files and generated no replacement PDFs. One- and five-item invoices fit one page on both sizes; 40 items use three A4 or four A5 pages. Rendered 1/5/40 samples and GUI screenshots were visually inspected.

The three native invoices total **₹105 / ₹1,000 / ₹8,000**, each with **₹50 received**; balances are **₹55 / ₹950 / ₹7,950**. The five-item scripted keyboard entry took **1,646 ms**, with save plus verification **168 ms**. Forty-item entry took **20,084 ms**, with save plus verification **756 ms**. These include automation/IPC assertions and are not human typing or representative-owner-hardware benchmarks. Startup, memory, large-data and physical-device performance budgets remain unverified.

The earlier launch-precondition runs were excluded from passing evidence. The final workflow runs Cargo tests before the embedded GUI build because integration tests can rebuild normal application binaries with default configuration. This keeps the executable under test tied to the embedded acceptance configuration. Debug attachment is loopback-only and excluded from owner builds.

## Owner test artifact and remaining device checks

The Windows workflow produces a standalone, unsigned debug **test executable**, embedded frontend, owner checklist, source revision and SHA-256. It is not an installer or a production release. See [owner checklist](../tests/windows/OWNER_TEST.md) and [Windows test instructions](../tests/windows/README.md).

[Download owner test executable artifact](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/38772872941/artifacts/11992986583). Extract the ZIP and run `XL-Billing-Phase1A-Test.exe` on a synthetic-data Windows test account with the Microsoft prerequisites. Executable size: **15,799,296 bytes**. SHA-256:

```text
60437df18521f5d5af4f4a79f2d6263179920fa843f53f1e42508ec039c2c2fc
```

The downloaded binary matches its checksum; inspection confirmed it excludes `acceptance_print_to_pdf` and the acceptance debugging arguments. [Build identity](evidence/windows-phase1a/owner-build.txt) and [checksum](evidence/windows-phase1a/owner-SHA256SUMS.txt) are retained. All underlying test output remains in the workflow's evidence artifact; selected JSON, screenshots and six PDFs are retained beside this report.

The following require an interactive owner Windows session or the intended hardware:

- Windows system Print/Save & Print dialog, cancellation/focus return, Microsoft Print to PDF printer selection and owner-chosen save location. A native WebView2 PDF export does not exercise this printer/dialog route.
- Intended Windows 10/11 account/device launch and relaunch, unsigned executable/endpoint protection behavior, installed fonts and 100%/125%/150% display scaling.
- Physical A4/A5 printer and driver: paper feed, margins, scaling, all 40 lines, repeated headings, glyphs, totals, signature area and cancellation/offline-printer recovery.

No real billing data should be entered. Backup/restore and live-use approval remain outside this milestone.
