# Data model

Schema 13. Exact DDL and triggers are in [migrations 0001–0013](../apps/desktop/src-tauri/migrations/). The [migration registry](../apps/desktop/src-tauri/src/infrastructure/sqlite.rs) verifies applied versions and checksums. See [Decisions](DECISIONS.md) for financial invariants.

## Tables and storage policy

| Area                  | Tables and purpose                                                                                                                                                                                                                                       |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Profile and masters   | `businesses` is a singleton per profile. `parties` and `items` use stable IDs, active flags and restricted references. Item precision is 0–3. `parties.party_type` is `CUSTOMER`, `SUPPLIER` or `BOTH` (default `CUSTOMER`).                             |
| Sales                 | `invoice_series` tracks financial-year serials. `invoices` and `invoice_lines` keep immutable identities, input and final quantities, amounts, and revision history. Draft JSON lives in `invoice_drafts` and consumes no serial.                        |
| Payments              | `payments` holds positive receipts and state. `payment_allocations` uses unique payment/invoice pairs and guards Party, business, availability and active status.                                                                                        |
| Imported history      | `imported_invoice_snapshots` and `imported_payment_sources` bind immutable original documents and receipt provenance. `invoice_adjustments` accounts for noncash settlements.                                                                            |
| Openings              | `opening_receivables`, `opening_versions`, `opening_allocations` and `opening_operations` preserve imported and manual debt separately. A Party may have one manual opening. `party_creation_operations` protects creation replay.                       |
| Stock                 | `stock_movements` is the append-only stock ledger; `item_stock` caches each Item's latest balance. `stock_settings`, `stock_corrections` (+ lines) and `stock_operations` hold the stock start date, opening stock and replay keys. See schema 13 below. |
| Audit and maintenance | `audit_events` is append-only. `schema_migrations` stores the verified ledger. `local_backup_settings` stores profile preferences and the last verified result.                                                                                          |

`invoice_revisions` and `invoice_operations` record guarded actions. `recycle_bin_entries` stores protected originals and removal intent. `workspace_preferences` and `invoice_numbering_configuration` own user settings and series configuration.

## Invariant enforcement

- UUIDs are independent of business invoice numbers. Unique business/series/serial and request keys guard issue and replay. Rust calculates and writes line totals, receipt, allocations and audit atomically.
- Header totals and allocation limits are constrained by SQLite. Rust checks line sums, entire-receipt allocation and overflow across rows.
- SQLite uses foreign keys, WAL, FULL synchronous and a five-second busy timeout. Startup runs `quick_check`. [Backup and restore](BACKUP_AND_RESTORE.md) requires full integrity, foreign-key, ledger, snapshot and stock ledger checks.

## Indexes

Indexes support Party/Item lookup, recent Sales and Party history, historical rates, payments, allocations and audit. See migration DDL for exact columns. SQLite NOCASE has limited Unicode case handling. Preserve entered text and measure affected query plans.

## Receivable aggregate limit

Sum issued invoice totals minus active allocations and valid adjustments with checked intermediates. Invoice creation rejects a projected Party balance beyond `i64::MAX` in the issue transaction before reserving a number.

## Unified imported history - schema 5

Preserve source tax and line descriptions without inventing Item links or cash. Source-inactive records stay inactive. Missing cancellation timing can block pre-cutoff reports. See [legacy migration](LEGACY_MIGRATION.md).

## Manual openings and workspace tools - schema 6

A positive explicit Party opening creates its immutable version and audit atomically. Zero creates no opening. Legacy openings retain their import batch and manual openings have none. Current workspace selection serializes changes and rejects requests from the previous generation.

## Party type - schema 12

Migration 0012 adds `parties.party_type` (`CUSTOMER`, `SUPPLIER`, `BOTH`; default `CUSTOMER`, checked by SQLite). Existing and imported Parties are customers. Rust refuses a change to `SUPPLIER` while the Party has any sale invoice, opening receivable or Payment-In, and refuses an opening receivable on a new Supplier only Party. New Sale lists only Customer and Both Parties (display filter). The reverse guard (purchases) comes with purchases.

## Stock ledger - schema 13

Migration 0013 adds `items.purchase_rate_paise` and `items.min_stock_milli` (nullable) and these tables:

| Table                                         | Purpose                                                                                                                                                                                                                                                                                                                                                        |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `stock_settings`                              | One row per business: stock start date and the time stock started. Written by the first opening stock save; cannot change.                                                                                                                                                                                                                                     |
| `stock_movements`                             | Append-only ledger. `seq` is the posting order per business. Kind `OPENING`, `PURCHASE`, `PURCHASE_REVERSAL`, `SALE`, `SALE_REVERSAL`, `ADJUSTMENT` or `COST_ADJUSTMENT`; source (type, id, revision, line); signed qty in thousandths and value in paise; cost status `EXACT`/`ESTIMATED`/`MISSING`; the Item's balance after the row; `reverses_id`; reason. |
| `item_stock`                                  | Cache per Item: qty, value, average unit cost (millipaise), Cost missing, `last_seq`. Always equal to the Item's latest ledger row.                                                                                                                                                                                                                            |
| `stock_corrections`, `stock_correction_lines` | One immutable record per opening stock, Adjust Stock (`ADJUST`), Stock Count (`COUNT`, numbered `SC/<FY>/0001`) or Fix Cost (`FIX_COST`): business date, reason, and per line the entered qty and cost rate (millipaise). Count lines that match stock are stored and post nothing.                                                                            |
| `stock_operations`                            | Idempotency key, request hash and saved result for stock commands.                                                                                                                                                                                                                                                                                             |

SQLite triggers refuse UPDATE and DELETE on the ledger, corrections and settings; a ledger row whose `seq` or running balance does not follow the previous row; a reversal that does not mirror its original row; a second reversal of one row; a second `OPENING` for an Item; and an `item_stock` value that differs from the latest ledger row. Health and backup verify also re-add every Item's rows and compare them with `item_stock`; a mismatch stops with an error and is never repaired automatically. Posting rules are FIN-12 in [Decisions](DECISIONS.md).

Corrections (#93, FIN-13) post with `source_type = 'STOCK_CORRECTION'`: Adjust Stock and Stock Count one `ADJUSTMENT` per changed Item; Fix Cost one `COST_ADJUSTMENT` (qty 0). The row's `reason` repeats the correction reason. A correction's value change is the sum of its rows' `value_paise`; this is the Profit report's "Stock corrections" line. Stock Count numbers are the next numeric serial among that year's `SC/<FY>/` numbers, inside the save transaction, so a failed save uses no number.
