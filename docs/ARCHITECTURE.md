# Architecture — XL Billing Desktop 0.1.12

**Verified source baseline: 16 November 2026.** Tauri config declares **0.1.12**, and Rust `infrastructure/sqlite.rs` declares **SCHEMA_VERSION = 11** with checked migrations `0001`–`0011`. Review performed on the local `chore/repo-cleanup-20261116` checkout at code/doc baseline `1b95420`. This is an architecture description, **not a new release or test certification**. The owner's 0.1.12 customer pilot is owner-reported PASS; general production, signing and independent customer data reconciliation remain unverified.

The original 0.1.9/schema-9 architecture narrative is available from Git (`git show 1b95420:docs/ARCHITECTURE.md`). For current authority read [START_HERE](START_HERE.md), [TASKS](TASKS.md), [RELEASE_PLAYBOOK](RELEASE_PLAYBOOK.md) and [REPOSITORY_MAP](REPOSITORY_MAP.md). Older historical acceptance results remain in [archive](archive/README.md).

## Authority and dependency direction

`React / TypeScript → typed BillingApi → Tauri IPC adapter → Rust application services → exact Rust domain + transactional SQLite infrastructure → local database`.

- **React** handles form state, keyboard navigation, focus, local search, view preferences and provisional previews. Financial previews cannot authorize a persisted invoice or receipt.
- **Type contracts** are maintained in `packages/contracts/index.ts` and `apps/desktop/src-tauri/src/contracts.rs`. Production UI calls the one native adapter, `apps/desktop/src/services/billing-api.ts`.
- **Rust domain** (`domain/money.rs`, `billing.rs` and `numbering.rs`) owns checked integer-paise money, item quantity precision, Packs × Qty/Open Box, line rounding, dates and numbering policies.
- **Rust application** (`application/*.rs`) owns transaction boundaries, final validation, idempotency, issuing, independent receipts, audited amendments/cancellation, imported history, opening receivables, reporting, backup/recovery and Recycle Bin operations.
- **SQLite infrastructure** (`infrastructure/*.rs`) contains parameterized reads/writes, migrations, verified data access, financial and audit constraints. It is not an interchangeable cloud backend.
- **Printing** renders persisted invoice snapshots, not mutable Items or a recomputed browser subtotal. Keep screen layout separate from A5 print CSS.

Money travels over JSON as decimal strings of exact integer paise. Qty and Packs are validated strings. No floating-point persisted finance or React-owned outstanding balances. Current finance and permission decisions are in [DECISIONS](DECISIONS.md) and [DATA_MODEL](DATA_MODEL.md).

## Frontend responsibilities

All paths below are relative to `apps/desktop/src/`.

| Path                                                                   | Current role                                                                                                                                                                         |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `main.tsx`, `app/App.tsx`, `app/hooks/`                                | Tauri UI bootstrap, views, common workflow and safe-close/draft protection                                                                                                           |
| `features/invoice-entry/InvoiceEditor.tsx`, `useInvoiceAmendment.ts`   | Live New Sale and eligible audited Sales Edit; one shared editor with mode-specific state                                                                                            |
| `features/invoices/InvoiceDetail.tsx`, `InvoiceDocument.tsx`           | Saved invoice detail, immutable printed document, print options/size                                                                                                                 |
| `features/invoices/InvoiceAmendment.tsx`                               | **Retained historical component**, not a live route import; architecture tests and file-specific import guard still reference its path. Do not treat this file as the active edit UI |
| `features/sales/`, `features/payments/`, `features/masters/`           | Sales listing/sorting, fully allocated Payment-In/reversal, Party and Item screens                                                                                                   |
| `features/migration/LegacyArchive.tsx`                                 | Historical imported-source inspection. Native import commands are implemented in Rust; source list and preview are distinct from the financial authority                             |
| `features/recycle-bin/RecycleBin.tsx`                                  | Read-only bin history and eligible audited Sales/Payment move-to-bin actions; Restore/Hard Delete **ON HOLD**                                                                        |
| `features/settings/LocalBackup.tsx`, `InvoicePrintSettings.tsx`        | Verified local Backup & Restore, saved A5 template options                                                                                                                           |
| `features/settings/GoogleDriveConnection.tsx`, `GoogleDriveBackup.tsx` | Source-level integration/UI exists; **do not equate component existence with owner-approved production cloud activation or restore certification**                                   |
| `design-system/styles.css` and imported style sheets                   | Actual ordered CSS/print cascade; do not assume every print stylesheet is last                                                                                                       |
| `services/billing-api.ts`                                              | Production native adapter; test-support transport is separate                                                                                                                        |

