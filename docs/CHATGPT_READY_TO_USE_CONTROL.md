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

- Workspace: `C:\dev\xl-billing-desktop`; branch: `feature/local-mvp-finalization`.
- Latest checked HEAD before the parity-audit documentation commit: `424990c2c7b00e52f5cfafe6ad024ca00669704b`; application source remains `70d5a06b956ec435843168c814a1ac537a54e5bd`. Changes since that application source were documentation/instructions only. Current branch remains `feature/local-mvp-finalization`; the existing legacy reference folder remains untouched. Always recheck HEAD before new work.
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
- Six HTML ZIP visual references supplied: Design System, Backup/Settings, Parties, Payment-In, Sales Register, New Sale. They are STATIC visual references, not financial/React production code.
- Items and Reports Claude visual designs were not yet supplied at this checkpoint; seek final owner design approval before broad integration.
- Keep real React/Rust/SQLite workflows, keyboard focus, 1366x768 and 1024x768 layouts, sticky Save/Print, compact financial rows, clear rate/history affordances.
- Adopt Claude styling in incremental, tested components; do not paste HTML or silently alter existing billing, payment or backup logic.

## Priority queue (one task at a time)

1. **ONE NEXT IMPLEMENTATION TASK, AFTER OWNER DESIGN APPROVAL:** integrate the premium New Sale reference into existing React Invoice Entry/shared screen styles only. Follow [the parity audit checklist](LEGACY_OPERATOR_PARITY.md#ux-acceptance-checklist-for-owner-approved-claude-integration); preserve hooks, shortcuts, history, drafts, printing and financial/IPC/schema behavior. Until approval, do not start a speculative redesign or another financial milestone.
2. CONFIRM FINAL UX: collect remaining Claude Items/Reports references, freeze owner-approved look. Prioritize visually beautiful, low-click fast invoice entry and consistency across screens.
3. IMPLEMENT APPROVED UX: New Sale -> Sales -> Payments -> Parties -> Items -> Reports -> Settings/migration. Reuse current application logic; review and test each module before next.
4. PARITY FOLLOW-UP, SEPARATE AUTHORIZATION: the audit is complete; use its ranked gaps 2–5 for bounded owner decisions after New Sale. Do not repeat the audit or silently add master editing, settlement adjustments or installer work to the visual integration task.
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
