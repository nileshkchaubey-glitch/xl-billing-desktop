# Windows 0.1.2 owner-review candidate

21 October 2026. **READY for bounded owner review; NOT customer installation or pilot approval.** Local branch `feature/ui-redesign` matched requested clean HEAD `e15bbe0baec1dca45ae03f646e280802b9fc49a5`; one worktree and no competing active editor. Both untracked reference directories are preserved.

**Exact application/build source: `98a361b321e1c2a0b240552cacfd19dfc4bd4f9b`.** This commit changes only five version metadata files from 0.1.1 to 0.1.2. Dashboard and Offline Smart Item Search are the already-completed implementation; application source/contracts/migrations match the requested base exactly. The later QA/report commit is recorded in [delivery identity](../../../artifacts/windows-012/release-20261021-091450/delivery-identity.json).

## Artifacts and source identity

Artifacts are separate from every frozen 0.1.1 candidate, installer, profile and backup. Both PE product/file versions are **0.1.2**, both Authenticode results **NotSigned**.

| Artifact                                                                                                          |    Bytes | SHA-256                                                            |
| ----------------------------------------------------------------------------------------------------------------- | -------: | ------------------------------------------------------------------ |
| [Production EXE](../../../artifacts/windows-012/release-20261021-091450/candidate/XL-Billing-0.1.2-x64.exe)       | 14940160 | `c8669e31c9d0c412e04a9f5131c2a4bfb8fd9ff1e3bf46f55b8e89e69732b8f9` |
| [NSIS installer](../../../artifacts/windows-012/release-20261021-091450/candidate/XL-Billing-0.1.2-x64-setup.exe) |  3604214 | `debfe4a257ca332cb1f379913c2b406a4453e02bab9bf271e751a9b84153a6fe` |

[Build instructions](../../../artifacts/windows-012/release-20261021-091450/candidate/BUILD.txt), [SHA256SUMS](../../../artifacts/windows-012/release-20261021-091450/candidate/SHA256SUMS.txt), [artifact manifest](../../../artifacts/windows-012/release-20261021-091450/artifact-manifest.json) and [independent byte/PE/feature verification](../../../artifacts/windows-012/release-20261021-091450/artifact-verification.json) are local. The application is AMD64; NSIS uses an x86 launcher stub with the generated package `ARCH=x64`, which is distinct from the payload architecture.

Production build uses **`desktop`**, no `test-support` or acceptance configuration. Release Cargo fingerprints show `default, desktop`; acceptance-print, fixed debug-port and test-bridge markers are absent from the application bytes in both ASCII and UTF-16 scans. The unchanged identifier is **`in.xlbilling.desktop.preview`**. Native QA binds all **136 application source files** to digest **`43981f48e330fa5e267e60401556a258c6fa00d9b596a3b8f5f07b527e188ab2`**.

The canonical frozen 0.1.1 EXE (`43342595…d1a0e`) and installer (`79aabc33…e0ce`) were independently rehashed unchanged. Pre-existing generated release EXE/installer files were copied into this run's preservation directory before building; no installed program or existing business profile was opened or replaced.

## Exact build commands and resolved packaging failure

From the repository, with the existing local toolchain:

```powershell
. ./scripts/local-native-env.ps1
npm run tauri -- build --features desktop --config src-tauri/tauri.windows-beta.conf.json --bundles nsis
# Release compilation succeeded; restricted-environment NSIS download DNS failed.
# Bundle-only retry using the existing user-local NSIS cache; no recompile:
npm run tauri -- bundle --config src-tauri/tauri.windows-beta.conf.json --bundles nsis
```

The initial command completed TypeScript/Vite and optimized Windows release compilation, then failed resolving the NSIS download host. The bundle-only retry succeeded using the existing local compiler cache, without executing an installer or changing TLS/checksum policy. [Initial build log](../../../artifacts/windows-012/release-20261021-091450/release-build.log) and [successful packaging retry](../../../artifacts/windows-012/release-20261021-091450/bundle-only-retry.log) are retained.

Nonfatal warnings: existing Zod annotations and a 534.77 kB JS chunk; retry also reported that the already-patched bundle marker could not be found again. This is recorded as an **updater/package-verification limitation**, not silently ignored or evidence that updating works. No updater exists or was activated. NSIS payload extraction was **SKIPPED** because no available verified extractor was found; no payload-byte or installed-lifecycle PASS is inferred from successful packaging.

