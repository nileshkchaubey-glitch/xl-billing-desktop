# Verification plan

Use only disposable synthetic data for development and automated acceptance. Identify tested commit, affected paths, profile/fixture, toolchain and outcome.

## Risk-based batch testing

1. Plan a coherent approved batch of related fixes; map changed components, shared dependencies, data/financial/backup risks and existing evidence.
2. While editing, run only the smallest checks needed to detect regressions or unblock implementation. Do not run the entire suite/build after each small fix. If a safety-critical change or failed check requires immediate validation, run it before continuing dependent work.
3. At the batch checkpoint, run the union of applicable checks once, in dependency order: static checks, focused unit/integration regressions, then necessary build, browser/native/installer acceptance. A financial, schema, recovery or security change requires its affected safety regressions; do not defer these merely to save time.
4. Reuse evidence only when source or relevant dependency closure and scenario/environment match; explain why unchanged evidence remains applicable. Re-run failed or affected checks after a correction; expand scope if a shared contract, dependency or cross-cutting regression warrants it. Documentation-only edits need formatting, links and scope review, not application rebuilds.
5. Keep a single batch evidence record: planned checks, tested SHA, result, reused evidence, pending/blocked/deferred checks and reason. Never label a skipped test PASS. A real failure in required scope blocks integration or live rollout until resolved.
6. Run broad hosted CI once at the integration/release checkpoint when allowance permits; keep drafts during implementation, avoid duplicate manual and automatic runs, reuse active runs. Local work continues if hosted allowance is unavailable. Follow the internal/commercial release distinction in [RELEASE_PLAYBOOK](RELEASE_PLAYBOOK.md). The hosted scope planner reduces only proven Markdown-only changes; all other changes retain the existing broad checks.

## Automated QA pipeline

The [Quality workflow](../.github/workflows/quality.yml) uses [`qa-check.mjs`](../scripts/qa-check.mjs) to classify the exact checked-out tree against the event base. A nonempty diff containing only AGENTS.md, README.md, CHANGELOG.md or Markdown under docs selects formatting-only QA; Rust, browser, PDF, scale and Windows build jobs are not executed. A missing, invalid, non-ancestor, empty or mixed comparison selects full QA. Full and invoice-scroll manual dispatch ignore automatic scope detection. Draft PRs skip runner jobs. Non-draft pull requests retain the existing path-filtered [Windows acceptance](../.github/workflows/windows-acceptance.yml). Code and workflow changes retain broad PR and main-push checks because main currently has no enforced required checks. Do not remove the post-merge safety net without a verified replacement gate.

- Use the Actions summary and `synthetic-test-evidence` artifact to read per-suite outcomes. JSON receipts under `artifacts/rapid-mvp/qa/` record the checked-out SHA, platform, suite, durations and individual outcomes. The checkout SHA may be the generated PR merge commit. A missing suite receipt is unverified.
- Reuse a passing run when the checked-out SHA and the required suite match. Wait for a matching run already in progress. For an infrastructure failure, rerun failed jobs and keep the passing jobs' evidence. Retain test failures when deciding what to fix.
- Release Windows checks and owner acceptance follow the [release playbook](RELEASE_PLAYBOOK.md). Linux results cover the core, browser, PDF and data-scale suites. Use Windows evidence for WebView2, installer and Windows-specific restore behavior.

## Isolated Linux Cloud PC

Use the existing EC2 host with an unprivileged QA account and a trusted checkout of this private repository. Use the host's authorized access route. Keep repository credentials out of the test process. The host needs Git, Node 24, Rust 1.96.0 with `rustfmt` and `clippy`, a C linker, Python 3, `poppler-utils`, Chromium system dependencies, and `flock` from `util-linux`. Install the locked npm dependencies through the runner. For Chromium system package setup, run `npx playwright install-deps chromium` from a trusted checkout after `npm ci` under the host's normal administration process.

```bash
bash scripts/run-qa-linux.sh <source-sha> [<base-sha>]
```

Use the full 40-character SHA of a trusted commit. An optional ancestor SHA enables formatting and whitespace checks for Markdown-only changes (including AGENTS.md). Omit it for full validation, including candidate checks. The runner uses an exclusive lock, a disposable Git worktree, fresh home and profile paths, and a limited environment. Runtime data is synthetic. It retains npm, Cargo and Chromium downloads for reuse and saves restricted evidence under `~/.local/share/xl-billing-qa/evidence/`. The disposable checkout, dependencies and build outputs are cleaned up after the run. Keep one-shot execution for trusted commits. GitHub-hosted runners handle pull requests.

## Available checks (select by impact, not a mandatory list per edit)

| Layer                 | Existing check                                                                                                                                                                                        |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend/architecture | `npm run typecheck`, `npm run lint`, `npm run test:architecture`, `npm test` and `npm run build`.                                                                                                     |
| Rust/SQLite           | `npm run test:rust` plus relevant integration checks. Guard checked arithmetic, atomic numbering, replay, receipt allocations, immutable history and recovery.                                        |
| Browser               | Build the synthetic bridge and run `npm run test:e2e`. Validate keyboard focus, long tables, drafts, statuses and saved print output.                                                                 |
| Native Windows        | Follow [Windows acceptance](../tests/windows/README.md). Record the exact EXE, runtime and driver. CI covers synthetic native WebView2 flows and PDF evidence. Verify installer lifecycle separately. |
| Owner acceptance      | Follow the [owner checklist](../tests/windows/OWNER_TEST.md) for real DPI, normal installed shortcuts, controlled upgrades, off-device recovery and physical paper.                                   |

Use `npm run format:check` for repository formatting. Documentation changes also need link/anchor checks and a scope diff. Label blocked, skipped and owner-reported results explicitly. [START_HERE](START_HERE.md) links verified CI.
