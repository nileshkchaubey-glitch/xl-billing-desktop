# XL Billing Desktop - Agent engineering guide

**Current 0.1.11 checkpoint (3 November 2026):** Isolated branch `feature/0111-ui-fixes-20261103`, latest source commit `f8a1c95ae60852909a9f150f57bc098c435dd469` (GitHub `main` base `5d40b1f`). 11-A UI fix Playwright **3/3 PASS**, 11-B1 backup schema-9 tests **2/2 PASS**, 11-B2 native failed-case cleanup corrected in test harness only; focused React close/recovery **13/13 PASS**, keyboard Tab probe **PASS**, Node syntax/scoped ESLint/Prettier/diff **PASS**; **native device rerun SKIPPED**, GitHub CI remains failing. Historical 0.1.9→0.1.10 customer upgrade is **owner-reported PASS**. No push/merge/installer authority. **One next action:** owner confirms intended wide-screen Summary position before resolving the conflicting native layout assertion. [Details](docs/START_HERE.md). Earlier 30 October notes below are historical.

**30 October 2026 — Owner-authorized final unsigned distribution candidate BUILT / package verification PASS.** Branch `release/0.1.10-customer-20261029`, worktree `C:\dev\xl-billing-manual-drive-20261028`; frozen application source `dbdbc708ce28e7f83dead8c70f5dbe812cde1cd4`; build-time docs HEAD `661c3a379166e8e7eee47b62c9dfb0ef34b57137`. Exact new artifact, hash and evidence: [START_HERE](docs/START_HERE.md). This is a packaging result, not comprehensive device/customer readiness certification.

**Owner waiver/authority:** owner explicitly authorized this local final 0.1.10 build, unsigned trust approach and MANUAL Google Drive setup for controlled rollout. Genuine 0.1.9 -> 0.1.10 upgrade/preservation/restarts testing is **OWNER-DEFERRED NOT PASS**; owner conducts it personally. Do not gate this authorized local package on that deferred test. Native restore picker/error/retry, native 125% DPI and clean-machine startup remain **SKIPPED / owner device acceptance**, never agent PASS. The [isolated owner procedure](docs/OWNER_0110_UPGRADE_ACCEPTANCE.md) remains available; never downgrade installed Dell 0.1.10 even after backup.

**Fresh PASS:** offline locked production build, independent NSIS native payload and embedded JS/CSS byte comparisons, PE identity/x64, per-user/no-downgrade/WebView2-skip configuration, NotSigned status, original installer/handoff and other-worktree preservation. Dell registry reports WebView2 and VC++ x64 installed; this does not test a clean customer machine. Three Rust restore tests remain historical 3/3 PASS; React/mock/native bridge review PASS within static limits. Prior 126 React / Rust counts / 35 browser / nine architecture checks and owner-approved unchanged A5 printing remain historical, not rerun.

Retain `XL Billing / in.xlbilling.desktop.preview / 0.1.10`, binary `xl-billing-desktop`, manual Drive flag and production features without `test-support`. No configured public OAuth client ID, one-click promise or automatic sync. Prior owner-reported Dell encrypted recovery and installed UI/data PASS remain owner-reported; they do not establish upgrade acceptance. Original owner-test and predecessor installers are preserved. No more installer rebuild/relabel without new action-specific authorization.

Installed app/profile/data and other worktrees remain protected. No agent install, app launch/kill, customer-PC/data/credential access, account/security changes, VM/cloud start/spend, deployment, push/merge/tag. **One next action:** Owner verifies the delivered SHA256 and manages controlled distribution/device acceptance, including the personally deferred upgrade test.

**30 October repository hygiene:** The 0.1.10 release branch README, repository map, document index, local-only handoff ignore rule and outdated manual-Drive architecture test were reviewed and updated; production application source remains frozen. Do not delete historical financial/backup code, synthetic Linux testing scripts or other worktrees merely because they look obsolete. Release-branch push approval does not permit a `main` merge, customer deployment or installer rebuild.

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
