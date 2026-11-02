# U01 — Colorful Edit Invoice Modal (Source Implemented; Windows Visual Acceptance Pending)

**Implementation record (23 October 2026):** Source commit `ecde3693f02e1088a230ec72ea999bf3508fdc6d` on `feature/f02-f04-integration`. 12/12 focused tests, TypeScript, ESLint, architecture 9/9 and frontend build PASS. Physical Windows scaling/owner visual acceptance and updated installer remain pending. No customer data accessed, no installed app changed.

Owner decision: **Approved visual direction** (23 October 2026). This is the **implemented source task**, pending owner review in an installed Windows candidate. The owner checked XL Billing v0.1.8 and reported "it's OK" as a UI smoke check; this is **not** native financial, printer, backup or customer-production acceptance.

## Source / reference

- Owner-provided screenshot: the current white **Edit Invoice** dialog open for invoice `XL/2026-27/000004`.
- Owner-approved colorful high-fidelity redesign: generated in the same ChatGPT conversation (23 October 2026), with blue title icon, soft pastel cards and prominent Save Changes button. The approved image is **conversation-attached, not yet stored in the local repository**. Request a local copy from the owner before claiming exact pixel parity; this text specification is usable in the meantime.
- Keep the visual language consistent with the existing compact colorful Sales, New Sale, Parties and Reports screens. Do **not** rebuild the app or adopt the image as functional source code.

## Implemented bounded UI scope

1. Restyle **only the Edit Invoice modal** with a polished prominent header (blue edit icon, strong title and short subtitle) and a readable soft-blue information panel explaining immutable invoice number/Party and saved revision history.
2. Use two compact top cards for Invoice date (soft blue) and Due date (subtle mint). Preserve existing dates, validation, calendar behavior and focus order.
3. Add a softly blue-tinted **Item Details** panel: clear column header, visible input borders, compact aligned Item / Packs / Qty / Rate / Remove controls and obvious Add Item Line button. Maintain responsive horizontal scroll instead of clipping at narrow widths.
4. Separate lower inputs visually: **Discount** in pale green, **Invoice notes** in warm cream/amber, **Reason for Change** in muted lavender/purple. Make the reason mandatory validation and existing error presentation obvious without changing the save contract.
5. Footer with clearly distinguishable secondary **Cancel Editing** and bold primary **Save Changes**. Make hover, disabled, busy, error and keyboard-focus states high contrast.
6. Preserve compact layouts, working scroll, sufficient spacing and clearly visible labels at 1366×768 / 100%, 125% and 150% Windows scaling. No offscreen footer/button, clipped table, pointer-only control or unusable tab sequence.
7. Apply existing design tokens and shared UI components where appropriate. Keep surrounding Invoice Detail/Sales page functionality unchanged; avoid broad/global CSS rules and inconsistent styling.

## Invariants (do not modify)

- Invoice number and Party remain immutable after issue; only the audited amendment path is used.
- Revisions and historical snapshots remain immutable and selectable, with required change reason.
- Exact paise, invoice totals, Packs × Qty / Open Box, payment/allocation/outstanding and all native Rust financial rules unchanged.
- Existing draft/failure/retry protection, modal open/close, Escape/Tab/Enter, notifications, printing/A5 and date behavior remain intact.
- Business/customer SQLite data and backups not touched; use synthetic tests only.

## Focused acceptance

- Compare actual modal with owner-approved colorful reference and check contrast, visual hierarchy, labels, table readability, responsive scrolling and focus.
- Validate both one-line and multi-line invoices, form errors, required revision reason, cancel/no-save and successful amendment path.
- Run **only** relevant Vitest component tests plus TypeScript, lint, architecture check and frontend build. No slow E2E/WebDriver loops.
- Preserve Codex quota: ChatGPT may implement and review directly; use one tightly scoped Codex task only if necessary.
- Commit **only after implementation and verification**; then update `docs/CURRENT_HANDOFF.md` and `docs/CHATGPT_READY_TO_USE_CONTROL.md` with exact source SHA and evidence. Do not push/merge/install without separate owner approval.

## Priority / sequence

**U01 source implementation complete.** Next action is owner-requested Windows candidate visual acceptance before optional polish of other dialogs. The previously identified follow-on work remains separate: C10 atomic master CSV Apply; C01/C03 secure encrypted Google Drive backup/OAuth; B05 true one-click PDF file export; complete native Top Items ranking for data sets exceeding the current UI bound. None of these are implicitly approved by U01.
