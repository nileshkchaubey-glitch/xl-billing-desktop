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
- **Independent installed NSIS/shortcut, backup/restore/restart, physical A5 printer output and true 0.1.8 -> 0.1.9 in-place upgrade remain uncertified.** Isolated test-support WebView2 55-line PDF PASSED separately; it does not supersede four earlier BLOCKED installer checks. Reinstall + restore is not an in-place upgrade.
- Pilot safeguards: **verified off-device daily backup**, daily Sales/Payments/Outstanding reconciliation; pause a suspect financial workflow and preserve evidence. Same-disk snapshots do not cover disk loss.

**Native 55-line A5 QA PASSED (23 Oct 2026, isolated test-only):** Existing Packing Summary pagination source improvement bdd50e1; native schema-9 acceptance harness d15d86d. A real Windows Tauri WebView2 generated a 7-page A5 PDF from 55 saved synthetic lines with Packing Summary enabled: **2 PASS, 0 FAIL, 16 SKIP**. Independent PDFium review: A5 dimensions and margins PASS, table headings on item pages, all items visible, Grand Total once (INR 5,775). The long Item 55 prefix/ASCII suffix extract twice, but Hindi/Gujarati text extraction fails despite visible glyphs. QA-only EXE SHA256: 8eedcb40f7da70b6c8581c3deebb62501399c250ac3de8a07eb4eea119114b56; native PDF SHA256: 18e216e3f2cbe3942af495394710b1cca508ea9de80048f054342941c371ac00. Evidence: artifacts/printing-final/native-20261023-183852-4eaf7f3949e9471ab590df0fd06253b8/ (ignored, Dell only). Prior browser-only cases are historical. **This does NOT certify installed/customer hardware printing or an in-place upgrade.** Current 0.1.9 customer pilot remains frozen at source 3bbbb5d; no production installer built or installed.

## Next release and one immediate task

**Next-release owner P1, PLANNED (not implemented):** selectable professional monochrome A5 print templates with robust multipage invoice/packing summary; safely editing old imported invoices **including date** with versioned audit and preserved source/payment evidence. [Detailed owner-approved design direction](NEXT_RELEASE_PRINT_AND_IMPORTED_CORRECTIONS.md). Cloud sync, GST, inventory, purchases, accounting, AI and updater remain outside approved implementation scope.

**One next action:** owner-approved physical black-and-white A5 print review of the synthetic 55-line PDF for Unicode, legibility, page breaks and once-only totals. Do not change printer settings or consume paper without owner approval. Installed upgrade gate is separate.

**Where to go:** [Engineering rules](../AGENTS.md) | [Current tasks](TASKS.md) | [Release steps](RELEASE_PLAYBOOK.md) | [Architecture](ARCHITECTURE.md) | [Repository map](REPOSITORY_MAP.md) | [Documentation guide](DOCUMENTATION_INDEX.md).

Any new conflicting financial rule, file removal, product scope, release/build or permission requires **owner approval first**.
