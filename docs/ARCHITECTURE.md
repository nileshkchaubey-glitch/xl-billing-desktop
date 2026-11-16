# Architecture

**Phase 2 historical context:** This document preserves architecture/business-rule history, including older integration/October statuses; for current 0.1.12 status and approvals read [START_HERE](START_HERE.md), [TASKS](TASKS.md) and [RELEASE_PLAYBOOK](RELEASE_PLAYBOOK.md). Do not treat older checkouts or dates below as current authority.

**CURRENT BASELINE (23 OCT 2026):** Architecture of the **0.1.9** offline Windows controlled-pilot code (frozen source `3bbbb5db37965c4ce56250065aff2b2fe26fe667`); authoritative SQLite schema **9**. Section references to earlier schema/phase versions below describe when those features were introduced, not the current maximum schema. See [START_HERE.md](START_HERE.md) for latest version/gates and [RELEASE_PLAYBOOK.md](RELEASE_PLAYBOOK.md) for upgrades.

Schema 6 adds manual Party openings to the existing receivable authority and profile-local backup preferences. `workspace.rs` owns the native active Backend behind a read/write guard: explicit restored-copy selection verifies identity, publishes the selection atomically, swaps the Backend, and rejects queued previous-generation commands. The UI reloads from the selected workspace. Settings provides one picker-driven Backup & Restore flow; diagnostic paths and old exact-path APIs are retained outside the normal flow. See [recovery](archive/historical/BACKUP_AND_RESTORE.md) and [schema details](DATA_MODEL.md).

The 18 October unified migration uses `domain/legacy_import.rs` for bounded private-v1 checksum/evidence validation and `domain/legacy_unified.rs` for posting decisions. `application/legacy.rs` stages a new profile; `infrastructure/unified_legacy.rs` posts original-date invoice headers into regular `invoices` and cash into existing `payments`/`payment_allocations`. Schema 5 adds immutable line/tax/source snapshots, imported receipt provenance and non-cash adjustments; modern entry calculations never recalculate legacy snapshots. Queries/reports include both sources through the same financial services. Party outstanding is unpaid active invoices plus explicitly approved independent openings, never duplicated historical invoice debt. Existing schema-4 opening profiles upgrade without conversion. GUI confirmation atomically selects the verified imported business for normal startup, preserving other databases; explicit disposable/recovery arguments take precedence. Source evidence is supporting provenance. [Migration support](archive/historical/LEGACY_MIGRATION.md) defines the customer flow, reconciliation and cutover boundary.

Scope: the offline synthetic-only desktop beta, including the approved Phase 1B + 1C sprint. This is not an approved business release. The [project charter](archive/historical/PROJECT_CHARTER.md) makes `xl-billing-desktop` the application and `billing-2` / `Xl-billing` strictly read-only references; it overrides the retained blueprint's older repository direction.

The sprint adds `application/payments.rs` for fully allocated receipts and audited reversals; `application/revisions.rs` for unpaid amendments/cancellations and immutable revision snapshots; `application/reports.rs` for exact paginated reports/preferences; `application/backups.rs` for consistent verified snapshots and isolated recovery; and `profile.rs` for explicitly reopening marked disposable restores. Migration `0002_finance.sql` extends the immutable v1 schema. All native database commands dispatch to blocking worker tasks using one shared `Arc<Backend>`; SQLite locks and disk operations do not execute on the native event loop. React Payments, Reports, amendment/history and recovery views use the same typed native boundary. Current acceptance and remaining platform limits are in [the sprint record](archive/historical/RAPID_MVP_SPRINT.md).

## Authority and dependency direction

```mermaid
flowchart LR
  SHELL[App composition and native lifecycle] --> UI[Feature UI and hooks]
  UI --> API[Typed BillingApi]
  API --> NATIVE[Native Tauri adapter]
  NATIVE --> CMD[Rust commands]
  CMD --> APP[Rust application services]
  APP --> DOMAIN[Pure money, quantity and numbering rules]
  APP --> STORE[Concrete SQLite query and write helpers]
  STORE --> DB[(Local SQLite)]
  UI --> PRINT[Saved invoice display and print view]
```

React owns input, focus, keyboard navigation, pending/error state, and display formatting. It sends typed DTOs and may display a provisional preview. Rust repeats critical validation, resolves current master data, calculates financial results, assigns invoice numbers, and owns commits. Persisted invoices supply detail and print views; a client preview never authorizes a write.

`packages/contracts/index.ts` defines the manually maintained TypeScript IPC shape; Rust DTOs live in `src-tauri/src/contracts.rs`. Update both sides deliberately when changing a contract. `application/dto.rs` remains a compatibility re-export, and the crate root continues to expose its existing public DTOs and `Backend`. Pure domain code depends on neutral contracts rather than reaching back into the application layer. No generated code or provider SDK connects these contracts.

All money crosses JSON as decimal strings of integer paise because JavaScript numbers cannot represent the full signed `i64` range. Quantities/Packs are strings with explicit syntax/precision rules. Rust uses checked integer arithmetic and half-up line rounding. Frontend `BigInt` helpers support formatting and previews only.

