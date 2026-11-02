# Development guide

**Current 0.1.9 handoff (23 October 2026):** Work from verified active integration checkout `C:\dev\xl-billing-integration`, not automatically the older UI worktree or GitHub main. Read [START_HERE.md](START_HERE.md), [AGENTS.md](../AGENTS.md) and [RELEASE_PLAYBOOK.md](RELEASE_PLAYBOOK.md) before running commands. The owner has approved a controlled live pilot, not blanket permission to modify customer data, merge, publish releases or rebuild installers. Focused tests for changed source only; preserve old synthetic acceptance as historical evidence. This page's platform setup commands remain reference documentation.

Read [AGENTS.md](../AGENTS.md) first. The [repository map](REPOSITORY_MAP.md) identifies concrete edit points; [architecture](ARCHITECTURE.md) explains invariants. This guide covers the implemented Phase 0 / Phase 1A workflow. All examples and test profiles must contain synthetic data.

## Start safely

For this owner's local Windows checkout, source `. .\scripts\local-native-env.ps1` from the root. The approved Rust 1.96/rustfmt/Clippy installation lives in ignored `.cache`; MSVC Build Tools and Windows SDK are official system prerequisites. Builds use C: NTFS, two Cargo jobs and no dev debug symbols/incremental cache to limit this 8 GB PC's resources. Run frontend tests serially with `npm test -- --maxWorkers=1 --no-file-parallelism`; no timeout assertions are weakened. Windows import directory publication needs reviewed filesystem access in the managed sandbox. Use the dedicated local native runner instead of the CI wrapper, which assumes an empty hosted account. Never start native acceptance against the owner's default profile.

Inspect `git status --short --branch` before editing. Preserve existing changes and use the branch approved for the task. The architecture-maintenance branch starts from Phase 1A evidence commit `9247fcb`; the charter's older implementation branch name is historical. Do not switch to or merge another branch to follow that old name. Cloud tasks already have an isolated checkout, so use it without adding a worktree unless asked.

Read the charter, current acceptance report, and relevant feature/tests before changing behavior. `docs/reference/` and `docs/evidence/` retain source material and historical evidence. An old specification describes intent; only a dated result tied to source and platform establishes an observed test outcome.

## Tools and installation

| Tool                | Requirement                                                                                  |
| ------------------- | -------------------------------------------------------------------------------------------- |
| Node/npm            | Node 24 LTS; use the root `package-lock.json` with `npm ci`                                  |
| Rust                | `1.96.0` from root `rust-toolchain.toml`, plus rustfmt/Clippy                                |
| Native desktop      | Official [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/) for the host     |
| Browser integration | Supported Chromium; `/usr/bin/chromium` is detected on this cloud host                       |
| Windows acceptance  | Actual Windows GUI/WebView2 and matching Microsoft EdgeDriver; see `tests/windows/README.md` |

Windows developers need Microsoft C++ build tools/Windows SDK and WebView2 as specified by Tauri. Do not treat a Linux cross-check as a Windows setup result. The Rust `desktop` feature gates Tauri/native GUI dependencies; ordinary Rust domain/SQLite tests run without that feature. SQLite is bundled through the Rust dependency; no database server is required.

From the repository root on a normal configured desktop:

```sh
npm ci
npm run desktop:dev
```

For the supported non-root Debian 13 x86_64 cloud image:

```sh
bash scripts/setup-native.sh
source scripts/native-env.sh
npm ci
```

`setup-native.sh` installs Rust and extracted native packages under `/workspace/.toolchains`, preserving TLS, checksums, and Debian package verification. It does not replace system packages. `native-env.sh` selects that toolchain/sysroot; source it in every shell before relevant commands. Reusing this environment does not require reinstalling already available prerequisites.

For a complete cloud setup including dependency fetch and embedded debug build, `bash scripts/setup-cloud.sh` runs the repository's supported sequence from `/workspace/xl-billing-desktop`. Source `scripts/native-env.sh` again in the calling shell afterward because a subprocess cannot activate its environment for the parent shell. No provider secrets or cloud account credentials are needed for local billing development.

## Run modes

| Command                      | Behavior                                                                      |
| ---------------------------- | ----------------------------------------------------------------------------- |
| `npm run desktop:dev`        | Native Tauri app with frontend hot reload                                     |
| `npm run dev`                | Frontend alone; native business storage is unavailable in an ordinary browser |
| `npm run desktop:build:test` | Embedded debug executable, `desktop` feature, no installer                    |
| `npm run desktop:build`      | Optimized executable, `desktop` feature, no installer                         |
| `npm run dev:test`           | Synthetic test entry/bridge only; not a production browser application        |
| `npm run build:bridge`       | Test-support Rust bridge used by browser integration checks                   |

`dev:test` uses `scripts/dev-test.mjs` to select the test-only environment without shell-specific environment-variable assignment. It never changes the production entry or adds a browser business backend.

For an embedded Linux cloud launch:

```sh
source scripts/native-env.sh
npm run desktop:build:test
bash scripts/run-native-cloud.sh
```

The runner uses a fresh synthetic profile by default, Xvfb when necessary, and a read-only library namespace to satisfy WebKit's fixed subprocess paths. It preserves the WebKit sandbox. Namespace access may require the managed command sandbox's reviewed escalation. If unavailable, record the blocker and continue unaffected checks; do not disable the WebKit sandbox. `XL_NATIVE_PROFILE_DIR` may select a reusable **synthetic** profile for restart checks. Do not point it at an existing business profile. Rebuild after UI changes because this executable embeds the frontend.

## Verification commands

Run from the repository root, with the native environment sourced in the Debian cloud image:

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

