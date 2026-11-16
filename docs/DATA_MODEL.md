# Data model

**Current implementation: schema version 9** (verified from `apps/desktop/src-tauri/src/infrastructure/sqlite.rs`, frozen 0.1.9 source). The earlier schema-6 milestone narrative, diagram and original finance explanation below are historical and not an exhaustive diagram of schema 7–9. Migration 7 adds numbering preferences/sequence rules, migration 8 stores Sales column widths and migration 9 adds invoice print options; read the **actual versioned SQL** and current code before designing tables or modifying persisted rules. **Never edit an applied migration.** Refer to [current state](START_HERE.md) and [release playbook](RELEASE_PLAYBOOK.md).

Historical note: schema version **6** was the state when the next paragraph was authored. The original finance milestone was schema **2**, extending immutable `0001_core.sql` with `apps/desktop/src-tauri/migrations/0002_finance.sql`. The SQLite connection applies pending migrations atomically and verifies every recorded source SHA-256. Unknown, incomplete, newer or changed migration ledgers are refused. Upgrade tests create genuine synthetic v1 profiles and verify rollback and preservation of initial receipts. Current evidence is in [the sprint record](archive/historical/RAPID_MVP_SPRINT.md).

```mermaid
erDiagram
  businesses ||--o{ parties : owns
  businesses ||--o{ items : owns
  businesses ||--o{ invoice_series : owns
  businesses ||--o{ invoices : owns
  parties ||--o{ invoices : billed
  invoice_series ||--o{ invoices : numbers
  invoices ||--|{ invoice_lines : snapshots
  items ||--o{ invoice_lines : references
  parties ||--o{ payments : pays
  payments ||--|{ payment_allocations : allocates
  invoices ||--o{ payment_allocations : receives
  businesses ||--o| invoice_drafts : working
  businesses ||--o{ audit_events : records
```

## Tables and storage policy

| Table                 | Key fields and purpose                                                                                                                                                                                                                                                       |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `businesses`          | UUID, singleton check, name/address/phone, `INR`, `Asia/Kolkata`, UTC create/update timestamps. Exactly one profile can be created.                                                                                                                                          |
| `parties`             | UUID, business FK, name/phone/address, active flag and timestamps. `opening_balance_paise` is constrained to zero in 1A: no undocumented legacy opening funds.                                                                                                               |
| `items`               | UUID, business FK, name, unit, sale-rate integer paise, quantity precision `0..3`, optional brand/packing, active flag and timestamps.                                                                                                                                       |
| `invoice_series`      | UUID, business, FY, prefix, positive next sequence; unique `(business_id, financial_year, prefix)`. FY changes on 1 April.                                                                                                                                                   |
| `invoices`            | UUID independent from number; business/party/series FKs; unique request key and canonical request hash; ISO business dates, notes, status, subtotal/discount/total paise; discount mode/value; immutable business and party identity snapshots; revision and UTC timestamps. |
| `invoice_lines`       | UUID, invoice/item FKs, unique invoice/position; item/unit/brand/packing/precision snapshots; optional integer Packs, entered Qty and final Qty decimal strings, rate and rounded amount integer paise.                                                                      |
| `payments`            | UUID, business/party FKs, business date, positive amount paise, Cash/Bank/UPI/Other, ACTIVE/REVERSED schema state, unique key, UTC creation time. In 1A only initial receipts are created.                                                                                   |
| `payment_allocations` | UUID, payment/invoice FKs, positive amount paise; unique payment/invoice pair. Initial receipt has one allocation to its invoice.                                                                                                                                            |
| `invoice_drafts`      | Single `working` record, business FK, request key, draft JSON and UTC timestamp. Only unsaved form state is a JSON document.                                                                                                                                                 |
| `audit_events`        | UUID, business/entity/action, before/after JSON, UTC timestamp and source; immutable event evidence.                                                                                                                                                                         |
| `schema_migrations`   | Integer version PK, source checksum and applied-at timestamp; runtime-managed migration ledger.                                                                                                                                                                              |

