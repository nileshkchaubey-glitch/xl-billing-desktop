# Architecture

Scope: Phase 0 and Phase 1A. This is a synthetic-data development milestone, not an approved business release. The owner's 15 October 2026 instruction makes `xl-billing-desktop` the new application and makes `billing-2` and `Xl-billing` strictly read-only references. It supersedes the blueprint's older target-repository instruction.

## Boundaries

```mermaid
flowchart LR
  UI[React invoice workspace] --> IPC[Typed BillingApi adapter]
  IPC --> CMD[Tauri commands]
  CMD --> APP[Rust application service]
  APP --> DOMAIN[Exact money and quantity rules]
  APP --> DB[(SQLite in OS app-data)]
  APP --> AUDIT[Audit events in same transaction]
  UI --> PRINT[Saved invoice print view]
```

React owns input state, keyboard navigation, accessible feedback and display formatting. It sends DTOs; it never issues SQL or decides persisted totals. The Rust service validates every mutation, obtains current master records, calculates totals, assigns a number and commits one transaction. The persisted invoice is the source for detail and print views. A live preview is provisional until successful save.

`packages/contracts/index.ts` is the manually maintained IPC contract. All money fields cross JSON as decimal strings of integer paise; JSON numbers cannot safely represent the full `i64` range. Quantity inputs are decimal strings. Domain arithmetic uses checked integer operations and explicit half-up rounding. Frontend `BigInt` helpers may format or preview values; they do not authorize writes. Tauri routes commands to the Rust service; automated browser tests may use a separate local bridge to the same Rust/SQLite service, with that transport limitation disclosed in evidence.

## Repository layout

| Path                                           | Responsibility                                            |
| ---------------------------------------------- | --------------------------------------------------------- |
| `apps/desktop/src/app`                         | Application shell and screen composition                  |
| `apps/desktop/src/features/invoice-entry`      | Keyboard-first sale form and draft state                  |
| `apps/desktop/src/services`                    | Production Tauri IPC and explicit synthetic test adapters |
| `apps/desktop/src/components`, `design-system` | Controlled accessible controls and local styling          |
| `apps/desktop/src-tauri/src`                   | Rust domain, services, commands and SQLite infrastructure |
| `apps/desktop/src-tauri/migrations`            | Versioned normalized SQLite schema                        |
| `packages/contracts`                           | Shared DTO definitions                                    |
| `tests/e2e`, `tests/fixtures`                  | Browser integration checks and synthetic records only     |
| `docs`                                         | Decisions, requirements, evidence and operating limits    |

Small modules are preferable to empty abstraction layers. See [DECISIONS.md](DECISIONS.md) for deliberate deviations from the blueprint tree and approved stack.

## Save path

1. A draft has a stable idempotency key. Disable save while a request is pending.
2. Rust validates dates, IDs, quantities, precision, paise, discount and initial receipt against current data.
3. One immediate SQLite transaction reserves the financial-year number and inserts invoice, immutable line/master snapshots, optional initial payment and allocation, and audit events. It removes the completed draft in the same transaction.
4. Commit precedes success feedback and form clearing. A failure retains user input and must not leave partial rows or consumed numbers.
5. Retrying the same successful request returns the existing invoice. Reuse of a key for a different request must be rejected rather than silently losing a changed request.

`Received now` is part of the Phase 1A invoice transaction. General Payment-In, allocation editing, reversals, invoice updates and cancellation belong to Phase 1B. Creating a schema capable of those workflows is not implementation of those workflows.

## Persistence and safety

SQLite replaces browser business storage. Foreign keys, unique constraints, checked service invariants, a busy timeout and conservative durability settings protect writes. Invoice numbers are display labels; stable invoice IDs remain separate. Saved lines snapshot labels, units, brand/packing and entered/final quantities. Changing a master must not change historical printouts. Payment state derives from active allocations rather than independently editable balance fields.

Draft JSON is permitted only for a transient form document. Masters, invoices, lines and receipts are normalized relational records. A draft is not an issued invoice and does not reserve a serial number. The browser test adapter connects synthetic UI scenarios to isolated Rust/SQLite test files; it is not a supported production browser mode or proof of native Tauri IPC.

The installed application needs no HTTP server, SaaS, cloud database, subscription or internet connection for invoice work. Local assets and fonts ship with the build. A localhost test server is only development/test infrastructure. Tauri capabilities expose only intended commands; CSP must not permit arbitrary remote resources. The app relies on the operating-system account for local access; no fake cloud login is provided.

## Release boundary

Phase 1A has no verified automatic backup/restore, tax engine, stock movement, general ledger or mobile sync. The document is explicitly tax-excluded and must not be described as a validated GST tax invoice. See [BACKUP_AND_RESTORE.md](BACKUP_AND_RESTORE.md), [PHASE_ROADMAP.md](PHASE_ROADMAP.md) and the actual command evidence in [VERIFICATION.md](VERIFICATION.md).

Windows 10/11 with WebView2 is the target. Linux browser/Rust checks cannot establish a Windows installer, restart or printer result. Windows launch, keyboard flow, native print preview and installer testing remain release gates when not recorded as verified.

## Future extension

GST and inventory require separate explicit domain modules and migrations in Phase 2; general-ledger accounting follows in Phase 3. Future remote reporting requires an authenticated, explicitly enabled gateway or separately approved sync destination. A powered-off or offline desktop cannot serve current records remotely. There is no implicit network gateway in this milestone.
