# Repository engineering guide

**CURRENT ENTRYPOINT / OWNER DECISIONS (23 OCTOBER 2026):** Read [docs/START_HERE.md](docs/START_HERE.md) FIRST, followed by [docs/DOCUMENTATION_INDEX.md](docs/DOCUMENTATION_INDEX.md) and [docs/RELEASE_PLAYBOOK.md](docs/RELEASE_PLAYBOOK.md). XL Billing **0.1.9 is an owner-approved CONTROLLED CUSTOMER LIVE PILOT**, not unrestricted production-certified. The local active development checkout is now `C:\dev\xl-billing-integration` on `feature/f02-f04-integration` (verify live branch/HEAD/status); the original `C:\dev\xl-billing-desktop` is a different UI worktree. The owner specifically authorized scoped Dell non-critical dataset tests and a reviewed GitHub **feature-branch push** in the current conversation; this does NOT authorize GitHub main merge, installer builds, customer-PC data access, deployment, automatic updates or paid services. If current owner instructions conflict with older passages in this guide or dated docs, apply the later explicit decision and ask the owner before deciding a new financial/release/data-rule conflict. Never treat historical 'no push/pilot/data test' as permanently overriding newer owner authorizations.

This is the primary, tool-neutral entry point for people and coding assistants working in XL Billing. Read it before making changes. It does not require a particular editor, assistant, model, or plugin.

## Scope and authority

- Work only in `xl-billing-desktop`. `billing-2` and `Xl-billing` are strictly read-only references: never modify, reset, deploy, migrate, or write to their data.
- Read [the project charter](docs/PROJECT_CHARTER.md) before [the retained blueprint](docs/reference/XL_BILLING_CODEX_MASTER_BLUEPRINT.md). The owner's updated instructions override the blueprint's old target-repository direction. Historical branch names and test results describe their recorded milestone; they are not instructions to switch branches.
- **Current owner priority (19 October 2026): deliver a visually polished, keyboard-first, Ready-to-Use Windows billing application promptly.** Consult [the rolling project control](docs/CHATGPT_READY_TO_USE_CONTROL.md) and [current handoff](docs/CURRENT_HANDOFF.md) for the latest verified local milestone and **one next task**. The 18 October unified-history migration, receipts and independent openings are implemented; preserve them and their reconciliation, rather than reopening the milestone. The owner has now supplied Claude's eight-screen final UI reference ZIP (New Sale, Sales, Payment, Parties, Items, Reports, Backup/Settings, Design system). These are 1366×768 static mockups, not runtime code. Preserve five-invoice and five-rate history, actual openings, Paid by, draft/print semantics and verified backup behavior where designs omit them; apply the visual direction only after owner review and screen-by-screen acceptance. Keep the existing XL Billing web app's fast-entry experience (recent Party invoices and Item rates), and refine remaining screens only after visual approval. Development/acceptance use synthetic data; actual customer-file access/import and cutover require separate owner action. Local verified commits and individual installer builds require the relevant task's owner permission; the present authorization permits only a reviewed GitHub push of the existing integration feature branch. Merging, Actions dispatch, wider deployment, new installer builds, installing/upgrading customer machines, and paid/cloud work require separate permission. GST, purchasing, inventory, a general ledger, remote access, GitHub minutes optimization and repository migration are deferred. See [migration support](docs/LEGACY_MIGRATION.md) for historical context.
- Use the current integration checkout at `C:\dev\xl-billing-integration`, branch `feature/f02-f04-integration` **after verifying live Git status, HEAD and active ownership**. The older `C:\dev\xl-billing-desktop` UI worktree and F02/F04 worktrees are separate; preserve them. Do not create extra worktrees or change branches casually. Keep work reviewable and do not overlap another agent's active files.
- Delegate only when the task or applicable instructions authorize it, with bounded ownership of files. Do not create competing edits to the same module.

## Find the right place

