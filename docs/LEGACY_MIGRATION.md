# Unified legacy history — retired import UI and immutable records

**Source-checked 16 November 2026:** The **0.1.12/schema-11** desktop preserves existing imported records, but the one-time JSON import UI and production IPC entrypoints were retired at `2569177`. `App.tsx`, `billing-api.ts` and `commands.rs` no longer expose new legacy imports. Rust preview/planning and isolated publishing remain for synthetic bridge diagnostics and regression tests in `application/legacy.rs`, `domain/legacy_import.rs`, `domain/legacy_unified.rs` and `infrastructure/unified_legacy.rs`. Schema 5 introduced integrated history; **schema 11 is the current maximum**. Old source/cutover wording remains in Git (`git show 1b95420:docs/archive/historical/LEGACY_MIGRATION.md`).

The owner reported that historical customer data was imported and reconciled during the controlled pilot. This is **owner-reported**, not a fresh independent audit of the customer's current invoice/receipt/backup files. Importing any new real source, changing dates, correcting imported invoices or reimporting an active business requires a new exact owner decision and the [release recovery gates](RELEASE_PLAYBOOK.md).

## What the retained diagnostic importer preserves

- **Regular financial records:** verified original-date imported invoice headers, saved immutable source document lines/tax/provenance, cash receipts in `payments`/`payment_allocations` and historical settlement discounts as **noncash adjustments**, not invented receipts.
- **Party debt:** `unpaid active invoice amounts − active cash allocations − validated source adjustments + independently approved opening debt − its allocations`. Never double count an imported invoice as an independent Party opening.
- **Original states:** cancelled/deleted/recycled source invoices retain original provenance/state, without reviving them as new live sales. Source cancellation evidence governs as-of history; missing timestamps may block pre-cutoff as-of reports.
- **Unresolved source identity:** missing Item IDs may retain original description and amount as source snapshots; do **not** invent an Item master. Ambiguous/missing Party mappings must be reviewed explicitly; never match Party by name alone.
- **Original immutable audit:** imported invoices **cannot be amended or cancelled**, and imported-source cash receipts cannot be overwritten or independently reversed. Current `application/revisions.rs` and `application/recycle_bin.rs` enforce these restrictions. The proposed imported-date correction was cancelled by owner.

Source invoice tax can be preserved in the historical document without treating the application as a new GST calculation engine. Original JSON remains private evidence and must not be silently edited to force reconciliation.

## Diagnostic test flow — separate synthetic destination only

The test-only bridge exposes these retained Rust operations. This is not an installed-app import workflow, and it does not authorize new real-source imports or customer cutover. Use disposable synthetic data and explicit diagnostic inputs only.

1. **Protect the source.** Keep an original byte-preserved private-v1 export and its SHA-256 on independent storage. Use a disposable profile for development checks. Do not alter the installed customer's business or original exported JSON.
2. **Preview and validate.** Native preview reads a bounded local file, verifies source content and cutoff date, and reports reconciled totals, mappings, warnings and blockers. Current source limits include **20 MiB**, up to **50,000 collection rows** and **300,000 parsed nodes**; these are bounds, not performance promises. An oversized or unsupported file requires a separate reviewed change.
3. **Resolve Parties and openings.** Map ambiguous Party identities explicitly, verify paid and inactive originals, and approve only **independent** opening debt not already represented by invoice history. Unverified positive openings or incompatible settlement evidence must block posting.
4. **Confirm isolated destination.** Select the target parent/profile and explicitly approve the previewed checksum, counts and mappings. The importer stages and verifies a new business profile; it does not rewrite original customer profiles or replace a previous active database.
5. **Publish without activating the test profile.** Synthetic bridge publication creates a separate marked profile and leaves the active workspace unchanged. Tests verify source bytes, the current Bootstrap result and idempotent retry behavior. There is no production import command or automatic imported-workspace activation through the retired UI.
6. **Reconcile before billing.** Inspect Sales, Payments, Parties, source entries, statements, report dates, receipts, allocations, adjustment totals and independent openings. Verify a fresh local backup and **restore into another isolated workspace** before any approved customer cutover.

Any future real-source import needs a separately reviewed and owner-approved workflow; the removed UI must not be inferred from retained diagnostic methods or old screenshots.

## Validation / failure rules

- Inconsistent source SHA, unsupported version/format, invalid dates, duplicate source identity conflicts, excess settlements, sub-paise financial mismatch or missing receipt transactions must be rejected. An aggregate `paid` field alone never justifies fake dated cash entries.
- Source `mode == "Discount"` is a noncash adjustment. An actual embedded cash transaction is an allocated receipt. Invoice-level discounts remain separate from source settlements.
- Source `openingBal` is independent debt only when the owner verified it is **not** already covered by an imported invoice. Do not create zero placeholder debt or convert existing openings behind the owner's back.
- Immutable original snapshots and source receipt provenance must survive subsequent master edits, backups and schema upgrades. Any future imported-invoice date/edit correction needs a **new explicit approved business policy**; it is not present in 0.1.12.
- No modern-invoice recalculation, silently inferred rate/Qty, automatic GST, invented Party/Item identity or destructive import of recycled rows is acceptable.
- Reimport and idempotency checks must not create duplicate invoices, receipts, allocations or opening receivables.

## Source, testing and limitations

| Layer                                      | Current authoritative path                                                                                               |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| Validation / source bounds                 | `apps/desktop/src-tauri/src/domain/legacy_import.rs`                                                                     |
| Unified posting choices                    | `apps/desktop/src-tauri/src/domain/legacy_unified.rs`                                                                    |
| Retained diagnostic preview and publishing | `apps/desktop/src-tauri/src/application/legacy.rs`                                                                       |
| Source snapshots and financial persistence | `apps/desktop/src-tauri/src/infrastructure/unified_legacy.rs`                                                            |
| Source read-only history UI                | `apps/desktop/src/features/migration/LegacyArchive.tsx`                                                                  |
| Original schema and audit                  | `migrations/0005_unified_legacy.sql`, followed by additive migrations through `0011`                                     |
| Related tests and historical QA            | `apps/desktop/src-tauri/tests/`, [historical unified import acceptance](archive/historical/UNIFIED_LEGACY_ACCEPTANCE.md) |

Source-specific synthetic QA does not replace independent customer checksum/reconciliation, installed native testing or verified external recovery. Use [BACKUP_AND_RESTORE](BACKUP_AND_RESTORE.md), [KNOWN_LIMITATIONS](KNOWN_LIMITATIONS.md) and the current [RELEASE_PLAYBOOK](RELEASE_PLAYBOOK.md) before making an import decision.

**One next action:** preserve existing imported history and original evidence. New production import or correction workflows remain unavailable and require a separate owner decision.
