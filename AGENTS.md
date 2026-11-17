# XL Billing Desktop — Agent Engineering Contract

**APPROVED PUSH + FRESH CI REVIEWED - 17 Nov 2026; source 43dbb21c8b40fe8214d40bdc546bfa122a6368cb; 0.1.12/schema 11:** Owner option 1 authorized seven commits through 43dbb21 and source-matched synthetic CI. PR #13 remote HEAD verified; merge not performed. **Quality 44070265195:** architecture/format/typecheck/lint, React 444/444, Rust/Clippy and Linux/frontend + Windows builds **PASS**. Browser **116 PASS / 3 FAIL**: 1366x768 at 150% simulated scaling, STANDARD 1/8 rows and DETAILS 1 row; invoice-scroll.spec.ts:383 expected scrollY 274, received 315. Stable-frame correction is not reliably accepted on CI; root cause **UNVERIFIED**. Independent browser PDF inspection and scale-performance drill **SKIPPED**. **Windows 44070259291:** prerequisite guards 41 PASS / 1 explicit hosted-runner owner-probe SKIP; native Rust **PASS**, GUI/IPC **20/20 PASS**; installer build and disposable-runner install, restored-profile two launches/restart, uninstall and exact DB-hash preservation **PASS**. Both workflows finish **FAIL**: Quality also has browser failures; all three evidence/owner uploads fail on storage quota, dependent Windows artifact download fails and independent PDF/owner inspection is **BLOCKED**; zero artifacts created. Service reports quota recalculation every 6-12 hours; repo-only inventory remains separate from account quota. Source-matched logs and `ci-43dbb21-review.json` (SHA256 `b3ce068675bed04c67eebb472756d9786640108d048fb9ea2c424bc45076a9f3`) are retained in ignored Dell `artifacts/scroll-review-20261117`. Protected off-repo CI archives remain; no app/financial rule, Dell/customer install or further deletion changed. **NEXT:** Diagnose only the three failing 150%-simulated-scaling invoice-scroll cases with focused synthetic focus/scroll/layout traces. Preserve the exact no-recenter assertion and distinguish application behavior from test timing before proposing a correction; no further push, merge or installer execution is authorized.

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
