# Invoice entry layout - 18 October 2026

Implementation: `1c53029ad90b49bbbdbf15d0b0dbe16a975d420c`, branch `feature/local-mvp-finalization`. The existing migration commits were retained. Rust, SQLite, contracts and financial rules are unchanged. The untracked `XL_Billing_Legacy_JSON_Codex_Reference/` folder was left unopened and excluded from commits.

The workspace previously used a viewport-height flex layout that gave the item list only the space remaining after metadata and summary. The synthetic eight-row baseline at 1366x768 showed one complete row in a 153px grid with 575px of content. The 125% reduced-workspace simulation left a 65px grid. Large screens also added row padding.

The table now grows with its contents. Compact rows retain the existing labels, hints and calculations; the summary follows the full table. The existing pinned Save / Save & Print bar remains visible, with page-end space reserved at every width. Focus reveals the row in the main page and reveals the input horizontally in Details mode without recentering an already visible row. Autocomplete remains a body portal; fractional option bounds prevent partial clipping at scaled pixel boundaries. A positioned table wrapper contains assistive labels inside its horizontal scroll area.

## Observed verification

- `npx playwright test tests/e2e/invoice-scroll.spec.ts tests/e2e/billing.spec.ts --grep 'rows use the page|five-line keyboard|working draft resumes' --reporter=list --output=artifacts/invoice-layout/browser-final`: **62 passed**, exit 0. The 60 layout cases cover STANDARD/DETAILS, 1/6/8/15/40 rows, both 1366x768 and 1920x1080 displays with logical viewport/DPR simulations of 100%, 125% and 150%. Checks include every row's focus visibility, continuous geometry with no vertical grid scroll range, reachable summary, dropdown anchoring/hit testing, draft restart, exact Packs x Qty and receipt totals, F8 and F9. Two retained keyboard/draft scenarios also passed.
- After reproducing a further Details-mode horizontal-return defect at 125% and 150%, `npx playwright test tests/e2e/invoice-scroll.spec.ts tests/e2e/invoice-entry-regression.spec.ts --grep 'Details horizontal return|seven invoice rows|incomplete draft text' --reporter=list --output=artifacts/invoice-layout/focus-final`: **4 passed**, exit 0. The two new cases verify Rate Enter fully reveals the next Item after horizontal scrolling, then returns focus to Packs. Earlier red evidence is retained in `horizontal-before-fix`.
- Focused Vitest run of `Autocomplete.test.tsx`, `InvoiceEditor.test.tsx`, `InvoiceEditor.lifecycle.test.tsx`, `QuickCreate.test.tsx` and `InvoiceMetadata.test.tsx`, using `--maxWorkers=1 --no-file-parallelism`: **23 passed**. Covers last-rate races, failure/retry, draft ordering/raw text, keyboard and quick-create focus.
- Typecheck, lint, architecture guard self-tests/boundaries, changed-file Prettier, PowerShell runner parsing and `git diff --check`: passed. Logs and synthetic geometry/screenshot evidence are under `artifacts/invoice-layout/`.

The full Rust/financial, scale, PDF and unrelated native suites were not repeated for this frontend change. The initial exploratory UI run's old summary assumptions and narrow-layout failures remain retained in `browser`; final results above supersede that run.

## Before and after

These are synthetic browser reproductions of the described problem, not the owner's original screenshots or actual Windows DPI tests. At 1366x768/100%, six complete rows are now initially visible; at 1920x1080/100%, all eight are visible. All eight occupy the full 495px table area, with matching client/scroll heights. Smaller logical workspaces use the main page scrollbar and follow the focused row.

| Browser reproduction               | Before                                                          | After                                                         |
| ---------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------- |
| 1366x768 / 100%                    | [Before](../../../artifacts/invoice-layout/before-1366-100.png) | [After](../../../artifacts/invoice-layout/after-1366-100.png) |
| 1366x768 / 125% reduced workspace  | [Before](../../../artifacts/invoice-layout/before-1366-125.png) | [After](../../../artifacts/invoice-layout/after-1366-125.png) |
| 1920x1080 / 100%                   | [Before](../../../artifacts/invoice-layout/before-1920-100.png) | [After](../../../artifacts/invoice-layout/after-1920-100.png) |
| 1920x1080 / 125% reduced workspace | [Before](../../../artifacts/invoice-layout/before-1920-125.png) | [After](../../../artifacts/invoice-layout/after-1920-125.png) |

The baseline 125% captures use the reduced CSS viewport at DPR 1; after captures also emulate DPR 1.25, so image pixel dimensions differ. Logical workspace sizes are recorded in the accompanying JSON. No OS display setting was changed.

## Native Windows verification

`npm run tauri -- build --debug --features desktop,test-support --no-bundle --config src-tauri/tauri.acceptance.conf.json` passed. The local runner with `-SyntheticOnly -InvoiceLayoutOnly` passed **2 checks**, with **15 unrelated checks skipped**, zero failures/blocks. Its layout check contains all five row counts in both column modes at 1366x768 and 1920x1080, with actual keyboard navigation, page scrolling and popup hit tests. Financial records remain unchanged.

The Win32 `GetDpiForWindow` probe returned **96 DPI** (its recorded percent is 100), while the initial WebView2 **device-pixel ratio was 1.29**, with a 1060x596 initial CSS viewport. Both raw measurements are retained; they do not establish a uniform 100% OS/rendering configuration. Native layout passed on the existing host configuration. Windows display settings and WebView zoom were not changed. A controlled actual Windows 100%/125%/150% matrix remains owner acceptance; browser viewport/DPR simulation is separate.

Evidence: `artifacts/windows-local-20261018-094633-6f88da3ff5de4ff49f2328ce9bfc172a/results.json` and `local-run-identity.json`, source `1c53029ad90b49bbbdbf15d0b0dbe16a975d420c`. The acceptance EXE SHA-256 is `690e7020cac016a52674f8554863c4fb44ef2dfc9df6388c3b52f2423d763617`. Its `entry-STANDARD-*` and `entry-DETAILS-*` PNGs are actual WebView2 captures; they are separate from the browser before/after images above.

## Owner EXE

`npm run desktop:build` passed (release compiler: 3m49s). Updated file:

```text
C:\dev\xl-billing-desktop\artifacts\invoice-layout\owner-candidate\XL-Billing-Invoice-Layout.exe
SHA-256: 467ef12e8549ce0a1c00ac62359201e078260c6a8866cdd447e051af48c87146
Source: 1c53029ad90b49bbbdbf15d0b0dbe16a975d420c
```

`BUILD.txt`, `SHA256SUMS.txt`, `verification.json` and [OWNER-TESTING.md](../../../artifacts/invoice-layout/owner-candidate/OWNER-TESTING.md) accompany the EXE. Verification checks the PE header/hash and excludes the acceptance PDF command, debug-port argument and test HTTP route. The existing release-launch verifier passed **two normal launches and zero-code closes**, asserting the fictional business and explicit synthetic database path: `owner-launch-4553fef2df7647d99a054bcb5d63d32e.json`. This is an application EXE, with no installer built or run for this change; the owner installation and previous packages remain intact.

Use the copied-shortcut Target in the owner guide to open the marked synthetic profile. Remaining owner checks are controlled Windows 100%/125%/150% display settings, intended display/window use, system/physical printing and security prompts. Standalone EXE verification does not certify installer lifecycle. No real data was accessed or imported, and no push, merge, deployment or Actions dispatch occurred.
