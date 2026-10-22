# Task 4 — Dell Windows 11 UI/UX Review & Scoped Polish

**Date:** 22 October 2026 (IST)
**Branch before task:** `feature/ui-redesign`
**Source HEAD before task:** `bcaf43e8de6598a1afec5a56d93b0e5afc3b2348`
**Owner approval:** Task 4 — synthetic-only, local visual, keyboard, scrolling and scaling QA; scoped UI repairs; **no** upload, install, uninstall, GitHub push, or original customer-data changes.

## Inspected

- Current Git branch/status; existing untracked `xl-billing-ui-reference/` and `XL_Billing_Legacy_JSON_Codex_Reference/` retained untouched; checked Codex processes but no active source-editing task identified.
- `AGENTS.md`, `docs/CHATGPT_READY_TO_USE_CONTROL.md`, `docs/CURRENT_HANDOFF.md`, `docs/ARCHITECTURE.md`, `docs/REPOSITORY_MAP.md`.
- Prior fifteen fictional WebView2 screenshot artifacts from `artifacts/q14-mvjaf956/` and the owner-approved eight-screen UI reference as **visual inspiration only**.
- Review confirmed a visually obtrusive **white native Windows sidebar scrollbar** inside the dark navy sidebar in QA screenshots. Owner's earlier Dell setup screenshot also showed **partially clipped app branding** in a scrolled short-height form.

## Narrow fixes

1. `apps/desktop/src/design-system/records.css`: At window heights 800px or less, anchor initial Business Setup from the top instead of vertical centering; reduce spacing and constrain card width to avoid losing the heading at a short Windows/125% scaled viewport.
2. `apps/desktop/src/design-system/workspace.css`: Add dark-themed **6px** sidebar nav scrollbar and thin scrollbar styling so native WebView2 Windows scrollbar does not cover menu labels. The nav remains independently scrollable and focusable.

**No changes** to React business logic, Rust financial authority, SQLite, printing logic, backups, installer, binaries, or user profiles.

## Executed QA

- Local archived Windows 0.1.4 production EXE SHA-256 verified unchanged: `8c9099b3600e1317bce4c2e7acff27dca37e8f00885b970a382a289f697ac9d3`.
- Spawned that EXE with a new explicit **synthetic profile** and separate APPDATA, LOCALAPPDATA, TEMP, TMP and WebView2 cache for each test; no owner data accessed.
- Tested proposed **source CSS** using WebView2 stylesheet injection into archived EXE. This is **simulation of the future rebuild**, not a test of a newly built installer. Browser confirmed setup brand/title/input visible on 1366×768 and 1093×615 viewports (approximately 125% reduced usable work area); sidebar scrolling thin, no horizontal overflow, all eleven navigation items clickable and selected, F2 Party focus correct, normal app exit.
- Smoke program/evidence: ignored `artifacts/task4-ui-smoke.mjs`, isolated run `artifacts/task4-ui-smoke-mvjaxjbh/results.json`; earlier setup bounding-box probe `artifacts/task4-ui-layout-probe.mjs`.
- `npx vitest run apps/desktop/src/app/App.test.tsx apps/desktop/src/app/App.dashboard.test.tsx apps/desktop/src/features/invoice-entry/InvoiceEditor.test.tsx --maxWorkers=2 --testTimeout=15000`: **21/21 PASS** (3 files).
- `npm run typecheck`: PASS.
- `npm run build`: PASS. Compiled CSS under `apps/desktop/dist/assets` includes both repaired selectors. Only existing third-party Zod annotation and >500 KB bundle warnings.
- `npm run lint`: PASS (zero warnings).
- `git diff --check`: PASS.
- Browser smoke: all checks PASS, exit code 0; actual number of checks is recorded in the ignored local `results.json` (all successful).

## Remaining limits and stop criteria

- **Not yet a new Windows installer or updated app on owner's Dell**: 0.1.4 installed application and archived EXE are **unchanged**. CSS polish will be included only in an explicitly authorized later Windows release build, which needs a separate fresh binary identity and hardware retest.
- Browser CSS injection approximates the future rebuild; true 125% DPI and physical printer have not been independently exercised.
- The owner reports having a separate copy of original real-business data on another PC; this task did **not** access or verify that extra copy.
- Ordinary installed-shortcut restored-profile selection, A4/A5 paper output, final release signing/SmartScreen and pilot approval remain separate acceptance gates.
- No customer-data/content reading, cloud upload, installer operation, GitHub push or product deployment.

**Recommended ONE NEXT TASK (requires owner approval):** Task 5 — Dell printer (A4/A5 physical output), Windows DPI/focus/scrolling at real display settings, and installed shortcut selection acceptance with entirely synthetic test workspace and rollback discipline. Do not run or replace installers without separately approved installation scope.
