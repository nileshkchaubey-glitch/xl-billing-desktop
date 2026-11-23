# Verification plan

Run existing checks appropriate to the change. Identify commit, profile/fixture, toolchain and outcome. Use only disposable synthetic data for development and automated acceptance.

## Automated QA pipeline

The [Quality workflow](../.github/workflows/quality.yml) runs the shared Linux checks from [`qa-check.mjs`](../scripts/qa-check.mjs), plus the existing Windows build. Non-draft pull requests still receive the existing path-filtered [Windows acceptance](../.github/workflows/windows-acceptance.yml). The invoice-scroll dispatch still runs its focused diagnostics.

- Use the Actions summary and `synthetic-test-evidence` artifact to read per-suite outcomes. JSON receipts under `artifacts/rapid-mvp/qa/` record the checked-out SHA, platform, suite, durations and individual outcomes. The checkout SHA may be the generated PR merge commit. A missing suite receipt is unverified.
- Reuse a passing run when the checked-out SHA and the required suite match. Wait for a matching run already in progress. For an infrastructure failure, rerun failed jobs and keep the passing jobs' evidence. Retain test failures when deciding what to fix.
- Release Windows checks and owner acceptance follow the [release playbook](RELEASE_PLAYBOOK.md). Linux results cover the core, browser, PDF and data-scale suites. Use Windows evidence for WebView2, installer and Windows-specific restore behavior.

## Isolated Linux Cloud PC

Use the existing EC2 host with an unprivileged QA account and a trusted checkout of this private repository. Use the host's authorized access route. Keep repository credentials out of the test process. The host needs Git, Node 24, Rust 1.96.0 with `rustfmt` and `clippy`, a C linker, Python 3, `poppler-utils`, Chromium system dependencies, and `flock` from `util-linux`. Install the locked npm dependencies through the runner. For Chromium system package setup, run `npx playwright install-deps chromium` from a trusted checkout after `npm ci` under the host's normal administration process.

```bash
bash scripts/run-qa-linux.sh <source-sha> [<base-sha>]
```

Use the full 40-character SHA of a trusted commit. An optional ancestor SHA enables formatting and whitespace checks for Markdown-only changes. Omit it for full validation, including candidate checks. The runner uses an exclusive lock, a disposable Git worktree, fresh home and profile paths, and a limited environment. Runtime data is synthetic. It retains npm, Cargo and Chromium downloads for reuse and saves restricted evidence under `~/.local/share/xl-billing-qa/evidence/`. The disposable checkout, dependencies and build outputs are cleaned up after the run. Keep one-shot execution for trusted commits. GitHub-hosted runners handle pull requests.

| Layer                 | Existing check                                                                                                                                                                                        |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend/architecture | `npm run typecheck`, `npm run lint`, `npm run test:architecture`, `npm test` and `npm run build`.                                                                                                     |
| Rust/SQLite           | `npm run test:rust` plus relevant integration checks. Guard checked arithmetic, atomic numbering, replay, receipt allocations, immutable history and recovery.                                        |
| Browser               | Build the synthetic bridge and run `npm run test:e2e`. Validate keyboard focus, long tables, drafts, statuses and saved print output.                                                                 |
| Native Windows        | Follow [Windows acceptance](../tests/windows/README.md). Record the exact EXE, runtime and driver. CI covers synthetic native WebView2 flows and PDF evidence. Verify installer lifecycle separately. |
| Owner acceptance      | Follow the [owner checklist](../tests/windows/OWNER_TEST.md) for real DPI, normal installed shortcuts, controlled upgrades, off-device recovery and physical paper.                                   |

Use `npm run format:check` for repository formatting. Documentation changes also need link/anchor checks and a scope diff. Label blocked, skipped and owner-reported results explicitly. [START_HERE](START_HERE.md) links verified CI.
