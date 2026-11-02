# Backup, restored workspaces and manual Party openings

Application source: `4fca75f58d5d621aa580015ae0802b9f25722f3c` on `feature/local-mvp-finalization`. Unified application `6fc252070a8f1ec6878ebc8413752e3163a85d32` and evidence `49eb117666982b2cb0a0c353066fc14b93e86697` remain ancestors. Invoice-entry layout files are unchanged. All execution used synthetic records. The reference folder, owner JSON, owner databases and owner installation were not opened or changed.

## Delivered behavior

Settings has one Backup & Restore panel. First backup selects a Windows folder, later backups use its remembered location, and each success displays its time, directory and verification. Restore selection verifies automatically, displays business/date/counts, requires explicit confirmation, and creates a new isolated copy. **Open Restored Copy** changes the active Backend in the same window and reloads the UI. Atomic profile selection is retained for normal startup. No shell or shortcut editing is part of the customer flow. Technical paths/checksums and database health controls are under diagnostics.

Schema 6 adds manual origin to the existing immutable opening authority and stores backup preferences. Add Party and invoice quick-create both offer INR 0.00 by default, exact opening amount and date. Rust atomically creates Party, any positive manual opening/version, audits and idempotent replay record. Zero creates no opening record. Payments, reversals, audited corrections, statements and outstanding reuse the existing services. No invoice debt is copied into an opening and no import/backup operation is needed to create a Party.

Existing source headers gain only explicit `LEGACY` origin. All original fields, version/principal amounts, allocations, operations and audit JSON survive schema upgrade. Old correction replay JSON without origin remains valid without rewriting it. The migration validates foreign keys/integrity before commit, and failure rolls the original header and migration ledger back. The native workspace owner excludes in-flight commands during selection and rejects requests captured under an earlier workspace generation.

## Observed verification

- **59 unique focused Rust checks passed** across `backups` (14), `legacy_import` (5), `opening_receivables_qa` (10), `profile` (7), `unified_legacy` (14), and `workspace_tools` (9), including focused reruns after repairs. This is not a claim that the full Rust suite was rerun.
- **22 unique frontend checks passed**: App (7), LocalBackup (6), MasterDialogs (8), OpeningReceivables (1). The MasterDialogs accessible-label regressions were repaired and its eight checks rerun successfully; the other three successful files were not repeated.
- TypeScript, scoped ESLint, seven architecture guard self-tests plus source boundaries, changed-file Prettier, Rust formatting, desktop Clippy with `-D warnings`, frontend builds and embedded native builds passed.
- **Actual Windows native run: 2 PASS, 0 FAIL/BLOCKED, 15 unrelated SKIP.** `artifacts/windows-local-20261018-164330-69bcfb0e8f1e4b72ba9f8758e6b4dce8/results.json` and `local-run-identity.json` retain exact source/binary/harness identities. Platform: Windows 10.0.26100, WebView2/Edge 152.0.4191.53, Node 24.22.0. Native restart uses explicit disposable profiles; normal installed shortcut acceptance is not claimed.

Native reconciliation: manual opening **123457 paise**, partial cash receipt **23457**, outstanding **100000**, audited reversal restores **123457**. The reversed receipt and principal survive isolated restore and native restart. Zero quick-create remains zero. Receivables, statement and aging agree; manual opening is excluded from Sales. The original workspace retains its post-backup Party, while the restored copy excludes that Party. The untouched first backup's SHA-256 is unchanged after every operation.

Native checks use real owned Windows folder dialogs, including cancellation and corruption selection. Backup destination persists in the original workspace after restart. The latest restored snapshot includes its previously saved destination. As with any snapshot, the first-ever backup predates recording its own successful location/status; a copy restored from that first snapshot may need a backup destination chosen again. This does not change financial records or the source workspace's remembered location.

Reviewed screenshots are in the same native evidence folder:

- `manual-opening-add-party.png`: exact amount/date and Create Party remain visible.
- `manual-opening-payment-reversed.png`: receipt/reversal evidence.
- `backup-restore-customer-ready.png`: verification, business details and restored-copy flow.
- `restored-workspace-settings.png`: selected copy and remembered backup location.
- `customer-*-picker*.png`: actual Windows pickers.

Earlier attempts are retained: `windows-local-20261018-163616-88c8f0cf3d5f4f24833b546ddcbf486a` used a normal build without the acceptance debug endpoint; `...163915-73ee60f0cc114443aec2f18f585ee64e` exposed a driver navigation race after asynchronous draft discard; `...164057-bc35d16e8e5941a5b9a5c3ddb9aa75c4` assumed that a first-ever snapshot already contained its own post-verification preference record. The successful run uses the existing acceptance configuration, waits for the actual Payment-In screen, and restores the latest verified snapshot. No application timeout, financial assertion or quantity was weakened. The schema-four preservation test now compares every original header column and separately asserts the added legacy origin, rather than comparing an old `SELECT *` row to a row with an additional column.

