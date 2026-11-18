# Verification plan

Run existing checks appropriate to the change. Identify commit, profile/fixture, toolchain and outcome. Use only disposable synthetic data for development and automated acceptance.

| Layer                 | Existing check                                                                                                                                                                                        |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend/architecture | `npm run typecheck`, `npm run lint`, `npm run test:architecture`, `npm test` and `npm run build`.                                                                                                     |
| Rust/SQLite           | `npm run test:rust` plus relevant integration checks. Guard checked arithmetic, atomic numbering, replay, receipt allocations, immutable history and recovery.                                        |
| Browser               | Build the synthetic bridge and run `npm run test:e2e`. Validate keyboard focus, long tables, drafts, statuses and saved print output.                                                                 |
| Native Windows        | Follow [Windows acceptance](../tests/windows/README.md). Record the exact EXE, runtime and driver. CI covers synthetic native WebView2 flows and PDF evidence. Verify installer lifecycle separately. |
| Owner acceptance      | Follow the [owner checklist](../tests/windows/OWNER_TEST.md) for real DPI, normal installed shortcuts, controlled upgrades, off-device recovery and physical paper.                                   |

Use `npm run format:check` for repository formatting. Documentation changes also need link/anchor checks and a scope diff. Label blocked, skipped and owner-reported results explicitly. [START_HERE](START_HERE.md) links verified CI.