## Frontend responsibilities

| Location                                            | Responsibility                                                                                          |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `src/app/App.tsx`                                   | Bootstrap, active view/search, master updates, saved-invoice transition, and feature/dialog composition |
| `src/app/hooks/useWindowCloseProtection.ts`         | Native close subscription, current dirty/busy state, flush-before-close, cleanup, and safe-close errors |
| `src/features/business/`                            | First-run business setup and shared profile form/validation/save state                                  |
| `src/features/masters/`                             | Party/Item registers and create dialogs                                                                 |
| `src/features/sales/`                               | Sales filtering/listing and open/new callbacks                                                          |
| `src/features/settings/`                            | Business settings composition and local database-health presentation                                    |
| `src/features/invoices/InvoiceDetail.tsx`           | A4/A5 preview controls and print lifecycle                                                              |
| `src/features/invoices/InvoiceDocument.tsx`         | Printable markup from persisted invoice snapshots                                                       |
| `src/services/billing-api.ts`                       | Production typed Tauri transport                                                                        |
| `src/components/`, `src/design-system/`, `src/lib/` | Shared controlled UI, local styling, and display/input helpers                                          |

Paths above are relative to `apps/desktop/`. Features receive typed data/callbacks; the app shell composes them without taking over their markup and form state. Features do not access SQL, filesystem storage, or test transports. Native command invocation remains in the adapter, while native window lifecycle belongs to the app hook. The main-window capability grants close and destroy because Tauri completes a permitted close listener through its destroy command; the hook still flushes the draft before permitting that event. No process-termination, filesystem or network capability is added.

Shared controls and helpers do not import feature or app workflows. Features keep their implementation local; invoice entry explicitly reuses master-create dialogs, and Settings reuses the business profile form. Party history has one file-specific boundary to reuse the read-only `InvoiceDocument` renderer; invoice detail actions remain outside the editor. These are the declared cross-feature dependencies.

Invoice Entry history uses read-only `party_invoice_history` and `item_rate_history` services, each limited to five records. Party history shares Sales' checked allocation/adjustment balance mapping and identifies the latest active invoice independently of cancelled rows. Existing `get_invoice` supplies immutable saved line previews and detail. Rate history shares the `last_rate` SQL selection, retains repeated occurrences, and matches native Item IDs or immutable verified legacy source links only. Ordering is original invoice date, persisted creation time, invoice ID and then line position, all descending. No schema change, name matching, cross-Party fallback or financial write is involved.

`npm run test:architecture` runs guard self-tests and TypeScript AST checks for literal import/export/dynamic-import/require edges, production-to-test imports, dependency direction, native adapter access, browser storage, and default Hindi/Gujarati literals. Currency/symbols and customer-data variables remain supported. A separate narrow source-reference check keeps the Rust domain independent of application/infrastructure. This is a maintenance guard, not a Rust parser, security sandbox, or complete proof of English-only content. Review, runtime validation, and Tauri capability enforcement remain necessary.

Within `src/features/invoice-entry/`, `InvoiceEditor.tsx` composes state and exposes the existing `EditorHandle`. `InvoiceMetadata`, `InvoiceLines`, `InvoiceSummary`, and `InvoiceEditorChrome` own bounded view responsibilities. `invoiceSnapshot.ts` separates raw draft recovery text from the strict issued payload. `useInvoicePersistence` serializes background draft/flush/discard/save work; `useLastRate` owns monotonic selection identities and invalidation; `useInvoiceShortcuts` owns dialog-aware keyboard subscriptions. These extractions preserve the public editor contract rather than introducing a second invoice model.

The design system remains one ordered cascade. `styles.css` imports Tailwind, `foundation.css`, shell/editor/register/dialog/preview modules, `desktop-layout.css`, then `print.css`. Screen preview and print-media rules remain distinct. `InvoiceDocument` receives the saved invoice and paper size, with no mutable master lookup or financial recalculation. Preserve class names, focus treatments, printable widths, and cascade order when maintaining these files.

## Rust responsibilities

All paths below are relative to `apps/desktop/src-tauri/src/`.

| Location                                        | Responsibility                                                                                                |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `commands.rs`                                   | Tauri argument/state adaptation and explicit registered commands                                              |
| `contracts.rs`                                  | Transport-neutral serialized DTOs shared by Rust layers                                                       |
| `application/mod.rs`                            | Backend construction and application-module organization                                                      |
| `application/masters.rs`                        | Business, Party, and Item use cases                                                                           |
| `application/invoices.rs`                       | Preview/issue use cases, canonical replay checks, transaction ownership, numbering and snapshot orchestration |
| `application/drafts.rs`                         | Working-draft persistence and issued-request protection                                                       |
| `application/queries.rs`                        | Bootstrap, reads, last-rate and health use cases, checked outstanding and saved-invoice validation            |
| `application/support.rs`                        | Shared application validation/serialization/audit support                                                     |
| `domain/money.rs`, `billing.rs`, `numbering.rs` | Pure exact arithmetic, billing validation/totals, calendar/FY rules                                           |
| `infrastructure/sqlite.rs`                      | Database opening, SQLite configuration, migrations, and low-level helpers                                     |
| `infrastructure/queries.rs`, `writes.rs`        | Concrete parameterized reads and writes over neutral DTO/stored-row shapes                                    |