`test:architecture` runs Node-based guard regressions, then checks the current production source boundaries. Keep explicit allowed dependencies small and review any policy change with its regression test. The guard is a maintenance aid, not a proof that arbitrary code is secure or every runtime path is covered.

For native/backend changes also run:

```sh
cargo clippy --locked --manifest-path apps/desktop/src-tauri/Cargo.toml --features desktop,custom-protocol,test-support --all-targets -- -D warnings
npm run desktop:build:test
```

The equivalent direct Rust test command is:

```sh
cd apps/desktop/src-tauri
cargo test --locked
```

Do not run the direct command from the repository root without `--manifest-path`; this repository has no root Cargo workspace manifest. Native Linux smoke uses `npm run test:native` from the root after the embedded debug build. It exercises the actual Tauri window and business-save IPC with a synthetic profile and inspects SQLite/audit state. X11/XTest/ImageMagick and namespace access are additional prerequisites.

Run Rust tests before the final embedded acceptance build. Desktop-feature tests can replace the debug executable with a differently configured build; rebuild through the Tauri CLI before launching an embedded GUI acceptance binary. The main-window capability must retain both `core:window:allow-close` and `core:window:allow-destroy`: the SDK completes an approved close listener with `destroy()`. The real-SDK regression in `tests/architecture/native-close.test.mjs` checks this route, while native acceptance must observe a clean process exit before cleanup.

Windows acceptance uses its separate loopback-debug configuration; the owner artifact uses the normal configuration without that debug endpoint or `test-support` feature.

For browser integration, Playwright starts its own local Vite test bridge and temporary SQLite profile; do not pre-start a competing server on port 1420. It compiles the `billing-bridge` binary with `test-support`. This validates UI behavior against Rust/SQLite, not the production Tauri transport. Production builds exclude the test entry and middleware.

If no supported Chromium is installed on a normal development machine:

```sh
npx playwright install chromium
npm run test:e2e
```

Set `PLAYWRIGHT_CHROMIUM_PATH` to an explicit executable only when needed. Bash uses `export PLAYWRIGHT_CHROMIUM_PATH=/path/to/chromium`; PowerShell uses `$env:PLAYWRIGHT_CHROMIUM_PATH = 'C:\path\to\chrome.exe'`. Linux browser/system dependencies still need to satisfy the host's Playwright requirements. Do not turn a missing browser into a passing or skipped acceptance claim.

## Choose checks by risk

| Change                               | Evidence to seek                                                                                                        |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Documentation only                   | Formatting, working relative links/paths, commands consistent with manifests                                            |
| Controlled UI or feature refactor    | Typecheck/lint, focused frontend regressions, full frontend tests/build; browser integration for affected flows         |
| Draft/async/native-close behavior    | Delayed responses, cancellation/unmount, failure retention, restart, and relevant native close checks                   |
| Contract or Rust/persistence changes | Frontend and Rust suites, bridge E2E, build, Rust format/Clippy; rollback/replay/snapshot/concurrency cases             |
| Keyboard/printing/Tauri capabilities | Relevant browser regressions plus actual target-platform native acceptance                                              |
| Change across this application slice | The complete root verification sequence, architecture boundary check, native build/Clippy, and affected platform checks |

Prefer focused behavior tests over tests that repeat implementation details. Use temporary databases and deterministic fixtures. Important financial regressions include blank/positive Packs, quantity precision, half-up ties, i64 limits, invalid dates, overpayment, concurrent FY numbering, failed transaction rollback, changed-key replay rejection, immutable snapshots, and incomplete draft recovery. Add tests for new risk, not blanket tests for a reversible wording change.

## Common maintenance workflows

For a bug, reproduce the precise trigger with synthetic records, identify the responsible layer, and add a regression that fails on the broken behavior. Avoid fixing a storage invariant only in React. Confirm that failed save preserves input, delayed requests cannot overwrite a different row, and successful save releases navigation state.

For an approved feature, define its user flow and failure behavior first, then trace contracts and persistence requirements. Keep feature UI out of the app shell and business authority out of the adapter. Add concrete migrations when necessary; never rewrite an applied migration. A schema that could support later payments or reporting does not mean those workflows exist or are authorized.

Use English development/UI/invoice labels. Keep customer data Unicode-safe, with multilingual compatibility coverage isolated in dedicated fixtures/tests. Do not “clean up” historical evidence or customer text into English. Shared components should expose typed controls and callbacks; application services should expose explicit use cases rather than arbitrary command/SQL dispatch.

## Security and review

Keep runtime assets local and Tauri permissions/CSP narrow. Do not add filesystem/network capabilities, remote scripts, telemetry, insecure TLS flags, or secret-bearing logs to solve a development inconvenience. Parameterize SQL and validate every mutation in Rust. Keep the production adapter and synthetic test transport separate. No browser localStorage or cloud persistence may become an alternate business-data authority.

Before handing off, inspect `git diff --check`, the relevant diff, and `git status --short`. Exclude generated bundles, databases/backups, real records, credentials, and unrelated edits. Format only files you own during concurrent work; `npm run format` rewrites the entire repository.

A PR or handoff should explain the concrete problem and final behavior, affected boundaries, validation commands/results, and material limitations. Include screenshots for visible UI changes. Report failed, blocked, skipped, and unrun checks accurately. Native evidence must identify the source revision, OS/runtime, profile provenance, and route used. Do not present an old Windows run as evidence for a changed binary.

The retained [Phase 1A acceptance report](PHASE1A_ACCEPTANCE.md) records automated Windows Tauri/WebView2/PDF success at `d3ab8bb`. Owner Windows 10/11 hardware, print dialogs, physical printers, installation, backup/restore, and live-use approval remain separate gates. [AI integration](AI_INTEGRATION.md) is a future contract only and does not add a provider or runtime capability. Commit/push/merge/deploy only when authorized for that action.
