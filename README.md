# XL Billing desktop

Current local finalization adds [legacy migration support and opening receivables](docs/LEGACY_MIGRATION.md), on top of the existing offline beta. Development uses synthetic records; actual business cutover remains an explicit owner decision. For local Windows tools, source `. .\scripts\local-native-env.ps1`.

Offline billing for an owner-operated wholesale business, built with Tauri 2, React, TypeScript, Rust, and local SQLite. This Phase 1B + 1C **synthetic-only beta** adds payments, audited invoice revisions, reports/export, layout preferences, verified backups and isolated restore. [The sprint record](docs/RAPID_MVP_SPRINT.md) identifies actual source-specific tests, Windows artifacts and remaining owner gates. No live-use approval is implied.

Start engineering work with [AGENTS.md](AGENTS.md), then use the [repository map](docs/REPOSITORY_MAP.md) and [development guide](docs/DEVELOPMENT_GUIDE.md). The owner's [updated charter](docs/PROJECT_CHARTER.md) overrides the original blueprint's old repository target. `billing-2` and `Xl-billing` remain read-only references.

## Develop

Use Node 24 LTS, npm, Rust 1.96 (pinned by `rust-toolchain.toml`), and the [official Tauri 2 platform prerequisites](https://v2.tauri.app/start/prerequisites/). Windows requires the Microsoft C++ build tools with the appropriate desktop workload and the WebView2 runtime. No business account, database server, API key, or internet connection is needed to run the installed application. Installing development tools and dependencies does require network access.

From the repository root:

```sh
npm ci
npm run desktop:dev
```

For the non-root Debian 13 x86_64 cloud image:

```sh
bash scripts/setup-native.sh
source scripts/native-env.sh
npm ci
npm run desktop:build:test
bash scripts/run-native-cloud.sh
```

The helper installs verified workspace-local tooling under `/workspace/.toolchains` without replacing system packages. Source `native-env.sh` in every shell before Cargo, Tauri, or browser-to-Rust tests. The cloud runner supplies WebKit's fixed system paths through a read-only library namespace and uses Xvfb when no display exists. It keeps WebKit's sandbox enabled; the managed command sandbox may require reviewed namespace access. It creates a fresh synthetic profile unless `XL_NATIVE_PROFILE_DIR` is explicitly set. Rebuild the embedded debug app after UI changes. Use the existing isolated cloud checkout.

`npm run dev` serves the frontend alone. A plain browser explicitly reports that the native backend is unavailable. Automated browser tests use a test-only adapter connected to real Rust/SQLite in temporary synthetic databases. The production bundle has no browser database fallback or test server. See the [development guide](docs/DEVELOPMENT_GUIDE.md) for Chromium setup and platform-specific checks.

## Verify

Run from the repository root, after sourcing the cloud environment when applicable:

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

`npm run desktop:build:test` builds an embedded debug executable; `npm run desktop:build` builds an optimized executable. Both use `--no-bundle` and produce no installer. The actual Linux Tauri smoke is `npm run test:native` after the debug build; it requires X11/XTest/ImageMagick and namespace access in this container. For direct Rust checks, run `cargo test --locked` from `apps/desktop/src-tauri`. Full commands and appropriate check selection are in the [development guide](docs/DEVELOPMENT_GUIDE.md).

On Windows, build the offline per-user NSIS beta installer with `npm run tauri -- build --features desktop --config src-tauri/tauri.windows-beta.conf.json`. Preinstalled Microsoft WebView2 is required; installation downloads no runtime. The Windows workflow separately tests native GUI/IPC and the installed release executable. [Owner checks](tests/windows/OWNER_TEST.md) include system dialogs, physical printing and display scaling.

The [architecture verification](docs/ARCHITECTURE_VERIFICATION.md) records **15 passing native Windows checks** and six independently inspected PDFs at `7e7c1fa`, including the corrected close permission and two observed clean exits before cleanup. It links the fresh CI runs and owner test executable.

The retained [Phase 1A acceptance review](docs/PHASE1A_ACCEPTANCE.md) records **14 passing native Windows Tauri/WebView2 checks**, six inspected A4/A5 PDFs, and a successful optimized Windows CI build at application commit `d3ab8bb`. That evidence is historical and does not establish that a later refactor passed the same native suite. The owner's Windows 10/11 device, display scaling, system Print/Microsoft Print to PDF dialogs, physical printers, and installer behavior still require separate checks. [Original implementation verification](docs/VERIFICATION.md) is retained with its original source identity.

## Use the preview

Create a business profile, Party, and Items, then open New Sale. Blank Packs bills Qty directly; positive integer Packs bills Packs × Qty. Rates are per final unit. Rust calculates checked integer-paise amounts with half-up rounding. Save atomically commits the invoice, immutable snapshots, unique financial-year number, optional initial receipt/allocation, audit events, and draft clearance. Reopen the saved invoice from Sales for its print preview.

F2 focuses Party, Enter from the final rate adds/focuses a row, F8 saves, and F9 saves then requests printing. Keyboard, layout, save, and restart behavior has actual Windows automation evidence described above; owner interaction with the system print dialog remains pending. Working drafts are stored separately in SQLite and can be resumed after restart, including incomplete input text.

The database lives in the OS application-data directory for `in.xlbilling.desktop.preview`, filename `xl-billing-test-profile.sqlite3`. Do not copy a real business database into this profile. The application has no telemetry, external fonts, remote data store, or runtime network integration. No existing application's data is loaded or migrated.

## Scope and documentation

[Architecture](docs/ARCHITECTURE.md) describes the UI, contract, Rust service/domain, and SQLite boundaries. [AI integration](docs/AI_INTEGRATION.md) is an optional future design contract only: no AI feature, SDK, credentials, or network activation is implemented. See also the [owner guide](docs/OWNER_GUIDE.md), [known limitations](docs/KNOWN_LIMITATIONS.md), and [phase roadmap](docs/PHASE_ROADMAP.md).

This is a tax-excluded synthetic beta, not a validated GST release or full accounting system. Inventory, GST, ledger accounting, remote reporting and live-data migration need separate approval. No merge, deployment, production switchover or live-use approval is implied by a build or test pass.
