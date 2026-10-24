# Next release — A5 print templates and imported invoice corrections

Status: OWNER-REQUESTED P1. One bounded Compact Wholesale A5 template is implemented in local code commit 3d2cca7 (24 October), NOT installed or release-approved. All other features listed below remain PLANNED.
Recorded 23 October 2026. Current deployed 0.1.9 is unaffected. Implement one bounded feature at a time.

## P1: Selectable monochrome A5 invoice templates

The owner approved the conceptual black-and-white A5 print mockup and its multipage direction (not literal sample figures as tested financial output).

- Preserve the existing print format as "Classic".
- Offer a compact "A5 Standard" and an "A5 Packing Focus" format. Template selection in Settings sets the default; invoice preview offers a per-print override without changing saved invoice money or identity.
- A5 printer: strong monochrome contrast, readable type, prominent packing counts, wrapping item names, minimal ink, print margins and page numbers.
- Multipage: repeat compact document identity/column header, flow unlimited item and summary lines without clipping or tiny fonts; print totals exactly once. Packing summary follows the items/totals if it fits; when not, use one or more dedicated packing-summary pages with invoice identity repeated, never silently omit lines.
- Summary: item/parcel quantity and total parcel count, including correct explicit Open Box handling. No fabricated or duplicated units. Preserve authoritative saved invoice quantities and snapshots.
- Test synthetic short, long, wrapped-description and 50+ line cases. Verify the actual A5 black-and-white print against PDF/preview before release.

## P1: Correct old imported invoices and their dates

Owner requests that imported historical invoices also support editing, including their invoice date. The current app deliberately disables editing imported invoices; this is a NEW financial feature, not a UI-only unlock.

Proposed workflow: Sales -> Imported Invoice -> "Correct Imported Invoice" -> original-versus-corrected preview -> mandatory reason -> confirm and save -> visible correction history. Date should be editable in the same form; start with safe validation of the original FY, cutoff and settlement chronology. Exceptions crossing FY/period boundaries need explicit extra review rather than silent renumbering.

Safety and behavior:

- NEVER mutate/remove legacy source JSON, original imported snapshot, receipt provenance, payment allocations, audit evidence or existing backup.
- Add versioned correction/revision records with a reversible audit trail/previous snapshot; show corrected view in normal Sales, Party history, reports and print while retaining original source and correction history.
- Keep imported invoice number/source identity. Do not invent missing Item or Party identities. Allow saved-text corrections and line quantity/rate/packing/discount/date changes only through Rust-validated financial recalculation, with exact integer paise.
- For any partially/fully paid imported invoice, reconcile existing cash and non-cash allocations before accepting a change; never create negative outstanding, rewrite a historical payment, fabricate a refund or silently relocate money. Reject unsafe changes with a clear remediation path.
- Recheck unique invoice references, date/FY/cutoff compatibility, payment chronology, cancellations, balance/statement/report changes, idempotency, transactions and audit invariants. Use a versioned additive SQLite migration only as needed.
- UX must clearly label "Corrected" and preserve "Original imported record" view. A corrected print must not conceal the correction history.
- Scope and behavior for cross-FY date changes and paid-invoice financial corrections require a reviewed acceptance policy before coding; never simply remove existing server/database guards.

## Existing behavior confirmed from source

- Normal invoice amendment UI already allows invoice date changes in `apps/desktop/src/features/invoices/InvoiceAmendment.tsx`.
- Imported invoices are blocked in both `InvoiceDetail.tsx` and Rust `application/revisions.rs`. Existing data/source immutability is by design (see `docs/LEGACY_MIGRATION.md`).
- Keep Rust authoritative, synthetic fixtures only, no customer data, no unreviewed customer-install or 0.1.9 rebuild.
- A new version needs focused Rust transactions/reconciliation tests, React editor & date tests, printing pagination tests, and one isolated A5 Windows printer/PDF acceptance. Avoid unrelated test-suite repetition.

## Sequencing

1. Next bounded work: define and approve exact correction permissions for imported paid/unpaid invoices and date/FY edge cases.
2. Implement and verify imported invoice correction workflow, then release-safe A5 print templates in a separate bounded task (or adjust order with explicit owner direction).
3. Owner review of real B&W A5 samples and synthetic correction results before any new installer or customer update.

Historical P1 design reference. The owner later approved Compact-only Qty = saved Final Qty and packed-only line-number/count summary (no duplicated item names, no Open Box summary). Classic is unchanged. Source code and synthetic browser checks exist; native Compact acceptance, customer installer, push and merge are NOT done.
