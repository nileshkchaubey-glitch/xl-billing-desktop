# XL Billing Desktop UI foundation

Local reference implementation, 19 October 2026. Preserve the application services, authoritative Rust money, persisted snapshots and existing safeguards. This stage improves the shared shell, Sales and Invoice Entry; the modules below are follow-on tasks, not completed redesigns.

## Design and interaction

Use a quiet slate/white workspace, restrained blue primary actions, Segoe UI/system fonts, local SVG icons, 4/8/12/16/24 px spacing, 6 px controls and 10 px panels. Use the semantic tokens in `workspace.css`, scoped to screen media. Keep print independent. Status text accompanies color; imported provenance is separate from payment status. Align exact financial amounts right with tabular numerals and no wrapping.

Headers provide one title, short context and one primary action. Search comes first, view controls second, labeled filters in a separate row. Tables use semantic headings, clickable sort buttons with `aria-sort`, stable ordering, contained horizontal scrolling and page navigation. Do not make every cell focusable. The invoice number opens the real detail view; the contextual menu contains the existing Open action only.

Sales inherits the saved Standard/Detailed columns and workspace density. Its Date/Received checkboxes and density select are temporary view overrides; they reset when Sales unmounts. Use Settings for saved workspace defaults. No browser storage or IPC changes are introduced.

Retain visible focus, semantic labels, a main-content skip link, keyboard-accessible menus, modal focus containment/restoration and polite async status. Menus support arrows, Home/End, first-letter lookup, Enter/Space, Escape and Tab exit. Inputs retain user-entered Unicode. Invoice rows remain content-driven with main-page scrolling, horizontal access in Details mode and space below content for the opaque Save/Print bar. Preserve existing focus reveal, autocomplete anchoring, F2/F8/F9, Packs × Qty and draft recovery.

## Component inventory

| Responsibility   | Reuse / current implementation                                  | Gap or next change                                                                                                    |
| ---------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Shell/navigation | `App.tsx`, `Icon`, screen tokens                                | Stable destinations and guards preserved; no new routing system                                                       |
| Headers/actions  | `PageHeader`, existing `.button` conventions                    | Sales and invoice heading now share structure                                                                         |
| Forms/errors     | `Field`, `ErrorBanner`, native inputs/selects                   | Adopt consistent field-level remediation in later screens                                                             |
| Lookup           | `Autocomplete`, `useAutocompletePopup`                          | Existing portal/keyboard behavior preserved; shared search presentation                                               |
| Registers        | `SalesRegister.tsx` semantic table headers and built-in sorting | Preserve actual accessible header buttons, `aria-sort`, stable sorting and pagination; no dead `SortHeader` component |
| Row/column menus | `ActionMenu`                                                    | Reuse for supported actions only; no invented exports/cancellations                                                   |
| Status/amounts   | `StatusBadge`, `money`, `.sales-money`                          | Display existing results; no parallel accounting logic                                                                |
| Dialogs          | Existing Radix `Modal`                                          | Keep its focus/confirmation behavior; no second dialog framework                                                      |
| Feedback         | `EmptyState`, error/status regions                              | Reuse real workflow states rather than decorative dashboards                                                          |
| Sticky summaries | `InvoiceSummary`, `InvoiceActions`, `revealRow`                 | Keep content clearance and page scroll; never cap item-list height                                                    |

## Module blueprint and separate follow-on tasks

| Module             | Main flow / next bounded implementation task                                                                                                                                                                                |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sales              | **Implemented reference:** search, source/status/date filters, sortable headers/select, exact amount ordering, statuses, Imported label, view columns/density, contextual Open, pagination and useful no-match state.       |
| Invoice Entry      | **Implemented reference:** shared heading, search affordance, readable compact numeric rows/helper text, summary and opaque pinned actions. Existing editor state/persistence/shortcuts remain intact.                      |
| Payments           | Next stage: adopt header/filter/table/status conventions; make receipt/allocation/reversal progression and cash versus adjustments clear using current services. Test keyboard allocation and existing audit confirmations. |
| Parties/openings   | Then: consistent Party table/details, opening-source/date visibility and clear audited correction entry. Reuse current atomic Add Party form and Payment-In; never duplicate invoice debt.                                  |
| Items              | Then: align search, units/packing, exact rates and row actions; preserve quick-create and quantity precision.                                                                                                               |
| Reports/statements | Then: consistent date/Party toolbar, aligned totals, meaningful empty results and existing exports. Preserve historical date and cash/adjustment semantics.                                                                 |
| Legacy import      | Then: step hierarchy, warning versus financial-blocker treatments, mapping/remediation and reconciliation confirmation. Keep archive as supporting provenance and regular modules as the primary history.                   |
| Settings/recovery  | Then: consistent section hierarchy and plain-language backup status/restore details. Retain one Backup & Restore interface, verification, isolated copies, explicit workspace selection and no-overwrite safeguards.        |

Each stage reuses this foundation, adds focused synthetic tests and screenshots, and avoids financial/schema/contract changes for presentation work. No global theme switch, mobile redesign or new runtime dependency is part of this stage.

Project skill: [xl-billing-ux](../.agents/skills/xl-billing-ux/SKILL.md). Skill provenance and security review: [UI skill review](archive/historical/UI_SKILL_REVIEW.md). Validation and limitations: [UI acceptance](archive/historical/UI_MODERNIZATION_ACCEPTANCE.md).
