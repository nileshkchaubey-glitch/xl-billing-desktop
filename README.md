# XL Billing Desktop

**Version 0.1.9 — Owner-approved controlled customer live pilot (23 October 2026).** This Windows offline-first billing application uses Tauri 2, React, TypeScript, Rust and SQLite. The owner has reported successful installed invoice entry, legacy import, A5 printing, balance reconciliation and verified backup/restore; full production and independent in-place-upgrade certification **remain outstanding**.

**Start here:** [Current state and agent instructions](docs/START_HERE.md) · [AGENTS.md](AGENTS.md) · [Documentation index](docs/DOCUMENTATION_INDEX.md) · [Release playbook](docs/RELEASE_PLAYBOOK.md).

## Current code versus installed application

- Private repository: `nileshkchaubey-glitch/xl-billing-desktop`.
- Live local integration worktree: `C:\dev\xl-billing-integration`, branch `feature/f02-f04-integration`. **Always inspect Git status/HEAD before starting.** GitHub `main` may differ from the latest approved branch; do not merge without owner approval.
- Frozen 0.1.9 packaged application source: `3bbbb5db37965c4ce56250065aff2b2fe26fe667`. SQLite schema version **9**. A later docs-only commit/push **does not update an installed 0.1.9 app**.
- Original UI and isolated feature worktrees are separate; preserve active agent work. `Xl-billing` and `billing-2` are read-only legacy references, **not this repository**.
- Customer pilot consent does not imply wider customer rollout, automatic updates, production signing, cloud sync or merger to `main`.

## What 0.1.9 does

Keyboard-first New Sale; editable Party and Item masters; recent invoices and Party-specific rates; blank Packs as Open Box and `Packs x Qty`; authoritative Rust exact-integer-paise totals; atomic unique invoice save and draft recovery; Sales/Payments/outstanding/Reports; eligible modern invoice amendment and audit; imported legacy invoice and receipt history; read-only reconciled imported snapshots; local verified backup and **isolated** restore; A5 invoice/receipt/statement PDF and configurable print fields/Packing Summary; Excel/CSV master workflows.

**Release scope:** 0.1.9 Classic A5 is owner-approved; selectable Premium Compact A5 is included in the built 0.1.10 owner-test candidate (not customer installed/approved). Additional proposed A5 Standard/Packing Focus templates, Settings defaults and imported historical invoice/date corrections were **cancelled by the owner on 24 October 2026**. They are not active work. Google Drive features were disabled in the normal offline production build; no AI/cloud backend, GST, inventory or full accounting has been activated.

## Developer setup

Install Node (see [development guide](docs/DEVELOPMENT_GUIDE.md)), npm, the Rust toolchain pinned in `rust-toolchain.toml`, Microsoft C++ build prerequisites and WebView2. Normal application runtime is offline. From the repository root:

```powershell
npm ci
npm run desktop:dev
```

Frontend-only `npm run dev` has **no real production backend**. Development and automation use disposable synthetic profiles. Never run migration, test or cleanup commands against customer files without separate specific owner consent.

## Verification and release

Use focused checks appropriate to the code changed; see [AGENTS.md](AGENTS.md) and [development guide](docs/DEVELOPMENT_GUIDE.md). Prior 0.1.9 offline gate evidence includes **50 React / 22 Rust / 11 architecture PASS** plus recorded typecheck/lint/build/native checks; the owner-approved Dell dataset audit found **0 SQLite integrity/FK failures** and **16/16 targeted financial consistency checks PASS**. These are source/dataset-specific results, not a general Windows certification. [Full current evidence and blockers](docs/START_HERE.md).

The current NSIS overlay is `apps/desktop/src-tauri/tauri.windows-beta.conf.json`, normal `desktop` feature only. Building an installer, updating version, distributing it, merging or publishing GitHub releases requires specific authorization; do not reuse build commands as blanket permission. Unsigned packages and preinstalled WebView2/VC++ requirements are documented in [release playbook](docs/RELEASE_PLAYBOOK.md). The previously built 0.1.9 installer is an **owner-test artifact**, not a fresh build implied by this README update.

## Financial and data safety

Rust/SQLite remain authoritative: integer paise, immutable issued/imported evidence, atomic transactions, no duplicate invoice numbering, audited payments and allocations, and protected versioned migrations. A verified **off-device** daily backup and day-end sales/payment/outstanding reconciliation are essential during the pilot. An in-place **0.1.8 -> 0.1.9 upgrade** is **not independently certified**; separate uninstall/reinstall/restore checks do not prove it. Consult [Backup and Restore](docs/BACKUP_AND_RESTORE.md), [legacy migration](docs/LEGACY_MIGRATION.md), and [owner guide](docs/OWNER_GUIDE.md).
