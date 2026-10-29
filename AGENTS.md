# XL Billing Desktop - Agent engineering guide

**29 October 2026 — legacy JSON importer UI regression fixed; source `13b6be12f273baef5cdef172ac75650c956413b3` on `release/0.1.10-customer-20261029` in `C:\dev\xl-billing-manual-drive-20261028`. Existing unsigned OWNER-REVIEW CANDIDATE is STALE after this source change; NOT CUSTOMER-READY; release NOT APPROVED.** Historical recovery source `2df1933` and candidate build HEAD `546b095` remain preserved. Current results, candidate hash and one next action: [START_HERE](docs/START_HERE.md).

**Owner acceptance update (29 October 2026, evening):** Owner reports PASS for a full Dell 0.1.10 cycle: installed application, created encrypted Google Drive backup, uninstalled it with application data removed, restored from the Drive backup through the in-app UI and verified complete business data. Supplied screenshots show local Drive connection, backup/restore controls and 'Backup restored and verified'; exact final ledger comparisons are owner-reported, not independently measured in this new cycle. This is fresh recovery, **not** a prior-version in-place upgrade. No printing or repeated restore tests. Customer release remains NOT APPROVED.

**Current owner scope:** bounded regression audit, UI removal, focused synthetic tests and local commits only; **NO build, installer, Tauri packaging or installation now**. Pause for owner UI/UX preferences. Preserve `in.xlbilling.desktop.preview` / `XL Billing`; never enable `test-support` in a customer build. No push, merge, customer installation, paid services or real-data changes. Printing is frozen: no A5 source/test changes or printing reruns; keep owner assertion separate from unverified physical evidence.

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
- Owner-approved legacy Chrome JSON import entry points must remain absent. Preserve imported invoices/payments, read-only Old Import Records, opening receivables and backend immutable provenance. CSV master import and encrypted restore remain available.
- Preserve draft recovery, verified backups and **isolated** restore. Never restore over the only original profile, silently downgrade a newer schema, reset customer data or print an unsupported GST claim.
- Default to synthetic/disposable testing. The owner approved the non-critical **Dell** dataset for specific testing, **not** customer-PC data. Do not commit customer records, backups, local DBs, secrets, tokens, screenshots with private data or generated artifacts.

## Quality, release and handoff

- For a code change: review UI -> contract -> Rust -> SQLite, test the affected success/failure/retry paths, run relevant typecheck/lint/architecture/native/build checks and verify native Windows behavior when it matters. Historical PASS is not fresh PASS; do **not** rerun large completed suites without reason.
- Report branch and exact **application source SHA**, tests **PASS / FAIL / SKIPPED / BLOCKED**, risks and **one next action**. A screenshot or successful build does not certify production readiness.
- Maintain **four concise current docs**: [AGENTS](AGENTS.md), [START_HERE](docs/START_HERE.md), [TASKS](docs/TASKS.md), [RELEASE_PLAYBOOK](docs/RELEASE_PLAYBOOK.md). Older compatibility [control](docs/CHATGPT_READY_TO_USE_CONTROL.md) and [handoff](docs/CURRENT_HANDOFF.md) must remain short pointers, not duplicate narratives. Preserve dated evidence in Git history.
- **No push, merge, release tag, installer, customer deployment, updater activation, paid/cloud services or live-data change without action-specific owner authorization.** The owner's 23 October approval covered the reviewed documentation-cleanup commit/push to the **integration feature branch only**, not `main` or installation.
