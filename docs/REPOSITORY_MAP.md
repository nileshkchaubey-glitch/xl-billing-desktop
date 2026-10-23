# Repository map

**CURRENT ENGINEERING ENTRYPOINT (23 OCT 2026):** Read [START_HERE.md](START_HERE.md), [DOCUMENTATION_INDEX.md](DOCUMENTATION_INDEX.md), and [RELEASE_PLAYBOOK.md](RELEASE_PLAYBOOK.md), then verify the local integration branch/HEAD and code. Any older file-owner summaries below are reference maps, not evidence that planned features were released. Immutable version 0.1.9 Rust/React source is the definitive implementation baseline. See [AGENTS.md](../AGENTS.md) for boundaries and Codex ownership.

Start with [AGENTS.md](../AGENTS.md), then [architecture](ARCHITECTURE.md) and [the development guide](DEVELOPMENT_GUIDE.md). This map describes implemented files, not the retained blueprint's proposed future tree. All paths are relative to the repository root unless a section says otherwise.

## Root and shared contracts

| Path                                                    | Purpose                                                                            |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `package.json`, `package-lock.json`                     | Root npm commands and locked frontend/development dependencies                     |
| `rust-toolchain.toml`                                   | Rust toolchain/components used by development and CI                               |
| `tsconfig.json`, `eslint.config.js`, `.prettierrc.json` | Strict TypeScript, lint, and formatting conventions                                |
| `packages/contracts/index.ts`                           | Manually maintained TypeScript DTOs and `BillingApi`; paise/quantities use strings |
| `vite` / `vitest` / `playwright` configuration          | Frontend build, unit/interaction checks, and browser-to-Rust integration setup     |
| `.github/workflows/quality.yml`                         | Core/web checks and Windows executable build                                       |
| `.github/workflows/windows-acceptance.yml`              | Actual synthetic Windows Tauri/WebView2 acceptance and separate owner artifact     |

There is one root npm package, not a separate `apps/desktop/package.json`. The Cargo manifest is `apps/desktop/src-tauri/Cargo.toml`; there is no root Cargo workspace manifest.

## Desktop frontend

Paths in this section are relative to `apps/desktop/src/`.

| Path                                                      | Owner of behavior                                                                                 |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `main.tsx`                                                | Production React entry                                                                            |
| `app/App.tsx`                                             | Bootstrap, screen/search state, shared master updates, invoice transitions and dialog composition |
| `app/ErrorBoundary.tsx`                                   | Top-level render failure presentation                                                             |
| `app/hooks/useWindowCloseProtection.ts`                   | Native dirty/busy close guard, pending draft flush, safe close and listener cleanup               |
| `features/business/BusinessSetup.tsx`                     | First-run setup screen                                                                            |
| `features/business/BusinessForm.tsx`                      | Shared typed business-profile form, validation, and save state                                    |
| `features/masters/MasterDialogs.tsx`                      | Party/Item create dialogs                                                                         |
| `features/masters/PartyRegister.tsx`, `ItemRegister.tsx`  | Master filters/lists and add callbacks                                                            |
| `features/sales/SalesRegister.tsx`                        | Saved invoice filter/list and open/new callbacks                                                  |
| `features/settings/Settings.tsx`                          | Profile settings composition and local health request/result                                      |
| `features/invoices/InvoiceDetail.tsx`                     | Fixed A5 portrait preview, native window.print request                                              |
| `features/invoices/InvoiceDocument.tsx`                   | Printable document rendered only from persisted invoice snapshots                                 |
| `services/billing-api.ts`                                 | Production `BillingApi` → Tauri command adapter                                                   |
| `components/ui.tsx`, `Autocomplete.tsx`, `EmptyState.tsx` | Shared controlled UI, accessible search selection, empty content                                  |
| `design-system/styles.css`                                | Ordered imports for local screen/print styling                                                    |
| `lib/money.ts`                                            | Client parsing, display, date/error formatting and provisional exact helpers                      |