Version 2 adds payment reference/notes, request hashes, reversal reason/date/key/hash; immutable `invoice_revisions` and replay `invoice_operations`; a short-lived `invoice_edit_context` used only inside revision transactions; and constrained `workspace_preferences`. Targeted replacement guards permit audited unpaid revisions and independent ACTIVE→REVERSED receipts. They preserve number/origin/business/Party identity and reject legacy initial-receipt reversal. Allocation and audit history remains immutable. No tax/stock fields are active. Verified backups store a versioned manifest alongside a consistent standalone snapshot, outside the active database.

All monetary SQL columns use SQLite INTEGER and are constrained nonnegative (positive for receipt/allocation). The Rust boundary enforces signed `i64` range with checked operations. JSON transport uses decimal strings, not floating-point numbers. Decimal quantities use canonical plain text, while arithmetic uses checked thousandths. Unit precision is validated before scaling. For example Qty `1.25` becomes `1250` thousandths; Packs `3` gives `3750` thousandths; rate `8000` paise gives `30000` paise.

## Invariant enforcement

| Invariant                             | Enforcing mechanism                                                                                                                                  |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| One business profile                  | `singleton=1` CHECK and UNIQUE                                                                                                                       |
| No missing historical master          | Foreign keys with `ON DELETE RESTRICT`; IDs are stable                                                                                               |
| Number uniqueness and no reuse        | Unique business/series/number; sequence changes only in invoice transaction; no delete/update API                                                    |
| No duplicate submission               | Unique `idempotency_key`; Rust canonical request SHA-256 distinguishes changed intent                                                                |
| Total equals subtotal minus discount  | SQL CHECK plus Rust recalculation                                                                                                                    |
| Subtotal equals rounded line sum      | Rust checks each line, checked sum and transaction orchestration; not a SQL cross-row CHECK                                                          |
| No receipt beyond total               | Rust validates received; allocation INSERT trigger checks available invoice balance                                                                  |
| Correct payment party/business/status | Allocation INSERT trigger verifies parent payment and target invoice match and are active/issued                                                     |
| Allocation does not exceed payment    | Allocation INSERT trigger checks remaining amount                                                                                                    |
| Entire receipt allocated              | Phase 1A service inserts one allocation equal to initial receipt in same transaction; cross-row equality is not a standalone deferred SQL constraint |
| Historical values stable              | Invoice identity/line snapshots and mutation-blocking triggers                                                                                       |
| Audit immutable                       | UPDATE and DELETE triggers reject mutation                                                                                                           |
| Draft is not a sale                   | Separate table, no serial allocated; completed request removes matching draft                                                                        |

The service owns writes; the UI cannot run arbitrary SQL. Direct editing of a database file is outside the supported model and cannot be made safe by the frontend. Future payment workflows must preserve whole-payment allocation equality and active-payment balances transactionally, not merely rely on insertion guards.

For nonnegative quantity thousandths `q` and rate paise `r`, line amount is `(q*r + 500) / 1000` with integer division and checked `i128` intermediate, then checked `i64` output. Percent is hundredths of one percent, bounded `0..10000`; discount is `(subtotal*percent + 5000) / 10000`. See Rust domain tests for boundary evidence; the formula specifies the policy rather than proving every execution has passed.

## Indexes

| Index                                                            | Query intent                              |
| ---------------------------------------------------------------- | ----------------------------------------- |
| `parties_lookup(business_id, name COLLATE NOCASE)`               | Party lookup                              |
| `items_lookup(business_id, name COLLATE NOCASE)`                 | Item lookup                               |
| `invoices_date(business_id, invoice_date DESC, created_at DESC)` | Recent sales list                         |
| `invoices_party_status(party_id, status, invoice_date DESC)`     | Party history/outstanding and rate lookup |
| `invoice_lines_last_rate(item_id, invoice_id)`                   | Item-specific historical rates            |
| `payments_date(business_id, payment_date)`                       | Future payment date queries               |
| `allocations_invoice(invoice_id)`                                | Active paid/balance query                 |
| `audit_entity(entity_type, entity_id, created_at)`               | History by entity                         |

