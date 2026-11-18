---
name: xl-billing-ux
description: Design, implement and review XL Billing Desktop UI, shared controls, compact data tables, invoice entry, keyboard navigation and accessibility. Use for changes in apps/desktop/src that affect customer workflows or presentation.
---

# XL Billing Desktop UX

Read [AGENTS](../../../AGENTS.md), the [UI foundation](../../../docs/UI_UX_BLUEPRINT.md) and affected source/tests.

## Foundation

Extend `workspace.css` within `@media screen`. Keep `print.css` last. Use system fonts, local icons, semantic tokens and text status. Render financial columns right-aligned, unwrapped and with tabular figures. Preserve exact money sorting.

## Reuse before abstraction

Use `PageHeader`, `ActionMenu`, `StatusBadge`, `Autocomplete`, `Field`, `ErrorBanner`, `Modal` and `EmptyState`. Preserve accessible names, focus, keyboard menus and genuine actions. Sales uses semantic headers, `aria-sort`, stable ties and pagination. Keep derived state in render.

## Desktop interaction

Keep page-level vertical scrolling, bounded horizontal overflow and an opaque action bar with bottom clearance. `revealRow` keeps active fields above the bar without unnecessary recentering. Preserve editor shortcuts, draft, amount and save flows. Keep visible labels, focus indicators, a skip link, accessible scroll regions and full long names. Sales overrides remain view-local.

## Verify and hand off

Use synthetic profiles at 1024×768, 1366×768 and 1920×1080. Check keyboard flow, menu/dialog focus, overflow, empty states and pinned actions. Record simulated DPI separately from Windows evidence. Run focused source checks and print layout if shared styles change. Follow approval rules in AGENTS.
