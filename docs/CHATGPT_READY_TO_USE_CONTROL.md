# XL Billing Desktop — ChatGPT Ready-to-Use Project Control

> Local working checkpoint, 19 October 2026. NOT an automatic live status feed. Reverify Git and tests on each new session.

## Product goal and decisions

- Primary goal: ship a **beautiful, modern, keyboard-first, reliable Ready-to-Use Windows wholesale billing application** quickly.
- Prioritize operator familiarity with the existing XL Billing web app and a clean, Vyapar-like ease of use. Visual quality is a release requirement, not optional polish.
- Technology: Tauri 2, React, TypeScript, Rust authoritative for money, SQLite offline-first. Use exact paise, immutable invoice snapshots, auditable payments, safe migration/recovery.
- Build only the MVP needed for New Sale, Sales Register, Parties, Items, Payments, Reports, Printing, migration and Backup/Restore.
- Defer GitHub Actions/minutes optimization, repository migration, screenshots cleanup, disk cleanup, GST, purchasing, stock, cloud/mobile sync and AI. Do not distract from readiness.
- No GitHub push/merge, deployment, real customer data access, paid service or customer release without explicit owner approval.

## Source-of-truth hierarchy

1. Inspect local `C:\dev\xl-billing-desktop` status/HEAD/uncommitted changes FIRST; an active Codex task may be editing.
2. Read `AGENTS.md`, `docs/CURRENT_HANDOFF.md`, `docs/ARCHITECTURE.md`, `docs/REPOSITORY_MAP.md` and the relevant acceptance reports.
3. Read this control file for scope, priorities and user decisions. Resolve conflicts against actual verified code/tests and latest owner instructions.
4. Historical GitHub `nileshkchaubey-glitch/xl-billing-desktop` is NOT the current implementation authority while local work is ahead and push is deferred.
5. Treat `nileshkchaubey-glitch/Xl-billing` as READ-ONLY behavioral reference; never access its live browser storage or real customer data.

## Last observed local implementation status (19 October 2026)

