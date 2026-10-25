# XL Billing Desktop - Current tasks

**Current checkpoint: 25 October 2026.** Owner reports Dell 0.1.10 installed/tested (old Dell 0.1.9 uninstalled). Local source print fix `c3dccffd98c0a4301c51d336f35a8b48c3449a33` (integration branch) adds numbered, saved Packs × Qty Unit summary and mandatory final quantity; hides Qty and Final Qty toggles while preserving DTO compatibility. Focused React 37/37, typecheck, scoped lint/format and diff PASS; source-matched native/paper QA SKIPPED; no build/push/merge/install. Existing `.gitignore` edit untouched. **OWNER APPROVED: 0.1.9 Classic A5 was physically printed on the customer PC — DONE; do not repeat. 0.1.10 Premium Compact is a separate unapproved customer-print scope.** Read [START_HERE](START_HERE.md) for version/source/release truth and [AGENTS](../AGENTS.md) before doing work. This is the **only active next-task list**; old milestone/task narratives are recoverable in Git history at `c6248a3`.

**DONE - isolated A5 long-invoice native PDF test:** Source print patch bdd50e1; schema-9 native acceptance d15d86d. Real Windows Tauri WebView2 55-line invoice + Packing Summary: **2 PASS, 0 FAIL, 16 SKIP**, seven A5 PDF pages, correct margins, all items visually present, totals once. Local ignored evidence: artifacts/printing-final/native-20261023-183852-4eaf7f3949e9471ab590df0fd06253b8/. Hindi/Gujarati PDF text extraction incomplete, visually present. Do not duplicate this source/QA work.

## Do next - ONE bounded action

**DONE source implementation - Compact Wholesale A5 (local commit `3d2cca7`):** owner authorized this one source feature on 24 October, superseding the earlier documentation-only task restriction below for this bounded change. Code commit `3d2cca76e9b52511fadbf62b15c64903788950e8` on `feature/f02-f04-integration`; preserve the separate `.gitignore` edit. No GitHub push. Review local selector, saved finalQty, packed-only reference summary, scoped monochrome styling and unchanged Classic/provenance/totals. No financial/backend/default-preference changes. Next arrange source-matched isolated native PDF acceptance; the old QA EXE cannot validate this patch.

**Current verification:** 20 focused React tests PASS, nine Classic markup comparisons PASS, TypeScript/lint/format/architecture PASS, frontend-only Vite bundle PASS. Browser A5 PDF with identical synthetic fixtures: Classic 19/55 = 3/6 pages, Compact 19/55 = 1/3 pages. PDFium A5 bounds, invoice row coverage and Grand Total once PASS. Local ignored evidence: artifacts/compact-wholesale-qa/ and artifacts/classic-control-qa/. Source-matched native WebView2 and physical printer remain UNVERIFIED.

**ONE NEXT ACTION:** Request owner approval for a new isolated print-fix owner-test build from `c3dccff`, then check Sr. No., `1 Packs × 30 Pcs` and mandatory saved Final Qty on Dell only. Do not rebuild previously accepted features or repeat 0.1.9 Classic acceptance. **0.1.9 Classic customer physical A5 printing: OWNER PASS / DONE. No duplicate paper test.** **0.1.10 Dell installed/print-reviewed by owner with the two identified defects; repaired source is NOT installed or paper-verified. Customer 0.1.10 acceptance remains unauthorized.** Installer/upgrade compatibility remains a separate gate.

## Cancelled former P1 - DO NOT IMPLEMENT

1. **Existing printing stays:** 0.1.9 Classic A5 is owner-approved; 0.1.10 Premium Compact A5 source is DONE (`f7a7a2b`, candidate `2bdeb8d`), not installed or customer print-approved. The proposed additional A5 Standard/Packing Focus templates and Settings default selection are **CANCELLED**. Do not duplicate or remove the already-built templates.
2. **Imported invoice editing, including dates: CANCELLED / NOT AUTHORIZED.** Keep imported originals, receipts, allocations, audit history and current Rust/SQLite correction guards unchanged. Do not build the formerly proposed correction workflow.

Owner explicitly withdrew the former P1 plan on 24 October 2026 and authorized removal of that document. Historical proposal remains recoverable from Git history; it is **not a next-task instruction**.

## Open release gates

- **0.1.9 Classic physical A5 printing is owner-approved on the customer PC.** Do not duplicate. **0.1.10 Premium Compact physical printing is NOT approved.** Independent disposable installer/shortcut, backup/restore/restart and in-place upgrade certification remain separate open gates; old 4 BLOCKED installer checks do not contradict customer owner acceptance.
- Production signing/update distribution, wider rollout and customer hardware verification need new owner authorization.
- During controlled pilot, maintain off-device verified daily backups and daily financial reconciliation.

## Already delivered - do not duplicate

0.1.9 source includes F01–F09 billing/entry/numbering/Sales/Payment/report/print options, backup/isolated restore, historical unified import, and approved Excel/CSV UI. Earlier synthetic gate: 50 React / 22 Rust / 11 architecture tests PASS. Dell selected dataset: 16/16 financial consistency checks PASS. See [current evidence](START_HERE.md) and [feature selection historical record](OWNER_FEATURE_SELECTION_20261022.md).

**Current permission:** Owner-authorized 25 October print-only source fix is locally committed at `c3dccff`; no new installer/build, customer PC changes, push/merge or cloud activation authorized. The 0.1.10 owner-test NSIS installer already exists; do not rebuild or duplicate print code. No additional installer, customer-PC modification, push/merge, cloud/OAuth or paid service changes are authorized. Past documentation-push approval is not a blanket push authorization.