## Fresh verification

| Check                                                | Final result                              | Evidence and scope                                                                                                     |
| ---------------------------------------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| TypeScript                                           | **PASS**                                  | `npm run typecheck`                                                                                                    |
| Architecture                                         | **8 PASS**, source boundaries PASS        | 50 production TypeScript modules and Rust-domain guard                                                                 |
| Focused React                                        | **110 PASS / 11 files / 0 FAIL / 0 SKIP** | Search, lookup/popup, editor lifecycle/history/quick-create, Dashboard periods/comparison                              |
| Focused Rust                                         | **11 PASS**                               | Nine report/Dashboard finance regressions and two imported-history Dashboard cases; 17 unrelated import cases filtered |
| Frontend build and Windows release compile           | **PASS**                                  | Production assets embedded in the new EXE                                                                              |
| NSIS packaging/metadata/hash/version/unsigned review | **PASS within static scope**              | No installation or payload extraction                                                                                  |
| Exact production EXE native acceptance               | **8 PASS / 0 FAIL**                       | Actual embedded Tauri/WebView2 and SQLite; three normal exit-zero closes                                               |
| Scoped ESLint/Prettier, Rustfmt and diff checks      | **PASS**                                  | New native harness and version/report files; independent read-only review found no blocker                             |

[Frontend commands, counts and log hashes](../../../artifacts/windows-012/qa-frontend/summary.json) distinguish fresh checks from [retained full-suite evidence](../../../artifacts/windows-012/qa-frontend/retained-evidence.json). Historical **217 React / 37 files** and **141 Rust / one intentional performance ignore** are not claimed as fresh reruns. Broad financial, browser, migration, installer and print suites were not repeated.

Fresh Rust commands:

```powershell
cargo test --locked --offline --manifest-path apps/desktop/src-tauri/Cargo.toml --test finance_regressions -- --test-threads=1
cargo test --locked --offline --manifest-path apps/desktop/src-tauri/Cargo.toml --test unified_legacy dashboard_ -- --test-threads=1
```

The imported-history pair initially failed publishing its disposable profile under the long restricted sandbox TEMP path; it passed with a shorter **process-local** TEMP/TMP inside the new evidence directory. [Initial failures](../../../artifacts/windows-012/release-20261021-091450/rust-imported-dashboard.log) and [successful focused rerun](../../../artifacts/windows-012/release-20261021-091450/rust-imported-dashboard-short-temp.log) remain intact. No migration, permissions, normal-profile setting or application code was changed to obtain the pass.

## Actual native EXE coverage

[Final native report and full source manifest](../../../artifacts/windows-012/native-1792575136983/results.json) bind the exact archived EXE hash to the build source. [Reusable harness](../../../tests/windows/owner-candidate-acceptance.mjs) requires synthetic opt-in, expected source and hash. Every run creates a new marked zero-byte SQLite file; production startup performs normal schema initialization. There is no browser test bridge, Vite server or direct test SQL.

This is **instrumented exact-production-EXE evidence**: process-local WebView2 arguments expose a temporary loopback CDP endpoint and select a separate new WebView2 cache. Neither debugging configuration nor a test feature was shipped in the artifact. It is not ordinary-shortcut, clean-install or security-warning evidence.

The eight completed checks establish:

1. First-run business setup through the actual GUI, exact isolated database path, schema 6, integrity `ok` and zero foreign-key violations.
2. Dashboard navigation and exact historical balances; a cancelled invoice remains visible but contributes neither active debt nor rate recommendations.
3. Exact, prefix and typo queries; `250ml`, `500ml`, `250g` remain separate and `2500ml` finds none. Searching/Escape does not choose an Item or issue an invoice. Explicit Enter and Tab choose the existing ID; Shift+Tab moves backwards safely.
4. Automatic last Party rate, five Party+Item prices, exclusion of another Party/cancelled rates, visible Rate-focus popup, explicit Use and manual override.
5. Normal close and EXE restart preserve exact persisted draft, Item identity, quantity 2, manual rate `8888` paise, received `5000` paise and note. No invoice is issued by recovery.
6. F8 issues exactly invoice `XL/2026-27/000008`; immutable snapshot total **17776**, cash receipt **5000**, invoice balance **12776** paise. Prior saved summaries are unchanged; same-key replay and repeated F8 create no duplicate.
7. Party outstanding **18776** plus other Party debt **9000** equals **27776** paise. Dashboard shows **₹177.76 Sales / ₹50.00 received / ₹277.76 due**, matching the authoritative Reports response.
8. First verified backup through real native IPC, remembered destination, actual Settings one-click repeat, distinct snapshots, original backup bytes preserved, valid manifest, saved invoice/draft clearance/backup preference retained after another restart. First-use Windows picker, restore/import and installed selection are not recertified by this check.

