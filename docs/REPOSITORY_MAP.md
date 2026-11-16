# XL Billing Desktop — Repository Map (verified for 0.1.12 / schema 11)

**Use this existing map; do not create a duplicate `REPO_MAP.md`.** The old 0.1.10-era map is preserved at `git show f97a154:docs/REPOSITORY_MAP.md` and in the [verified archive](archive/README.md). Verify all paths against the actual checkout and branch before changing code.

Start with [AGENTS](../AGENTS.md) → [START_HERE](START_HERE.md) → [TASKS](TASKS.md) → [RELEASE_PLAYBOOK](RELEASE_PLAYBOOK.md) → [AI_WORKFLOW](AI_WORKFLOW.md). Paths below are repository-relative. Code and tests, not Markdown, prove implementation.

## Root / tooling

| Path                                                                     | Owns / why needed                                        |
| ------------------------------------------------------------------------ | -------------------------------------------------------- |
| `package.json`, `package-lock.json`                                      | Single npm package, scripts and locked JS tools          |
| `rust-toolchain.toml`, `apps/desktop/src-tauri/Cargo.toml`, `Cargo.lock` | Native Rust version/features and locked dependencies     |
| `tsconfig.json`, `eslint.config.js`, `.prettierrc.json`                  | Strict TS, lint and formatting                           |
| `vite`, `vitest`, `playwright` configs                                   | Frontend build, isolated interaction/browser tests       |
| `packages/contracts/index.ts`                                            | Shared `BillingApi` contracts and decimal-string amounts |
| `.github/workflows/quality.yml`, `windows-acceptance.yml`                | CI; **do not infer a fresh PASS without a run**          |
| `.agents/skills/xl-billing-ux/SKILL.md`                                  | UX guidance, not a release requirement or code authority |

## React / TypeScript desktop UI

| Path (below `apps/desktop/src/`)                                                            | Responsibility                                                                       |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `main.tsx`, `app/App.tsx`, `app/hooks/`                                                     | React bootstrap, screen navigation, global composition, safe close                   |
| `features/business/`                                                                        | First-run business setup                                                             |
| `features/invoice-entry/`                                                                   | Keyboard-first New Sale, draft, row focus, last-rate, issue                          |
| `features/invoices/InvoiceDetail.tsx`, `InvoiceDocument.tsx`                                | Saved invoice display and immutable-snapshot print; A5 output                        |
| `features/invoice-entry/InvoiceEditor.tsx`, `features/invoice-entry/useInvoiceAmendment.ts` | **Active** full-page audited Sales Edit                                              |
| `features/sales/SalesRegister.tsx`                                                          | Sales list, filters, adjustable table widths, actions                                |
| `features/payments/Payments.tsx`                                                            | Payment-In, receipt history and eligible Delete; **receipt edit is NOT implemented** |
| `features/recycle-bin/RecycleBin.tsx`                                                       | Audited deleted Sales/Payment records; **Restore/Hard Delete on HOLD**               |
| `features/masters/`                                                                         | Party/Item registers, master dialogs and `ItemSalesTrace.tsx`                        |
| `features/migration/`                                                                       | Legacy preview/import workflows and historical source display                        |
| `features/reports/`, `features/dashboard/`                                                  | Reports, daily collections and dashboard                                             |
| `features/settings/`                                                                        | Business, A5 default template and local backup/settings                              |
| `services/billing-api.ts`                                                                   | **Only production frontend → native command adapter**                                |
| `components/`, `lib/money.ts`                                                               | Shared accessible controls and **display/parse helpers only**                        |

**Approved Sales Edit dead-code cleanup (local `e68bc78421f297339e6fab897b005b6c5c083f62`):** Removed the unused `features/invoices/InvoiceAmendment.tsx`, its sole-use `AmendmentRate.tsx` and `design-system/invoice-amendment.css`, plus their CSS import and obsolete architecture allowlist/assertions. **Live Sales Edit remains** `features/invoice-entry/InvoiceEditor.tsx` + `useInvoiceAmendment.ts`; the retained applicable architecture checks, 45 focused React tests, TypeScript/Vite build and lint passed. The prior Phase 2 `SortHeader.tsx` removal also remains complete. Do not delete other components or tests without separate proof and approval.

### CSS and print cascade

`apps/desktop/src/design-system/styles.css` is the **authoritative ordered import list**. Active files include `foundation.css`, `shell.css`, `invoice-entry.css`, `records.css`, `dialogs.css`, `invoice-preview.css`, `desktop-layout.css`, `workspace.css`, `entry-premium.css`, `remaining-premium.css`, `recycle-bin.css`, `invoice-print-settings.css`, `print.css`, `statement-print.css`, and `compact-wholesale-print.css`. Check the actual cascade: not every print stylesheet is last. `workspace.css` is still large (~3,388 lines). **No CSS refactor approved in docs-first cleanup.**

## Rust/SQLite authority: `apps/desktop/src-tauri/`

