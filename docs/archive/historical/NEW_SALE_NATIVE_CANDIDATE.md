# New Sale Windows owner-acceptance candidate

19 October 2026, local Windows only. **Ready-for-Owner-Acceptance Candidate; STOP before other screens.** No owner visual approval or production readiness is claimed.

- Branch: `feature/ui-redesign`.
- Built application source: `e07cc808f98ad00d0c15f63d50e2baec9cd0a866` (includes Rate-focus UI `02480d5f8b536b601f830a8fe46f10882127fc69`). Starting tracked tree was clean; both untracked reference folders were preserved without access.
- Verified native-test changes: `b9d0f4e920f1ffaeadef4885f539682df12d1bdc`. Only the two Windows harness files changed; no application/Rust/SQLite/financial/configuration/dependency change requires another application build.
- New EXE: `C:\dev\xl-billing-desktop\artifacts\new-sale-native\e07cc80-20261019-132414\xl-billing-new-sale-test.exe`.
- SHA-256: `b1229263670d16628f794f9a3e1b28c481afae822cfa9a66513b6e5df1f3bb47`.
- Version `0.1.0`, 19,036,672 bytes, unsigned. Debug `desktop,test-support`, embedded frontend, existing `tauri.acceptance.conf.json`; acceptance debugging is on loopback port 9222. This is a test executable, not a customer installer. No installer was built or executed.

## Build and verification

Installed toolchains/dependencies were reused offline. A new dedicated Cargo target protected existing executables. The build completed in 5m45s. TypeScript and the production frontend build passed through Tauri's existing `beforeBuildCommand`; existing non-fatal Zod annotation and 500.97 kB chunk warnings remain recorded, without suppressions or package changes.

```powershell
. .\scripts\local-native-env.ps1
$env:CARGO_TARGET_DIR='C:\dev\xl-billing-desktop\.cache\rate-native-e07cc80'
$env:CARGO_NET_OFFLINE='true'
npm run tauri -- build --debug --features desktop,test-support --no-bundle --config src-tauri/tauri.acceptance.conf.json
```

The executable was copied with no-overwrite protection into the new candidate directory. [Build log](../../../artifacts/new-sale-native/e07cc80-20261019-132414/build.log), [candidate identity](../../../artifacts/new-sale-native/e07cc80-20261019-132414/verified-candidate.json) and [source/frontend/previous-EXE hashes](../../../artifacts/new-sale-native/e07cc80-20261019-132414/source-identity.json) are retained locally. Both previous EXEs still have SHA-256 `daf0670f08fb58d67e3f35aa4d87959462f02558aadb468735c3586ccff57678`; no previous executable or manual test profile was replaced.

```powershell
.\scripts\run-local-windows-acceptance.ps1 -SyntheticOnly -EntryHistoryOnly `
  -ApplicationPath 'C:\dev\xl-billing-desktop\artifacts\new-sale-native\e07cc80-20261019-132414\xl-billing-new-sale-test.exe' `
  -BridgePath 'C:\dev\xl-billing-desktop\apps\desktop\src-tauri\target\debug\billing-bridge.exe' `
  -EdgeDriverPath 'C:\dev\xl-billing-desktop\.cache\windows-tools\xl-edge-driver\msedgedriver.exe'
```

**Actual Windows Tauri/WebView2: 2 PASS / 0 FAIL / 0 BLOCKED / 16 unrelated SKIP.** Windows `10.0.26100`; WebView2 and Microsoft-signed EdgeDriver `152.0.4191.53`. All nine launches selected the same newly created, marked synthetic database; integrity `ok`, foreign-key violations `0`, schema `6`. No dev server/browser bridge counted as native evidence.

The focused scenario proves Tab → Rate automatic five-price opening with Rate retaining focus; mouse and keyboard Use on row 2 without changing row 1; manual/automatic rates; Escape/outside-focus dismissal; ordinary Tab/Shift+Tab/Enter; absent inline History/Parcels/per pack/Last Party rate labels; F8 save and F9 save/print request while prices are open. F8 saved `12765` paise and F9 saved `840` paise; both invoices survived close/restart and reopened from regular Sales. All eight original synthetic invoice snapshots remained unchanged, including cancellation semantics. A six-row owner-review draft was read back, restarted/resumed and displayed with five prices.

F9 replaces only `window.print` in the harness-owned renderer and asserts one print request, avoiding a system print dialog during automation. Restart removes that test replacement. The delivered EXE has ordinary print behavior; system dialog, PDF/physical A4/A5 output remain unverified in this run.

[Native results](../../../artifacts/windows-local-20261019-133122-f8747179c827406b9f71252d03895905/results.json), [exact source/binary/harness/profile identity](../../../artifacts/windows-local-20261019-133122-f8747179c827406b9f71252d03895905/local-run-identity.json), [New Sale screenshot](../../../artifacts/windows-local-20261019-133122-f8747179c827406b9f71252d03895905/native-owner-review-rate-focus.png) and [saved invoice reopened after restart](../../../artifacts/windows-local-20261019-133122-f8747179c827406b9f71252d03895905/native-rate-focus-saved-after-restart.png) were inspected. Independent read-only QA confirmed actual EXE/harness hashes and evidence consistency.

Test-only files changed: `tests/windows/entry-history-acceptance.mjs` extends the existing scenario; `tests/windows/native-acceptance.mjs` adds the correct W3C F9 key. `node --check`, scoped ESLint, Prettier and `git diff --check` passed. Existing successful frontend, Rust, financial, migration, PDF and other native suites were not repeated without a relevant application change.

## Owner launch — one command

Run in PowerShell, then choose **Resume draft**. This profile contains only fictional Windows QA business/masters, ten synthetic invoices and the six-row draft. The native profile marker and database identity were verified; no existing manual profile was reused or reset.

```powershell
& 'C:\dev\xl-billing-desktop\artifacts\new-sale-native\e07cc80-20261019-132414\xl-billing-new-sale-test.exe' --synthetic-profile 'C:\dev\xl-billing-desktop\artifacts\windows-local-20261019-133122-f8747179c827406b9f71252d03895905\synthetic-profile'
```

**One owner action:** review this executable's New Sale appearance and keyboard/mouse workflow, then approve or request changes before Sales UI work. No automatic continuation to another screen.

Remaining release gates: owner visual approval; actual Windows display-scaling matrix; system/physical A4/A5 printing; separately authorized clean installed-shortcut/upgrade/uninstall acceptance in a verified disposable account/VM; signing/security prompts and final release/cutover approval. No installer lifecycle or owner installation changes occurred. No push, merge, deployment, Actions, cloud work or customer-data access occurred.
