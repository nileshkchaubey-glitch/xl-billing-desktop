# XL Billing Desktop - Current status

**Owner-confirmed: 24 October 2026.** **0.1.9 Classic A5 physical printing was personally tested and approved by the owner on the customer PC.** This acceptance does NOT extend to the separate 0.1.10 Premium Compact design. This is the single current-state entrypoint; always verify live branch, HEAD, installed build, worktree status and active Codex work rather than assuming this page auto-updates.

| Field                                         | Current verified status                                                                  |
| --------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Repo                                          | `nileshkchaubey-glitch/xl-billing-desktop` (private)                                     |
| Local worktree                                | `C:\dev\xl-billing-integration`, `feature/f02-f04-integration`                           |
| Frozen **0.1.9 application source**           | `3bbbb5db37965c4ce56250065aff2b2fe26fe667`                                               |
| Latest **0.1.10 owner-test candidate source** | `2bdeb8ddd54c6505da48a6f66be7cdc39d5c46b8` (built, not installed)                        |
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
- **0.1.9 Classic A5 customer physical printing: owner PASS / DONE — do not repeat without a new defect.** Independent installer/shortcut, backup/restore/restart and true in-place upgrade certification remain separate. **0.1.10 Premium Compact customer physical printing: NOT approved.** Earlier synthetic WebView2 55-line PDF PASS and installer 4-BLOCKED evidence concern separate scopes. Reinstall + restore is not an in-place upgrade.
- Pilot safeguards: **verified off-device daily backup**, daily Sales/Payments/Outstanding reconciliation; pause a suspect financial workflow and preserve evidence. Same-disk snapshots do not cover disk loss.

**Native 55-line A5 QA PASSED (23 Oct 2026, isolated test-only):** Existing Packing Summary pagination source improvement bdd50e1; native schema-9 acceptance harness d15d86d. A real Windows Tauri WebView2 generated a 7-page A5 PDF from 55 saved synthetic lines with Packing Summary enabled: **2 PASS, 0 FAIL, 16 SKIP**. Independent PDFium review: A5 dimensions and margins PASS, table headings on item pages, all items visible, Grand Total once (INR 5,775). The long Item 55 prefix/ASCII suffix extract twice, but Hindi/Gujarati text extraction fails despite visible glyphs. QA-only EXE SHA256: 8eedcb40f7da70b6c8581c3deebb62501399c250ac3de8a07eb4eea119114b56; native PDF SHA256: 18e216e3f2cbe3942af495394710b1cca508ea9de80048f054342941c371ac00. Evidence: artifacts/printing-final/native-20261023-183852-4eaf7f3949e9471ab590df0fd06253b8/ (ignored, Dell only). Prior browser-only cases are historical. **This synthetic test does not independently establish customer physical acceptance or upgrade compatibility.** The owner separately approved physical **0.1.9 Classic** printing on the customer PC. Installed 0.1.9 remains frozen at source `3bbbb5d`; a separate 0.1.10 owner-test installer exists but is not installed.

## Next release and one immediate task

**24 October 0.1.10 owner-test candidate — BUILT, not installed or customer print-approved:** Source `2bdeb8ddd54c6505da48a6f66be7cdc39d5c46b8` contains selectable Classic / Compact Wholesale A5 (initial source `3d2cca7`, Premium refinement `f7a7a2b`). Classic remains default. The Premium template prints saved `finalQty` as Qty, with opt-in Packing Summary listing **Parcel(s) + Item name** and **Total Packed Units**. The unsigned NSIS installer already exists at `apps/desktop/src-tauri/target/release/bundle/nsis/XL Billing_0.1.10_x64-setup.exe`, SHA-256 `8cd6e899c7bc48df5f6fd8168c8f5a1798ab93c9186851d280e5a2526a9be30b`. This is NOT an installed customer release. Rust/SQLite/financial rules and current 0.1.9 pilot remain unchanged. Imported/date correction remains unsupported. **On 24 October 2026 the owner cancelled the former next-release P1 plan: do not implement extra templates, Settings defaults or imported-invoice edits.**

**Earlier Compact browser verification, before the final Premium refinement (24 Oct):** 20 focused React tests PASS; nine Classic markup comparisons PASS; TypeScript, scoped lint/format, architecture and frontend Vite bundle PASS. Using the actual React invoice renderer and Windows Edge, identical synthetic A5 data yielded Classic 19/55 items = 3/6 pages; Compact = 1/3 pages (19 normal descriptions; 55 includes a long Hindi/Gujarati description). PDFium checked A5 dimensions, text bounds, all item rows, packed-only summary and Grand Total once. Ignored Dell evidence: artifacts/compact-wholesale-qa/ and artifacts/classic-control-qa/. These are BROWSER PDFs, not the changed source's native Tauri/WebView2 acceptance. Unicode copy/search extraction and physical A5 paper legibility are still open.

**One next action:** Review any existing **0.1.10 Premium Compact** source-matched native print/installer QA evidence, then request approval only for a genuinely missing focused gate. **Do not repeat owner-approved 0.1.9 Classic customer printing.** No new installer, customer installation or GitHub push is authorized by this documentation update.

**Where to go:** [Engineering rules](../AGENTS.md) | [Current tasks](TASKS.md) | [Release steps](RELEASE_PLAYBOOK.md) | [Architecture](ARCHITECTURE.md) | [Repository map](REPOSITORY_MAP.md) | [Documentation guide](DOCUMENTATION_INDEX.md).

Any new conflicting financial rule, file removal, product scope, release/build or permission requires **owner approval first**.
