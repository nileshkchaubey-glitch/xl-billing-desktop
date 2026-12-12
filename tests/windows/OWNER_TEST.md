# Windows customer-pilot acceptance — synthetic data only

For new lifecycle coverage, use a disposable Windows 10/11 VM or QA account. Reuse matching completed evidence under [QA_PLAN](../../docs/QA_PLAN.md) rather than repeating the full checklist per fix. A separate folder alone does not isolate registration, shortcuts or application data. Use the frozen EXE/NSIS pair, build manifest and approved synthetic fixtures. Verify hashes, exact source, version, architecture and signing state. Install required WebView2 Evergreen and VC++ x64 runtimes independently.

## Installed-application acceptance

1. Install per-user via GUI NSIS. Record registration, shortcut targets and security prompts. Launch and relaunch using the ordinary installed shortcut with no added arguments. Require normal close.
2. Create/reopen fictional Sales, receipts and a working draft. Reconcile records and outstanding after restart. New legacy import is tested through the separate [diagnostic route](../../docs/LEGACY_MIGRATION.md).
3. Create two distinct verified backups. Check remembered destination, picker cancellation and corrupt-copy rejection. Restore to a separate workspace, confirm it before opening, then restart with the normal shortcut. Verify the original profile and both backups survive. Use a later snapshot to test restored backup-destination preferences.
4. Upgrade only a separately provisioned QA installation using a verified supported baseline and higher version. Preserve selection, draft, records, totals and backups. Never open newer-schema data with an older binary. [Historical 0.1.1 upgrade evidence](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/blob/8bf1ca4/docs/archive/historical/WINDOWS_011_INSTALLER_ACCEPTANCE.md).
5. Record profile, selector and backup identities. Uninstall the test-owned installation, verify removal plus data preservation, then reinstall a compatible candidate and reopen through its normal shortcut.

Do not bypass existing-installation safeguards. Record PASS/FAIL/BLOCKED, hashes, OS/WebView2, profile origin, shortcut, evidence and normal exit. Keep [automated installer subset](README.md) distinct from these device checks.

For an older recovery shortcut that uses `--synthetic-profile`, start v0.1.14 normally. If the copy was already selected, the ordinary shortcut reopens it. Otherwise restore a verified backup into a new copy through **Settings → Backup → Choose Backup → Restore Backup → Open Restored Data**. If the old copy contains newer work, use the compatible prior app in an isolated recovery session to make a fresh verified backup of that copy first. On a fresh workspace, use first-run encrypted or OneDrive recovery if applicable, or complete business setup to reach local backup restore. A verified legacy `--imported-profile` shortcut remains supported.

## Owner hardware gates

Verify 100/125/150% OS scaling, focus, Save/Print clearance, real print dialog and Microsoft Print to PDF cancellation/output. Inspect physical paper, margins, repeated headings, rows and totals. Physical removable-backup full/disconnect testing is HOLD for the current internal scope; when authorized, test on disposable data. Record the deferred scope rather than claiming PASS. See [release gates](../../docs/RELEASE_PLAYBOOK.md) and [update safety](../../docs/WINDOWS_UPDATE_SAFETY_PLAN.md).
