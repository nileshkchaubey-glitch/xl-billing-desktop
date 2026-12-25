# Data model

Schema 17. Exact DDL and triggers are in [migrations 0001–0017](../apps/desktop/src-tauri/migrations/). The [migration registry](../apps/desktop/src-tauri/src/infrastructure/sqlite.rs) verifies applied versions and checksums. See [Decisions](DECISIONS.md) for financial invariants.

## Tables and storage policy

| Area                  | Tables and purpose                                                                                                                                                                                                                                                    |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Profile and masters   | `businesses` is a singleton per profile. `parties` and `items` use stable IDs, active flags and restricted references. Item precision is 0–3. `parties.party_type` is `CUSTOMER`, `SUPPLIER` or `BOTH` (default `CUSTOMER`).                                          |
| Sales                 | `invoice_series` tracks financial-year serials. `invoices` and `invoice_lines` keep immutable identities, input and final quantities, amounts, and revision history. Draft JSON lives in `invoice_drafts` and consumes no serial.                                     |
| Payments              | `payments` holds positive receipts and state. `payment_allocations` uses unique payment/invoice pairs and guards Party, business, availability and active status.                                                                                                     |
| Imported history      | `imported_invoice_snapshots` and `imported_payment_sources` bind immutable original documents and receipt provenance. `invoice_adjustments` accounts for noncash settlements.                                                                                         |
| Openings              | `opening_receivables`, `opening_versions`, `opening_allocations` and `opening_operations` preserve imported and manual debt separately. A Party may have one manual opening. `party_creation_operations` protects creation replay.                                    |
| Stock                 | `stock_movements` is the append-only stock ledger; `item_stock` caches each Item's latest balance. `stock_settings`, `stock_corrections` (+ lines) and `stock_operations` hold the stock start date, opening stock and replay keys. See schema 13 below.              |
| Purchases             | `purchase_series` (yearly `PUR/<FY>/000001`), `purchase_bills` + `purchase_lines` (supplier and item snapshots), `purchase_revisions`, `purchase_operations`, `purchase_edit_context`, `purchase_drafts` (singleton) and `purchase_bin_entries`. See schema 14 below. |
| Payment-Out           | `supplier_payments` (+ `supplier_payment_allocations` to a purchase bill or the opening To pay), `opening_payables` + `opening_payable_versions` (one per supplier), `payment_out_operations` and `supplier_payment_bin_entries`. See schema 15 below.                |
| Planner               | `planner_lines` holds the jobs and short notes of Home. It is not a record: lines change and are deleted without an audit row. See schema 16 below.                                                                                                                   |
| Audit and maintenance | `audit_events` is append-only. `schema_migrations` stores the verified ledger. `local_backup_settings` stores profile preferences and the last verified result.                                                                                                       |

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

Migration 0012 adds `parties.party_type` (`CUSTOMER`, `SUPPLIER`, `BOTH`; default `CUSTOMER`, checked by SQLite). Existing and imported Parties are customers. Rust refuses a change to `SUPPLIER` while the Party has any sale invoice, opening receivable or Payment-In, a change to `CUSTOMER` while it has any purchase bill (schema 14), opening To pay or Payment-Out (schema 15), and an opening receivable on a new Supplier only Party. New Sale lists only Customer and Both Parties (display filter).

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

## Purchase bills - schema 14

Migration 0014 adds these tables (no change to existing tables):

