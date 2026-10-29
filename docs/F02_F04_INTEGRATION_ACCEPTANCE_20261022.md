# F02 + F04 Combined Integration Acceptance — 22 October 2026

**Status: LOCALLY INTEGRATED, SYNTHETIC CHECKS PASSED; NOT PROMOTED TO MAIN BRANCH, INSTALLED OR PRODUCTION APPROVED.**

## Exact source

- Integration worktree: `C:\dev\xl-billing-integration`
- Branch: `feature/f02-f04-integration`
- Integrated F02 source cherry-pick: `c02147e` from original `9a34d996f7d981665fe3e49f47b5ea5651bf06fe`.
- Integrated F04 source cherry-pick: `8ba07c9` from original `a7222f111ba0630e883cb1360e98b88252c58449`.
- Integration review, schema registry and tests: `36b0dcbf203ae3cb5997e63a9b3d33d4083fbaea`.
- Original `C:\dev\xl-billing-desktop` on `feature/ui-redesign` stayed at `ca2e351148f9d5b2c93e56e3c21790557f6fea4f`, with original three untracked references preserved.
- No unresolved Git conflicts: shared `contracts.rs`, `App.tsx`, `packages/contracts/index.ts` merged while preserving BOTH numbering APIs and optional native sales widths.

## Verified migration and financial safety

- `sqlite.rs` now registers immutable existing migrations 1–6, real `0007_numbering.sql` and `0008_sales_column_widths.sql` in strict sequence; current schema version = **8**. Only new version 8 migration added a presentation-only column to `workspace_preferences`.
- Existing invoice numbers never changed or reused. Numeric max of imported/cancelled `INV-N` numbers determines next continuous invoice number; XL financial-year default maintained with independent counters. Rust IMMEDIATE transaction, idempotency and invoice audit/snapshot/payment authority retained.
- Old synthetic schema **6→8** and **7→8** fixtures preserve every historical table row/column; appended `sales_column_widths_json='{}'` separately verified. Original mode preserved in schema-7 upgrade; width persistence survives re-open.
- Versioned pre-upgrade snapshot files are created and schema **6**/**7** manifests and historical rows are verified; original source fixtures unchanged.
- Existing synthetic **schema-2 backup restored to a separate new schema-8 copy**; original backup bytes/manifest and active profile remain unchanged.
- Sales width preferences default, clamp, keyboard/pointer drag, reset, failure/retry and Settings omission preservation checked.

## Focused tests — final verified state

| Test/check                                                              | Result                                                 |
| ----------------------------------------------------------------------- | ------------------------------------------------------ |
| Integrated Vitest Sales, columns, Invoice Numbering, Settings (5 files) | **27 PASS / 0 FAIL**                                   |
| Follow-up Sales unit test rerun after async-warning cleanup             | **18 PASS / 0 FAIL** (included in 27, not added twice) |
| Rust `--test numbering`                                                 | **8 PASS / 0 FAIL**                                    |
| Rust `--test sales_column_widths` (including true v6→v8 and v7→v8)      | **4 PASS / 0 FAIL**                                    |
| Rust `--test backups`                                                   | **14 PASS / 0 FAIL**                                   |
| Rust `--test unified_legacy`                                            | **20 PASS / 0 FAIL**                                   |
| TypeScript `npm run typecheck`                                          | **PASS**                                               |
| ESLint `npm run lint`                                                   | **PASS**                                               |
| Vite frontend `npm run build`                                           | **PASS**                                               |
| Rustfmt, scoped Prettier and Git whitespace check                       | **PASS**                                               |

Unique focused tests: **73 passed**, no remaining test failures. During initial integration runs, source assertions expecting the old 3-field `workspace_preferences` row were updated to compare all historical columns plus the new schema-8 default separately; rerun passed. One React async `act()` warning was resolved by waiting for the persisted-save message. Existing nonblocking Zod annotation/bundle-size build warnings remain.

## Boundaries and remaining risks

- Synthetic data only; protected customer SQLite copies/backups and installed Preview app were not accessed, migrated, altered, installed or uninstalled.
- No GitHub push/remote merge, deployment, installer build, source promotion into `feature/ui-redesign`, action-minute usage or paid provider activation.
- Per owner instruction, no long WebView2/EdgeDriver/Playwright E2E loops, physical print or 125% display-scaling QA. Final owner GUI review and installed upgrade/rollback acceptance are therefore **still pending**.
- No production-ready or customer-handover claim based only on passing unit tests or builds. Schema-8 release rollout must retain verified pre-upgrade backup and separate owner approval.
- F03 and F05–F09 remain selected but unimplemented/pending, F10–F11 unselected, F12 deferred.

**ONE NEXT OWNER DECISION:** whether to authorize promoting this verified integration branch locally into `feature/ui-redesign`; do not start another feature, installer build or customer installation without distinct approval.
