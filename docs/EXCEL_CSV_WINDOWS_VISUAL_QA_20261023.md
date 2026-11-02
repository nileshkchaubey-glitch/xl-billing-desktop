# Excel / CSV Windows UI review — 23 October 2026

## Identity

- Source: `C:\dev\xl-billing-integration`, `feature/f02-f04-integration`, code fix `4206796649d3749496754af419ee0d3cc0f6d4d6`.
- Launched existing `apps/desktop/src-tauri/target/debug/xl-billing-desktop.exe` without installer using **only** `--synthetic-profile %TEMP%\XL-Billing-C03-SYNTHETIC-20261023`. Verified `xl-synthetic-profile.json` marker and existing disposable synthetic SQLite. The two pre-existing non-synthetic installed-app processes were left untouched.
- Integration Vite dev server already running at `127.0.0.1:1420`; no new server/build needed to display app; React/CSS hot-reloaded.

## Captured visual results

- Real Dell display: **1920×1080 and system DPI 96 (100%)**, verified with native Windows APIs. No OS scaling setting modified.
- Isolated synthetic window resized to **1366×800 outer**, approximately **1366×768 WebView content**. Direct native window capture: `%TEMP%\XL-Billing-CSV-Review-1366-final.png` (not tracked, not committed, no real business data).
- Settings → Excel / CSV shows two fully visible color-separated cards (**mint Download**, **blue Import changes**), clearly labeled Download Items/Parties and Choose CSV, file category selector and CSV UTF-8 instruction, readable high-contrast headings, optional help and offline indicator. No horizontal overflow or clipping observed; Cloud backup collapsed under **Later**. The Settings navigation/scroll and browser screenshot were checked on the actual Tauri native WebView2 window.
- Visual defect found: backup link always highlighted while Excel was selected. Fixed selection tracking via React navigation and `aria-current='location'` styling. Re-captured actual Tauri screen confirmed **Excel / CSV highlighted**, Backup not highlighted.
- Narrower CSS-space stress test: window resized to **1093×650 outer**, screenshot `%TEMP%\XL-Billing-CSV-Review-compact.png`. Download and Import automatically stacked vertically with readable inputs and buttons, without horizontal clipping; vertical scrolling retained.
- Attempted two browser zoom keyboard shortcuts inside isolated WebView; visual size did not change. **Actual Windows 125% DPI has NOT been tested**. The narrower window test is a layout stress check only, **not** a 125% DPI pass.
- Manual CSV import/save workflows, native printer, Windows installer, owner physical acceptance and full keyboard focus sequence were **NOT** run. Native C10 safe behavior remains supported by existing tests; no real workbook imported.

## Validation after active-link fix

- `npm test -- apps/desktop/src/features/settings/Settings.test.tsx apps/desktop/src/features/settings/MasterCsvExchange.test.tsx`: **10/10 PASS**, including newly added active Settings section selection test and existing atomic approval/conflict UI tests.
- `npm run typecheck`: PASS; `npm run lint`: PASS; `npm run test:architecture`: **9/9 PASS** and production-layer checks PASS; `npm run build`: PASS. `git diff --check`: PASS.
- Nonfatal pre-existing Zod annotation and large JS chunk warnings. No Rust or database migrations changed for the active-link fix; no Rust tests rerun.

## Explicitly deferred

- Final actual **125% Windows display scale** and owner visual approval.
- Google C01/C03 live OAuth (stopped by owner after HTTP 400), cloud backup, cloud restore.
- R01 Windows installer, R08 cleanup, E2E/WebDriver, push/merge, production/customer file or upload.
- **One next action:** owner reviews the current synthetic Excel/CSV Settings screen visually and approves or names exact changes. No new build or release without separate approval.