The unused `components/SortHeader.tsx` was removed in Phase 2 after build, 32/32 focused React tests and architecture guards passed. Sales retains its own sortable semantic table headers. See [Phase 2 audit](archive/PHASE2_CLEANUP_AUDIT_20261116.md).

An installed Tauri desktop uses local assets and WebView2; it does not require a production HTTP server or an always-on cloud database for ordinary offline invoices. Browser/Rust test bridge is `test-support` only and must not be mistaken for native installed behavior.

## Rust responsibilities

All paths relative to `apps/desktop/src-tauri/src/`.

| Layer                                                                                                       | Relevant current modules / invariants                                                                                                                   |
| ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Native `lib.rs`, `commands.rs`, `profile.rs`, `workspace.rs`                                                | IPC dispatch, profile selection, identity checks, transactional workspace switching and old-generation command rejection                                |
| `application/invoices.rs`, `drafts.rs`, `numbering.rs`                                                      | Canonical issue requests, idempotent replay, atomic invoice serial/line/initial receipt/audit/draft cleanup                                             |
| `application/revisions.rs`                                                                                  | Eligible amendments and cancellation; preserved revision snapshots, reason, expected version and key; blocks imported invoices and allocated paid Sales |
| `application/payments.rs`                                                                                   | Payment-In, exact allocation, guarded independent receipt reversal; original invoice receipts are not independently reversible                          |
| `application/recycle_bin.rs`, `infrastructure/recycle_bin.rs`                                               | Audited eligible Invoice/Payment move-to-bin; prohibits unsupported ₹0 Sales and imported-source receipt actions                                        |
| `application/legacy.rs`, `domain/legacy_import.rs`, `legacy_unified.rs`, `infrastructure/unified_legacy.rs` | Bounded private-v1 source validation, explicit Party mapping, provenance, noncash settlement adjustments, isolated imported profiles                    |
| `application/openings.rs`, `master_batch.rs`, `item_sales.rs`                                               | Approved independent Party openings, bounded master review/apply, read-only Item sales trace                                                            |
| `application/backups.rs`, `profile.rs`, `workspace.rs`                                                      | Consistent snapshots, manifest/SHA and schema checks, isolated copied restores, explicit selected workspace                                             |
| `application/reports.rs`, `queries.rs`, `infrastructure/finance.rs`                                         | Checked financial reads, Party outstanding, audit/report semantics                                                                                      |
| `infrastructure/sqlite.rs`, `migrations/`                                                                   | Migration registry/checksums, SQLite opening, WAL/FULL durability and guarded transactional upgrades                                                    |

No applied migration should be edited or removed. Never treat historical values as live editable masters. All current features remain subject to source-specific tests and owner scope.

## SQLite versioned schema (current: 11)

The actual migration registry in `apps/desktop/src-tauri/src/infrastructure/sqlite.rs` includes:

