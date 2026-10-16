# Architecture maintenance verification

Base: `9247fcb69489fd4e6cb70f3c17e7a19716c196f6` on `feature/desktop-billing-phase1a`. Review branch: `feature/repository-architecture-agents`. Final application, capability and test source: `7e7c1faa27e441203b7da2de0bb5f6e199a0bce2`. Subsequent documentation/evidence commits do not change the application or test harness. All records and profiles are synthetic.

This report records local and fresh Windows execution on 16 October 2026. **Automated acceptance: PASS.** The Draft PR records the final head SHA. Historical Phase 1A artifacts remain unchanged; all new Windows results below identify their exact tested source.

## Changes and independent review

- Split the 910-line app shell and 907-line invoice editor into feature views and focused lifecycle hooks. Shell/editor coordination remains explicit; draft queues, idempotency, keyboard order and post-save busy release remain intact.
- Split the 566-line Rust application module into concrete services and SQL read/write helpers. Neutral contracts retain compatible public exports. One Immediate transaction still owns numbering, snapshots, initial receipt/allocation, audit and matching draft clearance.
- Partitioned the stylesheet into eight ordered modules and extracted persisted invoice markup into `InvoiceDocument`. Independent source comparison found all 32 SQL expressions, DTO fields/serialization, ordered CSS rules and invoice markup equivalent to baseline after whitespace/comment normalization.
- Added late-transaction rollback, corrupt-snapshot, lifecycle/close, Unicode compatibility and architecture-boundary regressions. Frontend notes validation now preflights Rust's existing 4,000 UTF-8-byte limit while retaining its existing 2,000 UTF-16-unit editor limit; it never truncates customer data.
- Removed five verified unused dependencies and misleading unused generator configuration. Added a portable test server launcher and executable source-boundary checks. Updated agent navigation and optional future AI contracts; no AI provider/runtime/API was added.

An independent specialist reviewed the source and updated [the prioritized audit](REPOSITORY_AUDIT.md). Its source review is separate from the execution evidence below.

## Executed local checks

