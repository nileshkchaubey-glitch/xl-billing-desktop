# Owner guide — Phase 1A evaluation

This preview uses a separate test profile. Enter fictional records only. It does not replace either older billing application. It has no live-data import, GST calculation, inventory deduction, general Payment-In, invoice editing/cancellation, or safe backup/restore workflow yet.

## Start and business setup

Start the Tauri desktop application on a machine with its platform prerequisites. A browser alone cannot save business data. On the cloud Linux runner, the documented native preview can keep a synthetic profile across launches; its default smoke mode instead creates a new temporary profile. For development, follow the README. The first screen asks for Business name, address and phone. These appear on newly saved invoices. Later changes in Settings do not rewrite old invoices.

## Add a Party and Items

Open Parties and choose Add Party, or use Add Party within New Sale. A name is required. Add fictional phone/address details if helpful. The item picker also offers Add Item. Set the sale rate in rupees, the unit, and allowed quantity decimals: 0 for whole pieces, up to 3 for weight/volume. Brand and Packing are optional descriptions. Creating a master while entering a sale keeps the working invoice.

## Enter a sale

1. Open New Sale. Type the Party name and choose with arrows/Enter. The prior invoice balance appears below the field.
2. Enter Bill date and optional Due date as DD/MM/YYYY, and add Notes if needed. Invalid calendar dates are rejected. Invoice numbers are assigned only after successful save, in an April–March financial-year series.
3. Choose an Item. Its most recent rate for that Party is suggested when available; otherwise its master rate is used. Check the rate before saving; it can be overridden for this invoice.
4. Leave Packs blank for an open box: Qty 25 at ₹4.20 gives Final Qty 25 and Amount ₹105.00. For 3 parcels, enter Packs 3 and Qty 25 per pack: Final Qty 75 and Amount ₹315.00. Rate is always per final unit. Zero/fractional/negative Packs are invalid.
5. Tab through quantity and rate. Enter from Rate adds/focuses the next item. An unused final row is excluded when saving.
6. Choose an amount discount or percentage discount explicitly. Enter Received now only for money actually received as part of this sale. It cannot exceed the invoice total. Positive receipts record a method and allocation to this invoice in the same transaction. There is no facility for later payments in this milestone.
7. Save invoice (F8) or Save & Print (F9). Wait for confirmed saved detail. If saving fails, the invoice remains available for correction/retry. Retry uses the same request key to avoid duplication.

F2 focuses Party. Keyboard help lists the implemented shortcuts. Actual Windows WebView2 automation verified F2, F8, Enter, Tab and Shift+Tab for 1/5/40 items. Check OS/menu conflicts and the F9 print-dialog workflow on the intended owner device.

## Reopen and print

Open Sales, search by invoice number or Party, and choose Open. The printable document uses the saved company, Party and item snapshots and authoritative stored totals. Select A4 or A5 and Print invoice. Save as PDF is offered by a compatible operating-system print dialog. Six PDFs generated from the actual Windows application WebView2 passed independent inspection; the Windows system dialog, Microsoft Print to PDF printer selection and physical printers still need owner testing. See [acceptance report and executable](PHASE1A_ACCEPTANCE.md).

This document shows no GST calculation and is not represented as a legally compliant GST tax invoice. Where tax invoicing is legally required, a separately validated future tax phase is necessary.

## Working draft and errors

The app debounces a separate working draft into SQLite. On restart, choose Resume draft or explicitly Discard saved draft. Navigation away asks before discarding an unsaved invoice. Incomplete or invalid date and numeric text is preserved with the other edits; it must still be corrected before issuing the invoice. Wait for Draft saved on this device before closing. A draft is not an issued invoice and has no reserved number.

A busy/locked database, disk-full condition or permission problem must not be treated as a successful save. Keep the form, correct the underlying problem, and retry. If an interrupted response makes the outcome uncertain, check Sales before starting a new invoice. Settings → Check database health checks integrity and foreign keys. Stop on a corruption or health failure; do not delete or overwrite the database.

## Data safety and next release

There is no automatic backup or restore control in Phase 1A. No restore drill has been performed. Do not enter real records or copy an open SQLite file as a purported backup. Phase 1C must implement consistent snapshots, checksums, safety backups and a tested restore workflow before live use. Local files alone also provide no off-device protection.

The application stores this preview database in the OS app-data directory for `in.xlbilling.desktop.preview`. Keep this separate from the older applications. This milestone does not access their business databases or browser storage.
