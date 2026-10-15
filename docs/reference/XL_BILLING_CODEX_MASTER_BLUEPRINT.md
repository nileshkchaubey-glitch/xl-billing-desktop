# XL Billing — Codex Master Blueprint and Execution Prompt

**Document date:** 15 October 2026  
**Project:** XL Billing — Windows-first, offline-first billing and future accounting application  
**Intended executor:** OpenAI Codex, working as a senior software architect and full-stack engineering team  
**Status:** Development specification, **not** a claim that software has been implemented or tested.

---

## 0. MANDATE TO CODEX — READ FIRST

You are the **lead architect, desktop engineer, full-stack engineer, UX engineer, QA lead, and data-safety owner** of this project. Your job is to **implement** a reliable billing system, not merely generate mockups or an impressive-looking frontend. Act autonomously on reversible engineering decisions, document them, and use agent delegation when the environment supports it.

**Core objective:** Deliver a fast, reliable, professional **Windows desktop billing application** for a small Indian wholesale business, inspired by the efficient workflows of Vyapar, with an independent design and original code. Build **Phase 1 — Sales Invoice Entry and Receivables** first; provide an architecture for purchasing, GST, inventory, full double-entry accounting, and optional mobile reporting later. 

### Absolute non-negotiable instructions

1. **Do not modify, reset, migrate, deploy, merge, force-push, or access the user's live business data without explicit approval.** Do not overwrite any existing billing program. Work in an isolated feature branch using synthetic test data.
2. The intended new-development repository, based on the owner's previous direction, is `https://github.com/nileshkchaubey-glitch/billing-2`. **First verify repository access and current instructions.** Treat `https://github.com/nileshkchaubey-glitch/Xl-billing` and its GitHub Pages deployment as **legacy/live, read-only references**. Never assume a new-repo instruction grants permission to rewrite the old repo. If a repository is inaccessible or the target is ambiguous, **stop before any remote write** and provide exact steps to resolve it.
3. Preserve the user's existing Fast Invoice Entry behavior: **blank Packs = open box, Final Qty = Qty; numeric Packs = number of parcels, Final Qty = Packs × Qty**. These quantities are for billing purposes, not inventory deductions in Phase 1.
4. **GST calculation, tax declarations, stock management, e-invoicing, and advanced accounting are OUT OF SCOPE for Phase 1.** Architecture must be extensible, but do not half-implement regulated accounting/tax features. Do not label a tax-excluded document as a legally compliant GST tax invoice. Document that tax-compliant invoicing must be validated before live use where legally required.
5. **English** in source code, comments, identifiers, UI, tests, developer documentation. Supply a simple owner guide; short Hindi explanation is acceptable only in communication with owner if requested.
6. **No Supabase, cloud database, SaaS API, network dependency, subscription, or paid service** for the initial build. Local SQLite is the source of truth. Do not use Google Drive, OneDrive, or GitHub as a transactional database; these may receive independently generated backup files.
7. No guesswork disguised as verification. Every claimed passing test must have command, real output, and environment recorded. Report anything unverified.
8. Keep work reviewable: small commits, clear issue/task IDs, automated checks, and a draft PR. **Do not merge** without owner approval.
9. Do not execute or reverse-engineer third-party proprietary installers. An uploaded Vyapar `.exe` is **not** proof that its UI was inspected. Use public documentation, lawfully provided screenshots, and owner-described workflows for comparison. Do not copy trademarked graphics, source code, or pixel-identical UI.
10. Prioritize **data safety, accurate invoices/payments, keyboard performance, backup/restore, and printing** over extra features.

---

## 1. BUSINESS USE CASE AND RELEASE SCOPE

- Primary user: one owner/operator on a Windows desktop, approximately **10–15 invoices/day**.
- Typical invoice: **1–5 items**; approximately **150 parties** and **300 items** initially; architecture must support much larger records without browser-localStorage quotas.
- Currency: Indian rupees; presentation uses `en-IN` grouping and `₹`; money internally represented in **integer paise (64-bit signed, checked for overflow)**.
- Dates: calendar dates stored as ISO `YYYY-MM-DD`, displayed as `dd/MM/yyyy`; business reporting defaults to **Asia/Kolkata**. FY extends from **1 April to 31 March**.
- User needs: rapid sales entry, repeat customer rate lookup, customer payments, outstanding amounts, invoices/PDFs/printouts, a dependable backup, essential reports.
- Desktop support: Windows 10/11, initially optimized for **1366×768** and **1920×1080**; adapt gracefully to narrower screens for future mobile reporting.
- The app should remain useful with no internet connection after installation.

### Scope matrix