## Reproduction

Source the local Windows environment with `. .\scripts\local-native-env.ps1`. Rust integration tests use `TEMP` and `TMP` scoped to the repository's disposable `artifacts/unified-synthetic-temp` directory; they never use an owner profile.

```powershell
cargo test --locked --manifest-path apps/desktop/src-tauri/Cargo.toml --test workspace_tools --test backups --test opening_receivables_qa --test profile --test unified_legacy --test legacy_import
npm test -- --maxWorkers=1 --no-file-parallelism apps/desktop/src/features/settings/LocalBackup.test.tsx apps/desktop/src/features/masters/MasterDialogs.test.tsx apps/desktop/src/app/App.test.tsx apps/desktop/src/features/migration/OpeningReceivables.test.tsx
npm run typecheck
npm run test:architecture
cargo clippy --locked --manifest-path apps/desktop/src-tauri/Cargo.toml --features desktop -- -D warnings
cargo fmt --manifest-path apps/desktop/src-tauri/Cargo.toml --check
npm run tauri -- build --debug --features desktop,test-support --no-bundle --config src-tauri/tauri.acceptance.conf.json
.\scripts\run-local-windows-acceptance.ps1 -SyntheticOnly -WorkspaceToolsOnly -ApplicationPath C:\dev\xl-billing-desktop\artifacts\workspace-tools\workspace-tools-acceptance.exe -BridgePath C:\dev\xl-billing-desktop\apps\desktop\src-tauri\target\debug\billing-bridge.exe -EdgeDriverPath C:\dev\xl-billing-desktop\.cache\windows-tools\xl-edge-driver\msedgedriver.exe
```

The commands above describe the focused coverage; the retained logs record the separate reruns actually executed. Native acceptance EXE SHA-256: `adb97b3bf0f6c3a655e165e4cf0a22bd69b34312e0bf71c6a207dd4ed1489590`. The regular owner candidate is built separately without the acceptance configuration or test-support feature.

## Remaining owner acceptance

A clean disposable Windows account/VM is unavailable here (Windows Sandbox is absent). Do not run installer upgrade/uninstall against the owner installation. Validate clean-account installation, security prompts and the ordinary installed shortcut reopening the GUI-selected restored copy. Core pointer persistence and native explicit-profile restart passed; they do not replace that installed-account check. Check the owner's removable backup drive, unplugged/full-drive behavior, power-loss durability and actual display settings. Physical/system printing and unrelated scale/financial matrices were not repeated for this change. Real-data access, import and cutover still require separate owner action and reconciliation.

No push, merge, deployment or GitHub Actions were performed. No backup versions were pruned. The prior unified owner EXE and installer remain at their recorded SHA-256 hashes.

## Owner candidate identity

Both files are under `C:\dev\xl-billing-desktop\artifacts\workspace-tools\owner-candidate` and correspond to application `4fca75f58d5d621aa580015ae0802b9f25722f3c`:

| File                                   |    Bytes | SHA-256                                                            |
| -------------------------------------- | -------: | ------------------------------------------------------------------ |
| `XL-Billing-Workspace-Tools.exe`       | 14678016 | `b9fe089822990011d2607e4b8d2ac54cceb8060d6bfd5260ba7324d26be5047f` |
| `XL-Billing-Workspace-Tools-Setup.exe` |  3542580 | `b1e831726fa922099c252efff0efb786614182dd814399fc2feed387969920a2` |

Production features: `desktop`, without `test-support` or the acceptance configuration. MZ and exact-byte hashes passed; acceptance-only PDF command, loopback debugging flag and test HTTP-command strings are absent in ASCII and UTF-16. Signature status is `NotSigned`. Build took 4m39s. Initial bundle download failed under redirected sandbox app-data; a reviewed bundle-only retry reused the existing normal-user NSIS cache. The retry emitted an already-patched bundle-marker warning; observed EXE hashes before and after packaging are identical. No updater workflow is implemented or claimed.

Two normal owner-EXE launches and exit-0 closes **passed**, with the exact synthetic restored business and database path checked through native accessibility. Evidence: `artifacts/workspace-tools/owner-candidate/owner-launch-9225a76efcd84bbabb61ca85e2a30598.json`. The diagnostics helper now expands the collapsed Settings diagnostics before checking database health. This remains standalone EXE validation with explicit disposable selection, not installer lifecycle or installed-shortcut certification.

`BUILD.txt`, `SHA256SUMS.txt`, `binary-verification.json` and GUI-only `OWNER-TESTING.md` accompany the artifacts. The NSIS installer was **never executed**. The previous unified candidate hashes remain `d9dc22e62359fd47d3037d1ec33f97a93a26ca4864ee508a2c866fcf569da7b5` (EXE) and `76c798df72b3ca062959fdfdb154a474ee036d1703f13b58d556a0b137aeee61` (installer).
