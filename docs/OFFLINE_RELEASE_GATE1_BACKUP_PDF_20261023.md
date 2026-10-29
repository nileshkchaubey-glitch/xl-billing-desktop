# Offline-First Release — Gate 1: Local Backup/Restore and PDF (23 October 2026)

## Owner authorization and source

Owner explicitly approved **Offline-First Release Finalization** and requested:

1. Hide/disable Google Drive for this release.
2. Run release QA step-by-step, starting with local backup/isolated restore and offline PDF export.
3. Preserve customer data. No new installer, customer rollout, merge, push, paid cloud, or live OAuth on this gate.

Actual inspected integration workspace: `C:\dev\xl-billing-integration`, branch `feature/f02-f04-integration`. Source fix commit `edcb584`. The separate main worktree `C:\dev\xl-billing-desktop` remains on `feature/ui-redesign` and is not altered.

## Release-scoped cloud shutdown

- React Settings no longer imports, renders, links to, or initializes Google Drive Connection/Cloud Backup, including its previously expandable **Cloud · Later** section. **Local Backup & Restore and Excel/CSV remain available**.
- Production Tauri invoke handler (desktop without `test-support`) does **not** register `google_drive_connect`, `google_drive_check`, `google_drive_status`, `google_drive_disconnect`, or `google_drive_backup`; Windows credential-state setup is also absent in production mode. The historical cloud source is preserved only behind a Windows `test-support` build gate for future, separately approved development; **do not use `test-support` when bundling an owner/customer installer**.
- Two architecture regression tests verify offline Settings visibility and native production IPC list; one Settings React test verifies absence of Cloud controls/calls. Local offline backup and PDF commands are preserved.

## Gate 1 synthetic results — executed now

| Check                                                              | Actual result                                                                                                                                                                   |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| React Settings, LocalBackup, InvoiceDetail, Payments, Reports      | **44/44 PASS** across 5 test files                                                                                                                                              |
| React PdfExportActions, ReceiptPrintPreview, StatementPrintPreview | **6/6 PASS** across 3 test files                                                                                                                                                |
| Rust native PDF safety unit tests `pdf_export::tests`              | **3/3 PASS**: valid filename/extension, reserved paths, existing/symlink refusal, PDF header/trailer/length                                                                     |
| Rust `--test backups`                                              | **14/14 PASS**: consistent WAL backup, manifest, corrupt/incomplete/foreign-key rejection, path/confirmation/overwrite safety, isolated clone, versioned migration preservation |
| Rust `--test recovery_paths`                                       | **5/5 PASS**: Unicode/long Windows paths, restart, repeated safe restore, failure recovery                                                                                      |
| Architecture + offline release guards                              | **11/11 PASS** plus production boundary checks (72 TypeScript modules)                                                                                                          |
| `npm run typecheck`, `npm run lint`, `npm run build`               | **PASS**                                                                                                                                                                        |
| `cargo check --features desktop --offline`                         | **PASS** (production without cloud IPC)                                                                                                                                         |
| `cargo check --features desktop,test-support --offline`            | **PASS** (future isolated test-only cloud available)                                                                                                                            |
| `cargo fmt --check`, `git diff --check`                            | **PASS**                                                                                                                                                                        |

All synthetic tests use temporary or in-memory fixtures. No actual business database, receipt, backup, Google Drive file, customer installation, or customer PDF was opened/written/deleted. Some asynchronous React test `act(...)` warnings and existing Zod comment/chunk-size build warnings were nonfatal.

## Remaining release QA — NOT CLAIMED PASS

1. **Actual current-source Windows UI**: in a dedicated synthetic profile, exercise Local Backup Now with native folder picker, verify manifest, preview, explicit confirmation, isolated restore and restart. Rust/backend and React/UI checks above are not equivalent to this installed GUI path.
2. **Actual current-source Windows Save PDF**: synthetic invoice (1/5/40 items), prior revision and cancelled invoice, receipt and Party statement. Verify A5 148×210 mm, margins, contents, multi-page layouts, Unicode, safe Save/cancel and no overwrite, via an independent PDF viewer/rendered output. Historical printing evidence exists, but source has advanced since it was generated.
3. Actual Windows **125% scaling**, owner HP print/driver acceptance and supported clean-install/upgrade/rollback/uninstall with data preservation.
4. Final financial regression/migration/recovery/security/shortcuts checks, owner hardware review, signing trust disclosure and customer-pilot authorization.
5. Only after these gates pass and owner approves should a **single final installer R01** be built, hashed and released. **R08 disk cleanup last**. The currently installed 0.1.8 owner candidate does **not** include these later source commits and must not be relabeled customer-ready.

## One next check

**R02a — isolated, native Windows GUI backup + A5 PDF save verification** using a _new disposable test profile_ and current offline production build (without `test-support`), no installer/customer profile. The user has approved the release QA sequence; carry out in a bounded separate step. Keep Google Cloud work paused.
