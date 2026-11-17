# Owner guide — XL Billing 0.1.12 controlled pilot

**Current operator boundaries (source-reviewed 16 November 2026):** Refer to [START_HERE](START_HERE.md), [RELEASE_PLAYBOOK](RELEASE_PLAYBOOK.md), [KNOWN_LIMITATIONS](KNOWN_LIMITATIONS.md) and [BACKUP_AND_RESTORE](BACKUP_AND_RESTORE.md) for current source, permissions and recovery. The one-customer 0.1.12/schema-11 pilot's functionality, data and physical printing are **owner-reported OK**, not independently certified general release.

- **Sale / Payment-In:** existing workflows use Rust for persisted amounts, numbering and receipt allocations. Imported original invoices/receipts remain immutable.
- **Eligible Sales Edit and Recycle Bin:** full-page audited Sales Edit and guarded Sales/Payment Delete exist. Paid Sales with active allocations cannot undergo ordinary edit; ₹0 Sales Delete is blocked; Restore and Hard Delete are on hold.
- **Backup / Restore:** Settings → Backup & Restore → Backup Now verifies a snapshot. Restore Backup makes a **separate validated copy**; Open Restored Data is an explicit additional step. Keep independent off-device backups; never overwrite the only original.
- **Unimplemented or not authorized:** Payment-In Edit as reversal + replacement, purchases/stock/margin, live cloud sync and further customer rollout require separate approval. An unsigned pilot installer is not general production certification.

## Historical 0.1.9 synthetic beta instructions (23 October 2026)

The dated instructions below are retained for source-specific historical reference. Some screen labels, print and restore steps differ in 0.1.12. **Do not treat these as current installation, migration or release instructions.**

**HISTORICAL OPERATOR NOTE (23 OCT 2026):** This guide's original synthetic beta wording is historical. The owner has approved XL Billing **0.1.9 for a controlled customer pilot** after their own legacy import, printer, backup/recovery and financial reconciliation checks. During pilot keep verified daily off-device backups, reconcile invoices/receipts/outstanding, do not duplicate entries in old/new apps, and stop affected financial workflow if a discrepancy arises. This is _not_ full release certification. Start with [START_HERE.md](START_HERE.md) and [BACKUP_AND_RESTORE.md](BACKUP_AND_RESTORE.md).

This candidate uses a separate test profile for owner acceptance. Enter fictional records only. [Legacy JSON import support](LEGACY_MIGRATION.md) now places verified historical invoices/receipts in regular Sales/Payments and Party statements in a new profile, with separately approved independent opening debt; actual business import/cutover requires fresh owner authorization. It does not replace either older billing application automatically. GST, inventory, merging, deployment and live billing remain outside this local task. Earlier [sprint evidence](archive/historical/RAPID_MVP_SPRINT.md) identifies its own source, not this changed candidate.

## Start and business setup

Start the Tauri desktop application on a machine with its platform prerequisites. A browser alone cannot save business data. On the cloud Linux runner, the documented native preview can keep a synthetic profile across launches; its default smoke mode instead creates a new temporary profile. For development, follow the README. The first screen asks for Business name, address and phone. These appear on newly saved invoices. Later changes in Settings do not rewrite old invoices.

## Add a Party and Items

Open Parties and choose Add Party, or use Add Party within New Sale. A name is required. Add fictional phone/address details if helpful. The item picker also offers Add Item. Set the sale rate in rupees, the unit, and allowed quantity decimals: 0 for whole pieces, up to 3 for weight/volume. Brand and Packing are optional descriptions. Creating a master while entering a sale keeps the working invoice.

Within New Sale, type a new Party or Item name and choose **+ Add new Party/Item**. The form starts with that search name. Press **Alt+N** in the search field to create using the current name, even when matching records are visible; Enter selects a visible match or creates when there are no matches. The separate **+ Add Party** button starts blank. Cancel returns to the original search; reopening starts a fresh form. Creating an Item selects it only in that row and moves focus to Packs. Creating a Party moves focus to the first Item.

## Enter a sale