| Capability | Phase 1 | Later |
|---|---:|---:|
| Business profile, settings, parties, item master | YES | Extend |
| Fast desktop sale invoice (create, search, edit safely, cancel) | YES | Extend |
| Packs × Qty, column customization, last price | YES | Extend |
| Payment-In, allocation to invoices, party outstanding | YES | Extend |
| Dashboard, sales register, outstanding, party statement | YES | Extend |
| A4/A5 print and PDF, company header | YES | Extend |
| Automatic backups, validated restore, export | YES | Extend |
| Audit history, input validation, search, keyboard shortcuts | YES | Extend |
| GST/CGST/SGST/IGST, HSN tax calculation, filings | NO | Phase 2 |
| Purchase bills, inventory movements, low-stock, stock valuation | NO | Phase 2 |
| Expense tracking, cash/bank reconciliation, double-entry GL/P&L | NO | Phase 3 |
| Multi-user sync, browser/mobile remote access | NO | Phase 4 |
| Cloud sync, paid hosting, WhatsApp API, OCR/AI | NO | Evaluate later |

**The word "accounting" in Phase 1 means customer receivables and recorded payment movements, not a certified/general-ledger accounting system.** Avoid fake balance sheets, profit calculations without purchase cost, or GST statements.

---

## 2. RESEARCH-BASED WORKFLOW REFERENCE

Study these public Vyapar descriptions, document observed behaviors versus assumptions, then implement an **original interface** optimized for this user's wholesale billing:

1. Offline Sale flow: open Sale, select Party and Items, save, print/share. https://vyaparapp.in/guides/how-to-make-bills-offline-in-vyapar
2. Payment-In flow: select customer, payment mode, amount, update ledger. https://vyaparapp.in/guides/how-does-automated-bookkeeping-work-in-vyapar
3. Invoice customization: A4/A5, column visibility, regular/thermal printing options. https://vyaparapp.in/guides/how-to-customize-your-invoice-in-vyapar
4. Discounts: invoice-level/item-level preferences and summary. https://vyaparapp.in/guides/how-to-add-discounts-in-vyapar
5. General ledger/sidebar concepts: Sales, Parties, Items, Reports, Settings. https://vyaparapp.in/free/small-business-accounting-software/ledgers

Write `docs/VYAPAR_WORKFLOW_RESEARCH.md` with:
- Screens/flows observed from public sources, dated citations.
- Behaviors verified against actual screenshots (if available).
- Features not verified (do not invent exact Vyapar keyboard shortcuts, screens, or pricing).
- Proposed XL Billing improvements, grouped into Must/Should/Later.
- Screenshot references, without reproducing proprietary assets inside the application.

**Borrow the interaction concepts, not the interface implementation or brand identity.**

---

## 3. TECHNICAL ARCHITECTURE — FINAL DECISION

### Approved initial stack

- **Tauri 2** desktop shell (Windows; WebView2) with Rust backend commands.
- **React + TypeScript + Vite** frontend.
- **Tailwind CSS + shadcn/ui** as the design-system foundation; use controlled, accessible components rather than uncontrolled third-party widgets for numeric invoice entries.
- **SQLite** in an OS-appropriate app-data directory, via `rusqlite` in Rust; all database writes and business commands must go through a **Rust service layer**. Use SQL migrations and typed DTOs shared by contract, not ad hoc frontend SQL. The Tauri SQL plugin may be evaluated but **must not grant unrestricted mutation privileges directly to arbitrary UI components**.
- **Zod** in the frontend for immediate feedback; repeat all business-critical validation in Rust before persistence.
- **Vitest + React Testing Library + Playwright** for frontend/unit/E2E; `cargo test` for Rust domain, DB, backup, migration, and numeric invariants.
- **ESLint, TypeScript strict mode, formatting, migrations, audit log** mandatory.

### Logical dependency rule

`UI -> typed IPC adapter -> Rust application services -> domain rules -> repository interfaces -> SQLite`

- The UI must **not** calculate the authoritative invoice grand total or write SQL.
- Display a client-side preview using the same documented money policy; the Rust backend recalculates and validates all stored totals.
- The SQLite data model must be normalized. Never store the entire business as a JSON blob or only in `localStorage`.
- No HTTP server is needed for Phase 1. Future mobile reporting must use a **separate authenticated, explicitly enabled API/sync gateway** with read-only/report permissions where possible. It is impossible to view data remotely from a powered-off/offline desktop without a sync destination; document this constraint clearly.

### Proposed monorepo layout

