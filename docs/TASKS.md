# XL Billing Desktop - Current tasks

**Current checkpoint:** 24 October 2026. **OWNER APPROVED: 0.1.9 Classic A5 was physically printed on the customer PC — DONE; do not repeat. 0.1.10 Premium Compact is a separate unapproved customer-print scope.** Read [START_HERE](START_HERE.md) for version/source/release truth and [AGENTS](../AGENTS.md) before doing work. This is the **only active next-task list**; old milestone/task narratives are recoverable in Git history at `c6248a3`.

**DONE - isolated A5 long-invoice native PDF test:** Source print patch bdd50e1; schema-9 native acceptance d15d86d. Real Windows Tauri WebView2 55-line invoice + Packing Summary: **2 PASS, 0 FAIL, 16 SKIP**, seven A5 PDF pages, correct margins, all items visually present, totals once. Local ignored evidence: artifacts/printing-final/native-20261023-183852-4eaf7f3949e9471ab590df0fd06253b8/. Hindi/Gujarati PDF text extraction incomplete, visually present. Do not duplicate this source/QA work.

## Do next - ONE bounded action

**DONE source implementation - Compact Wholesale A5 (local commit `3d2cca7`):** owner authorized this one source feature on 24 October, superseding the earlier documentation-only task restriction below for this bounded change. Code commit `3d2cca76e9b52511fadbf62b15c64903788950e8` on `feature/f02-f04-integration`; preserve the separate `.gitignore` edit. No GitHub push. Review local selector, saved finalQty, packed-only reference summary, scoped monochrome styling and unchanged Classic/provenance/totals. No financial/backend/default-preference changes. Next arrange source-matched isolated native PDF acceptance; the old QA EXE cannot validate this patch.

**Current verification:** 20 focused React tests PASS, nine Classic markup comparisons PASS, TypeScript/lint/format/architecture PASS, frontend-only Vite bundle PASS. Browser A5 PDF with identical synthetic fixtures: Classic 19/55 = 3/6 pages, Compact 19/55 = 1/3 pages. PDFium A5 bounds, invoice row coverage and Grand Total once PASS. Local ignored evidence: artifacts/compact-wholesale-qa/ and artifacts/classic-control-qa/. Source-matched native WebView2 and physical printer remain UNVERIFIED.

**ONE NEXT ACTION:** Review existing **0.1.10 Premium Compact** source-matched native-print and isolated-installer evidence against current commit `2bdeb8d`; test only a missing focused gate after separate owner authorization. **0.1.9 Classic customer physical A5 printing: OWNER PASS / DONE. No duplicate paper test.** **0.1.10 Premium Compact customer print: NOT owner-approved.** Installer/upgrade compatibility remains a separate gate.

## Owner-requested next-release P1

1. **Selectable monochrome A5 print templates:** Classic and Premium Compact A5 source DONE. Premium refinement `f7a7a2b` is included in built **0.1.10 owner-test candidate** `2bdeb8d` (NOT installed). Its packed-only summary shows parcel count + item name + Total Packed Units. Further templates and Settings defaults remain future scope; **0.1.10 customer physical A5 acceptance remains pending**.
2. **Imported invoice corrections including invoice date:** audited and versioned safe edits retaining immutable legacy originals, invoice identity, receipts/allocations/adjustments and correct reports. **Do not unlock existing Rust/SQLite edit guards** until owner and reviewer approve rules for paid invoices, cutoff and cross-financial-year dates.

Details: [P1 scope and acceptance](NEXT_RELEASE_PRINT_AND_IMPORTED_CORRECTIONS.md).

## Open release gates

- **0.1.9 Classic physical A5 printing is owner-approved on the customer PC.** Do not duplicate. **0.1.10 Premium Compact physical printing is NOT approved.** Independent disposable installer/shortcut, backup/restore/restart and in-place upgrade certification remain separate open gates; old 4 BLOCKED installer checks do not contradict customer owner acceptance.
- Production signing/update distribution, wider rollout and customer hardware verification need new owner authorization.
- During controlled pilot, maintain off-device verified daily backups and daily financial reconciliation.

## Already delivered - do not duplicate

0.1.9 source includes F01–F09 billing/entry/numbering/Sales/Payment/report/print options, backup/isolated restore, historical unified import, and approved Excel/CSV UI. Earlier synthetic gate: 50 React / 22 Rust / 11 architecture tests PASS. Dell selected dataset: 16/16 financial consistency checks PASS. See [current evidence](START_HERE.md) and [feature selection historical record](OWNER_FEATURE_SELECTION_20261022.md).

**Current permission:** Only local edits/commit of four current-status Markdown files. The 0.1.10 owner-test NSIS installer already exists; do not rebuild or duplicate print code. No additional installer, customer-PC modification, push/merge, cloud/OAuth or paid service changes are authorized. Past documentation-push approval is not a blanket push authorization.
