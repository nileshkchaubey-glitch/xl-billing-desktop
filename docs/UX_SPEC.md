# Invoice workflow and UX

This specification defines the Phase 1A design and later acceptance gates. Actual verified behavior is recorded in [VERIFICATION.md](archive/historical/VERIFICATION.md); an intended behavior is not evidence of its implementation.

## New Sale

The desktop workspace prioritizes Party, date and a compact item grid over dashboard decoration. Target sizes are 1366×768 and 1920×1080. The current screen and local/synthetic mode must be unambiguous. Saved records, drafts, errors and unverified backup status use text as well as color.

1. Focus Party on opening New Sale. Choose an existing Party using keyboard results; quick-create requires a name and returns to the same draft.
2. Default the date from Asia/Kolkata. Store an ISO date and display the document date as `dd/MM/yyyy`. Number assignment happens only on successful save; a preview number is never a reservation.
3. Pick an Item; show its unit and use the last valid party-specific saved sale rate, otherwise the master rate. Allow explicit override.
4. Enter Packs, Qty and Rate. Empty Packs means Open Box; Qty is total loose quantity. With Packs present, label Qty as quantity per pack and show read-only Final Qty. Brand and Packing are descriptive, never arithmetic multipliers.
5. Use Enter on the last editable cell to focus/add the next row. Keep focused controls stable while totals update. Numeric fields use controlled text input with decimal input mode; mouse wheel must not change values.
6. Show line subtotal, one clearly selected discount mode, total, Received now and Balance. No GST line, stock deduction or hidden tax charge exists.
7. Keep Save and Save & Print visible. Disable pending submission; display actionable errors and preserve form contents until the Rust service confirms the save.
8. Open the saved invoice after success. Detail and print read the persisted snapshots and totals, not a recomputed current form.

## Draft recovery

Persist the working form separately with debounce through the backend. On next startup offer Resume or Discard. Neither draft editing nor draft saving creates an invoice number. Save must remove only the finalized draft in its transaction. Ask before discarding unsaved work through navigation. If a draft or save fails, show that state explicitly; do not report unsaved work as safe.

## Validation and access

All fields have labels and meaningful errors. Party/Item lookup supports arrows, Enter and Escape. Dialogs must contain keyboard focus and restore it on close. Prefer one clear first error and focus its field, with all errors available inline. Preserve long names and scripts in saved data; truncate visually only with an accessible full label. HTML-like customer names are plain text.

Reject zero/negative/fractional Packs, empty/nonpositive Qty, excess unit precision, exponent notation, malformed dates, currency overflow, discount above subtotal and received above total. Blank Packs is valid. Rust repeats every critical rule.

## Print preview

The saved document includes business and customer snapshots, number/date, entered Packs/Qty, Final Qty, units, rate, line amounts, discount, total, received and balance. It labels the document as tax-excluded, not a validated GST invoice. Print CSS hides application chrome and action controls. Browser print-to-PDF is not proof of a supported Windows PDF exporter or real printer correctness.

Phase 1C must validate A4/A5 templates for 1, 5 and 40 lines, repeated table headers, page breaks, long names and totals matching storage. Actual Windows print preview and sample PDFs are required before a Windows print release claim.

## Approved beta workflows

Phase 1B adds Payment-In/allocation/reversal, unpaid amendments/cancellation/history, Party statements, receivables/aging/sales reports and CSV. Phase 1C adds persisted entry and sales column presets, density, verified snapshots, startup backups and isolated restore. New Sale retains its original keyboard order; Details adds read-only Brand/packing. [The sprint record](archive/historical/RAPID_MVP_SPRINT.md) records executed acceptance and open owner gates. See [SHORTCUTS.md](SHORTCUTS.md) for keyboard intent/platform limits. Quick-create search-name prefill remains deferred until core gates pass; free column reordering is not implemented.

## Measurable acceptance

A five-item sale created entirely by keyboard should take at most 45 seconds once masters exist. This is a target requiring reproducible timing; it is not a measured result. Startup ≤2 seconds, autocomplete ≤100 ms near 300 items, save ≤300 ms and warmed 5,000-invoice first page ≤200 ms are also pending representative-hardware measurements unless evidence explicitly records them.