```text
xl-billing/
  README.md
  package.json
  package-lock.json
  apps/
    desktop/
      index.html
      vite.config.ts
      src/
        app/                  # routes, app shell, DI, error boundaries
        features/
          invoice-entry/     # keyboard-first editor, price, packs UI
          invoices/          # listing, search, detail, cancellation
          payments/          # Payment-In and allocations
          parties/           # customer master + receivables statement
          items/             # item master and lookup
          reports/           # dashboard, sales, outstanding
          settings/          # column presets, printer, business profile
          backup/            # backup and restore UX
        components/           # reusable forms, table, dialogs
        design-system/        # tokens, typography, spacing
        services/             # typed IPC application facade
        hooks/
        lib/                  # formatting, keyboard, UI-only helpers
        test/
      src-tauri/
        Cargo.toml
        tauri.conf.json
        capabilities/
        migrations/           # numbered and idempotent where appropriate
        src/
          main.rs
          lib.rs
          commands/           # DTO boundary, invoke handlers
          application/        # use cases, transaction orchestration
          domain/
            billing/
            payments/
            parties/
            items/
            numbering/
            money/
          infrastructure/
            sqlite/
            backup/
            printing/
            clock/
          security/
        tests/
  packages/
    contracts/                # generated/manual typed IPC DTO schemas
    ui/                       # optional shared design components
  tests/
    e2e/
    fixtures/                 # synthetic ONLY
    performance/
  docs/
    ARCHITECTURE.md
    DATA_MODEL.md
    VYAPAR_WORKFLOW_RESEARCH.md
    DECISIONS.md
    UX_SPEC.md
    SHORTCUTS.md
    MIGRATION_STRATEGY.md
    BACKUP_AND_RESTORE.md
    VERIFICATION.md
    OWNER_GUIDE.md
    KNOWN_LIMITATIONS.md
    PHASE_ROADMAP.md
  .github/workflows/quality.yml  # test-only checks; no deploy
```

Adjust small folder names if necessary; preserve **domain boundaries** and explain every deviation in `docs/DECISIONS.md`. Avoid excessive dependency count and abstraction layers unrelated to actual features.

---

## 4. PHASE 1 PRODUCT UX — DESKTOP-FIRST

### Navigation / layout

- Sidebar: **Dashboard, New Sale, Sales, Payment-In, Parties, Items, Reports, Settings, Backup**.
- Main workspace: clean page title, search/filters where relevant, compact tables, clear active state.
- Global actionable status: last backup time; unsaved changes; error banner if database/backup unavailable.
- New Sale page gets maximum horizontal space; do not bury Save & Print behind menus.
- Design language: light neutral surfaces, subtle separators, readable type, strong focus states, minimal ornamentation. This is a business entry tool, not a marketing dashboard.
- Use simple English terminology consistently: **Party**, **Item**, **Packs**, **Qty**, **Final Qty**, **Rate**, **Amount**, **Received**, **Balance**.

### Exact New Sale experience

1. Open New Sale. Cursor automatically focuses Party.
2. Party name autocomplete matches recent and partial text, supports arrows/Enter, and optional safe **Add New Party** without losing the draft. Show prior outstanding balance and previous rates without stalling entry.
3. Invoice metadata: bill number, bill date (IST local), due date (optional), optional reference/notes.
4. Item grid (configurable columns): **Item**, **Brand (optional)**, **Packing (optional)**, **Packs**, **Qty**, **Final Qty (read-only)**, **Unit**, **Rate**, **Amount**, row actions.
5. Selecting an item pre-fills applicable last customer-specific rate if valid; otherwise master sale rate. User can override rate on this invoice.
6. **Blank Packs = Open Box**: final quantity is `Qty`, even if brand/packing columns are hidden.
7. **Numeric Packs = Parcel Count**: require positive **integer Packs**; final quantity is `Packs * Qty`; label Qty's meaning clearly as quantity **per pack** when Packs has a value. Final Qty is display-only; Rate is **per final unit**; Amount = `Final Qty × Rate` rounded to paise.
8. Preserve decimal Qty for weight/volume units, with unit-based precision constraints (for pieces, configurable integer precision). Reject negative, NaN, Infinity, exponential abuse, and values that overflow currency or quantity limits.
9. Enter on the last editable column creates/focuses the next item row. Up/down/Enter choose autocomplete results. Mouse-wheel must not silently alter numerical values.
10. Summary: line subtotal, invoice-level discount (amount OR %, never ambiguous), grand total, received now, due balance. No GST line or implicit tax charges in Phase 1.
11. Show **Save**, **Save & Print**, **Cancel/Back** always visible in a sticky footer, with explicit success/failure feedback.
12. On save, server-side validation runs; one atomic DB transaction writes invoice, lines, optional initial payment, number reservation, audit event. The form only clears on confirmed success.
13. Print creates a clean A4/A5 document, without unwanted app chrome. Reprint via Sales list.
14. On edit, preload original details, respect immutable ID and numbering, display an audit event and do not silently alter already applied payments. Cancelled invoices cannot be modified. Restrict changing invoice total below amount already paid.
15. Safe working draft is persisted separately with debounce; crash/restart prompts to resume; a successful save clears the draft. Unsaved state asks before navigation away.