| Check                                                                                                                 | Result                                                                                                                                         |
| --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`, `npm run lint`                                                                                   | PASS                                                                                                                                           |
| `npm test`                                                                                                            | PASS: 34 frontend tests, seven files                                                                                                           |
| `npm run test:architecture`                                                                                           | PASS: seven guard/SDK regressions; 28 production TypeScript modules and Rust domain checked                                                    |
| `cargo test --locked --manifest-path apps/desktop/src-tauri/Cargo.toml`                                               | PASS: 22 integration tests; no skipped/ignored integration tests                                                                               |
| `cargo clippy --locked --manifest-path apps/desktop/src-tauri/Cargo.toml --all-targets --all-features -- -D warnings` | PASS                                                                                                                                           |
| `cargo fmt --manifest-path apps/desktop/src-tauri/Cargo.toml --check`                                                 | PASS                                                                                                                                           |
| `npm run test:e2e`                                                                                                    | PASS: nine browser-to-Rust/SQLite tests, including keyboard entry, restart, incomplete draft recovery, Unicode compatibility, and A4/A5 layout |
| `npm run build`, `npm run desktop:build:test`                                                                         | PASS: production frontend and embedded Linux Tauri executable                                                                                  |
| `npm run test:native`                                                                                                 | PASS after reviewed namespace escalation: actual Linux Tauri business setup through IPC, SQLite integrity, one audit event                     |
| `npm run format:check`, `git diff --check`                                                                            | PASS                                                                                                                                           |

Local host: Debian Linux x86_64, Node 24, Rust 1.96.0, system Chromium for browser integration, WebKitGTK for native smoke. The initial native launch failed because the default command sandbox denied `bwrap` UID mapping; it was not an application failure. The approved isolated namespace rerun passed. Rollup emitted dependency annotation-removal notices during the build; build and verification completed successfully.

Browser integration uses the explicit test bridge and is not native Windows evidence. Generated local reports/screenshots/PDFs were retained outside the checkout under `/workspace/artifacts/architecture-refactor-local`; tracked historical evidence was restored. CI uploads reproducible fresh browser and Windows evidence.

## Confirmed native close defect and correction

The first fresh Windows run at `4e70dc6` passed 12 checks, including 1/5/40-item keyboard entry and all six PDFs, then failed the stronger normal-close assertion. The process remained alive before cleanup. Its driver log recorded `window.destroy not allowed`: the installed Tauri SDK completes an allowed close listener through `destroy()`, but the main-window capability granted only `allow-close`. Earlier acceptance cleanup could hide this failure. [Before-fix evidence](evidence/architecture-refactor/close-before-fix.json) retains the actual failure and log identity.

The correction grants only `core:window:allow-destroy` to the existing main window. Draft flushing, dirty/busy checks, financial behavior and process handling remain unchanged. A regression using the real installed SDK failed before the correction, passed afterward, and includes a missing-permission negative control plus prevented-close coverage. No forced process termination or relaxed native assertion was introduced.

## Fresh Windows and CI results

Tested source: `7e7c1faa27e441203b7da2de0bb5f6e199a0bce2`. [Quality CI](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/38838963627) **PASS**: Linux core/web, all nine E2E tests, and optimized Windows desktop build. [Native Windows workflow](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/38838963624) **PASS**: architecture checks, native Clippy/format, 22 Rust integration tests plus one Windows export guard, actual GUI acceptance, and separate owner executable build.

Actual native GUI execution: 02:13:53–02:14:50 UTC, GitHub-hosted Windows build `10.0.26100.0`, signed Microsoft WebView2/EdgeDriver `154.0.4258.62`. [Platform identity](evidence/architecture-refactor/platform.json), [all assertions](evidence/architecture-refactor/results.json), [independent PDF results/hashes](evidence/architecture-refactor/pdf-verification.json).

| Native check                                                                 | Result                                                                                                                |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Actual Tauri GUI/IPC; fresh synthetic profile                                | PASS                                                                                                                  |
| Keyboard-only 1/5/40-item entry, focus, repeated F8, exact Rust totals       | PASS                                                                                                                  |
| Validation and saved-snapshot restart                                        | PASS                                                                                                                  |
| 1366×768 and 1920×1080 layout/Unit bounds                                    | PASS                                                                                                                  |
| Valid and incomplete draft close, clean exit, restart, recovery and issue    | PASS: both owned processes exited with code zero, no signal, before cleanup; IDs/times retained in `normalCloseExits` |
| Isolated Unicode native masters, GUI save, snapshots, print text and restart | PASS                                                                                                                  |
| A4/A5 Windows WebView2 PDF output                                            | PASS: six standard PDFs plus isolated compatibility A4 PDF                                                            |
| Independent Poppler inspection of six Windows standard PDFs                  | PASS: dimensions, all rows once, totals/received/balance, margins, repeated headings, no application chrome           |

**15 native checks passed; zero failed, blocked or skipped.** The six standard PDFs were exported through W3C Print Page on the actual Windows WebView2. One/five rows occupy one page; 40 rows occupy three A4 or four A5 pages. Inspection read the downloaded Windows files without regenerating PDFs. Native desktop screenshots and rendered A5/compatibility PDF samples were visually inspected. The separate compatibility output is not an automated certification of every script/font/printer combination.

## Owner test executable

[Download the unsigned Windows test executable](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/38838963624/artifacts/12020755608). Source: `7e7c1fa`; embedded frontend, desktop feature only, no acceptance command or debugging endpoint. This is a test executable, not an installer or production release. Size: 15,823,360 bytes. SHA-256:

```text
8668de27d5f508cd1b131e123b0286255cb3eb11b6f99398c2ca3ce0c9e14618
```

The downloaded executable matches the workflow checksum and contains neither the acceptance PDF command nor the acceptance debugging arguments. [Build identity](evidence/architecture-refactor/owner-BUILD.txt) and [checksum](evidence/architecture-refactor/owner-SHA256SUMS.txt) are retained. Follow the synthetic-only [owner checklist](../tests/windows/OWNER_TEST.md); owner-device launch and printer acceptance are still required.

## Remaining risks and owner gates

- Windows 10/11 owner device, display scaling/fonts/security prompts, system Print/Save & Print/Microsoft Print to PDF dialogs, and physical A4/A5 printers require owner access. Automated WebView2 PDF export does not establish these routes.
- No installer, backup/restore, live-use approval or real-data migration is provided. The workflow's unsigned executable is for synthetic owner testing only.
- Large-data startup/search/refresh and synchronous native-handler responsiveness remain unmeasured. Manual TS/Rust contract parity, master-text length-unit differences and last-rate same-timestamp ordering remain documented follow-ups in the audit.
- No merge, deployment, Phase 1B business feature, legacy repository write or AI-provider connection is part of this branch.