Read [the repository map](docs/REPOSITORY_MAP.md) for file ownership and common change paths, [architecture](docs/ARCHITECTURE.md) for dependencies and save invariants, and [the development guide](docs/DEVELOPMENT_GUIDE.md) for setup, checks, and review expectations.

| Change                                                               | Start here                                                                |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Navigation, bootstrapping, native close protection                   | `apps/desktop/src/app/`                                                   |
| Invoice entry, draft recovery, keyboard behavior                     | `apps/desktop/src/features/invoice-entry/`                                |
| Business setup, master records, Sales, Settings, saved invoice/print | The relevant directory in `apps/desktop/src/features/`                    |
| Shared accessible controls or styling                                | `apps/desktop/src/components/`, `design-system/`                          |
| IPC shape or native adapter                                          | `packages/contracts/index.ts`, `apps/desktop/src/services/billing-api.ts` |
| Financial validation, quantity/rounding/FY rules                     | `apps/desktop/src-tauri/src/domain/`                                      |
| Transactions, persisted snapshots, queries, migrations               | Rust `application/`, `infrastructure/`, and `migrations/`                 |
| Regression evidence                                                  | Colocated frontend tests, Rust `tests/`, `tests/e2e/`, `tests/windows/`   |

Do not edit generated `dist`, Rust `target`, Tauri `gen`, reports, or historical evidence to make a check appear to pass.

## Boundaries and conventions

- Keep `App.tsx` as composition. Put feature-specific UI/state in its feature; keep reusable controls independent of application workflows. Extract a module when it has a concrete responsibility, not to populate speculative layers.
- Production React calls the typed `BillingApi` through the native adapter. Features must not issue SQL, access SQLite/files directly, import test transports, or add a browser-storage business backend. Keep direct Tauri invocation inside the native transport; native window lifecycle remains shell infrastructure.
- Rust commands adapt DTOs to application services. Application code owns use cases and transaction orchestration; pure domain code owns calculations and validation; infrastructure owns SQLite opening/migration and persistence helpers. Domain code must not depend on Tauri, UI, or a provider SDK.
- Maintain TypeScript strictness and explicit contracts. Avoid `any`, blanket lint suppression, unchecked casts, and export barrels that hide dependencies. Follow existing naming and formatting; use parameterized SQL and narrow error handling.
- Use `PascalCase.tsx` for React components, `useCamelCase.ts` for hooks, descriptive `camelCase.ts` for other TypeScript modules, and `snake_case.rs` for Rust modules. Colocate frontend `*.test.ts(x)` files; put database/transaction integration tests in the Rust `tests/` directory. Keep a feature's presentation and lifecycle hooks together.
- Use English for identifiers, comments, development documentation, UI, and invoice labels. Preserve Unicode customer-entered names and addresses. Hindi/Gujarati belong only in isolated compatibility fixtures/tests and retained historical evidence; do not transliterate customer data or remove Unicode coverage.
- Keep production assets local. No runtime network dependency, telemetry, external fonts, SaaS storage, provider SDK, or new secrets are authorized by this architecture task. [AI integration](docs/AI_INTEGRATION.md) is a future design contract only; it adds no working AI feature.

## Financial and data safety