### Settings — Fast Invoice Entry

- Column visibility: Brand, Packing, Packs, Qty, Unit, Rate, Amount; **Final Qty remains visible whenever Packs mode is enabled**; Item mandatory, final amount always visible.
- Reorder columns (within safe constraints), remember compact/comfortable row density, set tab/Enter progression, choose default Save action and print preference.
- `Packs` can be disabled for a shop that only sells loose quantities; **hiding Packs cannot reinterpret or alter legacy saved line quantities**.
- Saved invoice lines include an immutable snapshot of entered `packs`, `qtyPerPack`, `finalQty`, `rate`, `amount`, item label/unit snapshot; changing settings or masters later does **not** change historical totals/printouts.
- Hide noisy instructional notes after first use; show concise contextual help from a `?` key or Help button instead.

### Keyboard shortcuts — proposed (validate on Windows)

| Action | Proposed shortcut |
|---|---|
| New Sale | Alt+S (only if does not conflict with native menus) |
| Focus Party | F2 |
| Add/focus next item | Enter on last editable cell |
| Save | F8 |
| Save & Print | F9 |
| Cancel modal | Esc |
| Show shortcuts | ? |

Avoid overriding OS/browser reserved shortcuts; show shortcut badges and a searchable Help dialog.

### Party, Item, Payment-In, list and report UX

- **Party:** quick-create with required name; optional phone/address; recent transactions; opening balance only if explicitly input and documented; duplicate warnings and archive (not silent hard delete).
- **Item:** name, SKU/code optional, base unit, sale rate, brand/packing as non-mandatory metadata, optional inactive flag. GST/HSN fields may be reserved in a non-active extension table, but no taxation calculation in this phase.
- **Payment-In:** select party; show open invoices; enter date, amount, method (Cash/Bank/UPI/Other), reference, notes; **allocate to specific invoice(s)** deterministically and display allocation preview. Do not assume a credit/advance facility in Phase 1. Refuse overpayment and allocations exceeding open balance; reversal rather than untracked deletion.
- **Sales register:** keyword search, party filter, dates, status, safe pagination/sort, compact rows, edit/open/print/cancel actions. Totals are calculated over all filtered records, not just visible page.
- **Reports:** today's/month's sales, received payments, outstanding receivables, unpaid invoices, party statement and sales register; all reports derive from authoritative DB queries and reconcile to invoice/payment detail.
- **Invoice print:** business identity, customer, date/number, item table, quantities, rates, discounts, total, paid and balance, optional terms/signature; optional logo; A4/A5 templates. A document is not represented as a GST-compliant tax invoice until Phase 2 is explicitly implemented and validated.

---

## 5. DATA MODEL — NORMALIZED, EXTENSIBLE

Create actual versioned SQLite migrations. Initial tables (names illustrative):

```text
businesses:
  id PK, name, address, phone, state, currency, timezone, created_at, updated_at

parties:
  id PK, business_id FK, name, phone?, address?, opening_balance_paise DEFAULT 0,
  is_active, created_at, updated_at, deleted_at?

items:
  id PK, business_id FK, sku?, name, unit, sale_rate_paise,
  brand?, packing_description?, qty_precision, is_active,
  created_at, updated_at, deleted_at?

invoice_series:
  id PK, business_id FK, financial_year, prefix, next_sequence,
  UNIQUE(business_id, financial_year, prefix)

invoices:
  id PK (UUID), business_id FK, party_id FK?, series_id FK,
  invoice_number, idempotency_key UNIQUE, invoice_date, due_date?, status (ISSUED/CANCELLED),
  subtotal_paise, discount_paise, total_paise,
  created_at, updated_at, cancelled_at?, cancel_reason?, revision,
  UNIQUE(business_id, series_id, invoice_number)

invoice_lines:
  id PK, invoice_id FK, position, item_id FK?,
  item_name_snapshot, unit_snapshot, brand_snapshot?, packing_snapshot?,
  packs_count?, qty_per_pack_decimal, final_qty_decimal,
  rate_paise, line_amount_paise

payments:
  id PK, business_id FK, party_id FK, payment_date,
  amount_paise, method, reference?, note?, status (ACTIVE/REVERSED),
  reversal_of_id?, idempotency_key UNIQUE, created_at

payment_allocations:
  id PK, payment_id FK, invoice_id FK, amount_paise,
  UNIQUE(payment_id, invoice_id)

invoice_drafts:
  id PK, business_id FK, draft_json, updated_at

preferences:
  business_id, key, value_json, updated_at

backup_runs:
  id PK, started_at, completed_at?, file_path?, checksum?, result, error?

audit_events:
  id PK, business_id FK, entity_type, entity_id, action,
  before_json?, after_json?, created_at, source

schema_migrations:
  version PK, checksum, applied_at
```