The `app` layer composes feature components. Features use typed props/callbacks and the `BillingApi` interface, not SQL, filesystem APIs, browser business storage, test adapters, or direct command dispatch. Invoice entry reuses the master-create dialogs; Settings reuses the business profile form. These are explicit cross-feature dependencies. UI files do not own persisted financial totals.

### Design system

Paths below are relative to `apps/desktop/src/design-system/`. Keep the import order in `styles.css`: Tailwind, foundation, screen rules, responsive overrides, then print. These files partition the existing cascade; a screen change should not require editing print rules accidentally.

| Path                  | Responsibility                                           |
| --------------------- | -------------------------------------------------------- |
| `foundation.css`      | Tokens, typography, shared controls and focus treatments |
| `shell.css`           | Desktop navigation and application shell                 |
| `invoice-entry.css`   | Invoice editor and entry table                           |
| `records.css`         | Registers, settings and first-run setup                  |
| `dialogs.css`         | Dialog layout and controls                               |
| `invoice-preview.css` | On-screen invoice preview and document layout            |
| `desktop-layout.css`  | Responsive desktop overrides                             |
| `print.css`           | Print-media visibility and pagination                    |

### Invoice entry

Paths below are relative to `apps/desktop/src/features/invoice-entry/`.

| Path                                                         | Responsibility                                                              |
| ------------------------------------------------------------ | --------------------------------------------------------------------------- |
| `InvoiceEditor.tsx`                                          | Editor state/composition and public `EditorHandle`                          |
| `InvoiceMetadata.tsx`                                        | Party and invoice/due-date fields                                           |
| `InvoiceLines.tsx`                                           | Row/table markup, row callbacks and focus references                        |
| `InvoiceSummary.tsx`                                         | Notes, provisional totals, discount and received/payment controls           |
| `InvoiceEditorChrome.tsx`                                    | Heading, save actions and keyboard help                                     |
| `invoiceSnapshot.ts`                                         | Strict issued payload versus raw draft recovery representation              |
| `useInvoicePersistence.ts`                                   | Serialized background draft/flush/discard/issue queue and dirty/busy/errors |
| `useLastRate.ts`                                             | Monotonic selection tokens, manual override and Party/row invalidation      |
| `useInvoiceShortcuts.ts`                                     | Dialog-aware F2/F8/F9/help subscriptions                                    |
| `InvoiceEditor.test.tsx`, `InvoiceEditor.lifecycle.test.tsx` | Interaction, race, lifecycle, draft/save behavior                           |
| `InvoiceEditor.fixtures.tsx`                                 | Synthetic editor-test records and helpers                                   |

## Rust and SQLite

Paths below are relative to `apps/desktop/src-tauri/`.

| Path                                           | Responsibility                                                                 |
| ---------------------------------------------- | ------------------------------------------------------------------------------ |
| `Cargo.toml`, `Cargo.lock`                     | Native/core crate, `desktop` / `test-support` features and locked dependencies |
| `src/main.rs`, `src/lib.rs`                    | Native entry and preserved public crate API                                    |
| `src/commands.rs`                              | Explicit Tauri commands, app-data profile and application state                |
| `src/contracts.rs`                             | Neutral serialized Rust DTOs                                                   |
| `src/application/dto.rs`                       | Compatibility re-export of neutral DTOs                                        |
| `src/application/mod.rs`                       | `Backend` construction and module organization                                 |
| `src/application/masters.rs`                   | Business/Party/Item use cases                                                  |
| `src/application/invoices.rs`                  | Preview, canonical/idempotent issue, transaction, numbering and snapshots      |
| `src/application/drafts.rs`                    | Draft save/load lifecycle and issued-request protection                        |
| `src/application/queries.rs`                   | Bootstrap/read/last-rate/health use cases and stored invariant checks          |
| `src/application/support.rs`                   | Shared application validation, serialization and audit support                 |
| `src/domain/money.rs`                          | Checked paise/quantity parsing, scaling and rounding                           |
| `src/domain/billing.rs`                        | Canonical input, billing validation, line and invoice totals                   |
| `src/domain/numbering.rs`                      | Calendar dates, financial-year boundaries and numbering rules                  |
| `src/infrastructure/sqlite.rs`                 | Connection settings, schema application and SQLite primitives                  |
| `src/infrastructure/queries.rs`, `writes.rs`   | Concrete parameterized storage helpers over stored-row/neutral DTO shapes      |
| `migrations/0001_core.sql`                     | Versioned normalized core schema; do not rewrite an applied migration          |
| `src/bin/billing_bridge.rs`                    | `test-support` JSON-line bridge, not a production server                       |
| `src/printing_acceptance.rs`                   | Windows + desktop + test-support-only restricted PDF helper                    |
| `tauri.conf.json`, `capabilities/default.json` | Normal native configuration, CSP and narrow permissions                        |
| `tauri.acceptance.conf.json`                   | Separate loopback-debug acceptance config, excluded from owner build           |
| `tests/core.rs`, `tests/qa_invariants.rs`      | Financial, transaction, persistence, replay, snapshot and restart regressions  |
| `tests/architecture_services.rs`               | Late transaction rollback and saved-snapshot corruption regressions            |
| `tests/compatibility.rs`                       | Isolated Unicode round trips and UTF-8 byte-limit compatibility                |

