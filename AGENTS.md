# XL Billing Desktop - Agent engineering guide

**29 October 2026 — Dell manual Google Drive backup and isolated native app recovery: PASS (not customer release).** Repo `nileshkchaubey-glitch/xl-billing-desktop`, branch `feature/manual-drive-single-customer-20261028`, base HEAD `3e0fff99f6bc75646e39fc76efc6c9eda7193dc8` plus preserved 13-file uncommitted manual-Drive patch. Existing separate unsigned 0.1.10 Drive Test installer unchanged (SHA-256 `DEC193FABF3AD9A9B4850CF9688B9F0900019D8CDF9E3448F6A7A4C6E779D96E`). No code changes, push, merge, rebuild, customer deployment, or existing-profile modifications.

**PASS — cloud/manual recovery:** Owner verified Google OAuth and app-reported encrypted Drive upload; downloaded encrypted file SHA-256 `00B512E720EC763018BEE26AF6033EABD8920A43481D12762CF4FF575964D1F0` matched; owner-entered passphrase authenticated AES-GCM decrypt and manifest/schema 9 passed. The extracted SQLite (2,547,712 bytes; SHA-256 `7DA35B2D1A398515C1D6A447567A748991B4B132A1212D5686DBC9E2311F7D64`) passed `integrity_check=ok`, 0 FK violations, 28 tables.

**PASS — native isolated profile:** Created a byte-identical disposable SQLite clone. Source has one *non-synthetic* legacy import batch; correctly used existing `--imported-profile` with exact stored import identity instead of a synthetic marker. Unchanged owner-test native EXE (SHA-256 `66780CDB9B5B49E8E323FA1C234D7118108A1395C897F6B04C54FC839F9396EC`) launched against that clone with isolated WebView2/cache paths. New Sale/Party, Sales and Payment-In screens rendered. Sales UI 190 saved / 186 active invoices; source+clone SQL agreed on 119 payments (118 active), 70 parties, 155 items. Native displayed Sales ₹22,86,121.00, invoice cash received ₹14,63,834.10 and invoice due ₹8,22,286.90, precisely matching independent integer-paise SQLite allocation/adjustment totals. Isolated process closed; existing installed app remained running/responsive and original recovered database hash unchanged.

**PASS/FAIL/SKIPPED:** Focused native app/recovery PASS, FAIL none. Earlier 24/24 React and 15/15 synthetic Rust tests remain historical PASS and were not rerun. SKIPPED/OPEN: no customer-facing cloud Restore/Decrypt UI or full end-user recovery workflow; customer-PC restore/install, printing, in-place upgrade, production signing and unrestricted release not authorized. Local-only QA evidence in ignored `.cache/manual-drive-recovery-acceptance-20261029/APP_LEVEL_RECOVERY_QA_20261029.md`; never commit private screenshots, backup, credentials or passphrase.

**ONE NEXT ACTION:** Review the missing customer-facing recovery UX and decide its scope with explicit owner approval before any implementation. Preserve original profiles and existing release limits.

This is the project's **stable engineering contract** for ChatGPT, Codex and other agents. For **live status** read [START_HERE](docs/START_HERE.md), for work order [TASKS](docs/TASKS.md), for releases [RELEASE_PLAYBOOK](docs/RELEASE_PLAYBOOK.md). Old dated notes are evidence, not current instructions. Do not invent or change a rule to resolve a conflict; ask the owner first.

## Before every change

1. Confirm this is `nileshkchaubey-glitch/xl-billing-desktop`, not the read-only `Xl-billing` or `billing-2`. Check the **actual** Dell integration worktree, branch, HEAD, `git status`, other worktrees and active Codex work; never presume GitHub `main` is current.
2. Read the relevant real implementation and tests, [architecture](docs/ARCHITECTURE.md), [repository map](docs/REPOSITORY_MAP.md), current task and owner approval. Do not overwrite another agent's edits or restart completed work.
3. If the owner's requests, payment rules, imported-data restrictions, release authority or files conflict, **ask the owner before changing them**. A new feature/architectural rule and deleting or reorganizing historical evidence require approval.

