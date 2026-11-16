# Desktop UI modernization acceptance — 19 October 2026

Application commit: `43cc1ff7a0bd18ad982265191652c4f34eaca332`, branch `feature/local-mvp-finalization`. Baseline: `c8523d1cf1346d826aad696b2e6ed9fef8a84684`. Existing unified history, manual openings, recovery and invoice-layout work remain preserved. The pre-existing untracked reference folder is unmodified and excluded from commits.

## Delivered

The shared screen-only foundation now provides restrained slate/blue tokens, system typography, consistent controls, local SVG navigation, skip navigation, headers, sortable headings, status badges, action/column menus and dialog focus restoration. Sales adds clickable sorting (including exact paise comparisons), separate statuses and Imported provenance, organized filters with date remediation/reset, view-local columns/density, horizontal access, contextual Open, pagination and useful empty states. Invoice Entry reuses the heading/search/control foundation and improves numeric/helper readability and the opaque pinned Save/Print bar. Its calculations, state machine, focus reveal, autocomplete portal, draft/save handlers and shortcuts are retained.

No Rust, schema, IPC, package manifest/lockfile, business service or print-layout source changed. No runtime network, fonts, packages or telemetry were introduced. Installed skills and their pinned sources/licenses are listed in [UI skill review](UI_SKILL_REVIEW.md); future module tasks and component inventory are in [the blueprint](../../UI_UX_BLUEPRINT.md). The reusable project skill is [xl-billing-ux](../../../.agents/skills/xl-billing-ux/SKILL.md).

## Observed evidence

All execution was local on Windows NT `10.0.26100.0`, Node `v24.22.0`, Chromium `156.0.8078.4`. Browser integration used the repository's isolated synthetic Rust/SQLite bridge, not native Tauri IPC. No owner installation, real JSON, business database or backup was used.

| Check                                       | Actual result                                                                                                                                                                                 |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Focused frontend, 9 files                   | **38 passed**: Sales, menus, Modal, autocomplete, App, editor, editor lifecycle, quick-create and metadata                                                                                    |
| UI browser regression                       | **4 passed**: both screens at 1024×768, 1366×768 and 1920×1080; narrow long-name/large-amount case                                                                                            |
| Selected existing invoice-scroll regression | **10 passed**: 1/6/8/15/40 rows; every row reachable, no nested vertical scroll, pinned action clearance, Details horizontal return, anchored autocomplete, draft restart, Packs × Qty, F8/F9 |
| Existing print-layout regression            | **1 passed**, both A4/A5, long Unit/large amounts remain inside printable width                                                                                                               |
| Accessibility                               | No serious/critical axe violations in tested Sales, row-menu, invoice and Keyboard Help states; keyboard arrows/Home/End/typeahead/Enter/Space/Escape/Tab and focus restoration covered       |
| TypeScript / ESLint / frontend build        | Passed; build retains two dependency-only Zod PURE-comment annotation warnings                                                                                                                |
| Architecture                                | **7 guard tests passed** and boundaries passed for 42 production TypeScript modules plus Rust domain                                                                                          |
| Owned-file Prettier / Git whitespace        | Passed                                                                                                                                                                                        |
| Full repository `npm run format:check`      | **Failed** only on two pre-existing untracked reference files (`FORMAT_REPORT.md`, `synthetic-legacy-private-v1.json`); neither was changed                                                   |
| Project skill                               | Flat frontmatter/body/path validation passed using stdlib fallback. Bundled `quick_validate.py` could not run because PyYAML is unavailable; no dependency was installed to bypass this       |
| Full financial/migration/Rust/native suites | Not run: no affected native or financial integration boundary                                                                                                                                 |

Baseline screenshot capture passed all three viewports before application edits. The subsequent review found and fixed menu Tab visibility and missing dialog return focus. Initial new unit queries/fixture types and one lint formatting issue were corrected. The expanded browser run initially failed its three dialog-focus assertions; after the shared Modal fix all four final browser tests passed. No failed behavior test remains unresolved.

The existing scaling tests use reduced logical viewports and DPR 1/1.25/1.5. They are browser simulations on Windows, **not actual Windows display-scaling changes**. The screen-only CSS and print regression establish scoped layout compatibility, not physical printer or Windows print-dialog acceptance.

## Commands and retained evidence

PowerShell used the local Node toolchain and repository Cargo cache. Playwright started its own localhost server/profile; the existing bridge binary was built by its configured harness, with no Rust source changes.

```text
npx vitest run apps/desktop/src/components/ui.test.tsx apps/desktop/src/components/ActionMenu.test.tsx apps/desktop/src/components/Autocomplete.test.tsx apps/desktop/src/app/App.test.tsx apps/desktop/src/features/sales/SalesRegister.test.tsx apps/desktop/src/features/invoice-entry/InvoiceEditor.test.tsx apps/desktop/src/features/invoice-entry/InvoiceEditor.lifecycle.test.tsx apps/desktop/src/features/invoice-entry/QuickCreate.test.tsx apps/desktop/src/features/invoice-entry/InvoiceMetadata.test.tsx --maxWorkers=1 --no-file-parallelism --reporter=dot
npx playwright test tests/e2e/ui-modernization.spec.ts --reporter=line
npx playwright test tests/e2e/invoice-scroll.spec.ts --grep 'Details horizontal return|1366x768 at 100% simulated scaling.*STANDARD (1|6|8|15|40) rows|1920x1080 at (100|125|150)% simulated scaling.*STANDARD 8 rows' --reporter=line
npx playwright test tests/e2e/ui-modernization.spec.ts tests/e2e/print-layout.spec.ts --reporter=line
npm run typecheck
npm run lint
npm run test:architecture
npm run build
npx prettier --check apps/desktop/src .agents/skills/xl-billing-ux/SKILL.md docs/UI_UX_BLUEPRINT.md docs/UI_SKILL_REVIEW.md tests/e2e/ui-modernization.spec.ts
npm run format:check
git diff --check
```

[Screenshots and source/hash manifest](../EVIDENCE_INDEX.md#e124) are committed locally. Logs and platform identity are retained beside them. Raw runs, review downloads and other temporary artifacts remain under ignored `artifacts/ui-modernization/`. Screenshots are original browser captures, not mockups; full-page images place the fixed bar at the original viewport boundary, so use focused-row images to assess clearance.

## Review and remaining gates

A separate source/accessibility/visual review pass checked semantic controls, exact sorting, stable input arrays, saved-column defaults, long content, popover focus, opaque action clearance, screen-only styling and dependency boundaries. It found the dialog restoration defect and verified the correction. This was a fresh review pass by the implementing agent, not a separate external reviewer.

Owner review remains for actual 100%/125%/150% Windows DPI, the target WebView2/installed candidate, screen-reader/high-contrast interaction and physical printing. No new EXE/installer was built in this frontend-only stage; existing owner binaries do not contain these UI changes. The owner installation was untouched. Sales column/density overrides are intentionally view-local; saved workspace defaults remain in Settings. Dark mode/mobile redesign is outside this stage.

Next bounded implementation stage: Payments, then Parties → Items → Reports → Migration/Settings, following the separate tasks in the blueprint and reusing this foundation. No push, merge, deployment, release publication, remote PR or Actions dispatch occurred.