The first native run stopped at the New Sale button's F2-inclusive accessible name; the second stopped at exact label matching on the populated wrapped Notes textarea after restart. **Test selectors only** were corrected. Original reports remain at `native-1792574823219` and `native-1792574961156`; the final eight-case run passed without changing the candidate. No production defect or financial correction was needed.

Actual [display probe](../../../artifacts/windows-012/native-1792575136983/display.json): Windows build 26100, **100% / 96 DPI**, accessibility text **129%**, 1920×1080 monitor; application client **1366×768 physical pixels**, renderer **1060×596 CSS / DPR ≈1.29**. No resizing simulation or display setting change. This does not certify Windows 125% scaling or a new multi-viewport matrix.

Actual screenshots were inspected: [Dashboard](../../../artifacts/windows-012/native-1792575136983/dashboard-after.png), [typo/size lookup](../../../artifacts/windows-012/native-1792575136983/search-typo-250ml.png), [five-rate popup](../../../artifacts/windows-012/native-1792575136983/party-rate-history.png), [recovered draft](../../../artifacts/windows-012/native-1792575136983/draft-recovered.png), [saved A5 preview](../../../artifacts/windows-012/native-1792575136983/saved-invoice.png), [Settings backup](../../../artifacts/windows-012/native-1792575136983/backup-settings.png). Actions remain accessible with page scrolling; the rate popup has its bounded scroll area. A5 is visibly the saved-preview default. No print job, PDF generation or printer configuration was needed; owner-accepted sizing is preserved, physical HP testing remains deferred.

## BLOCKED, SKIPPED and release risks

- **BLOCKED (4):** 0.1.2 clean installation, genuine **0.1.1 → 0.1.2** upgrade/data preservation, uninstall/reinstall and SmartScreen/security-prompt acceptance. [Fresh environment inspection](../../../artifacts/windows-012/release-20261021-091450/disposable-environment.json) establishes no usable authorized disposable account/VM; account/CIM enumeration was unavailable, not proof that no VM exists. Windows Sandbox is absent. The existing 0.1.1 authorization does not authorize changing that installation now.
- **SKIPPED:** NSIS payload extraction, new full financial/frontend/browser suites, F9/system printing/Microsoft Print to PDF, fresh restore/import GUI and OS125. Relevant prior evidence retains its original source/platform limits; no invented PASS.
- Same identifier/per-user scope is intentionally retained. Starting this standalone EXE without its explicit disposable-profile arguments can select an existing workspace; **do not launch it against the owner's default profile or run the installer on that PC**.
- Preinstalled WebView2 Evergreen and VC++ 2015–2022 x64 runtimes remain prerequisites (`webviewInstallMode=skip`). Both artifacts are unsigned; warnings, antivirus behavior and clean-OS prerequisite handling remain unaccepted. Updates, signing, cloud backup, Sheets, password and AI features were not activated.
- Static [generated NSIS source](../../../artifacts/windows-012/release-20261021-091450/generated-installer.nsi) retains downgrade refusal and the standard **Delete app data** uninstall checkbox. If selected outside update mode it removes Roaming/LocalAppData business roots. It must remain unchecked in preservation QA. No unconditional data-preservation guarantee follows from this source review; never test it against owner data.

**ONE recommended next action:** run clean-install/security and genuine 0.1.1→0.1.2 preservation acceptance in a disposable Windows VM using the exact archived hashes, before any customer installation. Owner visual review/pilot approval remains a separate gate. No push, merge, Actions, deployment, owner installation, account/security/display/printer change or customer-data access occurred.
