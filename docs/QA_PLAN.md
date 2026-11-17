# XL Billing Desktop — QA Plan (current 0.1.12/schema 11)

**Updated 16 November 2026.** The older Phase 0/1A QA matrix is preserved via `git show f97a154:docs/QA_PLAN.md` and [archive](archive/README.md). Never infer a new release PASS from old source-specific evidence. QA uses **synthetic/disposable data** unless the owner specifically authorizes noncritical Dell test data.

## Evidence layers (do not conflate)

| Layer                | Typical commands / paths                                                                                               | What it proves                                                                                       |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Frontend static      | `npm run build`, `npm run typecheck`, `npm run lint`, `npm run format:check`                                           | TS/Vite, static lint and formatting; **not** persisted finance                                       |
| Architecture         | `npm run test:architecture`, `node scripts/check-architecture.mjs`                                                     | Dependency/contract boundaries                                                                       |
| React unit           | `npm test` or selected `npx vitest run <file>`                                                                         | Focus/keyboard, UI, draft, display and error states                                                  |
| Rust domain + SQLite | `npm run test:rust` and focused `cargo test --locked --manifest-path apps/desktop/src-tauri/Cargo.toml --test <suite>` | Paise, numbering, idempotency, immutable snapshots, transaction rollback, migration, allocation      |
| Browser E2E          | `npm run test:e2e`, `tests/e2e/`                                                                                       | Synthetic Rust bridge/UI, browser layout and PDF; **not native Windows proof**                       |
| Windows native       | `tests/windows/`, EdgeDriver W3C and explicit synthetic profiles                                                       | Actual Tauri/WebView2/IPC, restart, install/upgrade and native PDF; requires verified driver/runtime |
| Owner hardware       | Owner's Windows PC, physical A5 printer, working backup copy                                                           | Device-specific print, data and workflow acceptance; owner report is not assistant observation       |

Run the smallest test layer affected by a code change. **Do not repeat large already accepted suites** unless a changed code path, new defect or general-release gate requires it. Financial changes need saved SQLite invariants and replay/rollback checks, never only visual snapshots.

## Critical finance/UX regression matrix

| Workflow                                              | Required evidence before marking PASS                                                               |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| New Sale packs/Open Box, integer paise and rounding   | Rust exact amount + saved snapshot; React keyboard entry; fail overflow/negative/invalid            |
| F2/F8/F9, five and 40-line invoices                   | Focus, no double-submit, save/restart, no missing rows and exact numbering                          |
| Payment-In receipt, allocations/outstanding/reversal  | Rust transactional receipt/allocations + audit + retry; UI only supplementary                       |
| Full-page Sales Edit and eligibility                  | Reason, immutable old snapshot, totals/received constraints, audit, restart                         |
| Eligible Sales/Payment Delete and Recycle Bin         | Idempotent guarded delete, receipt reversal/allocations, deleted reason, no false restore           |
| 0.1.10→0.1.12 migration / schema11                    | Isolated before/after invoice, receipt, outstanding, audit and Unicode; backup recovery             |
| Item Trace, search, Party/Items registers             | Business scope, deterministic Unicode search, exact saved rates and pagination                      |
| A5 Classic/Compact, Packing Summary, 55-line printing | Saved snapshot agrees with PDF; independent native print output; owner physical A5 is separate      |
| Local backup and restore                              | Hash-verified backup, corrupt-file rejection, isolated restore/restart and no overwrite of original |
| Installer current-user / close / reopen               | Installer SHA, working user path, exe bundle provenance, startup/restart, safe uninstall            |

## Current evidence (latest directly checked, not a fresh full suite)

- **PASS (16 Nov):** `npm run build` (TypeScript/Vite; 259 modules), `node scripts/check-architecture.mjs` (82 TypeScript production modules and Rust domain boundaries). Vite zod PURE and 602.59 kB chunk warnings only.
- **PASS (prior Dell):** 0.1.12 owner-QA package SHA, reinstall preserving selected DB/pointer, native two normal launches/closes and actual installed WebView2 Sales/Items/Payment-In read-only UI 3/3; see private ignored `artifacts/owner-qa-0112-refresh-20261115/`.
- **PASS (owner report only):** customer pilot functional/data/physical print checks OK. Actual customer PC binary checksum, receipt/table reconciliation and isolated restore **UNVERIFIED**.
- **NOT RERUN:** current full Rust/Vitest/Playwright/Windows signed W3C suites and CI; do **not** label fresh PASS. Dell physical A5 paper check historically **SKIPPED**.
- Code-change approval is separate from owner test-device/release permissions.

## Evidence hygiene

Every report must name exact source SHA, branch, OS/driver/runtime, test command, synthetic or owner dataset, pass/fail/skip/block reason, hashes and output path. Keep initial FAIL records even if the corrected focused test later PASSes. A build warning is not a test FAIL; a broken native run is not a PASS.

**One next action:** independently review docs-only cleanup; **no production behavior change or release certification** follows from this documentation update.