| Schema | Migration                        | Purpose                                                                             |
| -----: | -------------------------------- | ----------------------------------------------------------------------------------- |
|      1 | `0001_core.sql`                  | Original local business, masters, invoices, audit and drafts                        |
|      2 | `0002_finance.sql`               | Payments/reversals, revisions and workspace preferences                             |
|      3 | `0003_party_city.sql`            | Party City                                                                          |
|      4 | `0004_legacy_openings.sql`       | Legacy opening receivables support                                                  |
|      5 | `0005_unified_legacy.sql`        | Immutable integrated original invoices, receipts, adjustments and source provenance |
|      6 | `0006_manual_openings.sql`       | Manual Party opening records and backup preferences                                 |
|      7 | `0007_numbering.sql`             | Configurable numbering preferences                                                  |
|      8 | `0008_sales_column_widths.sql`   | Saved Sales column widths                                                           |
|      9 | `0009_invoice_print_options.sql` | Invoice print options                                                               |
|     10 | `0010_recycle_bin.sql`           | Audited financial Recycle Bin                                                       |
|     11 | `0011_invoice_recycle_bin.sql`   | Invoice move-to-bin support                                                         |

SQLite enables foreign keys, WAL journal, `synchronous=FULL` and a 5-second busy timeout. The migration ledger checks hashes and rejects unreviewed future/changed schema versions; pre-upgrade safety snapshots are required where configured. **Schema 12 is only planned** for any future approved additive change, not present.

The older [DATA_MODEL](DATA_MODEL.md) diagrams describe original finance and legacy layers; verify migration 10/11 SQL and current Rust source rather than assuming that older ERD is exhaustive.

## Save and recovery path

1. Invoice Entry retains a stable request key and a separate unsaved draft; an incomplete draft is not a financial invoice.
2. Rust validates ISO dates, Party/Item IDs, item precision, nonnegative paise, permitted discounts and the canonical issue payload. Blank Packs means Open Box (`Final Qty = Qty`); positive integer Packs means `Final Qty = Packs × Qty`. Final-unit Rate is applied to Final Qty. Round once per line, half up.
3. A single immediate SQLite transaction checks replay, Party outstanding overflow, reserves the financial-year number, persists immutable invoice/line/master snapshots, optional initial receipt and allocation, audit events and matching draft deletion.
4. Identical successful replay returns the issued record; changed payload under the same key is refused. Failed save rolls back without consuming a serial number.
5. Subsequent independent Payment-In receipts must be fully allocated. Amendments/reversal/cancellation respect imported-source immutability, paid-invoice guards and recorded audit.
6. Recovery always validates an original backup, makes a separate new workspace, upgrades **only the verified copy** when required, then opens it via explicit selection. Original profile, source backup, receipts and old evidence remain intact. See [BACKUP_AND_RESTORE](BACKUP_AND_RESTORE.md).

## Persistence and security

An OS-account-local SQLite profile is the business-record authority, not browser storage. Immutable snapshots of issued/imported invoices, allocated receipts, original history and audit must survive master changes and upgrades. UTF-8 names/addresses/notes in Hindi/Gujarati must be preserved. Provisional UI state does not overwrite finance records.

Current app profile identifier is `in.xlbilling.desktop.preview`. The customer candidate installer is **unsigned**. Its SHA-256 proves file identity only, not signing or installed customer-data acceptance. Some cloud/Google source modules exist; **no automatic live sync or cloud service activation is authorized** by architectural documentation.

## Extension and evidence boundaries

Never equate code presence with production acceptance. The owner-reported successful 0.1.12 controlled pilot (data, functions, real paper printing) is separate from direct native checks; general clean-device, signing, customer executable, reconciled restore and full Windows testing remain outstanding per [RELEASE_PLAYBOOK](RELEASE_PLAYBOOK.md).

- Original customer invoices and receipts remain immutable; the proposed imported-invoice/date correction workflow was cancelled by the owner.
- Payment-In Edit, eligible paid Sales Edit, ₹0 Sale Delete, purchase-rate/margin, purchases/expenses and stock need separately approved financial policies; see [TASKS](TASKS.md).
- Additional A5 template proposal was cancelled; retain implemented Classic and Compact options.
- Private historical implementation and QA files remain available via [archive](archive/README.md), not as a current general-release PASS.

**One next action:** maintain current schema/finance invariants and ask owner approval for any future code/financial change; Phase 3 is documentation only.
