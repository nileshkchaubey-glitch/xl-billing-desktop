# XL Billing Desktop 0.1.5 — Remaining Screens UI and Windows NSIS Candidate

**Date:** 22 October 2026 (IST)
**Branch:** `feature/ui-redesign`
**UI code commit:** `973d1dc7a4a8b693f6739841381dc231522a340d`
**0.1.5 release source commit:** `7cd99f82d86bbeb9d46a75bd92d45f067970269e`

## Scope actually implemented

- **Items:** blue register accent, Item count pill, indigo Unit badge, emerald Sale rate, table row stripes/hover and cleaner Edit controls.
- **Parties:** stronger Party typography and balance pills derived from already supplied paise: positive due amber, exactly zero paid green, negative credit violet. Selected row remains distinguishable.
- **Sales:** tinted header, bold invoice amount/Party, green vs due/pending balances and existing status badges, plus colored summary cards.
- **Reports:** moved the existing Opening / Debit / Credit / Closing **unmodified** figures above the filters into four colored KPI surfaces; styled report family cards, result table and filter panel. No new financial calculation.
- **Opening receivables:** amber-accented register, bold Party names and zero/positive/negative outstanding pills. Underlying audited correction behavior unchanged.
- **Old Import Records:** separate violet archive styling, concise archive count, clear source status and readable financial columns.
- **Import Existing Data:** accented step panel and preview; all source validation, financial reconciliation, consent and import actions unchanged.
- **Settings:** colored persistent section cards and polished navigation. Backup and diagnostic services untouched.
- New scoped stylesheet `apps/desktop/src/design-system/remaining-premium.css` is imported after the existing Dashboard and entry design-system themes and before print styles.

## Boundaries observed

Only presentation TSX/CSS, Tauri/Rust/package **version metadata** (0.1.4 to 0.1.5), and documentation were changed. No native financial code, SQLite queries/schema/migrations, keyboard shortcuts, IPC contracts, print operations, data or original backups were edited. User's old untracked reference directories remain untouched.

The operator's previously cancelled E2E print automation, physical printer, PDF analysis and 125% DPI checks **were not restarted**. No slow E2E automation was run.

## Tests and build

- `npm run typecheck` **PASS**
- `npm run lint` **PASS**
- `npm run build` **PASS** (existing nonfatal Zod annotation and >500 KB JavaScript chunk warnings)
- Scoped `npx prettier --check` **PASS**
- `git diff --check` **PASS**
- `npm run tauri -- build --features desktop --config src-tauri/tauri.windows-beta.conf.json` **PASS**, Windows x64 Rust release binary and NSIS package produced successfully with release build exit code **0**
- Static compiled CSS verification showed every new premium scope and register token in the built frontend.
- `Get-AuthenticodeSignature` on installer: **NotSigned**.

## Exact generated candidate identity

- Product version: **0.1.5**
- Release binary SHA-256: `33534725ec5c599da8c2e669ac85849423496fc1a08598f17d8053aa6697edd1`
- NSIS installer SHA-256: `0be4dc1e7f05efffbd1c81f7999fa32058caa9c55ec283f47cec9ed55c37ae18`
- NSIS installer size: **3,628,865 bytes**
- Bundle source: `apps/desktop/src-tauri/target/release/bundle/nsis/XL Billing Preview_0.1.5_x64-setup.exe`
- Delivered exact hash-matching copy: `C:\Users\Nilesh\Downloads\XL-Billing-0.1.5-UI-Candidate-20261022\XL-Billing-Preview-0.1.5-Setup-QA.exe`; owner caution notes in `README-DO-NOT-INSTALL-YET.txt`.

## Remaining risks

- **NOT RUN:** Actual 0.1.5 installed owner GUI acceptance, native shortcut startup, fresh OS security/SmartScreen, physical print or full end-to-end acceptance. Build success alone does **not** establish production/pilot readiness.
- Installer targets the same registered Preview product identity as the owner's existing installation; running it may upgrade/replace that application. **No installation was performed**.
- The installer is **unsigned**. Any later customer pilot requires explicit owner authorization, safeguarded backup and rollback review. Owner reports an additional independent real-business data copy on another PC, but it was not accessed or reverified here.
- No GitHub push, merge, deployment, customer-data access or change to the installed application was performed.

**Next recommended action — requires new owner approval:** isolated Dell 0.1.5 owner GUI review and guarded installer lifecycle trial (after confirming backups/rollback). Do not resume cancelled print E2E tasks or deploy to customers automatically.