- Workspace: `C:\dev\xl-billing-desktop`; current UI branch: `feature/ui-redesign`, based on `feature/local-mvp-finalization` at `4722aa61781d19caf2e335461bcf41bedb35170d`.
- **NEW SALE UI CHECKPOINT — STOP FOR OWNER REVIEW:** UI source `6f568200ea4f3459fa2e2a295bc07d10439c480d`; verified native test fix/local HEAD before this documentation commit `ba25436fb1816d5bfa39b871c88ae51a54a653d4`. [Checkpoint/screenshots/results](UI_CHECKPOINT.md), [necessary deviations](UI_DEVIATIONS.md). Actual reviewed pack is the read-only untracked folder inside this checkout, not the absent sibling path. 36 frontend, 18 distinct browser, 8 architecture guards and final 2 actual Windows native checks PASS; 16 unrelated native SKIP. Initial viewport/close/focus harness failures and fixes are recorded honestly. No Rust/financial/schema/contract or other-screen redesign. Physical printing, OS DPI matrix, installer/customer cutover remain owner gates. All earlier features and both reference folders are preserved. Do not continue to the other seven boards automatically.
- **INDEPENDENT CHATGPT NEW SALE QA (19 October):** Confirmed `feature/ui-redesign` and checkpoint HEAD `d53ae72816df6778a8613b9442fecfd13e911ca8` and read `UI_CHECKPOINT.md`, `UI_DEVIATIONS.md`, actual 1366/1920/1024/1093 before/after screenshots, original Claude 1366 reference, React component diff and New Sale-scoped CSS. Verified real native `results.json` source `6f56820` and SHA-256 `daf0670f08fb58d67e3f35aa4d87959462f02558aadb468735c3586ccff57678`, PASS 2 / FAIL 0 / BLOCKED 0 / SKIP 16. Independently reran targeted `InvoiceEditor.test.tsx` on Windows: **11 PASS / 0 FAIL**. No reproduced functional blocker. Visual owner approval remains pending; note trade-off: recent five history records are available but only ~3 initially visible due to the compact bounded history scroller; at 1024px the totals panel moves below the grid, with Save/Print fixed below. Verify ease of use with owner before broad UI integration. Not a release or OS DPI/physical printer acceptance.
- Historical master-editing application checkpoint: `0f24ed0d6442611ee4794ab94b017a0c96f994a2` (safe Party/Item editing), preserving Payment-In shortcut `0cd353028c879cf2a6139cac22ea8bd97ae493ab` and all earlier milestones. Tracked tree was clean after implementation commit; the legacy reference folder remains untouched. Always recheck HEAD before new work; the subsequent evidence commit changes documentation only.
- **SAFE MASTER EDITING — COMPLETE:** existing Party/Item dialogs now edit current contact/details/default rate with stable IDs, atomic Rust writes and before/after audits. Opening balances, Unit/Qty precision, issued/imported snapshots, allocations and historical rates are preserved. Exact reconciliation remains `121450 + 6000 = 127450` paise in the synthetic mixed-debt test. [Focused acceptance](MASTER_EDITING_ACCEPTANCE.md): 33 unique frontend, 7 Rust, 1 browser integration and 2 actual Windows native checks PASS; 16 unrelated native SKIP; no unresolved feature FAIL/BLOCKED. TypeScript, architecture, scoped lint/formatting, desktop Clippy/build PASS. Test-only EXE and screenshots are local; no installer or owner installation changed. Existing Add/Edit City and Party-context Payment-In remain working. Parity-audit gaps 2 and 4 are now implemented, not pending features.
- **INDEPENDENT CHATGPT QA (19 October):** Reviewed real Rust transaction/audit, SQLite parameterized writes, React Edit dialogs/registries, unchanged contracts and persisted acceptance evidence at `0f24ed0`. Verified native `results.json` feature summary PASS 2 / FAIL 0 / BLOCKED 0 / SKIP 16 and independently matched test EXE SHA-256. Reran focused Rust `master_editing` 3 PASS and React `MasterEditing.test.tsx` 3 PASS. Initial combined frontend rerun had one 5-second timing timeout (other five passed); isolated 15-second-budget rerun passed all 3, without code changes. No reproduced feature defect. Development accepted, NOT a general Windows customer release.
- Preserved UI implementation/evidence commits: `43cc1ff7a0bd18ad982265191652c4f34eaca332` and `04a6477ca0c959a93f88515654d4bdb30da1f7f6`.
- Local Windows installer-safety commits: `77f7245965876bf442c1c2c309efa367ce851eca`, `61cb616c198174a7db2b03c7b44cb0360fe02b73`.
- GitHub last verified remote checkpoint: `c8523d1cf1346d826aad696b2e6ed9fef8a84684`; do not synchronize until approved.
- COMPLETED core: unified historical Sales/Payments JSON migration, manual Party opening balances, verified Backup/Restore, Rust financial invariants; previous synthetic automated/native evidence exists. Owner reported successful synthetic JSON import and historical invoices visible in regular Sales.
- Windows prep: 22 installer preflight guard checks recorded PASS; actual clean NSIS install, ordinary shortcut, upgrade/reinstall, actual Windows DPI, physical printer/storage checks remain BLOCKED or NOT RUN. Existing unsigned `0.1.0` candidate predates current UI. Do not call customer release approved.
- **PARTY/ITEM HISTORY — IMPLEMENTATION ACCEPTED FOR CONTINUATION**: `ae1c72a`, `70d5a06`, acceptance `1710b71`. Codex evidence recorded 26 unique frontend, 7 focused Rust, 5 browser, 1 print and 2 native Windows feature PASS (16 unrelated native SKIP). On 19 October, ChatGPT independently inspected actual relevant React/Rust/IPC code, verified commit/evidence identity and separately reran `vitest` history suite: **7 PASS, 0 FAIL**. Do not repeat this feature. Final installed Windows and owner hardware UX acceptance remain pending.
- **OPERATOR PARITY AUDIT — COMPLETE, DOCUMENTATION ONLY**: [LEGACY_OPERATOR_PARITY.md](LEGACY_OPERATOR_PARITY.md) compares the six scoped workflows against current source/tests and pinned public legacy HEAD `780db1658c45d1b4fd20015f74f0d9aa0feb22db`. Source paths/evidence links and five ranked gaps were checked; no application suite was rerun and no runtime/code change is claimed. Core history, statements, CSV reports, payments, migration and recovery already exist. Remaining actions: approved premium New Sale UI; safe general master correction; final installed-Windows proof; Party-context receipt shortcut; explicit deferral/requirement decision for new non-cash settlement discounts. These are audit findings, not authorization to implement all five. The final legacy rate popup at 6232 is Party-first with labelled all-Party fallback; earlier acceptance text referenced its predecessor. Desktop's verified-ID/Party-only behavior remains correct.
- An existing untracked `XL_Billing_Legacy_JSON_Codex_Reference/` directory must remain untouched.

## Visual/UX authority