Application services own business decisions and transaction boundaries. SQLite helpers execute concrete statements; they do not independently commit invoice fragments. Domain code imports neutral contracts and has no dependency on Tauri or application orchestration.

## Development and verification infrastructure

| Path                                                    | Purpose and limit                                                                      |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `scripts/native-env.sh`                                 | Source workspace-local cloud toolchains/native sysroot in each shell                   |
| `scripts/setup-native.sh`, `setup-cloud.sh`             | Verified non-root Debian 13 setup and reproducible dependency/build sequence           |
| `scripts/run-native-cloud.sh`                           | Embedded Linux app in a read-only WebKit namespace with a synthetic profile            |
| `scripts/test-setup.ts`                                 | Frontend test environment                                                              |
| `scripts/dev-test.mjs`                                  | Portable Node launcher for the synthetic Vite test entry                               |
| `scripts/test-bridge.ts`, `tests/e2e/harness.tsx`       | Explicit test-only frontend transport and Rust process lifecycle                       |
| `scripts/check-architecture.mjs`, `tests/architecture/` | Executable source-boundary guard and its regression tests; `npm run test:architecture` |
| `tests/fixtures/synthetic.ts`                           | Synthetic shared records; never source fixtures from a business database               |
| `tests/e2e/`                                            | Browser keyboard, invoice, draft, save and print-layout scenarios using Rust/SQLite    |
| `tests/e2e/compatibility/`                              | Isolated Unicode customer-data scenarios; application controls remain English          |
| `tests/native/`                                         | Actual Linux Tauri business-save smoke, SQLite integrity/audit inspection              |
| `tests/windows/`                                        | Actual Windows GUI/IPC, EdgeDriver setup, restart and native PDF evidence verification |

Generated `node_modules`, frontend `dist`, Cargo `target`, Tauri `gen`, Playwright output and `artifacts` are not source edit points. Databases/backups and local secrets must stay out of Git. `docs/evidence/` is retained historical evidence, not a folder to overwrite with new test runs.

## Documentation navigation

