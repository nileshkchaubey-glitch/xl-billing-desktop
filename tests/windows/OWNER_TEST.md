# Windows isolated acceptance — synthetic data only

Apply the relevant checks as one acceptance batch, not after every fix. Reuse compatible existing evidence under the [QA plan](../../docs/QA_PLAN.md). Use a new disposable Windows 10/11 VM or QA account. A separate folder alone does not isolate registration, shortcuts or application data. Use the frozen EXE/NSIS pair, build manifest and approved synthetic fixtures. Verify hashes, exact source, version, architecture and signing state. Install required WebView2 Evergreen and VC++ x64 runtimes independently.

## Installed-application acceptance

1. Install per-user via GUI NSIS. Record registration, shortcut targets and security prompts. Launch and relaunch using the ordinary installed shortcut with no added arguments. Require normal close.
2. Create/reopen fictional Sales, receipts and a working draft. Reconcile records and outstanding after restart. New legacy import is tested through the separate [diagnostic route](../../docs/LEGACY_MIGRATION.md).
3. Create two distinct verified backups. Check remembered destination, picker cancellation and corrupt-copy rejection. Restore to a separate workspace, confirm it before opening, then restart with the normal shortcut. Verify the original profile and both backups survive. Use a later snapshot to test restored backup-destination preferences.
4. Upgrade only a separately provisioned QA installation using a verified supported baseline and higher version. Preserve selection, draft, records, totals and backups. Never open newer-schema data with an older binary. [Historical 0.1.1 upgrade evidence](../../docs/archive/historical/WINDOWS_011_INSTALLER_ACCEPTANCE.md).
5. Record profile, selector and backup identities. Uninstall the test-owned installation, verify removal plus data preservation, then reinstall a compatible candidate and reopen through its normal shortcut.

Do not bypass existing-installation safeguards. Record PASS/FAIL/BLOCKED, hashes, OS/WebView2, profile origin, shortcut, evidence and normal exit. Keep [automated installer subset](README.md) distinct from these device checks.

## Owner hardware gates

Verify 100/125/150% OS scaling, focus, Save/Print clearance, real print dialog and Microsoft Print to PDF cancellation/output. Inspect physical paper, margins, repeated headings, rows and totals. Actual removable-media full/disconnect testing is owner-deferred until approved; keep that scope pending. Never fill a shared system volume or waive backup/recovery protection. See [release gates](../../docs/RELEASE_PLAYBOOK.md) and [update safety](../../docs/WINDOWS_UPDATE_SAFETY_PLAN.md).
