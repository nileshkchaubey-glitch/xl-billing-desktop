# Verification plan

Run existing checks appropriate to the change. Identify commit, profile/fixture, toolchain and outcome. Use only disposable synthetic data for development and automated acceptance.

## Batch testing workflow

1. Group related approved fixes into one bounded batch; identify impacted modules, shared dependencies, risks and required checks before implementation.
2. During development, use quick focused feedback for changed behavior. Do not rerun the entire suite for each edit. For financial calculations, schema/migrations, recovery or security boundaries, verify relevant invariants promptly before building further work on them.
3. At the batch checkpoint run one combined affected regression suite, type/build checks and required native tests. Reuse matching existing artifacts; rebuild only when changed inputs or missing evidence require it. If a failure occurs, investigate and rerun the failed/affected checks; expand coverage if shared dependencies or risk require it.
4. Record each check's tested revision, result, scope and limitations. Reuse previous evidence only when the relevant source, dependencies, configuration, artifact and environment remain compatible. Do not call pending, blocked or deferred checks PASS. Stop promotion when material data-safety or relevant regression checks fail.

For documentation-only changes, validate wording, links/anchors, formatting and scope; no application rebuild or runtime suite unless the change actually affects executable behavior. Use Dell first, then consolidated hosted runs within the verified free allowance. Follow the [internal and commercial release gates](RELEASE_PLAYBOOK.md).

| Layer                 | Existing check                                                                                                                                                                                        |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend/architecture | `npm run typecheck`, `npm run lint`, `npm run test:architecture`, `npm test` and `npm run build`.                                                                                                     |
| Rust/SQLite           | `npm run test:rust` plus relevant integration checks. Guard checked arithmetic, atomic numbering, replay, receipt allocations, immutable history and recovery.                                        |
| Browser               | Build the synthetic bridge and run `npm run test:e2e`. Validate keyboard focus, long tables, drafts, statuses and saved print output.                                                                 |
| Native Windows        | Follow [Windows acceptance](../tests/windows/README.md). Record the exact EXE, runtime and driver. CI covers synthetic native WebView2 flows and PDF evidence. Verify installer lifecycle separately. |
| Owner acceptance      | Follow the [owner checklist](../tests/windows/OWNER_TEST.md) for real DPI, normal installed shortcuts, controlled upgrades, off-device recovery and physical paper.                                   |

Use `npm run format:check` for repository formatting. Documentation changes also need link/anchor checks and a scope diff. Label blocked, skipped and owner-reported results explicitly. [START_HERE](START_HERE.md) links verified CI.
