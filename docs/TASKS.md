# XL Billing Desktop - Current tasks

**Current checkpoint:** 23 October 2026. Read [START_HERE](START_HERE.md) for version/source/release truth and [AGENTS](../AGENTS.md) before doing work. This is the **only active next-task list**; old milestone/task narratives are recoverable in Git history at `c6248a3`.

**Latest source-only checkpoint:** `bdd50e1311cdf8804f0ca7ede877e9a1931ec42d` adds row-level A5 Packing Summary pagination/readability to the existing opt-in print format. **SOURCE DONE, NATIVE PRINTER/PDF ACCEPTANCE PENDING.** Focused print Vitest **5/5 PASS**, typecheck/lint/architecture/format PASS, native long-invoice A5 not executed. Do **not** rebuild or reimplement this CSS improvement. Source commit not pushed/installed; current 0.1.9 customer pilot unchanged.

**23 October focused A5 check:** Browser print/independent PDF analysis **PASS (4 cases: 1/15/30/55 rows, 1/2/4/6 pages; totals once, all rows, A5 geometry)**, native Tauri WebView2/physical print **BLOCKED**. Local ignored synthetic evidence: `artifacts/a5-next-task-synthetic-20261023/`. 55-line summary has sparse extra totals page; Gujarati glyphs visually appear but text extraction incomplete. Current build/installer unchanged; source patch `bdd50e1` still needs _native acceptance_, not reimplementation. **Next one step:** after explicit owner approval, build only isolated acceptance `desktop,test-support` test EXE/bridge (no NSIS), get matching signed EdgeDriver, review historical runner's schema-7 requirement against current schema 9, then verify actual WebView2 PDF. Until then, native remains BLOCKED.

## Do next - ONE bounded task

**Verify native A5 long-invoice and Packing Summary rendering** on a disposable copy of the owner-approved non-critical Dell dataset or synthetic fixtures.

- Cover short, 15, 30 and 50+ invoice lines, long wrapped descriptions, multipage page breaks, total-once and B&W readability.
- Record what the existing 0.1.9 print renderer actually supports; this is **acceptance only**, not permission to implement the proposed new templates. No active Dell DB mutation, customer-PC action or printer-settings change without separate approval.
- Record version/source SHA, exact PASS/FAIL/BLOCKED evidence and one next task.

## Owner-requested next-release P1 (not implemented)

1. **Selectable monochrome A5 print templates:** preserve existing Classic, add A5 Standard/Packing Focus, Settings default and preview selection; keep all line items and packing rows readable over multiple pages. Require approved mockups and native A5 printer/PDF acceptance.
2. **Imported invoice corrections including invoice date:** audited and versioned safe edits retaining immutable legacy originals, invoice identity, receipts/allocations/adjustments and correct reports. **Do not unlock existing Rust/SQLite edit guards** until owner and reviewer approve rules for paid invoices, cutoff and cross-financial-year dates.

Details: [P1 scope and acceptance](NEXT_RELEASE_PRINT_AND_IMPORTED_CORRECTIONS.md).

## Open release gates

- Independent disposable **0.1.9 NSIS install/shortcut**, isolated backup/restore/restart, native A5 long-invoice PDF, and actual **0.1.8 -> 0.1.9 in-place upgrade**: prior status **4 BLOCKED / 0 executed** for lack of safe VM/baseline; not automatically passed by owner reinstall/restore.
- Production signing/update distribution, wider rollout and customer hardware verification need new owner authorization.
- During controlled pilot, maintain off-device verified daily backups and daily financial reconciliation.

## Already delivered - do not duplicate

0.1.9 source includes F01–F09 billing/entry/numbering/Sales/Payment/report/print options, backup/isolated restore, historical unified import, and approved Excel/CSV UI. Earlier synthetic gate: 50 React / 22 Rust / 11 architecture tests PASS. Dell selected dataset: 16/16 financial consistency checks PASS. See [current evidence](START_HERE.md) and [feature selection historical record](OWNER_FEATURE_SELECTION_20261022.md).

**Not authorized by this task:** new application code, migration, installer, customer PC modification, GitHub `main` merge, cloud/OAuth or paid services. The reviewed documentation-cleanup **feature-branch push** was separately owner-approved.