- Rust is the financial authority. SQLite stores persistent business records. All IPC money fields are decimal strings of integer paise, within checked signed 64-bit limits; quantities remain decimal strings. Never use floating-point arithmetic or JSON numbers for persisted money.
- Blank Packs means `Final Qty = Qty`; positive integer Packs means `Final Qty = Packs × Qty`. Rate is per final unit. Enforce item quantity precision and explicit half-up line rounding. Do not silently normalize invalid billing inputs.
- Keep invoice numbering, invoice/line snapshots, initial receipt/allocation, audit, and successful draft clearance in one transaction. Failure must leave no partial invoice or consumed number and must retain the editor/draft. Preserve idempotency and reject a changed request that reuses a successful key.
- Historical invoices use immutable business, Party, Item, Unit, packing, rate, quantity, and amount snapshots. Master edits cannot rewrite issued documents. Derive receipt/balance from valid allocations; no independent editable balance authority.
- Default to synthetic/disposable records. **The owner has explicitly authorized scoped tests on the current non-production-critical Dell dataset**; use an isolated read-only online snapshot where possible, and never claim that approval extends to the customer's PC. Do not commit database files, backups, credentials, personally identifiable data, secrets or test outputs containing customer content. Never reset an existing profile as a shortcut for acceptance.
- Schema changes require an explicit migration, invariant review, and a test against a disposable database. Never rewrite `0001_core.sql` or another applied migration. Use the verified snapshot/isolated restore services in [the recovery guide](docs/BACKUP_AND_RESTORE.md); a file copy alone is not a verified backup. Never restore over an existing profile.

## Bug workflow

1. Read the relevant feature, contract, implementation, and existing tests. Establish the failing behavior with a minimal synthetic case; distinguish native Tauri transport from the browser test bridge.
2. Fix the responsible layer and add a focused regression for meaningful behavior. For races, drafts, money, numbering, or transactions, cover failure/retry behavior as well as success. Preserve keyboard order and saved snapshots.
3. Run the affected checks and then the required suite for a change across layers. Record exact commands and outcomes, including platform limits. Update current guidance if behavior changed; preserve historical evidence.

## Feature workflow

1. Check approved milestone scope before implementation. Define the concrete user flow, data contract, acceptance criteria, and failure behavior; do not implement later roadmap items implicitly.
2. Trace the flow through UI → contract → command → application/domain → SQLite. Keep authority in Rust and use a migration only when persistence actually changes. Add practical modules rather than empty future scaffolding.
3. Verify success, validation, error recovery, and relevant restart/keyboard/print behavior with synthetic data. Keep the owner-facing flow in plain English and document any new limit.

## Validation and handoff

From the repository root, first `source scripts/native-env.sh` in the Debian cloud environment. Use `npm ci` for dependency installation. See [the development guide](docs/DEVELOPMENT_GUIDE.md) for platform prerequisites and focused checks.

For changes across the application slice, run:

```sh
npm run typecheck
npm run lint
npm run test:architecture
npm test
npm run test:rust
npm run test:e2e
npm run build
npm run format:check
cargo fmt --manifest-path apps/desktop/src-tauri/Cargo.toml --check
```

The architecture check runs guard self-tests and source-boundary checks; it complements code review and behavior tests. Run the native build/Clippy and platform acceptance checks when their layers are affected. A documentation-only edit needs link/path and formatting checks, not fabricated application-test claims. A passed browser/SQLite bridge test does not establish native IPC or Windows printer behavior. [Phase 1A acceptance](docs/PHASE1A_ACCEPTANCE.md) contains the actual historical Windows evidence; rerun affected native checks when claiming the changed application is verified.

Before review, inspect the diff and status for accidental generated files, data, secrets, unrelated formatting, and scope expansion. A PR/handoff must state the problem and resulting behavior, relevant boundaries/invariants, exact validation and remaining limitations. Include screenshots for material UI changes and source/platform identity for native evidence. Do not commit, push, merge, publish, or deploy unless authorized for that action.

After each **completed and verified local development milestone**, refresh `docs/CHATGPT_READY_TO_USE_CONTROL.md` and `docs/CURRENT_HANDOFF.md` with the exact local HEAD, implemented behavior, targeted test evidence, pending owner gates and **one next task**. Never claim a partial/in-progress task is complete, overwrite another agent's pending changes, or assume uploaded ChatGPT Project Sources auto-sync. Keep this tracking update small and include it in an authorized local documentation commit. Push **only** when specifically authorized for the exact branch; the 23 October owner request approves the reviewed `feature/f02-f04-integration` push, not a main merge or release.
