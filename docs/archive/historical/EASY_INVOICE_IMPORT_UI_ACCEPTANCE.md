# Easy Invoice and Old Data UI — Local Acceptance

**21 October 2026 — VERIFIED FOR FRONTEND AND SYNTHETIC BROWSER WORKFLOWS. NOT AN INSTALLED WINDOWS RELEASE.**

- Repo: `C:\dev\xl-billing-desktop`, branch `feature/ui-redesign`.
- Base before this task: `2827e7f2eb2b2b3daa8c6e81629409b43e055cfd`.
- Verified implementation commit: **`35e31c68416b4ed855ccb8f12a40387b403b183a`**.
- Work was done through ChatGPT/Remote Desktop Commander without starting Codex or consuming its quota. Only React presentation, its matching unit/E2E selectors, and navigation text changed. No Rust, SQLite, schema, migrations, financial service, invoice calculation or API contract changed.

## Simpler customer-facing English

- Invoice detail: **Edit Invoice**, **Invoice History**, **View Version**, **Back to Latest Invoice**, **Save Changes**, **Reason for Change**; messages for paid/cancelled/imported invoices explain what is allowed.
- Imported invoice: source IDs/batch/version remain accessible under **Original Import Details** instead of crowding the main customer view. Printed financial snapshots and exact saved amounts are unchanged.
- Edit continues only for an eligible unpaid, non-imported issued invoice. A reason is required, the former version and invoice number remain stored. A paid/imported invoice cannot be silently edited, and cancellation is an audited void, never physical deletion.
- Import: **Import Old Data**, **Choose Old Backup File**, **Old Backup File (JSON)**, **Last Date to Import**, **Check Backup & Preview**, **Choose Save Folder**, **Confirm Import**, **Old Data Imported Successfully**. Archived source records appear as **Old Import Records**.
- Compatibility is explicit: current legacy import supports the older Chrome JSON export that existing code validates; **Vyapar .vyb files are not supported**.
- Old-data import still preserves immutable source records, original business profiles, separate new destination, financial reconciliation, source checksums, explicit Party choice, independent opening approval, real-import owner acknowledgement and the required confirmation phrase `IMPORT INTO NEW PROFILE`. This is not one-click destructive overwrite.

## Verified evidence

| Check                                                                                                                                                            | Result                            | Local artifact                                                                                                                             |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Four focused React files (InvoiceDetail, LegacyMigration, LegacyArchive, App)                                                                                    | **20 PASS / 4 files**             | `artifacts/invoice-import-easy-20261021/focused-react-final.log`                                                                           |
| Full Vitest/React suite                                                                                                                                          | **217 PASS / 37 files, 0 fail**   | `artifacts/invoice-import-easy-20261021/full-react.log`                                                                                    |
| Synthetic Chrome E2E: invoice update/old print history, guarded cancellation, Party mapping, separate old-data import, invalid checksum rejection and navigation | **5 distinct PASS, 0 unresolved** | `artifacts/invoice-import-easy-20261021/browser-final.log` (4 PASS, 1 initial text-assertion fail) and `browser-import-rerun.log` (1 PASS) |
| TypeScript / ESLint / architecture / frontend build                                                                                                              | **PASS / PASS / 8 PASS / PASS**   | `artifacts/invoice-import-easy-20261021/quality-results.txt` and individual logs                                                           |
| Scoped Prettier and Git whitespace                                                                                                                               | **PASS**                          | Final local verification                                                                                                                   |

**Troubleshooting truth:** The first local unit run passed Invoice/Archive/App but five import tests failed because the new `(JSON)` label needed escaped regex parentheses; the corrected rerun passed 20/20. Initial browser launch failed due to accidental unrelated identifier changes in `ui-final-review.spec.ts`; that single test file was restored **exactly** from Git HEAD and one intended navigation label was reapplied. A subsequent Chrome five-case run passed four cases; the remaining case expected the old success heading, and passed on a targeted rerun after a test-only assertion update. Prior failures are retained; no production financial defect was found. Formatting was corrected. No fake native acceptance claim is made.

## Release constraints and follow-up

- The already-verified frozen **0.1.2** candidate (source `98a361b321e1c2a0b240552cacfd19dfc4bd4f9b`) **does not include** this Invoice/Import UI milestone or the previous simplified Backup UI commit `a771714`. Do not overwrite or relabel the frozen release EXE/NSIS.
- No new Windows native EXE, installation, upgrade, printer, fresh-OS, SmartScreen, display-scaling, actual customer data/import, backup restoration drill or pilot approval was performed here.
- Reusable historical Windows UI scripts still contain some old Invoice button selectors and should be adapted **in the next source-matched candidate's test milestone**. Historical 0.1.2 evidence/scripts remain unchanged now. This is known unverified coverage, not a production success.
- Untracked `XL_Billing_Legacy_JSON_Codex_Reference/` and `xl-billing-ui-reference/` stayed untouched. No GitHub push/merge/Actions, paid service, Drive/Sheets, password feature, updater, installer execution or changes to the owner's installed 0.1.1.
- Future Google Drive/Sheets/password and expanded paid-invoice correction workflows remain separately planned in `docs/FUTURE_UPDATE_BACKLOG.md`.

**ONE recommended next action:** owner reviews the final English wording for Backup/Invoice/Import in a synthetic browser preview and freezes the UI labels. Then prepare a **single new versioned candidate** including both UI milestones when the owner separately authorizes the next Windows release/VM acceptance. Do not duplicate earlier dashboard/search QA.
