# XL Billing Desktop engineering rules

Work in `nileshkchaubey-glitch/xl-billing-desktop`. Build an offline, keyboard-first Windows app using Tauri 2, Rust, SQLite and React/TypeScript. Use concise Hinglish with the owner and English in code, UI and technical docs.

## Before editing

1. Read [START_HERE](docs/START_HERE.md), [TASKS](docs/TASKS.md) and [RELEASE_PLAYBOOK](docs/RELEASE_PLAYBOOK.md). Read [architecture](docs/ARCHITECTURE.md) and other guides when relevant.
2. Resolve GitHub main to an exact SHA for published code and docs. Check live Issues, pull requests and Actions for their current state. For Dell work, verify the live remote, branch, HEAD, status, worktrees and ongoing Codex/build work in the canonical checkout. Preserve existing edits and locked archives.
3. Inspect source, tests and history. Classify the task as **DONE**, **IN PROGRESS**, **MISSING**, **BROKEN** or **UNVERIFIED** with evidence. Avoid duplicating completed or ongoing work. Treat Project uploads and old handoffs as historical snapshots. See [live project context](docs/PROJECT_CONTEXT_SYNC.md).
4. Make one bounded change. Reuse existing structure. Keep the existing stack and use verified current practices for version-sensitive work.

## Confirmation boundaries

Get explicit owner confirmation before implementing a new feature or changing architecture. Get scoped authorization for financial rules, customer devices/data, destructive cleanup, installers, push, merge, tags, releases, updater and cloud or paid service activation. Creating or closing issues or pull requests also requires task authorization. Current approval covers its agreed scope and routine steps. Surface conflicts and keep proposed ideas separate from approved work.

## Finance and data

- Rust owns integer-paise calculations, quantity precision, Packs × Qty/Open Box, invoice numbers, replay safety, allocations, outstanding and audit. Exact money crosses typed IPC as decimal-string paise. React owns the form, focus and preview.
- Use atomic SQLite transactions and additive migrations. Applied migrations, historical snapshots, issued/imported originals and receipt history are immutable. Never invent historical amounts or silently downgrade profiles.
- Preserve original databases, backups, installers, evidence and parallel worktrees. Restore only into a separate verified copy. Use synthetic fixtures. Keep customer data, credentials and private evidence out of Git and Project Knowledge.

## Verification and handoff

Run the existing checks appropriate to changed paths. Finance or schema changes need Rust/SQLite regressions. Keep automated, native Windows, physical device and owner-reported results distinct. Do not weaken assertions to pass. Report the task, exact branch/SHA, changes, evidence, material limits and next action. Update the relevant [status](docs/START_HERE.md), [tasks](docs/TASKS.md) and [changelog](CHANGELOG.md) in the task's own change. Add meaningful user-visible changes under Unreleased.
