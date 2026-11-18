# PR #13 final source review — 16 November 2026

> Historical candidate review. PR #13 merged at `a9867b9`. See [Start Here](START_HERE.md) for post-merge verification.

Owner scope: normal push, comprehensive review, necessary targeted corrections, then normal merge after verification. Repository: nileshkchaubey-glitch/xl-billing-desktop. Customer installation and deployment are separate.

## Identity and classification

- Reviewed main/base: 5d40b1fa98b9299e066ddf6e97f2c07d444bbbde (0.1.10).
- Initial pushed candidate: 0a5d1ba9882d8ddd2d37480145e9f041d76adc32 (0.1.12 / schema 11).
- Native test alignment: 8a531cd.
- Current UI correction: 8e31767a8afb19984a16322bd57a224559404044.
- Branch: chore/repo-cleanup-20261116. Base is an ancestor, so normal merge preserves the full lineage.
- Source review: DONE. Final current-source CI and merge: IN PROGRESS / NOT YET VERIFIED.

## Review findings

All functional source deltas, typed contracts, CI configuration, changed test flows and cleanup scope were reviewed. Historical document moves were assessed through their indexed provenance and existing link audits rather than treated as application changes.

| Area                        | Evidence and assessment                                                                                                                                                       |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rust finance                | Recycle Bin uses immediate transactions encompassing reversal/cancellation, immutable original snapshot, intent and audit. Domain integer-paise math is unchanged from main.  |
| Idempotency and concurrency | Separate request-hash domains, revision checks, duplicate/conflicting retries and rollback/concurrency regressions are present in recycle_bin.rs tests.                       |
| SQLite                      | Only additive migrations 10 and 11; migrations 1–9 unchanged. Existing checksum, pre-upgrade snapshot and integrity guards remain.                                            |
| Imported history            | Production one-time JSON import IPC retired; original imported records, read-only history and synthetic diagnostic/restore coverage remain protected.                         |
| Sales Edit                  | Full-page editor preserves saved Party/number, manual saved rates and New Sale draft. Rust rechecks settlement, revision and financial year.                                  |
| Queries and IPC             | Item trace is business-scoped, parameterized and paginated, reading saved line/snapshot values. TS/Rust command names and DTOs align.                                         |
| Presentation                | A5 print Unit selector, register alignment/contrast, default template, accessibility and popup positioning are bounded presentation changes.                                  |
| Cleanup                     | Obsolete components were removed after reference checks. Historical references are indexed. No customer installer, backup or other worktree operation is part of this review. |

No unresolved financial-source defect was identified in this review. Passing automated checks does not establish signed general-release or customer hardware certification.

## Current-run defects and corrections

Quality run 43909421842 at 0a5d1ba: architecture, formatting, TypeScript, lint, 444 React tests, Rust tests, Clippy, frontend/bridge build and Windows desktop build PASS. Linux Playwright: 117 PASS / 2 FAIL; downstream PDF/performance steps skipped.

1. Rate History focus: Alt+Down during a delayed response could focus the newly mounted popup while its placement style was still hidden. A gated response reproduced the same inactive-focus assertion before the correction. Focus now waits for visible placement. The same unchanged focus assertion passes afterwards.
2. Narrow Sales: keyboard scroll animation was sampled immediately. The test now polls for the same right-edge containment requirement before preserving all original geometry checks. No timeout or clipping threshold was increased.

Windows native run 43909403442 at 0a5d1ba: native lint/format/Rust/build/driver PASS; GUI 10 PASS / 13 FAIL. Failures exposed stale A4/Paper size, modal amendment, Party/report/receipt selectors and missing explicit synthetic profile assumptions. The test harness now follows fixed A5 and full-page Edit/History, resolves receipts by exact accessible identity, and initializes/refuses reuse of an empty explicit schema-11 synthetic profile. Financial values, immutable-history, allocation, reversal and snapshot assertions remain.

A4 is outside the current fixed-A5 product contract. Browser print tests retain both supported A5 templates. Native independent readers retain supported A5 geometry, totals, names, margins, history and cancelled-record assertions.

## Focused verification

| Check                                                     | Result                                 |
| --------------------------------------------------------- | -------------------------------------- |
| Linux delayed-rate regression before fix                  | FAIL — same inactive popup focus as CI |
| Same gated regression after fix                           | PASS 1/1                               |
| Narrow Sales with unchanged geometry requirements         | PASS 1/1                               |
| Related Invoice History / amendment React tests           | PASS 28/28                             |
| Dell TypeScript, focused ESLint and formatting            | PASS                                   |
| Native bridge/cleanup Node tests                          | PASS 12/12                             |
| PowerShell syntax                                         | PASS                                   |
| Fresh synthetic schema-11 initializer                     | PASS                                   |
| Refusal to reuse existing profile                         | PASS; exact database bytes preserved   |
| New full GitHub CI, native PDFs/lifecycle and final merge | PENDING                                |

Linux diagnostics used an isolated source copy, synthetic Rust bridge and a compatible headless shell, not the exact GitHub browser build. GitHub is the final CI evidence. No broad suites were repeated on Dell. No financial rule, Rust source, applied migration, customer data, installer or protected backup changed during this final correction.

## Next action

Normally push the reviewed commits and this documentation checkpoint to PR #13. Inspect the new current-source CI; address only actual remaining failures. Merge with the expected exact head SHA after checks pass, preserve the branch/history and verify the resulting main tree. Customer rollout remains separate.

## Acceptance alignment after 373be37

Quality 43915247430: all core gates and Windows build PASS; browser 115 PASS / 4 FAIL. Rate History and the previously corrected narrow Sales case passed. Three scaled invoice cases used direct DOM focus instead of the actual Qty-to-Rate Enter transition (which deliberately prevents scroll). They now exercise Enter and retain the exact scroll-position assertion after waiting for asynchronous history/fonts. The fourth Sales visual case now waits for the original containment threshold after native arrow scrolling; geometry limits remain unchanged.

Native 43915233823: GUI 19 PASS / 1 FAIL. Billing, A5 PDF, restart, receipt/reversal, amendment/cancellation/history, backup/restore and import scenarios passed. City editing failed because the test had not selected its intended Party after re-entering Parties. Commit c68cdab adds that selection. The installer lifecycle test also explicitly opens the current Diagnostics category before locating health checks. No installer was run on Dell.

Focused verification at c68cdab: all four affected browser cases PASS together using official Chrome Headless Shell 156.0.8078.4 (matching CI engine); Dell TypeScript, focused ESLint/Prettier, Node syntax, PowerShell parser and diff checks PASS. Final GitHub CI remains authoritative. Runtime UI, Rust, contracts and migrations are unchanged by this acceptance-only commit.