Design constraints:
- All IDs stable. Invoice numbers are **business-facing labels**, not database primary keys. Keep unique across all statuses, never reuse a cancelled invoice number.
- Reserve number and write full invoice in a single SQLite transaction; a failed transaction cannot leave partial lines/payment. Database uniqueness must reject collisions even if the UI misses one.
- Use `ON DELETE RESTRICT` or archive semantics for master records referenced by transactions; never cascade-delete historical invoices.
- All money is integer paise. Implement correct decimal parsing; never use JavaScript floating-point as the source of truth for financial values. For `qty × rate` where qty may be decimal, implement explicit fixed-precision rules with half-up rounding to paise and unit tests for tie cases.
- Persist the calculated totals and all line snapshots and verify invariants on load/test. Consider tax snapshot placeholders **only in a schema migration when required**, never activate hidden GST computations.
- Opening balances must have a documented provenance and appear in statements; in Phase 1, prevent ambiguous negative balances and unexplained advance funds.
- `paid(invoice)` = sum of allocations whose parent payments are ACTIVE; `balance(invoice)` = `total - paid`, with `0 ≤ paid ≤ total`. Derive payment state; never rely on independently writable balance counters.
- An invoice containing active payments cannot be cancelled until those payments are safely reversed/unallocated under an audited workflow; Phase 1 must never strand payment allocations or issue unsupported refunds.
- Payment amount must equal the sum of its allocations in Phase 1 (no unallocated customer advance or unidentified money).
- Store business date (`invoice_date`, `payment_date`) separately from UTC audit timestamps.
- Index by invoice date, party, status, item lookup, payment date, and serial number; test query plans with representative synthetic data.
- Enable foreign keys and use sensible SQLite busy timeout; select suitable WAL/durability settings and document tradeoffs.

---

## 6. SAFETY, SECURITY, BACKUP AND MIGRATION

### Reliability

- Use transactional service methods for `create_invoice`, `update_invoice`, `cancel_invoice`, `record_payment`, `reverse_payment` and number sequencing.
- Prevent double Save and double-click duplication with UI disabling **plus** backend idempotency keys/request IDs (`UNIQUE` indexed) so duplicate IPC requests do not create two invoices.
- For invoice edits, perform optimistic concurrency control via `revision`; reject stale saves with a clear reload/compare message.
- Every invoice/payment mutation creates an immutable audit event inside the same transaction.
- Show friendly disk-full, locked DB, permission-denied, broken backup, and corrupt DB errors; never claim a failed save succeeded.
- SQLite `PRAGMA integrity_check`/`foreign_key_check` on backup restore and controlled health checks.

### Backups — Phase 1 required

- Provide **Backup Now** and a user-selected backup folder for **automatic daily backup** and **after N successful invoices** (default 10, configurable).
- Use SQLite Online Backup API or other documented **consistent live snapshot** technique; never casually copy an actively written `.db` file because of its WAL/journal state.
- Save a timestamped backup file, companion metadata/checksum, source application version and schema version, record counts. Keep a bounded number of backups **within the app-managed backup folder**; never delete arbitrary unrelated files.
- Use a temporary backup filename and atomic rename when supported; verify checksum and test opening the resulting backup before marking status OK.
- Restore workflow: source validation -> integrity/schema checks -> count/preview -> **automatic safety snapshot of current DB** -> explicit user confirmation -> atomic controlled replacement/migration -> re-open -> post-restore verification. Any failure returns to the intact original DB.
- Backup screen clearly distinguishes **local backup** from **off-device protection**; recommend a second copy outside the PC. Sync folders may hold backups, not the live database.
- First-run data-safety wizard and last-backup warning; do not interrupt invoice entry with noncritical backup prompt, but make failures visible.
- Optional encrypted backups, cloud backup and passcodes belong to later phases; do not imply backups are encrypted if they are not.

### Legacy data

- The current online `Xl-billing` app reportedly stores `shop4_*` data in browser `localStorage` and is actively used. Its historical backup formats and existing regression tests are useful references, **not an invitation to mutate those records**.
- Read `CODEX_PROMPT_XL_BILLING.md` and `xl_billing_test_scripts.zip` **if supplied to the Codex environment**. Use them as legacy hazard/checklist references, adapting the old requirements to this new Tauri/SQLite architecture. Old constraints for one-file `index.html` are **superseded** by the current desktop-app mandate; the legacy deployment must remain untouched.
- Build an **optional, read-only legacy-import analyzer** only after core Phase 1 is stable. Accept exported JSON selected by user, check source schema/version/IDs, show counts and duplicate/conflict report, generate migration preview and a dry-run report.
- Default migration action = **NONE**. Actual import requires a fresh backup and owner's explicit approval. Never import directly from browser profile/localStorage or overwrite the legacy app data automatically.
- No real business data in tests, repository fixtures, issues, screenshots, or build logs.