1. Open New Sale. Type the Party name and choose with arrows/Enter. The prior invoice balance appears below the field.
2. Enter Bill date and optional Due date as DD/MM/YYYY, and add Notes if needed. Invalid calendar dates are rejected. Invoice numbers are assigned only after successful save, in an April–March financial-year series.
3. Choose an Item. Its most recent rate for that Party is suggested when available; otherwise its master rate is used. Check the rate before saving; it can be overridden for this invoice.
4. Leave Packs blank for an open box: Qty 25 at ₹4.20 gives Final Qty 25 and Amount ₹105.00. For 3 parcels, enter Packs 3 and Qty 25 per pack: Final Qty 75 and Amount ₹315.00. Rate is always per final unit. Zero/fractional/negative Packs are invalid.
5. Tab through quantity and rate. Enter from Rate adds/focuses the next item. An unused final row is excluded when saving.
6. Choose an amount discount or percentage discount explicitly. Enter Received now for the synthetic receipt accompanying this sale. It cannot exceed the invoice total. Positive initial receipts record a method and allocation atomically. Use Payment-In for later synthetic payments.
7. Save invoice (F8) or Save & Print (F9). Wait for confirmed saved detail. If saving fails, the invoice remains available for correction/retry. Retry uses the same request key to avoid duplication.

F2 focuses Party. Keyboard help lists the implemented shortcuts. Actual Windows WebView2 automation verified F2, F8, Enter, Tab and Shift+Tab for 1/5/40 items. Check OS/menu conflicts and the F9 print-dialog workflow on the intended owner device.

## Reopen and print

Open Sales, search by invoice number or Party, and choose Open. The printable document uses the saved company, Party and item snapshots and authoritative stored totals. Select A4 or A5 and Print invoice. Save as PDF is offered by a compatible operating-system print dialog. Six PDFs generated from the actual Windows application WebView2 passed independent inspection; the Windows system dialog, Microsoft Print to PDF printer selection and physical printers still need owner testing. See [acceptance report and executable](archive/historical/PHASE1A_ACCEPTANCE.md).

This document shows no GST calculation and is not represented as a legally compliant GST tax invoice. Where tax invoicing is legally required, a separately validated future tax phase is necessary.

## Working draft and errors

The app debounces a separate working draft into SQLite. On restart, choose Resume draft or explicitly Discard saved draft. Navigation away asks before discarding an unsaved invoice. Incomplete or invalid date and numeric text is preserved with the other edits; it must still be corrected before issuing the invoice. Wait for Draft saved on this device before closing. A draft is not an issued invoice and has no reserved number.

A busy/locked database, disk-full condition or permission problem must not be treated as a successful save. Keep the form, correct the underlying problem, and retry. If an interrupted response makes the outcome uncertain, check Sales before starting a new invoice. Settings → Check database health checks integrity and foreign keys. Stop on a corruption or health failure; do not delete or overwrite the database.

## Data safety and next release

Settings provides verified backups and a restore drill into a new disposable test-profile directory. Existing profiles are never overwritten. Type the displayed confirmation, then use the displayed `--synthetic-profile` launch command in Windows Command Prompt to inspect the restored workspace. Startup snapshots protect existing synthetic profiles on subsequent launches; they stay on the same device, have no automatic pruning, and do not provide off-device protection. Check the automatic-backup status through database health. See [the recovery guide](BACKUP_AND_RESTORE.md); do not copy an open SQLite file and call it a verified backup.

The application stores this preview database in the OS app-data directory for `in.xlbilling.desktop.preview`. Keep this separate from the older applications. This milestone does not access their business databases or browser storage.

## Payments, revisions and reports

Open Payment-In, choose a Party, enter date/amount/method and allocate the full positive amount across one or more listed outstanding invoices. Partial payment of an invoice is supported; unallocated advances and overpayment are rejected. Receipt history preserves allocations. Reverse an independent receipt only to void a bookkeeping entry, with a reason and confirmation; this does not issue a cash refund. Legacy initial invoice receipts and imported receipts cannot be reversed independently. New receipts allocated to imported unpaid invoices retain normal audited reversal. Imported invoices preserve their source snapshots and cannot be casually amended/cancelled. Use Parties → View history for the normal statement. A confirmed native import selects its business for the normal shortcut on next startup; no terminal or shortcut editing is needed.

Open an unpaid invoice to Amend invoice or Cancel invoice. Provide a reason. Active allocated receipts block both operations; reverse eligible independent receipts first. An initial receipt continues to block them. Revision history opens saved prior snapshots for reprint; cancelled invoices are labelled on the document and retain their number.

Reports provides Party statements, receivables, aging and sales with date/Party filters and exact paise CSV export. Review the as-of/date scope and totals. CSV export includes the scope and checks that its pages belong to one unchanged dataset. Settings also persists compact/comfortable density, entry Brand/packing columns and standard/detailed sales columns in SQLite.
