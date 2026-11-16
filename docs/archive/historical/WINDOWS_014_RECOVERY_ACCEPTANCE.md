# Windows 0.1.4 recovery acceptance

22 October 2026 (IST). **The bounded no-install recovery milestone passes. Customer installation/release approval remains blocked.** Branch `feature/ui-redesign`; implementation and build source **`5d3bd03b21d626d807855458de5c1a764e78e961`**. Native QA ran at **`f4c2aa5be38eed74f3591621ef1e5c767d3c5230`**, which adds only the owner's two handoff checkpoints to that implementation. Both checkpoints and both untracked reference folders were preserved. Only this chat owned active repository work at final preflight.

The final QA/documentation delivery commit is recorded after commit in local `artifacts/windows-014/candidate-20261021/delivery-identity.json`. No runtime source changed after the build; the remaining QA changes fix the independent Node SQLite reader's long-path handling and permit intervening QA/docs commits while still requiring the exact application digest and EXE hash.

## Reproduced cause and fix

Before application changes, fresh marked synthetic profiles reproduced both failures in the frozen 0.1.3 EXE:

- Deep generated restore path: [native report](../../../artifacts/windows-013/native-1792596022031/results.json), [log](../../../artifacts/recovery-native-before-deep.log).
- Restored restart automatic backup: [native report](../../../artifacts/q13-mvi9fc2v/results.json), [log](../../../artifacts/recovery-native-before-startup.log). Its explicit automatic-backup assertion returned FAIL/exit 1; the historical failure is retained.