- Owner rejected the current Codex UI aesthetic as insufficient. Claude design is the preferred visual direction.
- On 19 October, Claude delivered FINAL **eight-screen** static visual references in `xl-billing-ui-reference.zip`: New Sale, Sales, Payment received, Parties, Items, Reports, Backup/Settings and Design system, with all 8 PNGs (1366×768), matching CSS/HTML, UI spec and Codex prompt. ChatGPT inspected the uploaded ZIP; the eight images are visual direction, NOT React/financial code. Original ZIP/HTML are in the ChatGPT conversation until the owner extracts them to the Windows PC. A safer New-Sale-only reviewed ZIP was prepared; it preserves the eight boards and adds `PROJECT_SAFETY_DEVIATIONS.md` plus the corrected `CODEX_PROMPT.md`.
- Items and Reports Claude boards **are now supplied**. Owner still needs to approve the visual New Sale checkpoint before the remaining screens. Do not pretend the new ZIP is present under `C:\\dev` until extracted. IMPORTANT review deviations: retain automatic Party last-five invoice/recent Items panel, Party/Item five-rates `Use`, auto last-Party rate/manual override, Paid by, independent opening receivables, real draft/save/print lifecycle, true backup status and actual allocation-ledger rules. Static mocked backup retention (14) and oldest-first report ageing are NOT evidence of existing backend capability.
- Keep real React/Rust/SQLite workflows, keyboard focus, 1366x768 and 1024x768 layouts, sticky Save/Print, compact financial rows, clear rate/history affordances.
- Adopt Claude styling in incremental, tested components; do not paste HTML or silently alter existing billing, payment or backup logic.

## Priority queue (one task at a time)

1. **ONE NEXT TASK — OWNER REVIEW:** independently inspect the actual New Sale checkpoint and safety deviations, then obtain owner visual approval or bounded feedback. Implementation is stopped; do not start Sales/Payments/Parties/Items/Reports/Settings without explicit authorization.
2. FUTURE UX: all eight Claude boards are supplied. After checkpoint approval, freeze the accepted look and authorize later-screen integration separately. Preserve the [parity checklist](LEGACY_OPERATOR_PARITY.md#ux-acceptance-checklist-for-owner-approved-claude-integration) and working financial/history/recovery behavior.
3. IMPLEMENT APPROVED UX: New Sale -> Sales -> Payments -> Parties -> Items -> Reports -> Settings/migration. Reuse current application logic; review and test each module before next.
4. PARITY FOLLOW-UP, SEPARATE AUTHORIZATION: historical audit gaps 2 (master editing) and 4 (Party Payment-In shortcut) are complete. Remaining bounded owner decisions concern installed-Windows proof and new non-cash settlement discounts. Do not reopen completed master/history work or silently add settlement adjustments/installer work to visual integration.
5. FINAL SYNTHETIC FINANCIAL CUTOVER ACCEPTANCE: new invoice/payment, exact rate/pack math, imported invoices/receipts, outstanding reconciliation, draft recovery, print, backup/isolated restore.
6. WINDOWS CUSTOMER PILOT GATES: freeze exact UI commit/version, normal EXE/NSIS, disposable account or VM clean install, ordinary shortcut, restart, upgrade/uninstall preservation, DPI 100/125/150, physical A4/A5 print, offline and removable/full-drive behavior. Owner final approval required.
7. FUTURE UPDATES: signed Tauri 2 updater + separate Windows publisher signing + verified pre-upgrade backup/transactional migrations; inactive planning only until authorized. A limited pilot can use an explicitly approved tested manual update path.

## Working agreement / session continuation

- ChatGPT: project architect, independent reviewer, task planning and Codex coordination; Codex: implementation/testing; Owner: hardware/business decisions and release approval.
- Keep all code/docs/UI in English; converse with owner in concise simple Hindi. Codex prompts in English.
- Before assigning a new task, identify active Codex ownership, run `git status --short --branch` and `git log -5 --oneline`; never touch active changes or assume GitHub is up-to-date.
- Run only affected targeted regressions; never repeat already-passed financial/native suites needlessly; explain PASS/FAIL/SKIP/BLOCKED with exact source/run evidence.
- Update this file at the end of each milestone with exact local HEAD, current active task, verified checks, newly discovered blockers, and ONE next task. No background activity is implied.
- Start each new ChatGPT project chat by requesting: 'Read docs/CHATGPT_READY_TO_USE_CONTROL.md and CURRENT_HANDOFF.md from my connected PC, verify local Git, then continue only the next unfinished task.'

## Release definition

Ready-to-Use != UI screenshot or successful browser build. It requires visually approved actual Windows UI, safe and correct finances, working installed EXE, migration and recovery, printing, tested upgrades, and explicit owner customer-pilot approval.
