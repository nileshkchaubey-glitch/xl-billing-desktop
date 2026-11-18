# Invoice workflow and UX

## New Sale

Focus Party, choose by keyboard, and preserve the draft through quick-create. Show India-local Bill date in DD/MM/YYYY. Reserve a number only during successful save. Suggest the latest valid Party/Item rate or master rate and allow explicit override.

Keep the item grid content-driven with page-level vertical scrolling. Contain horizontal overflow, leave bottom clearance under the opaque Save/Print bar, and reveal focused cells above it. Show Packs, Qty, Final Qty and Rate distinctly. Keep totals, discount, Received now and balance visible. See [decisions](DECISIONS.md) for calculations.

## Draft recovery

Preserve working data through debounce, explicit Resume/Discard, guarded navigation and current save-error handling. F8/F9 submits once while pending. Successful save clears the matching draft, opens saved detail and prints only confirmed persisted data.

## Validation and access

Use visible labels, clear errors, keyboard lookup, dialog focus containment/return and exact Unicode preservation. Inputs keep stable focus during live calculation. Reject invalid numeric precision, dates, overpayment and negative values through existing rules.

## Print preview

Saved Classic/Compact A5 uses persisted invoice snapshots and totals. Keep screen styling isolated from print. Review long rows, headers, pagination, packing display, Unicode and margins. Follow the [QA plan](QA_PLAN.md) for separate native and physical printer evidence.

## Measurable acceptance

Check narrow and standard desktop widths, then actual Windows DPI where affected. Reproduce timings before reporting performance. See [shortcuts](SHORTCUTS.md) and the [original UX reference](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/blob/a9867b9332181ab6003214385e8e83a397036810/docs/UX_SPEC.md).
