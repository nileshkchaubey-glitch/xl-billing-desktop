# Architecture maintenance verification

Base: `9247fcb69489fd4e6cb70f3c17e7a19716c196f6` on `feature/desktop-billing-phase1a`. Review branch: `feature/repository-architecture-agents`. Application refactor: `ea4cc70`; final test/tooling source: `5f24dc185e89b06d6ee2888c4a3d75a1da9aa951`. Subsequent documentation commits do not change the application or test harness. All records and profiles are synthetic.

This report records local execution on 16 October 2026. The Draft PR records the final head SHA and links the new GitHub Actions runs/artifacts. Historical Phase 1A evidence remains unchanged; its Windows PASS does not establish a PASS for this refactor.

## Changes and independent review

- Split the 910-line app shell and 907-line invoice editor into feature views and focused lifecycle hooks. Shell/editor coordination remains explicit; draft queues, idempotency, keyboard order and post-save busy release remain intact.
- Split the 566-line Rust application module into concrete services and SQL read/write helpers. Neutral contracts retain compatible public exports. One Immediate transaction still owns numbering, snapshots, initial receipt/allocation, audit and matching draft clearance.
- Partitioned the stylesheet into eight ordered modules and extracted persisted invoice markup into `InvoiceDocument`. Independent source comparison found all 32 SQL expressions, DTO fields/serialization, ordered CSS rules and invoice markup equivalent to baseline after whitespace/comment normalization.
- Added late-transaction rollback, corrupt-snapshot, lifecycle/close, Unicode compatibility and architecture-boundary regressions. Frontend notes validation now preflights Rust's existing 4,000 UTF-8-byte limit while retaining its existing 2,000 UTF-16-unit editor limit; it never truncates customer data.
- Removed five verified unused dependencies and misleading unused generator configuration. Added a portable test server launcher and executable source-boundary checks. Updated agent navigation and optional future AI contracts; no AI provider/runtime/API was added.

An independent specialist reviewed the source and updated [the prioritized audit](REPOSITORY_AUDIT.md). Its source review is separate from the execution evidence below.

## Executed local checks

| Check                                                                                                                 | Result                                                                                                                                         |
| --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`, `npm run lint`                                                                                   | PASS                                                                                                                                           |
| `npm test`                                                                                                            | PASS: 34 frontend tests, seven files                                                                                                           |
| `npm run test:architecture`                                                                                           | PASS: five guard regressions; 28 production TypeScript modules and Rust domain checked                                                         |
| `cargo test --locked --manifest-path apps/desktop/src-tauri/Cargo.toml`                                               | PASS: 22 integration tests; no skipped/ignored integration tests                                                                               |
| `cargo clippy --locked --manifest-path apps/desktop/src-tauri/Cargo.toml --all-targets --all-features -- -D warnings` | PASS                                                                                                                                           |
| `cargo fmt --manifest-path apps/desktop/src-tauri/Cargo.toml --check`                                                 | PASS                                                                                                                                           |
| `npm run test:e2e`                                                                                                    | PASS: nine browser-to-Rust/SQLite tests, including keyboard entry, restart, incomplete draft recovery, Unicode compatibility, and A4/A5 layout |
| `npm run build`, `npm run desktop:build:test`                                                                         | PASS: production frontend and embedded Linux Tauri executable                                                                                  |
| `npm run test:native`                                                                                                 | PASS after reviewed namespace escalation: actual Linux Tauri business setup through IPC, SQLite integrity, one audit event                     |
| `npm run format:check`, `git diff --check`                                                                            | PASS                                                                                                                                           |

Local host: Debian Linux x86_64, Node 24, Rust 1.96.0, system Chromium for browser integration, WebKitGTK for native smoke. The initial native launch failed because the default command sandbox denied `bwrap` UID mapping; it was not an application failure. The approved isolated namespace rerun passed. Rollup emitted dependency annotation-removal notices during the build; build and verification completed successfully.

Browser integration uses the explicit test bridge and is not native Windows evidence. Generated local reports/screenshots/PDFs were retained outside the checkout under `/workspace/artifacts/architecture-refactor-local`; tracked historical evidence was restored. CI uploads reproducible fresh browser and Windows evidence.

## Windows verification contract

The branch workflows run the actual embedded Windows Tauri/WebView2 executable on a fresh synthetic profile. The strengthened harness requires two observed clean process exits after **Keep draft & close**, before session deletion or process cleanup. It covers keyboard-only 1/5/40-item invoices, native IPC, validation, layout, restart and A4/A5 WebView2 PDF export, plus an isolated Unicode compatibility scenario. The separate owner executable excludes acceptance commands and the debugging endpoint.

Do not infer execution from this harness description. Use the exact new run/revision and its `results.json`/platform/PDF evidence linked in the Draft PR. A Windows run with failed, blocked or unexecuted checks is not a PASS. Independent PDF inspection must read the actual Windows-produced files; it must not regenerate them with a browser on another platform.

## Remaining risks and owner gates

- Windows 10/11 owner device, display scaling/fonts/security prompts, system Print/Save & Print/Microsoft Print to PDF dialogs, and physical A4/A5 printers require owner access. Automated WebView2 PDF export does not establish these routes.
- No installer, backup/restore, live-use approval or real-data migration is provided. The workflow's unsigned executable is for synthetic owner testing only.
- Large-data startup/search/refresh and synchronous native-handler responsiveness remain unmeasured. Manual TS/Rust contract parity, master-text length-unit differences and last-rate same-timestamp ordering remain documented follow-ups in the audit.
- No merge, deployment, Phase 1B business feature, legacy repository write or AI-provider connection is part of this branch.
