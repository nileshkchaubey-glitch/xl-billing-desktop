# XL Billing Desktop UI foundation

## Design and interaction

Use compact, keyboard-first desktop layouts with readable type, visible focus and status text. Keep screen modernization in `@media screen` and `print.css` last. Use workspace tokens, system fonts and local icons. Keep money right-aligned with tabular figures and exact sorting.

## Component inventory

Use existing `PageHeader`, `ActionMenu`, `StatusBadge`, `Autocomplete`, `Field`, `ErrorBanner`, `Modal` and `EmptyState`. Keep semantic Sales headers and keyboard sorting, anchored lookups, focus restoration and names that remain accessible at full length.

## Module blueprint and separate follow-on tasks

The [repository map](REPOSITORY_MAP.md) covers entry, Sales, print, shared styles and tests. [UX spec](UX_SPEC.md) owns screen behavior, and [shortcuts](SHORTCUTS.md) owns keys. See [Tasks](TASKS.md) for future design work.

## Register pattern

Use `PageHeader` for the title and primary action. Keep search and view controls visible above the table, with secondary filters in a disclosure. Use `register-scroll` as a labeled, keyboard-focusable region for wide tables. Keep semantic headers, visible sort direction, text status, exact money alignment, existing row actions and a useful empty state. Give each register search labels and filters that match its records.
