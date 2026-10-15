# Data model

Schema version: **1**, defined by `apps/desktop/src-tauri/migrations/0001_core.sql`. The SQLite connection creates the migration ledger and applies the migration in a transaction; the SQL source's SHA-256 is recorded and checked when opening. Never edit an applied migration. Future schema changes require a new numbered migration and upgrade tests. Evidence of successful migration/reopen is separate in [VERIFICATION.md](VERIFICATION.md).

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

Schema status enums reserve future concepts; there are no Phase 1A update/cancel/reverse APIs. Current triggers reject invoice, line, payment and allocation mutation/deletion. An intentional later migration must replace those guards only with an audited, tested service workflow. `preferences`, `backup_runs`, item SKU, payment reference/reversal linkage and cancellation metadata are deferred until the corresponding feature exists. No hidden tax/stock fields are active.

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

The installed app chooses an OS app-data path; the current development profile is explicitly a test-profile SQLite file. Do not put that live file in a sync folder or Git. Temporary Rust tests must open isolated paths, and test-only browser infrastructure must not be treated as native-app durability evidence. Backups and restoration remain unimplemented; see [BACKUP_AND_RESTORE.md](BACKUP_AND_RESTORE.md).

## Receivable aggregate limit

Party outstanding sums each issued invoice's total minus active allocations with checked Rust intermediates, rather than subtracting two potentially overflowing SQL gross sums. Invoice creation rejects a projected Party receivable above `i64::MAX` within the same write transaction before number reservation. Fully paid large invoices remain readable. Regression tests cover both paths.
