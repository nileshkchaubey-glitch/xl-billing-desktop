---
name: xl-billing-ux
description: Design, build and check XL Billing Desktop screens and forms: one design style, simple English text, standard save, confirm, back and Esc behaviour, keyboard shortcuts, tables and messages. Use for any change in apps/desktop/src that a user sees or presses.
---

# XL Billing Desktop UX

Read first: [AGENTS](../../../AGENTS.md), [UI guide](../../../docs/UI_GUIDE.md), [SHORTCUTS](../../../docs/SHORTCUTS.md) and the source and tests of the screen you change. AGENTS wins if anything here disagrees. Money math stays in Rust.

## 1. Words: simple English only

- Every label, button, message, hint and empty state uses short, common English words. Write for a shop worker with basic English.
- Use: Save, Cancel, Back, Delete, Party, Item, Bill, Receipt, Amount, Date, Due, Paid, To receive, To pay, Search, Print.
- Do not use: persist, idempotency, invalid, failed to, entity, submit. Renaming an existing label follows AGENTS section 0 (search the whole repo and tests first).
- Buttons start with a verb: "Save receipt", "Add party", "Print bill".
- Messages say what happened and what to do next: "Amount must be more than 0." not "Invalid amount."
- Rust messages are shown as they are, but new Rust messages also follow these rules.
- Dates show as DD/MM/YYYY. Money shows as ₹1,23,456.00.

## 2. Look: one design style

- Colours, font sizes, spacing and radius come only from `tokens.css`; work colours from `brand.css`. Old names (`--ui-*`, `--primary`, `--border` and so on) only point to it: do not use them in new styles. No new hex colours, no `!important`, no new "premium" or "option" CSS pass.
- Screens move to this style one PR at a time (#122). A screen that has not moved yet keeps its current look; do not restyle it in an unrelated PR.
- Base text is 14px. Font sizes: 12 (hint, table header), 13 (table rows), 14 (body, inputs, buttons), 16 (card heading), 20 (page title), 28 (big totals). Nothing below 12px.
- Spacing: 4, 8, 12, 16, 24, 32. Radius: 6 (inputs, buttons), 10 (cards, dialogs), 999 (chips).
- Work colours from `brand.css` (`--work-sale`, `--work-purchase`, `--work-payment-in`, `--work-payment-out`, `--work-stock`, `--work-reports`, `--work-old`). The main button of a screen uses its work colour. Always put a text label next to a colour.
- Sidebar stays dark purple. Fonts stay system (Segoe UI).

## 3. Forms

- Use `Field` with label above, optional hint below, and error text under the input. Required fields show `*`.
- Inputs are 36px high. Money inputs are right aligned with tabular figures.
- Party, Item and Supplier pickers use `Autocomplete` (search by name, city, phone). Use a native select only for short fixed lists (Method, Type, Status).
- On a bad save: keep everything typed, show the error under the field, move focus to the first bad field, and show one short line above the Save bar. Do not show form errors only at the top of the page.

## 4. Save flow (same on every screen)

1. F8 and Ctrl+S save. F9 is Save & Print (New Sale) or Save & New (New Purchase), as SHORTCUTS says.
2. While saving, the Save button shows "Saving…" and is locked. One request key; a retry of the same data reuses it.
3. After a good save:
   - show a toast at the bottom right for 4 seconds: "Receipt R/2026-27/0012 saved · ₹5,000 · Party name";
   - show a "Last saved: R/… · ₹…" line in the Save bar until the next change;
   - then clear the form (Payment-In, Payment-Out) or open the saved record (bills), as the screen already does.
4. After a failed save: nothing is cleared; see section 3.
5. Plain Save never asks "Are you sure?" The toast is the confirmation. Fast billing must stay fast.

## 5. Confirm rules

| Action                                       | Ask first?                                                          |
| -------------------------------------------- | ------------------------------------------------------------------- |
| Save                                         | No (toast after save)                                               |
| Leave, Back or Esc with unsaved changes      | Yes: "Discard changes?" with Keep editing (focused) and Discard     |
| Delete, Move to Recycle Bin, Cancel, Reverse | Yes: dialog with reason, red button, red button never focused first |
| Restore backup, import CSV, change numbering | Yes: show what will change first                                    |

One exception: a planner line on Home is not a record, so Delete works at once with Undo (#188). Do not copy this to any other delete.

Every dialog: Enter does the focused button, Esc closes it, focus returns to the button that opened it.

## 6. Esc and Back (in this order)

1. Close an open lookup, menu or rate popup.
2. Close an open dialog.
3. In a register, clear the search and put focus in it.
4. Go back to the page it was opened from, with its filters kept (`usePageMemory`). Ask "Discard changes?" first if something is typed.

Back button and Esc always do the same thing.

## 7. Keys

| Screen type           | Keys                                                                                             |
| --------------------- | ------------------------------------------------------------------------------------------------ |
| Entry (bill, receipt) | F2 party, Enter next cell, F8 / Ctrl+S save, F9, Esc back, Alt+N add new in a lookup, ? key list |
| Register              | Type to search, ↑ ↓ Home End move, Enter open, Esc back to search                                |
| Dialog                | Enter confirm, Esc close                                                                         |
| Anywhere              | Ctrl+K open anything                                                                             |

Show the key on the button as a small chip ("Save F8"). Add every new key to SHORTCUTS.md.

## 8. Tables

- Rows 36px, header 12px semibold. Money right aligned, never wrapped. Selected row has a blue left bar.
- A Total row stays at the bottom. Wide tables scroll inside their own box, not the page.
- Status as a text chip (Paid, Due, Part paid, Cancelled).

## 9. Check before the PR

- Do the whole task with the keyboard only: open, fill, save, see the toast, Esc back.
- Check 1024×768, 1366×768 and 1920×1080 with synthetic data. Run the axe contrast check on changed screens.
- Read every new or changed text once: is it simple English?
- Save, Esc and confirm follow sections 4 to 6. Add or update the e2e test that proves it.
- Changing save keys, save behaviour or anything that shows money is red (AGENTS section 3). Colours, spacing, labels and text are green.
