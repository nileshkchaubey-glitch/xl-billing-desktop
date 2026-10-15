# XL Billing desktop

Offline invoice entry for an owner-operated wholesale business. Phase 0 / Phase 1A preview: Tauri 2, React, TypeScript, Rust and local SQLite. The application starts empty in a separate **test profile**. Use synthetic records until later backup/restore and Windows acceptance gates pass.

The owner's [updated charter](docs/PROJECT_CHARTER.md) overrides the original blueprint's old repository target. `billing-2` and `Xl-billing` remain read-only references.

## Develop

Prerequisites: Node 24 LTS, npm, Rust 1.96, and the [official Tauri 2 platform prerequisites](https://v2.tauri.app/start/prerequisites/). On Windows install the Visual Studio C++ build tools and WebView2. No business account, database server, API key, or internet connection is needed to run the installed application.

```sh
npm ci
npm run desktop:dev
```

In the non-root Debian 13 cloud image:

```sh
bash scripts/setup-native.sh
source scripts/native-env.sh
npm ci
npm run desktop:dev
```

The helper installs workspace-local verified toolchains under `/workspace/.toolchains`; it does not replace system packages. Source `native-env.sh` in each shell. Cloud tasks are already isolated: use this existing checkout rather than creating a worktree.

`npm run dev` serves only the frontend for development. A plain browser has no native SQLite backend and explicitly reports that limitation. Tests inject a separate adapter into a test-only entry point and call the real Rust/SQLite core; there is no browser database fallback in the production bundle.

## Verify

From this repository root (source the cloud native environment first if applicable):

```sh
npm run typecheck
npm run lint
npm test
npm run test:rust
npm run test:e2e
npm run build
npm run desktop:build
```

E2E requires Chromium. This cloud environment uses `/usr/bin/chromium`. On other systems set `PLAYWRIGHT_CHROMIUM_PATH` to a supported local Chromium executable, or adjust the Playwright installation for that development host. E2E starts a test-only local Vite bridge; the installed desktop app does not run an HTTP server. Browser tests use exclusively temporary synthetic SQLite databases.

Native checks directly from the documented Tauri directory:

```sh
cd apps/desktop/src-tauri
cargo test
```

On a configured Windows machine `npm run tauri -- build --features desktop --no-bundle` compiles the native executable. Installer packaging, installer launch, WebView2 keyboard smoke and real Windows print/PDF validation remain Phase 1C gates; a Linux build cannot satisfy them.

## Use the preview

Create a business profile, Party and Items, then open New Sale. Blank Packs bills Qty directly; positive integer Packs bills Packs × Qty. Rates are per final unit. Amounts use checked integer paise and half-up rounding. Save commits the invoice, immutable snapshots, unique FY number, optional initial receipt/allocation and audit event together. Reopen the saved invoice from Sales for its print preview.

F2 focuses Party, Enter from the final rate adds/focuses a row, F8 saves and F9 saves then prints. These proposed shortcuts still need validation in Windows WebView2. Drafts reside separately in SQLite and can be resumed after restart.

Database path is in the OS application-data directory for `in.xlbilling.desktop.preview`, filename `xl-billing-test-profile.sqlite3`. The application has no telemetry, external fonts, remote data store, or runtime network integration. No existing application's data is loaded or migrated.

## Scope and evidence

See [architecture](docs/ARCHITECTURE.md), [owner guide](docs/OWNER_GUIDE.md), [verification](docs/VERIFICATION.md), and [known limitations](docs/KNOWN_LIMITATIONS.md). This is not a GST-compliant tax invoicing release or a full accounting system. General Payment-In/receivables, safe edits/cancellation, automatic backups/validated restore, exports and Windows release checks belong to subsequent approved milestones.
