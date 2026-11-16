# Parallel F02 + F04 Isolated-Branch Verification — 22 October 2026

**Status:** BOTH FEATURE BRANCHES HAVE LOCAL SOURCE COMMITS AND FOCUSED TESTS; **NOT INTEGRATED, NOT INSTALLED, NOT PRODUCTION APPROVED.**

## Source identity and isolation

- Base/active product branch: `feature/ui-redesign` at `e8f3c65878223341c6cf04ffa9db88a656a1b3f6` (original pre-existing untracked references retained).
- F02 isolated worktree: `C:\dev\xl-billing-f02`, branch `feature/f02-numbering`, commit `9a34d996f7d981665fe3e49f47b5ea5651bf06fe`, clean.
- F04 isolated worktree: `C:\dev\xl-billing-f04`, branch `feature/f04-sales-resize`, commit `a7222f111ba0630e883cb1360e98b88252c58449`, clean.
- Both separate Codex CLI agents genuinely ran concurrently. CLI verbose review loops were stopped **after implementation**, and all tests were run independently in the normal Dell environment. Persistent Codex/VS Code services not touched. Shared read-only node_modules junctions avoided duplicate dependency installs; existing Rust target reused serially to conserve disk.

## F02 — Rust-controlled numbered invoices

- Default original XL financial-year `XL/YYYY-YY/000001` preserved; optional continuous year-independent `INV-1096` resumes above highest numeric serial across all saved and imported/cancelled records, without relying on lexical or date order. Distinct counters survive mode changes; no renumber, reset or manual invoice number.
- Versioned SQLite migration `0007_numbering.sql` registered only on F02 branch; typed get/set configuration and read-only approximate next-number preview; Settings editor and New Sale gear; draft/focus/shortcuts retained. Native BEGIN IMMEDIATE, audit, invoice numbering, snapshot, receipt, idempotency maintained.
- **PASS:** 8 focused React tests; `npm run typecheck`; `npm run lint`; `npm run build`; 8 Rust `numbering` tests, 20 Rust `unified_legacy` tests (both use synthetic data), Rustfmt and Prettier applied, Git diff whitespace check.
- Existing Vite large-bundle/Zod annotation warnings remain nonfatal.

## F04 — Sales table column resizing

- Drag headers, keyboard-operable resize, constrained min/max widths, restore defaults, horizontal scroll and native persisted sales column widths; F01 Date/Sr. No. preserved and Received remains optional.
- Typed `WorkspacePreferences.salesColumnWidths` with SQLite storage, preserving widths when older Settings payload omits the field. F04 migration `0008_sales_column_widths.sql` exists but **its registry registration is intentionally deferred** until real F02 schema-7 migration is integrated.
- **PASS:** 19 focused React tests; `npm run typecheck`; `npm run lint`; `npm run build`; 3 focused Rust `sales_column_widths` tests using a disposable schema-6 fixture with test-only DDL for F04 widths; Rustfmt/Git diff check. One nonfatal React act warning arose in a UI test; should be cleaned up during integration.
- **NOT YET VERIFIED:** real schema 6 -> 7 -> 8 migration and atomic restore compatibility; final persisted-width behavior in the fully integrated program. These are integration gates, not a current production PASS.

## Next required integration authorization and acceptance

1. Owner approves local integration (no GitHub merge/push or installation). Integrate F02 first, F04 second; manually resolve overlaps in `apps/desktop/src-tauri/src/contracts.rs`, `apps/desktop/src/app/App.tsx`, and `packages/contracts/index.ts`; keep both features. Register migration `0008` **after** migration `0007`. Never rewrite migration 1-6.
2. Re-run focused Sales/Settings/Invoice UI tests; targeted Rust invoice numbering, import, preference and old schema migration/backup tests; TypeScript, ESLint, frontend build; verify old Settings save does not clear widths and restores/migrations remain isolated and atomic.
3. Independently review code and exact commit SHAs before any local integration commit or candidate Windows build. Owner authorizes install separately.

**Out of scope and untouched:** Original real customer data and backups; existing Windows installed app, installer; cloud/GitHub push; deployment; F03, F05–F09 and unselected F10/F11. Cancelled slow E2E, printing and DPI tests were not resumed.
