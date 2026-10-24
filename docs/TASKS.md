# XL Billing Desktop - Current tasks

**Current checkpoint:** 24 October 2026. Read [START_HERE](START_HERE.md) for version/source/release truth and [AGENTS](../AGENTS.md) before doing work. This is the **only active next-task list**; old milestone/task narratives are recoverable in Git history at `c6248a3`.

**DONE - isolated A5 long-invoice native PDF test:** Source print patch bdd50e1; schema-9 native acceptance d15d86d. Real Windows Tauri WebView2 55-line invoice + Packing Summary: **2 PASS, 0 FAIL, 16 SKIP**, seven A5 PDF pages, correct margins, all items visually present, totals once. Local ignored evidence: artifacts/printing-final/native-20261023-183852-4eaf7f3949e9471ab590df0fd06253b8/. Hindi/Gujarati PDF text extraction incomplete, visually present. Do not duplicate this source/QA work.

## Do next - ONE bounded action

**DONE source implementation - Compact Wholesale A5 (local commit `3d2cca7`):** owner authorized this one source feature on 24 October, superseding the earlier documentation-only task restriction below for this bounded change. Code commit `3d2cca76e9b52511fadbf62b15c64903788950e8` on `feature/f02-f04-integration`; preserve the separate `.gitignore` edit. No GitHub push. Review local selector, saved finalQty, packed-only reference summary, scoped monochrome styling and unchanged Classic/provenance/totals. No financial/backend/default-preference changes. Next arrange source-matched isolated native PDF acceptance; the old QA EXE cannot validate this patch.

**Current verification:** 20 focused React tests PASS, nine Classic markup comparisons PASS, TypeScript/lint/format/architecture PASS, frontend-only Vite bundle PASS. Browser A5 PDF with identical synthetic fixtures: Classic 19/55 = 3/6 pages, Compact 19/55 = 1/3 pages. PDFium A5 bounds, invoice row coverage and Grand Total once PASS. Local ignored evidence: artifacts/compact-wholesale-qa/ and artifacts/classic-control-qa/. Source-matched native WebView2 and physical printer remain UNVERIFIED.

**ONE NEXT ACTION: source-matched isolated native Tauri WebView2 Compact A5 PDF acceptance** (QA-only synthetic profile; no installer or customer data). Physical B&W A5 hardware check is separately owner-gated. **Separate existing owner hardware gate:** B&W A5 seven-page Classic synthetic invoice acceptance remains open: visible rows, headings, summary continuation, Unicode and totals. Ask before physical printing/settings changes. Disposable VM and old baseline remain prerequisites for true 0.1.8-to-0.1.9 upgrade acceptance.

## Owner-requested next-release P1

1. **Selectable monochrome A5 print templates:** Compact Wholesale A5 is implemented in local commit 3d2cca7, not pushed/installed. Further A5 Standard/Packing Focus and Settings defaults remain future scope. Native Compact A5 printer/PDF acceptance remains open.
2. **Imported invoice corrections including invoice date:** audited and versioned safe edits retaining immutable legacy originals, invoice identity, receipts/allocations/adjustments and correct reports. **Do not unlock existing Rust/SQLite edit guards** until owner and reviewer approve rules for paid invoices, cutoff and cross-financial-year dates.

Details: [P1 scope and acceptance](NEXT_RELEASE_PRINT_AND_IMPORTED_CORRECTIONS.md).

## Open release gates

- Independent disposable NSIS/shortcut, GUI backup/restore/restart, real physical A5 printer output and 0.1.8-to-0.1.9 in-place upgrade remain open; older 4 BLOCKED installer tests are separate from the now-PASS isolated WebView2 PDF.
- Production signing/update distribution, wider rollout and customer hardware verification need new owner authorization.
- During controlled pilot, maintain off-device verified daily backups and daily financial reconciliation.

## Already delivered - do not duplicate

0.1.9 source includes F01–F09 billing/entry/numbering/Sales/Payment/report/print options, backup/isolated restore, historical unified import, and approved Excel/CSV UI. Earlier synthetic gate: 50 React / 22 Rust / 11 architecture tests PASS. Dell selected dataset: 16/16 financial consistency checks PASS. See [current evidence](START_HERE.md) and [feature selection historical record](OWNER_FEATURE_SELECTION_20261022.md).

**Not authorized:** source work beyond the bounded Compact template, migration, installer, customer PC modification, push/merge, cloud/OAuth or paid services. Only reviewed source and documentation commits are local; do not push or install without fresh owner approval. The earlier documentation-cleanup feature-branch push approval does not authorize a new push.
