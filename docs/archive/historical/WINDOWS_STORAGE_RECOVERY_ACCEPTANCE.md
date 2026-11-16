# Windows storage-failure recovery acceptance

21 October 2026, `feature/ui-redesign`, starting verified HEAD `6708e8b6cd3daa488c2d7861c2b961befc9b0ac3`. Tracked tree was clean; no other active local Codex owner was found. Both untracked reference folders and the completed installed-application evidence are preserved. This milestone adds tests only, with a `#[cfg(test)]` module registration; production financial logic, IPC, schema, UI and frozen 0.1.1 binaries are unchanged. Final local commit identity is recorded in [delivery identity](../../../artifacts/storage-recovery-20261021-011536/delivery-identity.json).

## Results and evidence boundary

| Check                                                                       | Result             | Actual execution                                                                                                                   |
| --------------------------------------------------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| SQLite disk-full during invoice save, rollback and retry                    | **PASS**           | Windows x64 production Rust Backend with bundled SQLite; real `SQLITE_FULL` from a per-connection page ceiling, not a mocked error |
| Backup destination denied, preservation and retry                           | **PASS**           | Actual Windows `ERROR_ACCESS_DENIED (5)` on a newly created disposable folder only                                                 |
| Backup destination unavailable, preservation and retry                      | **PASS**           | Actual missing local destination; successful retry after creating that folder                                                      |
| Editor input/draft/error/F8 retry and duplicate-save protection             | **PASS — 2 cases** | React with mocked API: locked-save baseline and disk-full error                                                                    |
| Backup last-success/error/location/retry and duplicate-operation protection | **PASS — 3 cases** | React with mocked API: full, denied and unavailable destination errors                                                             |
| Existing missing-destination/restart regression                             | **PASS — 1 case**  | Existing `workspace_tools` Rust test on Windows                                                                                    |
| TypeScript, architecture, scoped lint/format and diff checks                | **PASS**           | Typecheck; eight architecture guard tests plus source boundaries; scoped ESLint/Prettier; Rustfmt; whitespace checks               |

**Final distinct recovery cases: 3 native Rust + 5 mocked React + 1 reused Rust PASS; 0 unresolved FAIL; 0 BLOCKED within this bounded test scope.** Unselected cases were filtered, not passed: 19 in the three-case Rust run, 15 in focused React, eight in the existing integration test. A later disk-full-only run passed the strengthened exact-count assertions, with 21 unrelated Rust cases filtered.

The native results are **actual Windows Rust/SQLite/filesystem evidence, not Tauri GUI/IPC-under-fault evidence**. The UI assertions are explicitly mocked; [focused frontend results](../../../artifacts/storage-recovery-20261021-011536/frontend-results.json) record their exact commands and outcomes. No installed application, installer, print job, real customer profile or account change was needed. These tests do not certify a physically exhausted/removable drive, network loss, abrupt power failure or arbitrary long backup destinations. Such hardware/disruption tests were not run; C: was never filled and networking was not changed.

## Verified invariants

The disk-full fixture first saves a prior invoice/receipt and the pending draft. A connection-local TEMP trigger runs at final matching-draft deletion. A unique sentinel dry-run under the **same page ceiling** proves that invoice header, lines, receipt, allocation, revision and both financial audit writes fit and reach that stage. The real attempt then requests a bounded 1 MiB blob against 90 existing / 106 maximum SQLite pages, producing the genuine disk-full error. No production fault endpoint or migration is added.

After failure, **every table row/value matches the pre-save snapshot**, including numbering, draft text/timestamp, prior documents, payment allocations and audit history. SQLite is back in autocommit with integrity `ok`. An independent reopen recovers the exact prior draft. After removing the test trigger/ceiling, the **original Backend connection** retries the identical request successfully as invoice `000002`; exactly two invoices/lines/receipts/allocations/revisions now exist in total, the next sequence is 3, and only two expected audit events were added. Receipt `2500` paise / invoice balance `8000` paise plus prior debt `8500` reconcile to **16500 paise** Party outstanding. Same-key replay changes no row; restart preserves the complete successful snapshot and cleared draft. Foreign-key violations: zero.

Both native backup cases retain the entire database snapshot, saved destination/last-success metadata and byte-for-byte original verified backup after failure. Retry creates a separate verified copy; old backup bytes remain unchanged and the new success survives reopen. The Windows test denies only add-file/add-subdirectory rights on one fresh empty temporary leaf, proves actual OS error 5, then removes that explicit test-only deny entry before retry/cleanup. No normal-profile permissions, inherited permissions, account or Windows setting changes occur. Existing actionable errors instruct the operator to choose an existing writable folder; UI tests verify those errors and retained success details remain visible until successful retry.

## Reproduced failure and resolution

Initial runs retained **1 PASS / 2 FAIL**: both backup failures occurred on the **retry**, while initial backups and expected denied/unavailable errors succeeded. The long sandbox TEMP root plus verbose new fixture names pushed the nested backup paths toward the Windows SQLite path limit. The same three tests passed using a shorter process-local workspace TEMP root. Shortening only the newly added fixture names then produced **3 PASS on the original/default TEMP root**. No assertion or test data was reduced; no application workaround was introduced. This acceptance-fixture path collision is fixed. Arbitrary long-destination support remains outside the claim; the original `CannotOpen` observations are retained rather than presented as successful recovery.

No financial corruption, numbering, duplicate, draft-loss or last-verified-backup-loss defect was reproduced in the requested scenarios. No product fix or candidate rebuild was needed.

## Focused reproduction

From PowerShell in the repository, using the existing local toolchain:

```powershell
. ./scripts/local-native-env.ps1
cargo test --locked --manifest-path apps/desktop/src-tauri/Cargo.toml --lib storage_failure_tests -- --nocapture --test-threads=1
cargo test --locked --manifest-path apps/desktop/src-tauri/Cargo.toml --test workspace_tools verified_backup_location_and_success_survive_restart_failures_do_not_replace_them -- --exact --nocapture
npx vitest run apps/desktop/src/features/invoice-entry/InvoiceEditor.test.tsx apps/desktop/src/features/settings/LocalBackup.test.tsx --testNamePattern 'keeps invoice contents and the same request key|loads the previous success' --maxWorkers=1 --no-file-parallelism
npm run typecheck
npm run test:architecture
npx eslint apps/desktop/src/features/invoice-entry/InvoiceEditor.test.tsx apps/desktop/src/features/settings/LocalBackup.test.tsx --max-warnings 0
cargo fmt --manifest-path apps/desktop/src-tauri/Cargo.toml --check
```

Recorded [Windows/tool identity](../../../artifacts/storage-recovery-20261021-011536/run-identity.json), [three native results](../../../artifacts/storage-recovery-20261021-011536/rust-storage-tests-final.log), [final disk-full exact counts](../../../artifacts/storage-recovery-20261021-011536/rust-storage-sqlite-exact-counts-final.log), [existing backup regression](../../../artifacts/storage-recovery-20261021-011536/existing-backup-regression.log), [initial failures](../../../artifacts/storage-recovery-20261021-011536/rust-storage-tests-initial.log), and [short-root comparison](../../../artifacts/storage-recovery-20261021-011536/rust-storage-tests-short-root.log) remain local. Full financial, migration, installer, browser and native GUI suites were not repeated.

**One next action:** resume the existing owner-observed HP LaserJet 1020 Plus A5 paper acceptance gate with A5 selected and headers/footers off; customer pilot still requires owner approval and the retained security/environment limitations remain in force. No push, merge, deployment or updater activation.
