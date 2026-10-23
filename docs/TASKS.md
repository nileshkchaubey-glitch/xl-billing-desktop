# Phase 0 / Phase 1A task board

## Current task board — 23 October 2026 (supersedes old Phase 0/1A forward instructions)

**LATEST OWNER INSTRUCTION — NO REPEATED QA:** Last verified clean source HEAD before this documentation update: `788c24a`. Already covered: offline backup/restore, PDF, CSV, completed F01–F09 and X01 approved. Gate 1 = **50 React + 22 Rust + 11 architecture tests PASS; typecheck/lint/build/native checks PASS** (evidence `docs/OFFLINE_RELEASE_GATE1_BACKUP_PDF_20261023.md`). Do **not rerun** these or run E2E/WebDriver, repeated Rust builds, Google OAuth or another broad feature audit unless relevant code has changed or a real defect appears. Earlier "do full R02a GUI scenario matrix next" is **superseded**; focus on packaging preparation and a single minimum customer-safety smoke only at the final release gate (verified local backup → isolated restore, A5 PDF, data-preserving install/upgrade), plus owner acceptance. No new installer, merge/push or customer data today. Future code changes receive only matching focused checks. **One next action:** review final release packaging prerequisites without building an installer yet.

**CURRENT OWNER APPROVAL — Offline-First Release Finalization:** Google Drive is excluded from the production UI and five production Tauri IPC commands at source \`edcb584\` (test-support retains paused cloud code). **Gate 1 QA COMPLETE:** 50/50 focused React, 22/22 focused Rust backup/recovery/PDF, 11/11 architecture, TypeScript/lint/frontend build/Windows native checks PASS. See \`docs/OFFLINE_RELEASE_GATE1_BACKUP_PDF_20261023.md\`. **NATIVE GUI backup→isolated restore and actual Save A5 PDF still pending**, plus genuine Windows 125% DPI, printing, clean upgrade and owner pilot. No installer, customer data, OAuth, push or merge. **One next task:** synthetic-native GUI backup/restore and PDF save QA without installer; final R01 + R08 last.

**LATEST — 23 October 2026:** Owner explicitly approved X01 Excel/CSV visual design on native synthetic screenshot; approval recorded, 125% actual DPI and release QA remain pending. **Proposed next separate-approval task:** X02 read-only Sales/Invoices list CSV export for spreadsheet use (not invoice XLSX import), after checking existing APIs. Do not start X02 without approval. No installer, OAuth, push/merge or customer data.

**Earlier owner directive:** Stop further Google OAuth/Cloud Backup attempts (Google HTTP 400 after WinHTTP fixes; see updated living handoff). New approved priority: simplify the Excel/CSV UI and shorten technical Settings guidance using supplied screenshots and `bill.xlsx` as **read-only references**; never import that workbook. Do not add anonymous Google Apps Script sync, GST, Purchases, Retail or full Excel invoice migration. No installer until owner separately approves.

**Source of truth:** clean `feature/f02-f04-integration`, audited pre-documentation HEAD `bdcd2e0`; inspected `git log -n 30 --oneline`, native Rust, React and `BillingApi`. Historical tasks below remain intact for context. No tests/builds run during this documentation-only audit.

| Code | Current state | Actual remaining work |
| --- | --- | --- |
| F01–F09 | **COMPLETED in source; release QA remains** | Sales/date/numbering/resize, payment workflow, A5-only options/packing summary, states, statement/receipt CSV, daily collections implemented in prior committed milestones. Do not restart. |
| B01, A03, C09 | **COMPLETED in source** | Existing audited Edit/Cancel actions repositioned, advisory Party rate alerts and Items/Parties CSV export. |
| U01 | **COMPLETED in source, Windows visual acceptance pending** | Colorful Edit Invoice modal committed at `ecde369`. No new installer until selected features complete. |
| X01 — Excel/CSV UX | **OWNER VISUAL APPROVED — 73bb64e, 4206796; actual 125% Windows DPI/release QA pending** | Colorful CSV cards at native 1366×800 outer passed visual QA; 1093×650 CSS-space stress stacked cards without clipping. Fixed nav highlight/aria-current, 10/10 focused tests + TS/lint/architecture 9/9/build PASS. **OS remained 100% DPI; actual 125% NOT verified.** Workbook format reference only, no data imported; cloud remains paused. Evidence: `docs/EXCEL_CSV_WINDOWS_VISUAL_QA_20261023.md`. |
| C10 | **SOURCE COMPLETE — a5cc207** | Existing CSV preview now has explicit review/confirmation and atomic Rust Apply with immutable audit revision checks, batch rollback, paise safety and synthetic tests: Rust 6/6 new + 3/3 existing; React CSV 9/9, App/Settings 12/12; TS/lint/architecture/native compile-only PASS. Actual installed Windows UI acceptance deferred to final release. |
| B05 | **SOURCE COMPLETE — 39c08a2; Windows runtime acceptance pending** | Windows WebView2 native offline A5 PDF export for current saved Invoice (including old revisions), saved Receipt and snapshot-complete Party Statement; native Save dialog, output PDF validation, non-overwriting safe file write, Explorer reveal for manual sharing. Rust 3/3 safety tests, 35/35 focused UI/regression tests, TS/lint/architecture/native check/frontend build PASS. Printer/Windows-generated PDF layout awaits final installer acceptance. |
| S01 | **SOURCE COMPLETE — 11e9ce0; native Windows acceptance pending** | Native exact read-only SQLite full-eligible-invoice 7/30-day quantity/revenue ranking without 150-invoice cap, stable sorting and Show all; saved non-cancelled invoice lines and mapped verified active legacy snapshot lines, unresolved excluded with visible count. Rust synthetic 4/4 incl 180 invoices/imports, focused React 17/17, TS/lint/architecture 9/9/native compile/bridge/frontend build PASS. |
| C01 | **SOURCE COMPLETE — 2fe8a7c; live OAuth HTTP 400, PAUSED BY OWNER** | Optional Settings Google Connect/Check/Disconnect; browser Desktop OAuth with loopback PKCE/state; only `drive.file`; native WinHTTP; refresh token only Windows Credential Manager; offline-safe local status and checked local deletion/remote revoke attempt. Rust security 4/4, React Settings 9/9, TS/lint/architecture 9/9/native check/frontend build PASS. **No real Google Client ID/consent activated; owner Cloud setup required** (`docs/GOOGLE_DRIVE_CONNECTION.md`). |
| C03 | **SOURCE IMPLEMENTED — bf48236; synthetic tests PASS; LIVE OAuth/Drive PAUSED BY OWNER** | User-consented verified SQLite snapshot → portable AES-256-GCM/PBKDF2-HMAC-SHA256 passphrase envelope → Drive v3 resumable encrypted upload → remote ciphertext re-download SHA-256/length/identity verification before success; no automatic sync. 2/2 Rust cipher tests, 3/3 Rust backup/synthetic-SQLite tests, 13/13 React/Settings tests, native/bridge compile, TS/lint/architecture 9/9/frontend build PASS. **128 MiB package maximum; no customer-facing cloud Restore/Decrypt UI.** Google Desktop OAuth Client ID/synthetic live cloud upload not yet available/authorized; keep local backups. Read `docs/GOOGLE_DRIVE_BACKUP.md`. |
| R01, R08 | **BLOCKED BY OWNER-ORDER** | **Exactly one final installer/build and final safe disk cleanup only AFTER all five features finish and are documented.** |
| R02–R09 (other release QA) | **PENDING ACCEPTANCE** | Financial/backup/migration/print/DPI/security/pilot and merge/push gates require their own owner decisions. Do not treat prior focus/unit/build as customer release approval. |
| F10/F11/F12+, C04+, inventory/GST | **FUTURE/NOT SELECTED HERE** | Remain deferred; no implementation authorized by the five-feature request. |

**C01/C03 synthetic verification (22c2889):** C01 Rust OAuth 4/4, encryption 2/2, C03 provider-protocol/synthetic database 6/6, Windows native check/bridge/rustfmt/Git diff PASS; unauthenticated Google API reachable (HTTP 401). **No Desktop OAuth Client ID configured and no isolated test user available**; no live Google upload/download. See `docs/GOOGLE_DRIVE_SANDBOX_ACCEPTANCE_20261023.md`.

**Work order (C10, B05, S01, C01, C03 all source-implemented):** No further selected feature implementation without a new owner decision. **NEXT proposed approval:** isolated synthetic Google Cloud Desktop OAuth setup + live Google OAuth/Drive upload and SHA-256 roundtrip acceptance, and owner decision on missing cloud Restore/Decrypt UI. Only then consider one final R01 installer/Windows financial-visual QA followed by authorized R08 disk cleanup. **No Windows installer, real account connection, disk cleanup, GitHub push/merge, customer data or E2E/WebDriver during these source milestones.**

---


This is the work breakdown, not the verification ledger. [VERIFICATION.md](VERIFICATION.md) records actual commands and results. The lead must update milestone status from integrated evidence before handoff.

| ID    | Task                             | Acceptance                                                                                 | Stage |
| ----- | -------------------------------- | ------------------------------------------------------------------------------------------ | ----- |
| P0-01 | Establish target and branch      | New `xl-billing-desktop`, isolated feature branch; no legacy write                         | 0     |
| P0-02 | Inspect read-only business rules | Pinned commit, source/test references, no private data                                     | 0     |
| P0-03 | Architecture and contracts       | Layer boundaries; paise/quantity/date rules; normalized schema; risks                      | 0     |
| P0-04 | Public workflow research         | Dated URLs; observed content versus blocked/unverified claims                              | 0     |
| P0-05 | Reproducible tooling and CI      | Lockfiles; type/lint/unit/Rust/E2E/build commands; no deploy action                        | 0     |
| A-01  | Masters                          | Business, Party and Item quick-create with repeated backend validation                     | 1A    |
| A-02  | Exact invoice maths              | Blank/numeric Packs, unit precision, half-up, discounts, overflow rejection                | 1A    |
| A-03  | Atomic service                   | Number, invoice/lines, initial receipt/allocation, audit, draft removal in one transaction | 1A    |
| A-04  | Duplicate/retry safety           | One saved invoice for repeated request; changed payload conflict rejected                  | 1A    |
| A-05  | Desktop entry                    | Keyboard party/item selection, last-rate fallback, stable row focus, visible totals/save   | 1A    |
| A-06  | Draft recovery                   | Debounced SQLite draft; resume/discard; no draft serial reservation                        | 1A    |
| A-07  | List/detail/print                | Saved immutable values reopen and match print preview                                      | 1A    |
| A-08  | Verification evidence            | Exact command output, screenshots and limitations; no false Windows claim                  | 1A    |
| A-09  | Reviewable delivery              | Focused commits and draft PR when remote capabilities permit; no merge                     | 1A    |

The next scope expansion requires review: independent Payment-In, reversals, edit/cancel, reports, automatic backup/restore, real migration, Windows release and business cutover are not implied by completion of the above tasks.

## Integrated milestone status

Phase 0 architecture, read-only reference inspection, accessible public-text research, scaffolding and test-only CI are complete. The Phase 1A invoice vertical slice is implemented and locally verified through Rust/SQLite tests, React tests, browser-to-Rust E2E, screenshots/PDF checks and native Linux business-setup IPC smoke. See VERIFICATION.md for exact results. Remote CI and Windows acceptance remain separate gates. Do not expand into Phase 1B before owner review.