[Raw bundled SQLite diagnostics](../../../artifacts/raw-path-44914066-d18b-4b1f-a8b7-faca10ac369a/raw-sqlite-errors.json) captured **SQLite 3.50.2, result/extended code 14 (`SQLITE_CANTOPEN`), `sqlite3_system_errno = 3`**, "unable to open database file". Windows error 3 is "The system cannot find the path specified." A 295-character ordinary filename failed despite existing and being readable through Rust; the same canonical `\\?\` filename succeeded. Selecting `win32-longpath` alone without the canonical prefix still failed. An ordinary long `VACUUM INTO` target failed with the same extended/OS error. The previous generic permissions message hid this path failure.

The fix retains canonical extended Windows filenames and uses SQLite's normal-locking `win32-longpath` VFS for persistent/read-only opens, including profile verification and upgrade snapshots. Snapshot targets remain bound SQL parameters. Repeated restores reuse the verified sibling container instead of adding another `restored-workspaces` level. Tampered identities or links cannot authorize container reuse.

Restored identity and pristine manifest are verified **before writes**. Opening a restored business now requires a flushed, hashed, integrity-verified automatic safety snapshot made with the clone open read-only. Failure keeps the existing backend/selection and pristine clone intact; resolving that failure permits retry of the same confirmed copy. The verified status is carried into activation, and a fresh automatic snapshot is verified on restart. Failure messages include remediation; Settings displays failed automatic protection outside collapsed Technical Details. An original backup cannot be activated or modified as a working workspace.

No financial domain calculations, schema migration, IPC contract, invoice numbering policy or printing logic changed. Existing transaction, immutable snapshot, checksum and no-overwrite safeguards remain authoritative.

## Separate candidate and source identity

| Property                  | Verified value                                                                                                   |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Archived EXE              | [XL-Billing-Recovery-0.1.4.exe](../../../artifacts/windows-014/candidate-20261021/XL-Billing-Recovery-0.1.4.exe) |
| Product/file version      | 0.1.4 / 0.1.4                                                                                                    |
| Size                      | 15,128,576 bytes                                                                                                 |
| SHA-256                   | `8c9099b3600e1317bce4c2e7acff27dca37e8f00885b970a382a289f697ac9d3`                                               |
| Authenticode              | **NotSigned**                                                                                                    |
| Application-source digest | `d44687970106f63093088fb48a6453bb05365e69b3de5b2af3b91370401d8380`                                               |
| Release features          | `default`, `desktop`; no `test-support` or acceptance build configuration                                        |
| Application identifier    | Unchanged: `in.xlbilling.desktop.preview`                                                                        |
| Installer                 | **Not built or executed** for 0.1.4                                                                              |

[Manifest and per-file source hashes](../../../artifacts/windows-014/candidate-20261021/identity.json), [build recipe](../../../artifacts/windows-014/candidate-20261021/BUILD.txt), [build log](../../../artifacts/windows-014/candidate-20261021/build.log), [Windows metadata/signature inspection](../../../artifacts/windows-014/candidate-20261021/artifact-verification.json). This is one distinct archive; nothing overwrote the frozen 0.1.3 files. Their rechecked SHA-256 values remain:

- EXE: `a1529d70680563e200945d4426d82734f292e0b1a87d14f3ed02c2eb0ae6ba65`.
- NSIS: `52cbc01e8c098c4ce31bda4a31446b2ec48e9a563b522c3d6c5d005ff0a953e7`.

Exact successful build from source `5d3bd03` (offline Rust dependencies, process-local temporary folders):

```powershell
. ./scripts/local-native-env.ps1
$env:CARGO_NET_OFFLINE='true'
$env:TEMP=Join-Path (Get-Location) 'artifacts/path-test-temp'
$env:TMP=$env:TEMP
npm run tauri -- build --features desktop --no-bundle
```

Optimized release build completed in 4m37s with exit 0, including TypeScript/Vite build. Existing nonfatal third-party annotation/chunk-size warnings remain. Version metadata in package/lock, Cargo/lock and Tauri is consistently 0.1.4.

## Actual native results

[Final raw report](../../../artifacts/windows-014/native-1792610341189/results.json), [independent read-only assessment](../../../artifacts/windows-014/native-1792610341189/independent-assessment.json), [execution log](../../../artifacts/windows-014/native-recovery-after-fix-reader-retry.log), [15-PNG gallery](../../../artifacts/windows-014/native-1792610341189/review.html).

**7 PASS / 0 FAIL in the executed bounded native cases; four normal exit-0 closes and zero recorded uncaught renderer errors.** These are the actual archived desktop-only production EXE, native Tauri IPC and SQLite. Each run owns fresh marked synthetic databases, selection location and WebView2 cache. APPDATA/LOCALAPPDATA/TEMP/TMP are redirected for the child process only. No browser test bridge or normal owner profile was used.

| Check                                                      | Result                      | Evidence                                                                                                                                                                                                          |
| ---------------------------------------------------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deep generated restore and activation                      | PASS                        | Original long-root scenario; restored database ordinary filename is 267 characters; startup snapshot targets are longer                                                                                           |
| Startup safety failure/refusal/retry                       | PASS                        | Controlled regular-file blocker in the disposable clone's backup directory; actionable error, unchanged old active workspace/selection and pristine copy; remove only owned blocker and retry same confirmed copy |
| Verified backup before activation and after restart        | PASS                        | Both manifests revalidated; independent file hash/length, SQLite integrity `ok`, zero FK violations                                                                                                               |
| Repeat restore does not nest                               | PASS                        | Another restore is a distinct sibling; active workspace remains unchanged                                                                                                                                         |
| Fictional import, approvals and idempotency                | PASS                        | Independent debt approval/revalidation, source checksum rejection and same-profile reimport; no duplicated invoices/receipts/openings                                                                             |
| Draft/F8/save/replay and saved snapshots                   | PASS                        | Restart recovery, exact rate/received values, one new number, successful draft clearance; historical snapshots preserved                                                                                          |
| Receipts, allocations, historical dates and reconciliation | PASS                        | Exact paise below; source-date historical sales, non-cash adjustment excluded from receipts                                                                                                                       |
| Backup/corruption/original preservation                    | PASS                        | Two unique verified manual backups; corrupted extra copy rejected; four protected backup files, original and inactive imported database and source JSON rehashed unchanged                                        |
| Restart and workspace identity                             | PASS within explicit launch | Correct saved identity/pointer and all 27 table fingerprints preserved; explicit profile launch does not certify ordinary installed shortcut selection                                                            |

Both automatic snapshot databases are 380,928 bytes, schema 6, SHA-256 `3cb8a28559e2abdcea14b47d5f5a3a4bc02ebcf519eb0d4df93881bad8818e82`. Their distinct directories and manifests are in the raw report and independent assessment.

The actual native command used these process-local settings:

```powershell
$env:XL_WINDOWS_ACCEPTANCE_SYNTHETIC='1'
$env:XL_NATIVE_RECOVERY_ONLY='1'
$env:XL_NATIVE_RECOVERY_DEEP='1'
$env:XL_RECOVERY_CANDIDATE_MANIFEST='C:\dev\xl-billing-desktop\artifacts\windows-014\candidate-20261021\identity.json'
$env:XL_CANDIDATE_APPLICATION='C:\dev\xl-billing-desktop\artifacts\windows-014\candidate-20261021\XL-Billing-Recovery-0.1.4.exe'
$env:XL_CANDIDATE_SHA256='8c9099b3600e1317bce4c2e7acff27dca37e8f00885b970a382a289f697ac9d3'
$env:XL_CANDIDATE_SOURCE_REVISION='f4c2aa5be38eed74f3591621ef1e5c767d3c5230'
node tests/windows/owner-candidate-acceptance.mjs
```

The source-revision setting above identifies that executed run. Future QA must supply its live HEAD and pass the unchanged application digest and pinned EXE hash; intervening commits may affect only docs/Windows QA.

## Exact reconciliation

Only the known fictional source was used, unchanged SHA-256 `4fd4f99210afa0601e7ac8f7c45cdbe4e1d5da5df5d255f4c5928152441a3743`. Source date 2026-10-09, cutoff 2026-10-10; independent opening is explicitly approved debt outside imported invoices.

| Integer paise                        | Active sales |      Cash | Non-cash adjustment | Invoice debt | Independent opening debt | Outstanding |
| ------------------------------------ | -----------: | --------: | ------------------: | -----------: | -----------------------: | ----------: |
| Initial import                       |      1200000 |    300000 |              100000 |       800000 |                   250000 | **1050000** |
| New sale 12345, initial receipt 2345 |      1212345 |    302345 |              100000 |       810000 |                   250000 | **1060000** |
| Mixed receipt 9000                   |      1212345 |    311345 |              100000 |       805000 |                   246000 | **1051000** |
| Restored and restarted               |    identical | identical |           identical |    identical |                identical | **1051000** |

Mixed receipt allocations: 5000 to LEGACY-ACTIVE-1 and 4000 to the independent opening. Final invoice balances `595000 + 200000 + 10000 = 805000`; plus opening `246000 = 1051000`. Invoice cash allocations `307345` plus opening cash `4000 = 311345`. Non-cash settlement discount `100000` is excluded from receipts. One cancelled invoice contributes no active debt.

Independent final SQLite inspection confirms four invoice headers, three receipts, one opening, one adjustment, zero drafts, ten audit events and all 27 saved table fingerprints. New number `XL/2026-27/000001` remains unique; XL next sequence is 2, separate LEGACY next sequence remains 1. Read-only inspection preserved the database bytes.

## Focused source checks and retained failures

These checks were executed during this milestone, before the final documentation resume. They are not historical broad-suite reruns. Rust behavior tests preceded the version-only 0.1.4 metadata bump; the release/native tests above used the final 0.1.4 source.

| Command/check                                                                                                                                              | Result                                                                                                                                                                                          |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cargo test --locked --offline --manifest-path apps/desktop/src-tauri/Cargo.toml --test backups --test profile --test workspace_tools -- --test-threads=1` | **30 PASS**: 14 backup, 7 profile, 9 workspace; [log](../../../artifacts/recovery-targeted-rust.log)                                                                                            |
| `cargo test --locked --offline --manifest-path apps/desktop/src-tauri/Cargo.toml --test recovery_paths -- --test-threads=1`                                | **5 PASS**: >267-character and >1040 UTF-8-byte Unicode paths, sibling/identity guard, atomic failure/retry, actionable error; [log](../../../artifacts/recovery-path-regressions-verified.log) |
| `npx vitest run apps/desktop/src/features/settings/LocalBackup.test.tsx`                                                                                   | **9 PASS**, including visible automatic-failure status with Technical Details closed                                                                                                            |
| `npm run typecheck`, `npm run lint`, `npm run test:architecture`                                                                                           | PASS; architecture **8/8** and source boundaries                                                                                                                                                |
| `cargo clippy --locked --offline --manifest-path apps/desktop/src-tauri/Cargo.toml --all-targets -- -D warnings`                                           | PASS; [log](../../../artifacts/recovery-clippy.log)                                                                                                                                             |
| `cargo fmt --manifest-path apps/desktop/src-tauri/Cargo.toml --check`, scoped Prettier and `git diff --check`                                              | PASS                                                                                                                                                                                            |
| Final QA-only edits: scoped ESLint/Prettier, Node syntax and report/link checks                                                                            | PASS; recorded with delivery evidence                                                                                                                                                           |

