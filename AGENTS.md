# XL Billing Desktop — Agent Engineering Contract

**CI VERIFIED - 17 Nov 2026; candidate 98e4b2e91d7821f164ad946fee71d95c2b417f5c; scroll test 284a3d5; 0.1.12/schema 11:** The owner-approved two-commit push is complete; scroll acceptance is **DONE / LINUX PASS**. Quality run 44023825768: **PASS** 119/119 browser tests (including the previously failing 150% case), 444 React tests, core checks and Windows desktop build. **FAIL:** independent browser PDF customer/scope assertion and artifact upload quota; downstream performance drill **SKIPPED**. Windows run 44023820772: GUI/IPC **PASS 20/20**, installer build PASS, lifecycle **BLOCKED** by existing-default-workspace preflight; uploads FAIL on quota. PR #13 remains open. Runtime/finance/customer data unchanged. **NEXT:** Diagnose the browser PDF customer/scope assertion in tests/e2e/verify_pdf_evidence.py:21 using synthetic output; retain total, name, paper-size and no-GST assertions. Installer preflight and artifact quota remain separate merge blockers.

This is **stable policy**, not the release status log. For the latest verified facts use [START_HERE](docs/START_HERE.md), for planned work [TASKS](docs/TASKS.md), for Windows release controls [RELEASE_PLAYBOOK](docs/RELEASE_PLAYBOOK.md), and for the execution template [AI_WORKFLOW](docs/AI_WORKFLOW.md).

## Goal and ownership

Build a fast, accessible, keyboard-first **offline Windows billing app** using Tauri 2, React, TypeScript, Rust and SQLite. Preserve original customer data, including Gujarati/Hindi Unicode. Prioritize readable black-and-white A5 printing and dependable invoice/payment history.

- **Owner:** approves financial rules, feature scope, test devices, installation, release and deletions.
- **ChatGPT:** coordinates, designs and independently verifies.
- **Codex:** bounded implementation and automated tests. Confirm no other agent owns the same task.
- Communicate to the owner in concise Hindi/Hinglish. Code, UI labels, commands, Codex prompts, commits and technical documentation are in English.

## Mandatory live-source and duplicate-work gate

1. Work only with `nileshkchaubey-glitch/xl-billing-desktop`. The most recently verified Dell checkout is `C:\dev\xl-billing-0112-20261104`; **never assume** that path, branch, HEAD or GitHub `main` is the latest.
2. Before development, read only these four concise control documents first: `AGENTS.md`, `docs/START_HERE.md`, `docs/TASKS.md`, `docs/RELEASE_PLAYBOOK.md`. Then inspect `git status`, exact HEAD, all `git worktree list` entries, running Codex/builds, relevant source, focused tests, Git history and accepted evidence.
3. Classify the exact task as **DONE / IN PROGRESS / MISSING / BROKEN / UNVERIFIED**, supported by code SHA, branch and source/test paths. A dated handoff, old status line, screenshot or agent claim is not sufficient.
4. If **DONE**, do not rebuild or repeat a passed large suite; review only a genuinely missing check. If **IN PROGRESS**, coordinate with the existing owner/worktree. If **MISSING/BROKEN**, perform one small approved change and narrow verification.
5. Stop and ask the owner when instructions conflict, especially about financial behavior, imported records, deletions or release scope. **Never use an older approval as standing authority.**

## Architecture and money rules

- React/TypeScript controls UI, focus, draft entry and _provisional_ previews. It never owns persisted invoice/payment totals, SQL or business-file storage.
- Production IPC is typed: `packages/contracts/index.ts` and `apps/desktop/src/services/billing-api.ts`; Rust contracts are in `apps/desktop/src-tauri/src/contracts.rs`.
- Rust `domain/` owns checked **integer-paise** math, quantity precision and rounding; `application/` owns invoice issuance, numbering, idempotency, audit, amendments, allocations, reversals and transaction boundaries.
- No floating-point persisted money. Paise and exact quantities travel across IPC as decimal strings. Packs blank means **Open Box**; positive Packs × Qty determines final Qty. Rates apply to final Qty; checked half-up line rounding.
- SQLite `infrastructure/` persists records through atomic transactions and additive numbered `migrations/`. Never rewrite an applied migration or silently downgrade a schema. Current verified version/schema are in START_HERE and the source, not this policy.
- Issued/imported original snapshots and receipt/payment history remain immutable. Corrections require approved, auditable workflows. No fabricated allocations, opening balances, invoice numbers or GST claim.
- Verify backup snapshots and use **isolated** restore only. Never restore over the only original profile. No customer data or secret tokens in Git or test fixtures.

## Where to work

- React screens: `apps/desktop/src/features/`; shell: `app/App.tsx`; CSS/printing: `design-system/` and `styles.css` import order.
- Native entry: `apps/desktop/src-tauri/src/commands.rs`; Rust domain, application and infrastructure; schema migrations `apps/desktop/src-tauri/migrations/`.
- Unit/interaction: colocated `*.test.tsx`; Rust: `src-tauri/tests/`; browser/native: `tests/e2e/`, `tests/windows/`.
- Existing complete paths and use cases: [REPOSITORY_MAP](docs/REPOSITORY_MAP.md). Historical acceptance records are **source-specific**, not fresh release evidence.
- The 0.1.10 rollback worktree/branch, all dirty parallel worktrees, archived evidence, Dell/private backups and the SHA-verified customer installer are protected. Never reset another worktree.

## Commands and verification discipline

- `npm run build` — TypeScript + Vite frontend. `npm run test:architecture`, `npm run lint`, `npm run format:check`, `npm test` — different checks; do not conflate them.
- `npm run test:rust` — Rust core tests; platform-specific native variants and W3C Windows checks are separate. See [QA_PLAN](docs/QA_PLAN.md) and [DEVELOPMENT_GUIDE](docs/DEVELOPMENT_GUIDE.md).
- Run the **smallest relevant** tests after a bounded change. Financial code or migrations demand focused Rust + persistence regression; owner hardware checks remain separate. Mark **PASS / FAIL / SKIPPED / BLOCKED / NOT RUN** honestly.
- A successful build, browser screenshot, unsigned installer or synthetic PDF is not production certification.
- Update **one** current-status entry in each of the four primary docs after a verified milestone, with exact code/doc commit, test results, risks and **one next action**. Preserve older evidence by Git or verified archive; do not append another giant status history.

## Permission boundaries

**Never without specific current owner permission:** `git push`, merge, tag, installer build/install, customer PC/data access, deletion of historical evidence or protected backup, production release, updater, paid/cloud activation, financial behavior changes, new business rules or destructive worktree operation. Read-only inspection does not authorize a write.

The 0.1.12 controlled customer pilot has **owner-reported** installation, data and printer checks OK; this is **not** general certified/signed release authority. The next implementation must follow [TASKS](docs/TASKS.md) and new explicit owner approval.
