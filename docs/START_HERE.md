# XL Billing Desktop - Current status

**29 October 2026: approved recovery implementation committed; customer release BLOCKED.** Repository `nileshkchaubey-glitch/xl-billing-desktop`; worktree `C:\dev\xl-billing-manual-drive-20261028`; branch `release/0.1.10-customer-20261029`. Application source `2df1933cce3f9f584cf94b10ae05478ff9d094fe`; preserved 13-file manual Drive integration `311beff` on the original feature branch, based on `3e0fff99f6bc75646e39fc76efc6c9eda7193dc8`. Documentation commits do not change application identity.

## Delivered source

- Settings and first-run business setup offer **Restore from encrypted file…** with a native `.xlbenc` picker, masked recovery passphrase and separate confirmations for creating a copy and activating it. No business creation or terminal is required to enter recovery.
- Native recovery reuses `drive_crypto::decrypt`, `drive_backup::unpack_snapshot` and existing local restoration/profile services. Checks cover authenticated content, schema 9, manifest format/time, size/hash, migration ledger, SQLite integrity/FKs and restored/import identity. Destinations are fresh isolated siblings; source/current profiles remain preserved. Explicit-profile sessions stage under their own selection directory. Passphrases are not stored or logged.
- Existing **Backup Now** / local-USB restore remain available. Drive uploads still require the passphrase and explicit consent each time. No stored-password waiver, scheduler or new cloud service. Consent checkbox has a fixed size with normally wrapping text.
- Production identity remains **XL Billing / in.xlbilling.desktop.preview / 0.1.10**. Required packaging gates are `desktop,manual-drive-backup,custom-protocol` and exact `VITE_ENABLE_MANUAL_DRIVE_BACKUP=true`; no `test-support`. No OAuth client ID was invented or embedded during this execution.

## Fresh verification

| Result  | Evidence and limit                                                                                                                                                                                                                                                                                                                                      |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PASS    | 13 focused React tests: encrypted recovery 4, Settings integration 3, upload-consent component 5, first-run entry 1. Native APIs are mocked in these UI tests.                                                                                                                                                                                          |
| PASS    | 3 Windows Rust encrypted-recovery tests, rerun after final native staging change: decrypt/restore, Unicode, isolated retry siblings, archive preservation, activation/reopen, incorrect words, tampering/corruption, cancel confirmation, relative/traversal/directory paths, schema/manifest size/hash errors and invalid SQLite. Synthetic data only. |
| PASS    | Typecheck; scoped ESLint; TS/Rust formatting; architecture guard; diff checks; fresh Drive-enabled production frontend bundle. Bundle has existing dependency-annotation and >500 kB warnings.                                                                                                                                                          |
| PASS    | Offline locked Cargo checks for `desktop,manual-drive-backup,custom-protocol` and feature-off `desktop`; neither enabled `test-support`.                                                                                                                                                                                                                |
| PASS    | Synthetic browser consent/recovery checks at 1024x768, 1366x768 and 1920x768; captured screenshots inspected. Checkbox is 18 px. 640 px was only an extra diagnostic below native minimum width; not OS-DPI/native acceptance.                                                                                                                          |
| BLOCKED | Native GUI/picker end-to-end: Computer Use native pipe unavailable on both interfaces. No QA app was launched; temporary local frontend server stopped. Native service tests above do not certify the picker.                                                                                                                                           |
| BLOCKED | True previous-version installer in-place upgrade: session runs as `dell\nilesh`; no verified disposable account/VM or previous-version installer baseline established. Hyper-V inventory denied by Windows authorization. The located 0.1.10 candidate is not a previous-version baseline.                                                              |
| BLOCKED | Final customer NSIS EXE: deliberately not built because required native/upgrade gates did not pass. No final customer path/bytes/hash exists. Development/test outputs are not customer installers.                                                                                                                                                     |
| SKIPPED | All A5 source/tests and physical printing; no prior cloud OAuth/upload/download/Dell recovery drill or C01/C03 engine suite was repeated. Customer install, signing, release distribution/push/merge not performed.                                                                                                                                     |
| FAIL    | No unresolved executed product-test failures. Initial sandbox esbuild spawn and temporary visual-harness URL/fixture-link failures were corrected; final checks above passed. Initial formatting warning was corrected.                                                                                                                                 |

C: free space stayed above 1.5 GB at observed checkpoints (about 19.3 GiB initially and 17.7 GiB at final source verification); no disk cleanup. Other worktrees preserved, including integration's unrelated modified `.gitignore`. Original untracked `docs/NEW_CHAT_START_20261028.md` remains uncommitted.

Existing Drive Test installer is unchanged: 4,335,052 bytes, SHA-256 `DEC193FABF3AD9A9B4850CF9688B9F0900019D8CDF9E3448F6A7A4C6E779D96E`; its native EXE hash remains `66780CDB9B5B49E8E323FA1C234D7118108A1395C897F6B04C54FC839F9396EC`. It is not the customer installer. PID 3960 existed at preflight and was absent later; this execution issued no launch/close/termination against it and cannot assert its final responsiveness.

## Upgrade invariants and rollback

No installer was run. Invoices, payments/allocations, Parties, Items, settings, numbering, import evidence/snapshot hashes, full data checksums and installed-app restarts are **all BLOCKED / not measured across an upgrade**. No invariant-preservation PASS is claimed from source tests, a restored copy or the existing candidate.

No installed-app or real-profile rollback is needed for this execution. Source rollback is a reviewed revert of recovery commit `2df1933` on the release branch; retain `311beff`, source history and existing artifacts. For future installation, preserve verified pre-upgrade/off-device backups and record the original profile/selection. Recover only into a new verified profile; never overwrite the original or force an old executable onto a newer schema.

## Preserved historical evidence

29 October owner OAuth/upload and independent downloaded decrypt/SQLite/native Dell recovery acceptance remain historical PASS in ignored `.cache/manual-drive-recovery-acceptance-20261029/APP_LEVEL_RECOVERY_QA_20261029.md`; not repeated. Private evidence stays uncommitted. The 190 invoices / 119 payments checks belong to that earlier drill.

Owner assertion: 0.1.9 Classic and 0.1.10 Packing Summary/Qty are completed. Independent evidence remains historical 37/37 focused source tests for the 0.1.10 print fix; physical new-format verification remains unverified. This execution changed no printing source, templates, CSS or tests and ran no printing tests.

**One next action:** complete native GUI recovery and genuine prior-version installer-upgrade acceptance in an accessible disposable Windows environment, then apply the conditional packaging gate in [RELEASE_PLAYBOOK](RELEASE_PLAYBOOK.md). Exact local execution/commit/artifact record: `.cache/release-execution-20261029/CODEX_RESULT.md`.

[Engineering contract](../AGENTS.md) | [Tasks](TASKS.md) | [Release process](RELEASE_PLAYBOOK.md)