### Security / privacy

- Local-first: no telemetry, analytics, network calls or external fonts/CDNs by default. CSP and Tauri capabilities should restrict filesystem and command access.
- All SQL calls parameterized. No `eval`; no unsafe `dangerouslySetInnerHTML` with customer/item text; prevent HTML/CSV injection in exports.
- Do not implement a fake “secure user login” when there is no remote server. Describe OS-level user security; optional app lock and encryption are future work.
- Maintain dependency lock files and only use actively maintained, appropriately licensed packages.

---

## 7. DESIGN/UX QUALITY BAR

1. Build an original Vyapar-inspired **desktop productivity interface**, not a screenshot clone.
2. High density, but no unreadable controls. At 1366×768 invoice editing should require minimal scrolling; totals/buttons remain on screen.
3. Debounced search with complete keyboard interaction; scroll position and focus do not jump on quantity edits.
4. Clear compact mode and visible current input selection; errors inline and focus the invalid field.
5. Status colors have text labels; accessible dialogs with focus trap, correct contrast, field labels, tooltips for truncated long party/item names.
6. Small empty-state actions, no placeholder charts or meaningless dashboard metrics.
7. Preview real UI with realistic **synthetic** data, including long names in Hindi/Gujarati and 5-line invoices.
8. Ensure no accidental scrolling/quantity changes from mouse wheel. Every edit to numeric inputs is validated before committing.
9. Fit print onto A4/A5 with at least 1-, 5-, and 40-line invoices; generate consistent HTML print template and downloadable PDF via a supported implementation. Do not assert reliable PDF without testing an actual Windows build.
10. Invoice entry measurable reference target: **≤45 seconds for a 5-item invoice** after party/items already exist, measured using reproducible keystroke timing. This is a target, not a pre-claimed result.

---

## 8. AGENT ORCHESTRATION / EXECUTION PROCESS

**If Codex supports independent subagents**, assign bounded, parallel tasks with file ownership:

- **Architecture/Domain agent:** SQLite schema, invariants, data model, requirements traceability, decisions.
- **Billing Backend agent:** Rust services, invoice numbering, transactions, money, payments, validation, audit.
- **UI/UX agent:** original navigation, forms, keyboard flow, settings, print views, accessibility.
- **QA/Security agent:** test plans, regressions, property-based tests, restore drills, threat checks, data-loss tests.
- **Integration agent (lead):** checks contract boundaries, runs full tests, reviews changes, resolves conflicts, produces report.

**If native subagents are unavailable:** carry out these roles sequentially. Never claim parallel agents ran if they did not. Give each role acceptance criteria; integrate only reviewed code. Avoid agents editing the same files concurrently. No autonomous merge, production deployment, paid service activation, or sensitive data migration.

### Required engineering loop

1. Inspect repo, test environment, permissions, and existing build. Record actual facts.
2. Write failing unit/contract/E2E test for each critical business rule before implementing it where feasible.
3. Implement minimum viable solution. No unrelated design drift or premature GST/inventory.
4. Run typecheck, lint, Rust tests, JS tests, E2E and build; collect real output in `docs/VERIFICATION.md`.
5. Visually inspect generated screenshots at Windows desktop sizes, keyboard-only scenario and PDF samples.
6. Commit focused changes, update changelog and risk register.
7. At the end of the stage, supply evidence, open a **draft PR** if connected and authorized, and **wait for owner approval** to merge.

---

## 9. IMPLEMENTATION PLAN — EXACT ORDER

### Phase 0: Audit, architecture, guardrails (no live-data changes)

- Verify target repo and branch, environment, dependencies, Tauri prerequisites, Windows build availability.
- Identify and preserve any useful existing `billing-2` features. Do not blindly delete/rewrite modules.
- Research Vyapar workflows from lawful public sources; produce cited research + original user journeys.
- Define domain invariants, entity relationships, IPC DTOs, money/date precision, backup policy, security boundaries.
- Create initial project scaffolding, migrations, dev scripts, tests, CI **without deployment**.
- Output: architecture diagrams, scope matrix, baseline status, decision log, risk register and task board.

### Phase 1A: First usable invoice vertical slice — HIGHEST PRIORITY