| Need                                               | Read                                                                                                       |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Current engineering rules and scope                | [AGENTS.md](../AGENTS.md), [charter](PROJECT_CHARTER.md)                                                   |
| Setup, checks, bug/feature/review workflow         | [Development guide](DEVELOPMENT_GUIDE.md)                                                                  |
| Dependency direction, save path, data authority    | [Architecture](ARCHITECTURE.md)                                                                            |
| Prioritized maintenance findings and disposition   | [Repository audit](REPOSITORY_AUDIT.md)                                                                    |
| Architecture branch verification                   | [Architecture verification](ARCHITECTURE_VERIFICATION.md); final remote results are linked in the Draft PR |
| Phase 1A Windows results and remaining owner gates | [Acceptance review](PHASE1A_ACCEPTANCE.md)                                                                 |
| Original implementation evidence                   | [Verification](VERIFICATION.md); preserves its original tested commit                                      |
| UI/keyboard/data expectations                      | [UX specification](UX_SPEC.md), [shortcuts](SHORTCUTS.md), [data model](DATA_MODEL.md)                     |
| Current product limits and owner instructions      | [Known limitations](KNOWN_LIMITATIONS.md), [owner guide](OWNER_GUIDE.md)                                   |
| Decisions, roadmap and deferred safety work        | [Decisions](DECISIONS.md), [roadmap](PHASE_ROADMAP.md), [backup/restore](BACKUP_AND_RESTORE.md)            |
| Optional future AI boundary, no implementation     | [AI integration contract](AI_INTEGRATION.md)                                                               |
| Original supplied material                         | `docs/reference/`; read through the charter's scope/precedence                                             |

## Common change paths

Unified legacy history: `domain/legacy_unified.rs` separates embedded cash from non-cash adjustments and retains saved final quantities. `infrastructure/unified_legacy.rs` posts regular invoice headers, allocations and immutable source snapshots under migration `0005_unified_legacy.sql`. Existing receipt/report services remain authoritative. `profile.rs` persists a GUI-confirmed workspace selection without replacing other profiles. Focused regression: `tests/unified_legacy.rs`.

Local migration/openings: `src-tauri/src/domain/legacy_import.rs`, application and infrastructure `legacy.rs` / `openings.rs`, and migration `0004_legacy_openings.sql`. Frontend `features/migration/` owns preview/import, archive and opening corrections; existing Payments handles both allocation types. Focused checks are Rust `tests/legacy_import.rs`, `tests/opening_receivables_qa.rs`, parser/persistence unit tests, and browser `tests/e2e/legacy-import.spec.ts`. `scripts/local-native-env.ps1` selects the pinned local Windows tools; `scripts/run-local-windows-acceptance.ps1` requires an isolated new synthetic profile and cleans only owned processes.

Phase 1B + 1C additions: `application/payments.rs`, `revisions.rs`, `reports.rs`, and `backups.rs` own the new native use cases; `migrations/0002_finance.sql` is the schema extension; `src/profile.rs` handles explicit restored-profile selection. Frontend features are `features/payments/`, `features/reports/`, `features/invoices/InvoiceAmendment.tsx`, and `features/settings/LocalBackup.tsx`. Independent regression suites are `tests/rapid_mvp_qa.rs`, `tests/backups.rs`, `tests/profile.rs`, `tests/performance.rs`, and `tests/e2e/rapid-mvp.spec.ts`. The Windows beta installer config and lifecycle drill are `tauri.windows-beta.conf.json` and `tests/windows/installer-acceptance.ps1`. Current evidence belongs to ignored `artifacts/rapid-mvp/`, Playwright output, or the source-identified Windows artifacts; never overwrite historical `docs/evidence/`.

- **Keyboard or row-selection defect:** editor view/shortcut/rate hook → focused interaction regression → browser keyboard scenario → actual Windows check when making a native claim.
- **Incomplete draft or close failure:** snapshot/persistence hook and app close hook → controlled async regression → Rust draft/restart checks if payload/persistence changes → native close/restart scenario.
- **Money/Packs/rounding defect:** neutral contract if needed → Rust domain → invoice application service → transaction/edge-case tests → client preview formatting and E2E. Rust remains authoritative.
- **New approved persisted field:** TypeScript and Rust contracts → domain/application validation → parameterized storage/migration → saved snapshots/read validation → UI → rollback/restart tests. Do not amend the old migration.
- **Print/layout defect:** `InvoiceDocument` and the preview/print CSS modules → full printable-width/pagination regression → native Windows evidence. A browser PDF does not certify a physical printer or system dialog.
- **New feature:** check approved scope first, then choose concrete feature/use-case modules and acceptance tests. Do not add empty roadmap folders or runtime AI/provider scaffolding.
