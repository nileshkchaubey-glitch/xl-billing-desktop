# Development guide

Read [AGENTS](../AGENTS.md) and [Start Here](START_HERE.md) at the start of a coherent work batch. Check branch, status, worktrees and active owner before editing. Use synthetic profiles. Group related fixes and choose combined verification using [QA plan](QA_PLAN.md); the commands below are a menu, not a mandatory suite after every edit.

## Tools and installation

Use Node 24 LTS, the root npm lockfile and Rust 1.96.0 plus rustfmt/Clippy. See [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/). Windows needs MSVC/SDK and WebView2.

Dell setup from the repository root:

```powershell
. .\scripts\local-native-env.ps1
npm ci
npm run desktop:dev
```

Reuse installed dependencies when the lockfile matches. The Dell script selects the existing local toolchain and limited Cargo settings. Use an explicitly isolated synthetic profile for acceptance. For focused checks on the Dell, use the [Windows QA bootstrap](WINDOWS_QA_BOOTSTRAP.md) in a separate linked worktree.

On supported non-root Debian 13 x86_64:

```sh
bash scripts/setup-native.sh
source scripts/native-env.sh
npm ci
npm run desktop:build:test
bash scripts/run-native-cloud.sh
```

The setup uses `/workspace/.toolchains`. Source the environment for each shell. The runner uses a synthetic profile and preserves the WebKit sandbox. Never substitute a live profile.

## Run modes

| Command                                        | Purpose                                                 |
| ---------------------------------------------- | ------------------------------------------------------- |
| `npm run desktop:dev`                          | Native Tauri with UI hot reload                         |
| `npm run dev`                                  | Frontend only                                           |
| `npm run desktop:build:test` / `desktop:build` | Embedded debug / optimized executable without installer |
| `npm run dev:test` / `build:bridge`            | Synthetic test transport and bridge                     |
| `npm run test:native`                          | Linux native smoke after the embedded debug build       |

## Verification commands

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

For low-memory Dell runs, use `npm test -- --maxWorkers=1 --no-file-parallelism`. E2E starts its own test server and temporary SQLite profile. Use supported Chromium, with `PLAYWRIGHT_CHROMIUM_PATH` only when required. Run Rust tests before rebuilding the embedded acceptance executable. Use the separate [Windows guide](../tests/windows/README.md) for WebView2 and native acceptance.

For native/backend changes, add `cargo clippy --locked --manifest-path apps/desktop/src-tauri/Cargo.toml --features desktop,custom-protocol,test-support --all-targets -- -D warnings`. Use the [QA plan](QA_PLAN.md) to choose focused checks.

## Security and review

Keep runtime assets local, IPC narrow and credentials and customer data outside Git. Verify source diff and `git diff --check`. Format only files in scope. Report exact revision, tests, evidence and any limitation. [Original setup and acceptance reference](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/blob/a9867b9332181ab6003214385e8e83a397036810/docs/DEVELOPMENT_GUIDE.md).