- Business setup, Party and Item quick-create, **New Sale** form, Packs × Qty and rate lookup, live totals, unique invoice numbers, atomic save, invoice list/detail, print preview, draft resume.
- Use synthetic data only; verify no payment bugs or duplicate saves.
- Required demo: create five-item sale entirely via keyboard, save, reopen, compare persisted vs printed totals, restart app, see identical records.
- **Stop and show evidence for review before expanding scope.**

### Phase 1B: Payments and receivables

- Payment-In with explicit invoice allocations, partial payments, overpayment prevention, reversals, audit entries.
- Outstanding report, party ledger, sales register, cancellation/edit integrity, date filters.
- Reconcile totals from multiple query paths against an independent reference calculator in tests.

### Phase 1C: Production-readiness for an owner-operated desktop

- Fast Invoice Entry customizable columns and presets; A4/A5 print settings; robust backup/restore; import/export CSV/PDF; keyboard and accessibility polish; error handling, recovery guide, offline test.
- Windows `.exe`/installer build if environment supports it, without installing anything on the user's computer. Note any code signing/SmartScreen limitations.
- Cross-platform development can proceed on other OS, but **Windows smoke test is required before calling Windows release verified**.

### Phase 1D: Acceptance / limited release

- 20–30 minutes of owner-led smoke testing using **a test profile/database only**: add 2 parties, 3 items, 3 invoices, one partial payment, cancel a bill, export/restore backup, inspect printouts.
- Attach screenshots/PDFs/test commands/known limitations. Do not switch over real billing until backup+restore and migration are separately approved.
- Label tested milestone clearly. Do not claim fully complete accounting.

### Later release roadmap (NOT to code now)

1. **Phase 2:** tax engine / GST (verified with a CA before live tax use), purchase entry, stock-movement ledger, stock reports.
2. **Phase 3:** full double-entry journal, accounts, expense/bank reconciliation, P&L, balance sheet, audit hardening.
3. **Phase 4:** secure authenticated mobile reports and optional sync/API; conflict resolution, authorization, encryption, off-device backup; only after explicit owner choice.

---

## 10. ACCEPTANCE TESTS — GATE BEFORE CALLING PHASE 1 DONE

### Billing + maths

- [ ] Blank Packs + Qty 25 + rate ₹4.20 -> Final Qty 25; amount ₹105.00.
- [ ] Packs 3 + Qty 25 + rate ₹4.20 -> Final Qty 75; amount ₹315.00.
- [ ] Invalid Packs `-1`, `0`, `1.5`, scientific overflow rejected; a blank Packs field is valid.
- [ ] Decimal quantity rules obey unit precision; e.g. 1.25 kg × ₹80.00 = ₹100.00.
- [ ] Monetary calculations use exact documented rounding to paise; tests for fractional boundaries and large amounts.
- [ ] Discounts/received fields cannot make a negative outstanding balance; full/partial payment invariants hold.
- [ ] Invoice number unique for current FY/series even under concurrent requests, duplicate save, failure/retry, cancellation and edits.
- [ ] UI preview, DB record, list, PDF, export and reports show matching totals.

### Persistence + operations

- [ ] Close/reopen app; all saved invoices/payments persist; draft resumes only when not finalized.
- [ ] Save when disk is full/DB locked fails visibly, without partial invoice/line/payment records.
- [ ] Two simultaneous Save requests with the same idempotency key produce one invoice.
- [ ] Edit of a partly paid invoice below its paid amount is blocked; payments cannot exceed outstanding.
- [ ] Backup while billing writes a consistent recoverable snapshot with valid checksum; simulate corrupt backup and rejected restore; restore original on failure.
- [ ] App launches and invoices save without internet; no unexpected network request.
- [ ] Bad customer/item names containing quotes, HTML payloads, non-Latin scripts, emoji do not cause XSS, broken print or CSV formula injection.
- [ ] Cancelled transactions excluded from sales/outstanding totals consistently and remain visible in audit/history.

### UX + reports

- [ ] Keyboard-only five-line sale, adding a new item row with Enter; no accidental navigation or double-submit.
- [ ] Column settings for Brand/Packing/Packs affect future entry UI but never rewrite saved quantities/print history.
- [ ] Search/list stable and usable at 100, 1,000 and 5,000 synthetic invoices with documented measurements.
- [ ] Outstanding report equals sum of unpaid invoice balances; payment totals equal active allocations; date filters include both endpoints in IST.
- [ ] A4/A5 print checks on 1, 5, 40 lines and Windows print preview; user can choose Save & Print.
- [ ] No serious/critical axe accessibility issues for core screens; no unhandled console/Rust errors during smoke test.

### Automated test scripts to expose (implement in repo)

```bash
npm ci
npm run typecheck
npm run lint
npm run test
npm run test:e2e
npm run build
# Rust workspace commands executed from the documented Tauri directory:
cargo test
# Windows packaging command (on Windows build agent):
npm run tauri build
```