Whole-file Prettier checks on the two living handoffs still report **FAIL: inherited extra blank lines**, independently reproduced against pre-edit HEAD `f4c2aa5`. Their original content was preserved exactly apart from line-ending normalization; the new milestone paragraphs pass scoped formatting. This documentation-only formatting debt does not affect the native result.

The manually ignored raw diagnostic was explicitly executed with `--test recovery_path_diagnostics -- --ignored --nocapture --test-threads=1`; it is not silently counted as five regression tests. Initial diagnostic assumption and compile errors were corrected and their logs retained. The first new-EXE attempt passed five cases and reached successful restore/failure-retry behavior, then **failed in the independent Node SQLite fingerprint reader** on the same long ordinary path: [raw failed run](../../../artifacts/windows-014/native-1792610216377/results.json). Namespacing that read-only QA filename fixed the reader. The same archived EXE, without rebuilding, then passed the final run. No failed raw report was rewritten or relabelled.

Screenshots capture actual native scrolled states and were inspected. Some captures do not include the asserted error or report totals in the visible viewport; native assertions, exact DTOs, manifests and read-only fingerprints establish those results. No new multi-screen visual/DPI acceptance is claimed.

## Remaining gates and one next task

- **BLOCKED / NOT RUN:** clean installation, 0.1.1 upgrade, uninstall/reinstall preservation, ordinary installed shortcut selection, fresh Windows prerequisites/security/SmartScreen. No verified authorized disposable Windows VM/spare machine was available; no NSIS was executed. 0.1.4 currently has no installer.
- **SKIPPED:** printing, Windows pickers, actual OS DPI/scaling matrix and unrelated full financial/migration suites. No Windows configuration, owner installation, real business files, backups or reference folders were accessed or changed.
- **Limit:** tested generated/local/Unicode paths do not certify every Windows filesystem, network share, per-component limit or maximum extended path. Same-copy retry is verified for the preactivation safety-backup failure; a later working-open/publication failure may require a fresh restore, while the old active workspace remains protected.
- **Unsigned preview:** this is recovery QA evidence, not customer cutover approval. No updater, signing, push, merge, installer execution or deployment occurred.

**ONE NEXT TASK:** arrange an explicitly authorized disposable Windows 10/11 VM or spare machine for installed-lifecycle/security/data-preservation acceptance; prepare its distinct 0.1.4 NSIS from this verified source as part of that bounded task. Never use the owner's existing installation.