| Path                                                                      | Responsibility / safety                                                                  |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `src/main.rs`, `lib.rs`, `commands.rs`                                    | Native process, IPC registration and Tauri state                                         |
| `src/contracts.rs`                                                        | Typed Rust DTOs; align with TS shared contracts                                          |
| `src/domain/money.rs`, `billing.rs`, `numbering.rs`                       | Pure checked paise, quantity/rounding, billing and FY numbering                          |
| `src/application/invoices.rs`, `drafts.rs`, `numbering.rs`                | Atomic invoice issuance, stable request keys, drafts, number reservation                 |
| `src/application/revisions.rs`, `payments.rs`, `recycle_bin.rs`           | Audited Sales Edit, allocation/reversal, eligible guarded Delete                         |
| `src/application/item_sales.rs`, `masters.rs`, `reports.rs`, `backups.rs` | Read-only Item Trace, masters, reports, local verified backups                           |
| `src/application/legacy.rs`, `src/domain/legacy_import.rs`                | Historical imported-data mapping; **actively referenced by bridge/tests, do not delete** |
| `src/infrastructure/sqlite.rs`                                            | DB connection, schema version and migration runner (**SCHEMA_VERSION = 11**)             |
| `src/infrastructure/finance.rs`, `writes.rs`, `queries.rs`                | Parameterized storage, allocation reads/writes and invariant checks                      |
| `src/infrastructure/recycle_bin.rs`, `legacy.rs`, `unified_legacy.rs`     | Audited bin + preserved imported-source mapping                                          |
| `src/profile.rs`, `src/workspace.rs`                                      | Selected local profile; never reset the only original                                    |
| `src/bin/billing_bridge.rs`                                               | `test-support` JSON-line harness, **not a production server**                            |
| `migrations/0001_core.sql` through `0011_invoice_recycle_bin.sql`         | Immutable applied migrations; next approved additive version is **12**                   |
| `tauri.windows-beta.conf.json` / `tauri.acceptance.conf.json`             | Separate current-user installer / **synthetic** acceptance settings                      |

**Finance invariant:** Rust owns exact integer paise, Packs × Qty/Open Box, idempotency, numbering, immutable issue/import snapshots, receipt allocation/outstanding and atomic audit. React previews are not the saved authority. Use source-specific Rust tests for any money change.

## Test and support layers

| Path                                                                                | What it proves                                                                                                           |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `*.test.tsx`, `vitest.config.ts`                                                    | React components, keyboard/focus, lifecycle, data display                                                                |
| `apps/desktop/src-tauri/tests/`                                                     | Rust finance, rollback, issue, reuse, import, backup, recycle bin                                                        |
| `tests/architecture/`, `scripts/check-architecture.mjs`                             | UI/IPC/Rust import and domain boundaries                                                                                 |
| `tests/e2e/`, `scripts/test-bridge.ts`                                              | Explicit **synthetic** browser + Rust/temporary SQLite                                                                   |
| `tests/windows/`, `scripts/run-local-windows-acceptance.ps1`                        | Native Tauri/WebView2, PDF/print, restart, driver, installer                                                             |
| `scripts/setup-native.sh`, `setup-cloud.sh`, `native-env.sh`, `run-native-cloud.sh` | **Still referenced** Linux/non-root development; keep per owner approval                                                 |
| `scripts/local-native-env.ps1`, `verify-local-owner-launch.ps1`                     | Pinned Windows tools and local owner launch acceptance                                                                   |
| `docs/archive/EVIDENCE_INDEX.md`                                                    | 149 historical evidence files archived off-repo in verified ZIP and recoverable from Git f97a154; 84 inbound links moved |
| Ignored `artifacts/`, `.cache/`, `target/`, `dist/`, `node_modules/`                | Local build/QA/install/backup artifacts; **not source edits**; protected release evidence remains                        |

## How to extend safely

**Add a screen:** verify no existing screen; add small React feature component + typed props, wire `App.tsx` navigation, add local CSS in actual `styles.css` cascade, cover keyboard/Unicode and focused React tests; if IPC needed, update both typed contracts and Rust command/service with isolated tests.

**Add a financial field or mutation:** obtain exact owner rule. Write a **new additive migration** (never touch 0001–0011), extend contracts and Rust domain/application/infrastructure under atomic transaction, add rollback/replay/overflow/imported-snapshot tests, update React only after backend evidence. Test isolated upgraded copies; no user/customer data.

**Update print:** inspect `InvoiceDocument.tsx`, saved invoice snapshot, `print.css` and template-specific CSS; prove A5 pagination/black-white on synthetic PDF, then owner physical printer separately.

**Change installer:** owner permission first; verify current source & source-matched test identity, existing SHA-verified customer candidate/backup, current-user data path and upgrade safety, then follow [RELEASE_PLAYBOOK](RELEASE_PLAYBOOK.md). **Do not rebuild already verified installer just to rename it.**