Application services decide which operations belong together. Concrete write helpers bind validated values to a caller-owned transaction; they do not begin or commit an invoice transaction. A standalone draft-clear statement remains a single SQLite write. Read helpers do not become financial authority: application/domain code verifies stored lines, totals, allocation invariants, and checked aggregate balances.

This is a single local SQLite implementation. There is no speculative generic repository framework, alternate cloud storage, or service locator. Native `desktop` and acceptance `test-support` features keep platform/test infrastructure separate from ordinary domain/SQLite tests.

## Save and recovery path

1. A working invoice has a stable idempotency key. Pending save disables duplicate UI actions; backend replay protection remains authoritative.
2. Rust canonicalizes the issued payload, excluding raw draft-only editor state. It rejects invalid dates/IDs, quantities/precision, paise, discounts, payment methods, and excessive receipt amounts against current records.
3. One immediate SQLite transaction checks prior key use. An identical successful retry returns its saved invoice; a changed request using that key is rejected.
4. Before committing, Rust checks that Party outstanding remains within the signed 64-bit money bound, reserves the financial-year sequence, inserts the invoice and immutable snapshots, records any initial receipt/allocation, adds audit events, and removes the matching completed draft.
5. Commit precedes success feedback, form clearance, and navigation release. Failure rolls back the entire unit of work without consuming an invoice number and leaves input/draft available.

Blank Packs means `Final Qty = Qty`; a positive integer Packs value means `Final Qty = Packs × Qty`. Rate is per final unit. Item precision limits entered quantity; each line rounds half-up to integer paise before summation. Receipt must match its allocation and cannot exceed total. Party outstanding is accumulated with checked arithmetic; paid historical turnover does not become an artificial outstanding limit.

A draft is separate unsaved form state, has no issued serial number, and may preserve incomplete raw input. Draft recovery metadata cannot weaken final validation or change the canonical issued request. Queued saves/flushes must not resurrect a draft after successful issue, and stale last-rate responses must not overwrite a different row or manual rate.

`Received now` remains part of the initial invoice transaction. Independent Payment-In requires a positive receipt fully allocated across outstanding invoices from the same Party/business. Only independent receipts can be reversed; initial invoice receipts remain immutable. Edits/cancellation require an issued invoice with no active allocated receipt, an expected revision, a reason and replay key. Revision history retains prior document snapshots, and cancelled invoice numbers remain reserved.

## Persistence and security

SQLite is the only persistent business-record authority. Normalized masters, invoices, lines, payments, and allocations coexist with transient draft JSON. Foreign keys, unique constraints, conservative durability settings, busy timeout, and service invariants protect writes. Stable IDs remain separate from display invoice numbers.

Saved invoices snapshot business and Party identity, Item labels/Unit/brand/packing/precision, entered/final quantities, rates, and amounts. Reading a saved invoice verifies its stored financial invariants. Master/profile edits must never rewrite the historical document. Balance derives from active allocations rather than independently editable balance fields.

The OS application-data profile is `in.xlbilling.desktop.preview`, with `xl-billing-test-profile.sqlite3`. Tests use isolated synthetic profiles/databases; no real records or legacy data are loaded. Local OS-account access is the current trust boundary; there is no cloud login. Do not commit data files/backups, widen native capabilities casually, or disable TLS/package verification for setup.

The installed app requires no HTTP server, subscription, telemetry, external font, SaaS database, or internet connection for invoice work. Assets ship locally, and Tauri permissions/CSP stay narrow. Browser integration tests use a separate test entry, Vite middleware, and the `test-support` Rust bridge against temporary SQLite. They exercise the real Rust service over a different transport and are not a supported production browser mode or proof of native IPC.

## Extension and evidence boundaries

Keep new modules tied to implemented responsibilities. GST/inventory, a general ledger, remote reporting and import require separate approval. Backup/restore belongs to the approved beta sprint and must follow its isolated recovery policy. [AI integration](AI_INTEGRATION.md) describes an optional, off-by-default future provider boundary only. There are no runtime AI modules, keys, tools, or provider calls.

An offline/powered-off desktop cannot serve current data remotely. Any future gateway/sync needs explicit destination, authentication, access, privacy, and offline rules; no implicit server exists here. Backup/restore requires a validated workflow and drills, not an informal SQLite-file copy.

[Phase 1A acceptance](archive/historical/PHASE1A_ACCEPTANCE.md) retains actual native Windows Tauri/WebView2 and six PDF results at `d3ab8bb`; [original verification](archive/historical/VERIFICATION.md) retains earlier Linux/source evidence. Neither is a claim about an untested later binary. The owner's Windows 10/11 device, system print dialogs, physical printer, display scaling, installer, and backup/restore remain release gates where not verified. This tax-excluded preview is not a validated GST invoice or complete accounting product.
