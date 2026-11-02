# XL Billing Desktop

**Current release branch: 0.1.10 (30 October 2026).** A Windows offline-first billing app for small businesses, built with Tauri 2, React, TypeScript, Rust and SQLite. An owner-authorized **unsigned** 0.1.10 distribution candidate has been built and independently hash-verified. The owner reports the installed Dashboard/Settings accepted and Dell data preserved; these reports are not clean-customer-device certification.

**Read first:** [Current status](docs/START_HERE.md) · [Engineering rules](AGENTS.md) · [Current tasks](docs/TASKS.md) · [Release playbook](docs/RELEASE_PLAYBOOK.md) · [Documentation index](docs/DOCUMENTATION_INDEX.md).

## Active source and release boundaries

- **Authoritative repository:** `nileshkchaubey-glitch/xl-billing-desktop`. GitHub `main` and older worktrees may lag the release.
- **Release branch:** `release/0.1.10-customer-20261029`. Last verified Dell checkout: `C:\dev\xl-billing-manual-drive-20261028`. Verify live Git status/HEAD and concurrent Codex work.
- **Frozen application source:** `dbdbc708ce28e7f83dead8c70f5dbe812cde1cd4`. Documentation/cleanup commits do not update the installed binary.
- **Application identity:** `XL Billing / in.xlbilling.desktop.preview / 0.1.10`. Preserve identifier for upgrade continuity.
- **Rollout:** owner-approved unsigned installer and offline-first/manual Google Drive setup; no embedded public OAuth client ID or automatic sync. The owner explicitly deferred the **0.1.9 → 0.1.10 upgrade test** to an isolated personal test; deferred is **not PASS**.
- Exact final installer path, size, SHA-256 and runtime constraints are in [START_HERE](docs/START_HERE.md). A repository cleanup does not authorize installation or customer deployment.

## Existing features

Keyboard-first New Sale; Party/Item masters and recent rates; Packs × Qty/Open Box; authoritative Rust integer-paise arithmetic; immutable issued/imported snapshots; atomic save/numbering and draft recovery; Sales, Payments, outstanding and Reports; modern invoice amendment/audit; preserved read-only imported invoices and receipts; local and manual encrypted Drive backups with isolated restore; owner-approved A5 invoice/receipt/statement printing and optional Packing Summary; CSV master exchange; compact offline Dashboard insights with interactive sales chart.

**Keep intact:** SQLite migrations, imported evidence, financial compatibility APIs, payment allocations, backup/restore and printing. Historical imported date correction, automated Cloudflare integration and automatic cloud sync are not production 0.1.10 features. The Linux `scripts/*cloud*.sh` files support native **synthetic test environments**, not Cloudflare deployment; deleting them would break their documented QA pathway.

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

A commit/push of the release feature branch does **not** merge into GitHub `main`, certify another installer or authorize customer deployment, updater activation, paid cloud services, production signing or data changes.
