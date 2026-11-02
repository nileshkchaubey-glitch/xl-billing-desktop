# Owner UI Language and Layout Review — Browser Evidence

**21 October 2026 — INDEPENDENT VISUAL QA COMPLETE; OWNER APPROVAL PENDING.**

## Source / boundaries

- Local repo: `C:\dev\xl-billing-desktop`, branch `feature/ui-redesign`.
- Exact reviewed source HEAD: `12dc00baf93ee7d46ebfc29c4a46dc2a87c3810f`.
- Includes previous local UI simplification commits: `a771714` (safe Backup & Restore labels), `35e31c6` (Invoice and Old Data Import labels).
- Frozen Windows 0.1.2 EXE/NSIS were produced from a **previous source SHA** and **do not include** these later labels. They were not rebuilt or installed. Owner's installed 0.1.1 and its saved profiles, backups, Windows account and printer were not changed.
- All review inputs were synthetic, using the local Playwright + Rust/SQLite bridge. There was **no real customer-data access, no real backup restore and no actual old-data import operation**.

## Open the owner review gallery

Open on the Dell PC:

`C:\dev\xl-billing-desktop\artifacts\visual-language-review-20261021\review.html`

The gallery presents both **1366 × 768** and **1024 × 768** captures for seven actual states:

1. Backup & Restore.
2. Saved Invoice.
3. Edit Invoice dialog.
4. Invoice History dialog.
5. Import Old Data initial view.
6. Import preview with **financial blocker** (separate debt not yet approved).
7. Import preview after safe **synthetic** approval and successful revalidation.

Each thumbnail opens its corresponding **full-page** screenshot. **28 actual Playwright PNG files** exist (viewport and full-page per state at two widths); all gallery image references were checked.

## Actual tests and evidence

| Verification                                                                           | Result                                                                                                |
| -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Playwright synthetic visual QA at 1366 × 768                                           | **PASS 1/1**                                                                                          |
| Playwright synthetic visual QA at 1024 × 768                                           | **PASS 1/1**                                                                                          |
| Captured states                                                                        | **14/14** (7 per width)                                                                               |
| Captured PNGs                                                                          | **28**, all referenced successfully                                                                   |
| Document-level horizontal overflow                                                     | **0 px for all 14 states**                                                                            |
| Serious/critical axe accessibility findings on core Backup, Invoice and Import screens | **None in 6 inspected views**                                                                         |
| Main Backup/Invoice/Import buttons and dialog labels                                   | **Visible and correct**                                                                               |
| Independent opening-debt import blocker                                                | **PASS**, cannot import without approval and repeat validation                                        |
| After explicit synthetic opening-debt approval                                         | **PASS**, preview becomes checked but importing still disabled without destination/typed confirmation |
| Owner visual approval                                                                  | **PENDING**, cannot self-approve                                                                      |
| Windows installed-app / printer / DPI / full native acceptance                         | **NOT RUN in this visual-only task**                                                                  |

Local evidence: `artifacts/visual-language-review-20261021/visual-qa-final.log`, `measurements-1366.json`, `measurements-1024.json`, `screenshots/`, `review.html`.

**Resolved initial test failure, not a software defect:** the first visual test expected a valid import immediately, but the synthetic backup had **₹20,000 independent opening debt**, correctly blocking the import. The test was improved to screenshot the blocked state, explicitly approve the synthetic opening debt, and revalidate. The final **2/2 tests passed**, prior test log retained (`visual-qa-first.log`).

## Visual observations and recommendations

- **Backup & Restore:** both widths show Backup Now, Change Folder and Choose Backup clearly. Basic actions are separated; Technical Details is collapsed. Navigation, cards and buttons fit; at 1024 the backup buttons reflow naturally.
- **Invoice:** Edit Invoice, Cancel invoice and Invoice History remain visible; A5/A4 print controls remain. Invoice preview fits width without horizontal scrolling. Edit dialog at both sizes shows date, Item/Packs/Qty/Rate, Reason for Change and Cancel Editing/Save Changes. History dialog keeps prior versions readable.
- **Old Data Import:** initial form is comprehensible and the supported JSON-only limitation is explicit. **UX improvement worth a separate narrowly scoped task:** after checking a backup, the full financial/source preview expands to around **2,003–2,057 px page height**, showing SHA-256, source collection counts and technical jargon prominently. Keep **critical invoice/cash/outstanding/opening-debt amounts, warnings, Party mapping and explicit owner confirmation visible**, but consider putting only secondary metadata (hash, source collection counts, import batch/diagnostics) under a collapsed _Technical Details_ disclosure. Do not silently hide financial blockers. Do not merge this into the next installer without owner approval and fresh regression checks.
- Tiny text in dense/import report rows deserves owner visual judgment, particularly at 1024. Browser viewport tests are not a substitute for native Windows 125% scaling.
- No visible clipped main controls, missing labels or unexplained horizontal overflow was found. Visual acceptance does not certify future installed-app behavior.

## Release and ownership

- **No production-source changes in this milestone**, no new Rust/SQLite/TypeScript financial edits, no new Windows installer. Preview script, screenshots and HTML gallery are under ignored local `artifacts/`.
- Both untracked reference folders `XL_Billing_Legacy_JSON_Codex_Reference/` and `xl-billing-ui-reference/` remain untouched.
- No GitHub push/merge/Actions, customer pilot authorization or installation was undertaken. Windows VM clean install, upgrade/preservation, uninstall and SmartScreen checks remain blocked/deferred as previously documented. Google Drive/Sheets/password and broader invoice correction features stay future work.

**ONE NEXT ACTION:** ask the owner to open `review.html` on the Dell PC and either approve/freeze these visible labels **or** request the one compact Import Preview improvement above. Only after that decision should a single source-matched next-version Windows candidate be prepared, subject to separate acceptance authorization.
