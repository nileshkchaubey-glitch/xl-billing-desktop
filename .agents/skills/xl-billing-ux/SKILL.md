---
name: xl-billing-ux
description: Design, implement and review XL Billing Desktop UI, shared controls, compact data tables, invoice entry, keyboard navigation and accessibility. Use for changes in apps/desktop/src that affect customer workflows or presentation.
---

# XL Billing Desktop UX

Read `AGENTS.md`, `docs/UI_UX_BLUEPRINT.md` and the affected feature/tests first. Inspect Git status; preserve existing work. Work locally with synthetic data only.

## Foundation

Extend `apps/desktop/src/design-system/workspace.css`; all modernization styling stays within `@media screen`. Keep `print.css` last and issued document styles independent. Use Segoe UI/system fonts and local SVG `Icon`; no font downloads, runtime network, icon packages, motion libraries or emoji navigation icons.

Use the semantic colors, 4/8/12/16/24 px spacing, 6 px controls and 10 px panels already defined there. Blue denotes primary action/focus; status colors always accompany text. Financial columns use tabular numerals, right alignment and no wrapping. Never convert paise to floating point for presentation sorting.

## Reuse before abstraction

- `PageHeader`: eyebrow, one h1, short description, one primary action.
- `ActionMenu`: small contextual/column menus; accessible names, arrows, Home/End, typeahead, Escape/focus restoration and Tab exit. Expose only real supported actions. Keep receipts/cancellation safeguards in their current workflows.
- Sales table headers: reuse `SalesRegister.tsx`'s real semantic `<th>` / `aria-sort` and keyboard-operable sorting; the unused `SortHeader.tsx` component was retired in Phase 2. Preserve stable tie order and pagination.
- `StatusBadge`: text status with semantic tone. Imported is provenance, not a payment status.
- `Autocomplete` / `useAutocompletePopup`: portalled, anchored, keyboard lookup; preserve Alt+N, Tab/Enter, Shift+Tab and Escape semantics.
- `Field`, `ErrorBanner`, existing Radix `Modal`, `EmptyState`: forms, errors, confirmations and empty states. Keep dialogs trapped and restore focus.
- Existing `button`, `icon-button`, `card`, `invoice-actions` conventions remain the shared styling API.

Build a new abstraction only for concrete repeated behavior. Keep App.tsx as composition. Derive filtered/sorted records during render; memoize meaningful list work rather than creating effects that synchronize duplicate state.

## Desktop interaction

Keep the page as Invoice Entry's vertical scroller, table height content-driven, horizontal overflow contained, and fixed Save/Print actions opaque with bottom clearance. Do not add viewport-height caps to invoice rows. `revealRow` must keep keyboard focus above actions and reveal Item after Rate Enter without recentering visible rows. Preserve the editor state machine, F2/F8/F9, Packs x Qty, last rate, drafts and save handlers.

Retain visible labels, hover feedback, 2 px focus indicators and a skip link. Use native button/input/select/table semantics. Label scroll regions, icon buttons, validation and asynchronous status. Long Party/Item names wrap or retain a full accessible value. Standard/Details workspace preferences are persistent; Sales column/density overrides are view-local and reset on leaving Sales.

## Verify and hand off

Use isolated synthetic profiles. Capture and visually inspect Sales and Invoice Entry at 1024x768, 1366x768 and 1920x1080. Check horizontal access, menus/Tab/Escape, focus restoration, empty/filter states, long names/amounts, pinned action clearance and autocomplete. Test reduced logical viewport + DPR when relevant; identify this as browser simulation, never actual Windows DPI evidence.

Run focused frontend behavior, typecheck, lint, architecture, formatting and build. Run targeted print layout if shared styling changes. Native checks are required only if a native boundary changes. Never touch Rust financial calculations, migrations, IPC shapes, real databases/backups or the installed owner application for cosmetic work. Record actual failures, skips and limitations. Local commits only when authorized; no push, Actions or deployment.
