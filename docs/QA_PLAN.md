# Verification plan

Use only disposable synthetic data for development and automated acceptance. Identify tested commit, affected paths, profile/fixture, toolchain and outcome.

## Risk-based batch testing

1. Plan a coherent approved batch of related fixes; map changed components, shared dependencies, data/financial/backup risks and existing evidence.
2. While editing, run only the smallest checks needed to detect regressions or unblock implementation. Do not run the entire suite/build after each small fix. If a safety-critical change or failed check requires immediate validation, run it before continuing dependent work.
3. At the batch checkpoint, run the union of applicable checks once, in dependency order: static checks, focused unit/integration regressions, then necessary build, browser/native/installer acceptance. A financial, schema, recovery or security change requires its affected safety regressions; do not defer these merely to save time.
4. Reuse evidence only when source or relevant dependency closure and scenario/environment match; explain why unchanged evidence remains applicable. Re-run failed or affected checks after a correction; expand scope if a shared contract, dependency or cross-cutting regression warrants it. Documentation-only edits need formatting, links and scope review, not application rebuilds.
5. Keep a single batch evidence record: planned checks, tested SHA, result, reused evidence, pending/blocked/deferred checks and reason. Never label a skipped test PASS. A real failure in required scope blocks integration or live rollout until resolved.
6. Run broad hosted CI once at the integration/release checkpoint when allowance permits; keep drafts during implementation, avoid duplicate manual and automatic runs, reuse active runs. Local work continues if hosted allowance is unavailable. Follow the internal/commercial release distinction in [RELEASE_PLAYBOOK](RELEASE_PLAYBOOK.md). Existing workflow triggers and tests are unchanged by this policy.

## Available checks (select by impact, not a mandatory list per edit)

| Layer                 | Existing check                                                                                                                                                                                        |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend/architecture | `npm run typecheck`, `npm run lint`, `npm run test:architecture`, `npm test` and `npm run build`.                                                                                                     |
| Rust/SQLite           | `npm run test:rust` plus relevant integration checks. Guard checked arithmetic, atomic numbering, replay, receipt allocations, immutable history and recovery.                                        |
| Browser               | Build the synthetic bridge and run `npm run test:e2e`. Validate keyboard focus, long tables, drafts, statuses and saved print output.                                                                 |
| Native Windows        | Follow [Windows acceptance](../tests/windows/README.md). Record the exact EXE, runtime and driver. CI covers synthetic native WebView2 flows and PDF evidence. Verify installer lifecycle separately. |
| Owner acceptance      | Follow the [owner checklist](../tests/windows/OWNER_TEST.md) for real DPI, normal installed shortcuts, controlled upgrades, off-device recovery and physical paper.                                   |

Use `npm run format:check` for repository formatting. Documentation changes also need link/anchor checks and a scope diff. Label blocked, skipped and owner-reported results explicitly. [START_HERE](START_HERE.md) links verified CI.