| Table                   | Purpose                                                                                                                                                                                                                                                                                                                                                        |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `purchase_series`       | One row per business and financial year; `next_sequence` only moves forward and is advanced inside the save transaction.                                                                                                                                                                                                                                       |
| `purchase_bills`        | Supplier (Supplier or Both) and its name/phone/address snapshot, our number, `financial_year`, optional supplier bill no. with its key (lowercase, spaces removed), bill and due date, notes, subtotal, discount kind/value/amount, other charges label/amount, round-off (−99..99 paise), total, status `ACTIVE`/`CANCELLED`, revision, request key and hash. |
| `purchase_lines`        | Item snapshot, packs, qty per pack, final qty (text and thousandths), rate kind `UNIT`/`PACK`, rate, amount, unit rate (last buy rate), item cost (schema 17).                                                                                                                                                                                                 |
| `purchase_revisions`    | Immutable snapshot per revision (`SAVED`, `AMENDED`, `CANCELLED`) with reason.                                                                                                                                                                                                                                                                                 |
| `purchase_operations`   | Request key, hash and result of edit, cancel and move-to-bin.                                                                                                                                                                                                                                                                                                  |
| `purchase_edit_context` | Exists only inside an edit or cancel transaction; health counts leftovers as invalid.                                                                                                                                                                                                                                                                          |
| `purchase_drafts`       | Singleton working draft (`id = 'working'`), separate from `invoice_drafts`; consumes no number.                                                                                                                                                                                                                                                                |
| `purchase_bin_entries`  | Purchase Recycle Bin entries with the original snapshot and its hash. Separate from `recycle_bin_entries`, whose type CHECK is unchanged.                                                                                                                                                                                                                      |

SQLite refuses: deleting a bill, series, revision, operation or bin entry; changing a bill outside an edit context for its current revision (number, supplier, FY, snapshots and request key never change; a cancel keeps the date, total and bill no.); changing lines outside an edit; a second active bill with the same supplier, FY and bill no. key; totals that do not add up; a bin entry without a matching cancellation. `items.purchase_rate_paise` is the unit rate of the newest active purchase line that is not free (bill date, then save time), recalculated on save, edit and cancel; NULL when none. Migration 0017 does not recalculate it, so an item bought before it keeps its rate until its next purchase save.

