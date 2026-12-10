# XL Billing Desktop engineering rules

Work only in `nileshkchaubey-glitch/xl-billing-desktop`. This is owner-operated business software with controlled manual handoffs to known customers. Public or mass distribution is outside the standing handoff scope. Keep the offline, keyboard-first Windows app and Tauri 2, Rust, SQLite and React/TypeScript stack. Communicate concisely in Hinglish with the owner; code, UI and technical docs in English.

## Autonomous delivery

- Treat an approved objective as authority to plan, implement, fix related defects, run appropriate tests, document and commit a coherent batch. Continue independently through the approved scope; do not stop for routine decisions or ask for repeated "continue" messages.
- Group related fixes by risk and dependency. Use small reviewable commits, but consolidate shared checks, builds and acceptance at batch boundaries. Stop a batch for a material safety failure, conflicting work or an approval boundary; proceed with independent safe work where possible.
- Ask only for material decisions: financial/business rules, database schema, major features or architecture, irreversible actions, live billing/device operations, paid services, new external data access, commercial release or updater activation. Report assumptions and unresolved risks. Do not interpret routine autonomy as permission for unrelated work.
- Within approved publishing scope, handle branch commits, pushes, PR maintenance and integration without repeated confirmation; verify expected refs, preserve other work, respect existing gates and never force-push, close unrelated issues or spend CI quota unnecessarily. Use draft PRs while batching. Do not change live billing, interrupt active sessions or take over another agent's work. No background bot or scheduled work unless separately authorized.

## Source of truth

Resolve GitHub main to its exact SHA before reporting current published status or changing the repo. Read [START_HERE](docs/START_HERE.md), [TASKS](docs/TASKS.md) and [RELEASE_PLAYBOOK](docs/RELEASE_PLAYBOOK.md) at the relevant revision; use [QA_PLAN](docs/QA_PLAN.md) for test selection and other docs as needed. Reuse verified reads within a batch while refs and scope are unchanged. Check live Issues/PRs/Actions when relevant. Verify remote, HEAD, status, worktrees and active work before touching Dell (`C:\dev\xl-billing-desktop`). Preserve existing edits and locked worktrees. If a source is unavailable, mark it UNVERIFIED; continue independent work without guessing. Historical uploads are not current truth.

## Non-negotiable data safety

- Rust owns checked integer-paise arithmetic, precision, Packs × Qty/Open Box, numbering, allocations, outstanding and audit. Exact money crosses typed IPC as decimal-string paise. React owns form, focus and preview.
- Preserve atomic SQLite transactions, applied migrations, historical snapshots and receipt/import history. No invented amounts, unapproved schema changes or silent downgrades.
- Use synthetic data for development. Preserve original databases, backups, installers and evidence. Restore into a separate verified copy. Never expose business data, credentials or private evidence in Git or Project Knowledge.
- Live installation requires exact-device approval, verified backup and separate recovery copy, financial reconciliation and a maintenance window. Stop writes on discrepancies; preserve both copies. Never bypass Windows security or app isolation guards.

## Testing and releases

Follow [risk-based batch QA](docs/QA_PLAN.md). Run focused checks when they provide necessary feedback, then one deduplicated affected-scope suite at the batch checkpoint. Reuse source-matched evidence where relevant paths and validation scope are unchanged. Never weaken assertions, skip a required safety regression or claim a deferred check passed. Keep native, automated and owner evidence separate.

Internal use and controlled manual customer handoff follow the [release gates](docs/RELEASE_PLAYBOOK.md) and the [10 December standing policy](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/26#issuecomment-7579876440). Authenticode is optional for verified manual installers. Record signature state and exact provenance; send the owner install and recovery instructions. Only the owner or customer installs on a customer PC; never remotely operate that machine. Apply the documented device/account and recovery checks before an actual upgrade, not as a prerequisite to delivering the handoff. Public or mass distribution requires a separate approval. The automatic updater retains package authentication, trusted publisher, independent recovery and reconciliation requirements and stays off until separately authorized. Physical checks that were deferred remain unverified. Do not activate paid CI.

## Closeout

Update relevant status/tasks and meaningful changelog entries once per coherent batch. Record tested SHA, evidence, risks, deferred checks and the next action. Use DONE, IN PROGRESS, MISSING, BROKEN or UNVERIFIED, with explicit HOLD where applicable. Keep updates brief and actionable. Do not rebuild or retest merely to update documentation.
