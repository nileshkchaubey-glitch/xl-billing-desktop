# Testing plan

What to run for each kind of change is in [AGENTS section 4](../AGENTS.md#4-testing--enough-not-more). This page has the commands and how CI works. Use synthetic data only.

## Commands

```sh
npm run check           # typecheck + lint + format + unit tests, before every push
npm run typecheck
npm run lint
npm test -- <path>       # Vitest for one area; no path = everything
npm run test:rust        # Rust and SQLite
npm run test:e2e         # Playwright browser flows (CI runs these)
npm run test:architecture
npm run format:check
```

Low-memory Dell: `npm test -- --maxWorkers=1 --no-file-parallelism`. Rust changes: also `cargo clippy --locked --manifest-path apps/desktop/src-tauri/Cargo.toml --features desktop,custom-protocol,test-support --all-targets -- -D warnings`.

## CI

- [Quality](../.github/workflows/quality.yml) runs on non-draft PRs and on pushes to `main`: core checks, browser, invoice scroll, PDF, data scale and the Windows build, through [`scripts/qa-check.mjs`](../scripts/qa-check.mjs). A PR that changes only `AGENTS.md`, `README.md`, `CHANGELOG.md` or Markdown under `docs/` gets a formatting-only run (about 2 minutes); any other file means the full suite.
- [Windows acceptance](../.github/workflows/windows-acceptance.yml) runs on non-draft PRs that touch Rust, contracts, services, Windows tests or workflows. It runs native WebView2 flows, builds the installer (artifact `owner-test`, kept 3 days) and checks install, restart and uninstall on synthetic data. UI-only PRs do not trigger it.
- Branch protection is **not** enabled on `main`; agents check the run result themselves before merging.
- Draft PRs do not run CI. Mark a PR ready once, when it is finished.

## What CI cannot check

Real printer and paper, real Windows scaling on the owner's screen, OneDrive sync between PCs, pendrive removal. These are checked once on a release candidate only if that release changed the area; otherwise they are written as "not checked" in the release note. Manual tools: [Windows tests](../tests/windows/README.md), [Windows QA bootstrap](WINDOWS_QA_BOOTSTRAP.md).

## Rules

- A passed check is not repeated on the same code (AGENTS section 0).
- Never weaken an assertion to get green. Skipped is "not run", never "pass".
- Money, schema and recovery changes need Rust regression tests in [src-tauri/tests](../apps/desktop/src-tauri/tests/).
