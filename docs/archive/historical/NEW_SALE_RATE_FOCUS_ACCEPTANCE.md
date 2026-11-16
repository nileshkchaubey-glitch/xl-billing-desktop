# New Sale Rate-focus polish

19 October 2026. Local branch `feature/ui-redesign`; application commit `02480d5f8b536b601f830a8fe46f10882127fc69`, starting HEAD `1fc44bf72b782800face7fa1b0ef340fc42a3df3`. Owner-authorized New Sale polish only. Both pre-existing untracked reference folders were preserved and not read or modified during this change.

Rate focus now automatically shows up to five existing Party + Item prices in an anchored, non-modal popup. Empty history shows no popup; lookup failure retains a retry explanation. Mouse Use and keyboard Alt+Down → Tab → Use apply the existing exact price conversion to this row only. Escape dismisses; moving focus outside dismisses; entering the popup retains it. Use returns focus to Rate without reopening. Ordinary Tab/Shift+Tab and Enter retain invoice entry order. No visible History trigger or Packs/Qty/rate helper line remains; quantity guidance remains accessible through input descriptions.

The popup retains Rate focus so automatic opening does not interrupt typing. Alt+Down deliberately enters the price choices; ordinary Tab continues invoice entry. There is no focus trap or new keyboard shortcut requirement for ordinary billing. The existing shortcut guard still blocks modal dialogs, while the non-modal price popup allows F8/F9. Rust, SQLite, IPC contracts, calculations, history queries, rate selection/manual overrides, payment logic, persistence hooks and print styles are unchanged. No package was added.

## Changed application files

- `apps/desktop/src/features/invoice-entry/RateHistory.tsx`: Rate input and non-modal price popup/focus lifecycle.
- `apps/desktop/src/features/invoice-entry/InvoiceLines.tsx`: remove inline helper/trigger markup; retain row handlers.
- `apps/desktop/src/features/invoice-entry/InvoiceEditor.tsx`: remove the unused presentation prop.
- `apps/desktop/src/features/invoice-entry/useInvoiceShortcuts.ts`: distinguish non-modal suggestions from blocking dialogs.
- `apps/desktop/src/components/useAutocompletePopup.ts`: optional minimum width; existing autocomplete defaults unchanged.
- `apps/desktop/src/design-system/workspace.css`: screen-only compact popup and removal of obsolete helper/trigger spacing.
- `apps/desktop/src/features/invoice-entry/InvoiceHistory.test.tsx`: focused interaction regressions.

## Executed checks

Windows PowerShell used the existing local Node runtime:

```powershell
$env:PATH='C:\dev\tools\node-v24.22.0-win-x64;' + $env:PATH
npx vitest run apps/desktop/src/features/invoice-entry/InvoiceHistory.test.tsx apps/desktop/src/features/invoice-entry/InvoiceEditor.test.tsx --maxWorkers=1 --no-file-parallelism
npx vitest run apps/desktop/src/features/invoice-entry/InvoiceHistory.test.tsx --maxWorkers=1 --no-file-parallelism
npx tsc --noEmit
npx eslint apps/desktop/src/features/invoice-entry/RateHistory.tsx apps/desktop/src/features/invoice-entry/InvoiceLines.tsx apps/desktop/src/features/invoice-entry/InvoiceEditor.tsx apps/desktop/src/features/invoice-entry/useInvoiceShortcuts.ts apps/desktop/src/features/invoice-entry/InvoiceHistory.test.tsx apps/desktop/src/components/useAutocompletePopup.ts --max-warnings 0
npx prettier --check apps/desktop/src/features/invoice-entry/RateHistory.tsx apps/desktop/src/features/invoice-entry/InvoiceHistory.test.tsx apps/desktop/src/features/invoice-entry/InvoiceLines.tsx apps/desktop/src/features/invoice-entry/InvoiceEditor.tsx apps/desktop/src/features/invoice-entry/useInvoiceShortcuts.ts apps/desktop/src/components/useAutocompletePopup.ts apps/desktop/src/design-system/workspace.css
git diff --check
```

**PASS: 25 unique frontend tests, 0 FAIL.** Combined run: history 14 + editor 11. History-only reruns after pointer/error-Tab refinements passed 14/14; these are not extra unique tests. Final TypeScript, scoped ESLint, formatting and diff checks passed. Coverage includes empty/error history, exact/current-row Use, keyboard and pointer entry/exit, late responses after blur/Escape, Party switching, reused rows, pending automatic rates, manual override, F8/F9, genuine modal blocking and draft recovery. Read-only independent diff review found no remaining concrete blocker after two focus edge cases were fixed and tested.

## Rendered manual verification

Ran `npm run dev:test -- --port 1428` with the existing test bridge and a fresh automatically generated disposable synthetic profile. Five fictional historical prices and a six-row draft were seeded through the test-only service. The initial sandboxed preview/loopback seeding attempt was inaccessible; it did not prepare fixtures. The preview and seeding were retried outside the sandbox and confirmed before UI checks. No owner installation or customer profile was opened.

The actual React UI was operated through the browser at a logical 1281×720 viewport:

- Qty → Tab focused Rate and automatically opened five choices, retaining Rate focus.
- Clicking the popup header retained it; mouse Use changed row 2 from `4.20` to `4.25`, leaving row 1 at `4.20` and quantities unchanged.
- Alt+Down → Tab → Enter applied a price and restored Rate; normal Tab reached Remove row and closed the popup.
- Escape dismissed without reopening. Enter on Rate focused Item 2 during a fresh Party/Item keyboard-entry flow.
- F8 with prices open saved synthetic invoice `XL/2026-27/000006`: six rows, Packs `2` × Qty `25`, total `126250` paise after the row-2 price choice.
- F9 with prices open saved synthetic invoice `XL/2026-27/000007` and reached its saved printable invoice interface (`21000` paise). No physical print output was tested.
- Final screenshot/DOM inspection confirmed six compact rows, five visible price rows, focused Rate 2 and no visible History/Parcels/per pack/Last Party rate text in invoice cells.

[Actual final browser screenshot](../../../artifacts/rate-focus-polish/recent-prices.png) is local, ignored evidence. No native, Rust, migration, financial, full browser, architecture or build suites were repeated for this bounded frontend change. Browser interaction is not native Tauri/Windows DPI or printer acceptance. No new EXE/installer was built.

**One next task:** owner-review this New Sale polish; stop before any other screen or customer release.