Primary keys and unique constraints create additional SQLite indexes. Query-plan/performance measurements at 100/1,000/5,000 invoices are separate acceptance work; an index definition is not a latency result. SQLite NOCASE is not a full Unicode transliteration engine; frontend search must preserve entered names and must not claim Hindi/Gujarati transliteration.

## Durability and health

Connection policy: `foreign_keys=ON`, `journal_mode=WAL`, `synchronous=FULL`, five-second busy timeout. WAL allows readers alongside a writer; SQLite still serializes writes. `FULL` favors durability over maximum throughput; it cannot guarantee against every hardware/OS failure. Startup runs `quick_check`. The health command and future controlled restore need integrity and foreign-key checks.

The installed app chooses an OS app-data path; the current profile is explicitly synthetic-only. Do not put the live file in a sync folder or Git. Temporary Rust tests use isolated paths, and browser infrastructure is not native-app durability evidence. See [BACKUP_AND_RESTORE.md](archive/historical/BACKUP_AND_RESTORE.md) for verified snapshots, startup copies and recovery into a new disposable profile.

## Receivable aggregate limit

Party outstanding sums each issued invoice's total minus active allocations with checked Rust intermediates, rather than subtracting two potentially overflowing SQL gross sums. Invoice creation rejects a projected Party receivable above `i64::MAX` within the same write transaction before number reservation. Fully paid large invoices remain readable. Regression tests cover both paths.

## Unified imported history - schema 5

`0005_unified_legacy.sql` leaves applied migrations unchanged. `imported_invoice_snapshots` binds one regular invoice header to its source collection/identifier/version, batch, original state/date and checksummed immutable document JSON. Original source lines need no invented Item FK. Snapshot/header totals, receipt history and non-cash amounts are validated on read and verified backup. Source tax remains in the original document; the core header's gross-before-discount basis includes it without enabling new GST calculations.

`imported_payment_sources` binds each ordinary allocated receipt to its embedded source entry and original mode. `invoice_adjustments` records source settlement discounts independently of cash. Allocation guards subtract these adjustments from available invoice debt. Imported snapshots, receipt provenance, receipts and financial headers cannot be rewritten; new receipts retain existing reversal/audit rules. A case-insensitive business/invoice-number uniqueness index prevents cross-series collisions.

New imports create opening/version rows only for explicitly approved independent positive debt; no invoice debt or zero correction placeholder is duplicated there. Existing opening/version/allocation records are retained byte-for-byte on upgrade. Source-state cancellation/deletion releases remaining debt in statements without creating cash/refunds. Reports as of before an unknown cancellation timestamp's cutoff are blocked. See [migration invariants](archive/historical/LEGACY_MIGRATION.md) and the focused synthetic `unified_legacy.rs` regression.

## Manual openings and workspace tools - schema 6

`0006_manual_openings.sql` rebuilds only the opening header to allow a null import batch for source `MANUAL`. Existing header fields, versions, allocations, correction operations and audit JSON remain unchanged; existing rows gain source `LEGACY`. A check requires legacy rows to retain their import batch and manual rows to have none. A partial unique index allows at most one manual opening per Party. Both sources use the same immutable versions, allocations, reports, outstanding and correction services. Old serialized correction replay snapshots default to legacy origin without rewriting their JSON.

`PartyInput.creation` carries an explicit request key, integer-paise opening and opening date. Rust validates the date/amount before `BEGIN IMMEDIATE`, then creates the Party, positive opening/version, immutable audits and `party_creation_operations` replay record in one transaction. Zero creates no opening row. Identical retry returns the same Party with current authoritative outstanding; changed successful keys and existing Party names are rejected. Imported invoice debt is never inferred or copied into a manual opening. Later changes use audited opening corrections.

`local_backup_settings` stores a profile-local manual backup destination and last verified result, updated only after snapshot verification. This mutable preference is not financial authority. Native `workspace.rs` serializes explicit restored-copy selection with all backend commands and rejects old-generation requests after a switch. Database upgrades disable foreign-key enforcement only for SQLite's transactional header rebuild, run full integrity/FK/imported-snapshot validation before commit, then re-enable enforcement before exposing the connection. A verified pre-upgrade snapshot protects existing profiles; failure rolls the original table and ledger back.
