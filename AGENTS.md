# XL Billing Desktop engineering rules

Work only in `nileshkchaubey-glitch/xl-billing-desktop`. Keep the offline, keyboard-first Windows app and Tauri 2, Rust, SQLite, React and TypeScript stack. The current product is for the owner's internal business use. Use concise Hinglish with the owner and English for code, UI and docs.

## Autonomous development

- Treat an approved objective as permission to plan, implement related fixes, review, run relevant tests, update docs and make routine Git commits, branch pushes and PR updates without repeated confirmations. Finish the coherent batch rather than stopping after every small step. Keep unrelated features and held tasks out of scope.
- Seek approval for material new scope or architecture, financial-policy or schema changes, destructive cleanup, production data or live installation, paid/cloud service activation, updater activation, external distribution, release tags or publication. Routine integration of an approved batch is allowed only after its applicable gates pass and without extra spending or bypassing protected checks. Do not assume a deployment approval from a development approval.
- Resolve published GitHub main to an exact SHA and check relevant live issue/PR/Actions state when online. For local work, verify Dell remote, HEAD, branch, status, worktrees and active agents. Read AGENTS and START_HERE once per work batch; use TASKS, RELEASE_PLAYBOOK and other guides when relevant. Recheck only when the source or task changes. If a source is unavailable, mark it UNVERIFIED and continue independent safe work. Do not overwrite or duplicate parallel edits.

## Data and operational safety

- Rust owns checked integer-paise calculations, quantity precision, Packs × Qty/Open Box, numbering, replay safety, allocations, outstanding and audit. Exact money crosses typed IPC as decimal-string paise. React owns form, focus and preview.
- Use atomic SQLite transactions and additive approved migrations; preserve applied migrations, historical snapshots, issued/imported originals and receipt history. No invented financial values or silent downgrade.
- Use disposable synthetic data for tests. Preserve databases, backups, installers, evidence and existing worktrees. Restore only into a separate verified copy. Keep private data, credentials and evidence out of Git. Do not interrupt active billing or weaken OS security.

## Batch verification and release

- Follow [QA plan](docs/QA_PLAN.md): group related low-risk fixes, use cheap focused checks during development, and run the combined affected regression suite once at the batch checkpoint. Test finance, migration, recovery and other high-risk boundaries before proceeding. Never waive a relevant safety check, weaken assertions or hide failures. Reuse compatible evidence for unchanged code/artifacts; do not rebuild or repeat completed checks without a reason.
- Dell-first for development and internal acceptance; hosted CI is supplementary when available and mandatory for commercial release as defined in [release playbook](docs/RELEASE_PLAYBOOK.md). Never spend money without approval. Keep CI-blocked tasks pending without blocking unrelated safe work.
- Internal releases may be unsigned and may use sufficient source-matched local evidence with the owner's explicit acceptance of outstanding hosted/device risk. Verify backup, separate recovery, artifact identity and live-device approval before installation. Commercial distribution retains stricter gates. Signing, removable-media tests and automatic updater remain held until approved.

## Closeout

Update relevant START_HERE, TASKS and CHANGELOG entries once per meaningful batch. Keep source-matched evidence and status clear (DONE, IN PROGRESS, MISSING, BROKEN, UNVERIFIED or DEFERRED). Separate automated, native, physical and owner-reported evidence. Report outcome, branch/SHA, checks, important limitations and next action briefly. Do not pause for routine sub-step approval or treat a skipped check as passed.
