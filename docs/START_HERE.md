# XL Billing Desktop - Current status

**Owner-confirmed: 23 October 2026.** This is the single current-state entrypoint; always verify live branch, HEAD, installed build, worktree status and active Codex work rather than assuming this page auto-updates.

| Field                                         | Current verified status                                                                  |
| --------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Repo                                          | `nileshkchaubey-glitch/xl-billing-desktop` (private)                                     |
| Local worktree                                | `C:\dev\xl-billing-integration`, `feature/f02-f04-integration`                           |
| Frozen **0.1.9 application source**           | `3bbbb5db37965c4ce56250065aff2b2fe26fe667`                                               |
| Last pre-cleanup **documentation Git commit** | `c6248a38fc8da4b513b08da53e092c42eb6e7d20`                                               |
| Database schema                               | 9, versioned SQLite migrations                                                           |
| Release status                                | **Owner-approved controlled customer live pilot; not unrestricted production-certified** |
| Current owner-PC installation                 | Dell `0.1.9`; customer `0.1.9` owner-reported                                            |

The original source and installer have **not** changed during documentation-only commits. The other worktrees (`C:\dev\xl-billing-desktop`, `C:\dev\xl-billing-f02`, `C:\dev\xl-billing-f04`) are separate; do not overwrite other agents' work. GitHub `main` may be older than this integration branch. A GitHub push does not update a customer installation.

## Implemented in 0.1.9

Offline Tauri 2 / React / TypeScript / Rust / SQLite billing; keyboard-first New Sale, Party/Item search and recent rates, blank Packs = Open Box, exact Rust paise calculations, atomic invoice numbering/save/idempotency, drafts/restart, Sales, Payment-In and outstanding, guarded modern invoice amendments/cancellation, unified imported invoices/payments, audits/reports, verified **local** backup and isolated restore, A5 invoice/PDF/packing-summary toggle, and Excel/CSV master workflows. The usual offline build excludes Google Drive production UI and IPC.

## Verified evidence and remaining risks

- Owner reports customer legacy import, initial billing, balance reconciliation, A5 black-and-white printing and backup/recovery **PASS**; customer machine itself was **not independently tested** here.
- On owner-approved **Dell test data**, a read-only SQLite online backup showed `integrity_check=ok`, **0 FK violations**, **16/16 targeted finance checks PASS**, **185/185 imported snapshot hashes valid**; original profile unchanged. Dell app was **closed manually**; no demonstrated crash. [Dell audit](OWNER_019_APPROVAL_DELL_DATASET_AUDIT_20261023.md).
- Earlier offline build/source gate: **50 React / 22 Rust / 11 architecture PASS**, with source-specific typecheck/lint/build/native checks recorded [here](OFFLINE_RELEASE_GATE1_BACKUP_PDF_20261023.md); those suites were **not rerun** for documentation cleanup.
- Frozen 0.1.9 **unsigned NSIS** installer SHA-256: `f723530f02fd8f2c47f6e0df63e2e28dca18dd530938c8db0fb04268e4a80d29`. Dell installed EXE differs from standalone EXE only in the three-byte Tauri NSIS bundle marker `NSS` vs `UNK`, not observed financial code.
- **Independent clean Windows NSIS/shortcut, native backup/restore/restart, actual A5 long-invoice PDF, and true 0.1.8 -> 0.1.9 in-place upgrade are not yet certified** (previous disposable release check: **4 BLOCKED**). Owner uninstall/reinstall + recovery is **not** in-place upgrade QA. Installer needs WebView2/VC++.
- Pilot safeguards: **verified off-device daily backup**, daily Sales/Payments/Outstanding reconciliation; pause a suspect financial workflow and preserve evidence. Same-disk snapshots do not cover disk loss.

**Local source checkpoint (not installed or released):** Commit `bdd50e1311cdf8804f0ca7ede877e9a1931ec42d` changes only the **existing opt-in A5 Packing Summary** to readable monochrome bordered rows, long-text wrapping and row-level page breaks. Focused React print checks **5/5 PASS** (55 saved lines, unchanged totals), TypeScript/scoped lint/architecture/Prettier **PASS**. Native WebView2 A5 PDF/physical printing with 50+ packing lines **BLOCKED / not executed**; do not claim print acceptance or a new selectable template. Current installed pilot 0.1.9 remains built from `3bbbb5d`. Do not duplicate this source implementation; next action remains the isolated native A5 print check.

**23 October — focused A5 print QA (browser PASS; native BLOCKED):** On branch `feature/f02-f04-integration`, HEAD `95aa71900a7fcd27934577dcac124d03d1be9356` (print source `bdd50e1`), Windows Edge generated synthetic PDFs from the **actual React `InvoiceDocument` + current CSS** for 1/15/30/55 lines: **1/2/4/6 A5 pages**. Independent PDFium geometry/text check: correct A5 pages/margins, every item present twice (table + opt-in packing), repeated item-table headings on relevant pages, Grand Total once, no extracted text outside bounds. **Open:** Gujarati text extraction was incomplete despite visible glyphs; in the 55-row rendering, totals move to a sparse sixth page. **This is NOT Tauri WebView2 or physical-printer acceptance.** Native remains BLOCKED because no source-matched acceptance EXE/bridge or signed EdgeDriver is available, and historical runner expects schema 7 versus actual schema 9; do not reuse old 40-line PASS for current patch. Ignored local evidence: `artifacts/a5-next-task-synthetic-20261023/`. Installed 0.1.9/customer data untouched. **One next action:** obtain owner approval for isolated QA-only test-support build/driver and targeted schema-9 harness compatibility, then run real WebView2 A5 print verification.

## Next release and one immediate task

**Next-release owner P1, PLANNED (not implemented):** selectable professional monochrome A5 print templates with robust multipage invoice/packing summary; safely editing old imported invoices **including date** with versioned audit and preserved source/payment evidence. [Detailed owner-approved design direction](NEXT_RELEASE_PRINT_AND_IMPORTED_CORRECTIONS.md). Cloud sync, GST, inventory, purchases, accounting, AI and updater remain outside approved implementation scope.

**One next action:** focused native A5 long-invoice/Packing Summary PDF acceptance on a **disposable copy** of the owner-approved Dell data or synthetic fixtures. The independent installer/in-place-upgrade release gate remains separate.

**Where to go:** [Engineering rules](../AGENTS.md) | [Current tasks](TASKS.md) | [Release steps](RELEASE_PLAYBOOK.md) | [Architecture](ARCHITECTURE.md) | [Repository map](REPOSITORY_MAP.md) | [Documentation guide](DOCUMENTATION_INDEX.md).

Any new conflicting financial rule, file removal, product scope, release/build or permission requires **owner approval first**.