Stock rows (FIN-14) use `source_type = 'PURCHASE'`: `PURCHASE` per line (value = the line's item cost, schema 17; the line amount on an older bill), `PURCHASE_REVERSAL` mirroring it on edit, cancel or bin, and a `COST_ADJUSTMENT` (qty 0, same source and line) when a purchase fills negative stock or a reversal normalises the value. These purchase adjustment rows are the Profit report's "Stock cost adjustments"; corrections keep `source_type = 'STOCK_CORRECTION'`.

Each bill's paid amount is its active Payment-Out allocations (schema 15); To pay = total − paid, and 0 once cancelled.

## Payment-Out - schema 15

Migration 0015 adds these tables (no change to existing tables, CHECKs or triggers):

| Table                          | Purpose                                                                                                                                                                                                                                        |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `opening_payables`             | One opening "To pay" per supplier (unique per business and supplier): date, notes, request key and hash. Supplier or Both party only.                                                                                                          |
| `opening_payable_versions`     | Immutable amount history. Revision 1 is the opening (more than 0); a correction adds a revision dated today, never below what is paid and never before an earlier version.                                                                     |
| `supplier_payments`            | Payment-Out: supplier, date, amount, method `CASH`/`BANK`/`UPI`/`OTHER`, reference, notes, source `PAYMENT_OUT` or `PAID_NOW` (with its purchase bill), status `ACTIVE`/`REVERSED`, request key and hash, reversal reason, time, key and hash. |
| `supplier_payment_allocations` | Exactly one target per row: a purchase bill or an opening To pay; amount more than 0; one row per target per payment.                                                                                                                          |
| `payment_out_operations`       | Request key, hash and result of opening To pay corrections.                                                                                                                                                                                    |
| `supplier_payment_bin_entries` | Reversed Payment-Out with the original snapshot and its hash. Separate from `recycle_bin_entries`.                                                                                                                                             |

SQLite refuses: deleting any of these rows; changing a payment except one reversal of an active payment; changing an allocation, opening or version; a payment for a Customer only party; an allocation to another supplier's or business's bill, to a cancelled bill, dated before the bill or opening date, beyond the target's due or beyond the payment's unallocated amount; a bin entry without a matching reversal. A purchase bill with an active Payment-Out cannot be updated and its lines cannot be deleted. Rust also checks that allocations add up to the amount exactly, that each due the screen showed is still current, and that To pay stays within the money limit (FIN-15). Health counts a payment whose allocations do not add up to its amount.

## Planner - schema 16

Migration 0016 adds `planner_lines` (#188; no change to existing tables): `id` (UUID made by the form, so it is also the request key), `business_id`, `kind` (`JOB` or `NOTE`), `text` (1–200 characters, trimmed), `day` (the day to do the job, or null for any day), `done_on` (the day of the tick, or null), `created_at` and `updated_at`. A note has no day and no tick. The words never go to `audit_events`, logs or error messages. Done jobs are kept; `list_planner_lines` returns those of the last 7 days. Undo of a delete adds the same line again with its old id and time. Backups hold the planner like every other table; an older backup restores with an empty one.

## Item costs - schema 17

Migration 0017 (#242) computes nothing and changes no old row:

| Change                                     | Purpose                                                                                                                                                                                                        |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `purchase_lines.cost_paise`                | Item cost of the line (FIN-14). NULL on a bill saved before schema 17; an edit fills it, a cancel does not. A bill has it on all its lines or on none, and then they add up to subtotal − discount + charges.  |
| `items.typed_cost_paise`, `.typed_cost_at` | Cost per unit typed by the owner and when. Every typed cost is in `audit_events` (`TYPED_COST_SAVED`).                                                                                                         |
| `sale_line_costs`                          | Estimated cost of a sale line that has no known stock cost: invoice, revision, position, version, item, qty, cost, source (`LAST_BUY`, `TYPED`, `FILLED`). The newest version counts. No update and no delete. |

`save_item_costs` and `fill_costs` (FIN-19) keep their request key, hash and answer in one `audit_events` row (`item_cost_request`). `save_item_costs` types a cost, or posts a Fix Cost when stock has none, and fills old bills if asked, all in one transaction; `preview_cost_fill` counts the same bills and writes nothing. `item_costs` reads the Item costs page: sale of the last 30 days after bill discount, and the cost a new bill uses now.

Health and backup verify check both: the line costs of each purchase add up, and each `sale_line_costs` row belongs to its line of the bill (an older revision is read from its saved snapshot).

## Stock and purchase reports (#102)

Read-only queries, no schema change (`application/stock_purchase_reports.rs`, SQL in `infrastructure/stock_purchase_reports.rs`, FIN-16). Each report reads in one transaction and sums in checked i64 paise.

| Command                   | Reads                                                                                                                                                                                                                          |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `stock_summary`           | Every active Item (and inactive Items with stock rows): `item_stock` when as of now, else `stock_movements` with `business_date` ≤ the date. Status Short / Low (`items.min_stock_milli`) / Cost missing. Total = sum of rows. |
| `item_stock_ledger`       | One Item's `stock_movements` by business date then `seq`: opening (rows before From), in, out, value change and a running balance; at most 20,000 rows per report.                                                             |
| `purchase_report`         | Active `purchase_bills` by bill date with subtotal, discount, other charges, round-off, total, paid (active allocations) and To pay.                                                                                           |
| `payment_out_report`      | Active `supplier_payments` by date with method totals and the bills each paid for.                                                                                                                                             |
| `payables_report`         | Suppliers with an active bill or opening To pay: the same dues as `supplier_to_pay`, aged by bill or opening date.                                                                                                             |
| `stock_purchase_overview` | Dashboard: current stock value and counts, total To pay and suppliers to pay.                                                                                                                                                  |

The Stock corrections report reuses `list_stock_corrections`.

## Profit (#103)

Read-only queries, no schema change (`application/profit.rs`, SQL in `infrastructure/profit.rs`, FIN-20). Each command reads in one transaction and sums in checked i64 paise.

| Command          | Reads                                                                                                                                                                                                                                                                                                                                        |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `profit_report`  | Issued `invoices` by bill date with their lines, each with its active `SALE` stock row or the newest `sale_line_costs` row of the current revision, grouped by bill, party, item or month. The period lines come from `stock_movements` (`ADJUSTMENT`, `COST_ADJUSTMENT`) and from active `purchase_bills` whose lines have no `cost_paise`. |
| `invoice_profit` | The same for one bill, with every line: discount share, cost, where the cost comes from and profit.                                                                                                                                                                                                                                          |
