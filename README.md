# XL Billing Desktop

**Current verified source (16 November 2026): XL Billing 0.1.12 / SQLite schema 11.** This offline-first Windows billing app uses Tauri 2, React, TypeScript, Rust and SQLite. One **unsigned controlled 0.1.12 customer pilot** has owner-reported functional, existing-data and physical-print success; it is **not** general signed or independently certified production release.

**Read first:** [Current status](docs/START_HERE.md) · [Engineering rules](AGENTS.md) · [Current tasks](docs/TASKS.md) · [Release playbook](docs/RELEASE_PLAYBOOK.md) · [Documentation index](docs/DOCUMENTATION_INDEX.md).

## Active source and release boundaries

- **Authoritative repository:** `nileshkchaubey-glitch/xl-billing-desktop`. GitHub `main` and older worktrees may lag the release.
- **Verified Dell checkout (not a standing assumption):** `C:\dev\xl-billing-0112-20261104`; branch `chore/repo-cleanup-20261116`, local CI-fix starting HEAD `22ed14c617609e490d76236f1597c01b684b51bb`. Recheck live Git, other worktrees and active Codex before work.
- **Protected implementation baseline:** `c15c8457e4fe6264342c3e82404d47d53f439b44` (0.1.12). Later cleanup removed an unused TypeScript component; `22ed14c` only relocated a Rust test module and formatted docs, without financial runtime behavior changes.
- **Application identity:** `XL Billing / in.xlbilling.desktop.preview / 0.1.12`; preserve continuity, never downgrade schema-11 profiles.
- **Customer pilot:** the exact protected unsigned installer and SHA-256 are in [START_HERE](docs/START_HERE.md). Customer installed-binary identity, independent financial reconciliation and restore remain unverified. No other customer installation is authorized.
- **Rollback:** the old 0.1.10 `release/0.1.10-customer-20261029` branch/worktree remains protected; it is not the current source.
- **Cloud boundary:** Google Drive source/UI modules exist, but no live account transfer, automatic sync, cloud/paid service or customer data upload is authorized by that fact.

## Existing features

Keyboard-first New Sale; Party/Item masters and recent rates; Packs × Qty/Open Box; authoritative Rust integer-paise arithmetic; immutable issued/imported snapshots; atomic save/numbering and draft recovery; Sales, Payments, outstanding and Reports; modern invoice amendment/audit; preserved read-only imported invoices and receipts; verified local backup and isolated restore; saved A5 Classic/Compact default and invoice/receipt/statement printing and optional Packing Summary; CSV master exchange; compact offline Dashboard insights with interactive sales chart.

**Keep intact:** SQLite migrations, imported evidence, financial compatibility APIs, payment allocations, backup/restore and printing. Imported-original correction and additional A5 templates were cancelled; automatic cloud sync and live customer cloud transfer are not authorized for the 0.1.12 pilot. The Linux `scripts/*cloud*.sh` files support native **synthetic test environments**, not Cloudflare deployment; deleting them would break their documented QA pathway.

## Local development

Install Node 24, the pinned Rust toolchain (see `rust-toolchain.toml`), Windows C++ build tools and WebView2 Runtime. Follow [DEVELOPMENT_GUIDE](docs/DEVELOPMENT_GUIDE.md).

```powershell
npm ci
npm run typecheck
npm run build
```

`npm run dev` is frontend-only, **not a production Rust billing backend**. Native testing uses synthetic/disposable profiles. Never test migrations, restore, rollback or cleanup against customer data.

## Safety, QA and deployment

Read the [release playbook](docs/RELEASE_PLAYBOOK.md) for accepted source/package checks versus owner-deferred native Windows and upgrade acceptance. Do not rerun previously passed large financial/A5/Drive suites unless code paths change or a defect arises. Preserve Unicode customer data and verified backups.

Draft PR #13 exists for the cleanup branch, but its remote head was `9cc03fa` when local CI-format commit `22ed14c` was explicitly held back. A local documentation commit never authorizes push, merge, installer, customer rollout, updater, cloud activation, production signing or data changes.