## Ownership and change boundaries

- **ChatGPT:** architecture, task coordination and independent QA; **Codex:** implementation/tests/Windows builds; **owner:** business rules, device acceptance and release approval.
- Work on one bounded task: **Inspect -> Plan -> Implement -> Test -> Review -> Deliver**. Keep patches small. Local integration worktree is normally `C:\dev\xl-billing-integration`; verify rather than assuming the path/branch remains current. Separate UI/F02/F04 worktrees remain protected.
- **React/TypeScript** handles UI, focus and preview, never persisted financial authority. Production UI uses typed `BillingApi` via `apps/desktop/src/services/billing-api.ts`; never access SQL/files from components or insert a browser-storage backend. Keep `App.tsx` composition-oriented.
- **Rust** owns all money, dates, numbering and transactional decisions. SQLite is the only local business store. Use parameterized SQL and versioned additive migrations; never alter already applied migrations.
- Relevant paths: `apps/desktop/src/features/` (screens), `apps/desktop/src/design-system/` (UI/print), `packages/contracts/index.ts` and Rust `src-tauri/src/contracts.rs` (IPC), Rust `domain/` (pure billing rules), `application/` (use cases), `infrastructure/` (SQLite), `migrations/` (schema), colocated React and Rust `tests/`.
- English for code, UI and technical documentation; **preserve Unicode customer data**. Strict TypeScript; no unsupported bypasses, unused scaffolding or speculative dependencies. Installed Windows application must remain fast, keyboard-first, readable and offline.

## Non-negotiable financial and data safeguards

- All money is checked **integer paise in decimal-string IPC**, not JavaScript floating-point or JSON money numbers. Quantities are exact decimal strings; positive Packs × Qty, blank Packs = Open Box; checked multiplication and half-up per-line rounding.
- Unique invoice numbering, idempotency, immutable issued/imported source snapshots, invoice/receipt allocation, audit and draft clearance must survive atomic transactions and failures. Never fabricate an imported receipt, opening debt, a date or an Item mapping; no duplicate balance.
- Corrections, reversals and cancellation must be auditable and settlement-safe. Imported invoice/date editing is **not implemented in 0.1.9**; do not remove UI or SQLite guards to fake it. Original legacy evidence stays immutable.
- Preserve draft recovery, verified backups and **isolated** restore. Never restore over the only original profile, silently downgrade a newer schema, reset customer data or print an unsupported GST claim.
- Default to synthetic/disposable testing. The owner approved the non-critical **Dell** dataset for specific testing, **not** customer-PC data. Do not commit customer records, backups, local DBs, secrets, tokens, screenshots with private data or generated artifacts.

## Quality, release and handoff

- For a code change: review UI -> contract -> Rust -> SQLite, test the affected success/failure/retry paths, run relevant typecheck/lint/architecture/native/build checks and verify native Windows behavior when it matters. Historical PASS is not fresh PASS; do **not** rerun large completed suites without reason.
- Report branch and exact **application source SHA**, tests **PASS / FAIL / SKIPPED / BLOCKED**, risks and **one next action**. A screenshot or successful build does not certify production readiness.
- Maintain **four concise current docs**: [AGENTS](AGENTS.md), [START_HERE](docs/START_HERE.md), [TASKS](docs/TASKS.md), [RELEASE_PLAYBOOK](docs/RELEASE_PLAYBOOK.md). Older compatibility [control](docs/CHATGPT_READY_TO_USE_CONTROL.md) and [handoff](docs/CURRENT_HANDOFF.md) must remain short pointers, not duplicate narratives. Preserve dated evidence in Git history.
- **No push, merge, release tag, installer, customer deployment, updater activation, paid/cloud services or live-data change without action-specific owner authorization.** The owner's 23 October approval covered the reviewed documentation-cleanup commit/push to the **integration feature branch only**, not `main` or installation.
