# XL Billing Desktop - Current tasks

**Current checkpoint:** 23 October 2026. Read [START_HERE](START_HERE.md) for version/source/release truth and [AGENTS](../AGENTS.md) before doing work. This is the **only active next-task list**; old milestone/task narratives are recoverable in Git history at `c6248a3`.

**DONE - isolated A5 long-invoice native PDF test:** Source print patch bdd50e1; schema-9 native acceptance d15d86d. Real Windows Tauri WebView2 55-line invoice + Packing Summary: **2 PASS, 0 FAIL, 16 SKIP**, seven A5 PDF pages, correct margins, all items visually present, totals once. Local ignored evidence: artifacts/printing-final/native-20261023-183852-4eaf7f3949e9471ab590df0fd06253b8/. Hindi/Gujarati PDF text extraction incomplete, visually present. Do not duplicate this source/QA work.

## Do next - ONE bounded action

**Owner hardware B&W A5 seven-page synthetic invoice print acceptance**: check visible item rows, repeat headings, packing summary continuation, readable Unicode and once-only Grand Total. Ask the owner before paper/physical print or printer setting changes. If blocked, leave hardware gate BLOCKED; separately obtain isolated VM and old baseline before any true 0.1.8-to-0.1.9 installer upgrade acceptance.

## Owner-requested next-release P1 (not implemented)

1. **Selectable monochrome A5 print templates:** preserve existing Classic, add A5 Standard/Packing Focus, Settings default and preview selection; keep all line items and packing rows readable over multiple pages. Require approved mockups and native A5 printer/PDF acceptance.
2. **Imported invoice corrections including invoice date:** audited and versioned safe edits retaining immutable legacy originals, invoice identity, receipts/allocations/adjustments and correct reports. **Do not unlock existing Rust/SQLite edit guards** until owner and reviewer approve rules for paid invoices, cutoff and cross-financial-year dates.

Details: [P1 scope and acceptance](NEXT_RELEASE_PRINT_AND_IMPORTED_CORRECTIONS.md).

## Open release gates

- Independent disposable NSIS/shortcut, GUI backup/restore/restart, real physical A5 printer output and 0.1.8-to-0.1.9 in-place upgrade remain open; older 4 BLOCKED installer tests are separate from the now-PASS isolated WebView2 PDF.
- Production signing/update distribution, wider rollout and customer hardware verification need new owner authorization.
- During controlled pilot, maintain off-device verified daily backups and daily financial reconciliation.

## Already delivered - do not duplicate

0.1.9 source includes F01–F09 billing/entry/numbering/Sales/Payment/report/print options, backup/isolated restore, historical unified import, and approved Excel/CSV UI. Earlier synthetic gate: 50 React / 22 Rust / 11 architecture tests PASS. Dell selected dataset: 16/16 financial consistency checks PASS. See [current evidence](START_HERE.md) and [feature selection historical record](OWNER_FEATURE_SELECTION_20261022.md).

**Not authorized by this task:** new application code, migration, installer, customer PC modification, GitHub `main` merge, cloud/OAuth or paid services. The reviewed documentation-cleanup **feature-branch push** was separately owner-approved.