If a command is not applicable to the chosen workspace, expose an equivalent root-level script and document exact paths. CI must execute a meaningful subset on every PR. Require true Windows installer launch/print tests before describing a release as Windows-verified; a Linux web-only E2E run does not qualify.

### Quantitative performance targets (measure; do not assume)

- New Sale ready for typing within 2 seconds on representative desktop hardware.
- Item autocomplete visible within 100 ms for ~300 items; continue scaling to 10,000 seeded items.
- A standard five-item invoice save visibly completes within 300 ms on normal local hardware, excluding print dialog.
- 5,000 invoices: Sales list first page within 200 ms when warmed; no freezes on normal scrolling and searching.
- Verify memory, installer size and first-start time and record actual values. Prioritize correct operations if a performance budget is not yet met; report misses honestly.

---

## 11. REQUIRED DOCUMENTATION AND HANDOFF OUTPUT

The work is not complete until these exist, are accurate and committed:

- `README.md`: prerequisites, setup, run, test, build, project scope.
- `docs/ARCHITECTURE.md`: data flow and adapter boundaries, why Tauri/SQLite, future mobile sync constraints.
- `docs/DATA_MODEL.md`: ER diagram, table definitions, indexes, invariant proofs and migration versions.
- `docs/VYAPAR_WORKFLOW_RESEARCH.md`: sources, verified/assumed flows, original improvements.
- `docs/UX_SPEC.md` and `docs/SHORTCUTS.md`: keyboard and printable layout details.
- `docs/BACKUP_AND_RESTORE.md`: backup schedule and real restoration drill, including off-device protection.
- `docs/MIGRATION_STRATEGY.md`: legacy source formats, dry-run rules, no live-write guarantee.
- `docs/VERIFICATION.md`: `requirement | test | command | real result | status | evidence`.
- `docs/DECISIONS.md`, `docs/KNOWN_LIMITATIONS.md`, `docs/PHASE_ROADMAP.md`.
- `docs/OWNER_GUIDE.md`: very plain step-by-step instructions for invoice, payment, print and backup.
- Synthetic fixtures, tests, screenshot set and sample PDFs as artifacts (no actual customer information).
- Summary: changed paths, key decisions, screenshots, last commit, branch and draft-PR link if created, exact verified commands, open risks, and next actionable step.

### Final agent response format

```text
PHASE: 0 / 1A / 1B / 1C / 1D
STATUS: VERIFIED / PARTIAL / BLOCKED
REPOSITORY + BRANCH:
FILES CHANGED:
FEATURES DELIVERED:
TESTS RUN (commands + actual result):
DATA SAFETY / BACKUP STATUS:
UI SCREENSHOTS / PRINT SAMPLES:
KNOWN ISSUES:
APPROVAL REQUIRED (if any):
EXACT NEXT TASK:
```

---

## 12. FIRST INSTRUCTION TO RUN NOW — PHASE 0 + PHASE 1A ONLY

**Start immediately with Phase 0.** Inspect the intended `billing-2` repository before touching anything. Verify whether existing code is worth preserving; then create an isolated `feature/desktop-billing-phase1a` branch. Research the Vyapar flow against the public sources above and draft the original UX. Decide and document the database/IPC interface and money rules. Implement Phase 1A only: masters, fast invoice entry, Packs × Qty, line totals, unique serial, save/reopen, and print preview, with unit/E2E tests. Keep all work local/branch-based and synthetic; don't migrate existing customer data, don't add GST/inventory/cloud services, don't merge, don't deploy. Report real evidence and request review before moving to payments or advanced modules.

**If the repository cannot be inspected/modified or Windows packaging cannot be tested in the current Codex environment, report the limitation precisely and continue only with the available safe scaffolding and verifiable tests.** Never infer success from generated code.

---

## Reference materials supplied by the owner (conditional)

- `CODEX_PROMPT_XL_BILLING.md`: historical risk analysis and comprehensive test checklist for the old single-file web application.
- `xl_billing_test_scripts.zip`: exploratory tests for the previous application; port relevant invariants, do not blindly reuse brittle selectors.
- `VyaparApp__8858547___1_installer.exe`: third-party installer; **do not execute** in an untrusted environment or claim code/UI understanding from its mere presence.

## Technology documentation

- Tauri Windows prerequisites: https://v2.tauri.app/start/prerequisites/
- Tauri security/capabilities: https://tauri.app/security/capabilities/
- SQLite transactions: https://www.sqlite.org/lang_transaction.html
- SQLite Online Backup API: https://www.sqlite.org/backup.html

**END OF CODEX MASTER PROMPT**
