# XL Billing engineering instructions

- Work only in this application checkout. `billing-2` and `Xl-billing` are strictly read-only references. Never modify, deploy, reset, or migrate them or their live data.
- Read `docs/PROJECT_CHARTER.md` before the retained blueprint. The owner's updated repository instructions override the blueprint's old target-repository direction.
- Current scope is Phase 0 and Phase 1A. No GST, inventory, general payments/ledger, data migration, deployment, or merging. Use synthetic test records exclusively.
- Use the existing isolated cloud checkout; do not create a worktree unless explicitly requested.
- Keep financial authority in Rust and all persistent business records in SQLite. IPC paise fields are integer decimal strings to preserve signed 64-bit accuracy. Never replace persistence with browser localStorage or a cloud API.
- Preserve exact Packs semantics and immutable historical snapshots. Invoice numbering, lines, initial receipt/allocation, audit and draft clearance must commit atomically. Failed saves retain the form and draft.
- Delegate bounded architecture, backend, UI, and QA tasks with non-overlapping file ownership when useful.
- Run root typecheck, lint, tests, E2E, build and `cargo test` for changes across this slice. Never claim Linux/Chromium tests verify Windows printing or installation.
- In this Debian cloud image source `scripts/native-env.sh` first. `scripts/setup-native.sh` installs verified, workspace-local tooling without changing system packages. Standard Windows development uses official Tauri prerequisites.
- Never store real business data, credentials, database files, or customer backups in Git. No runtime network dependency.
