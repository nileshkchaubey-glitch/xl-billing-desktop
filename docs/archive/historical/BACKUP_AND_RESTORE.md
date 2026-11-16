# Backup and isolated recovery

**CURRENT STATUS (23 OCT 2026):** Local verified backup / isolated restore is implemented in **0.1.9**, with owner-reported successful installed recovery. SQLite source currently supports reviewed migrations **1–9**, not only 1–6. Dell's owner-approved active non-critical dataset passed read-only online backup, integrity/FK and finance checks; that is separate from real customer acceptance. Off-device verified backups remain mandatory for disaster recovery. Current gate/approval details: [START_HERE.md](../../START_HERE.md) and [OWNER_019_APPROVAL_DELL_DATASET_AUDIT_20261023.md](OWNER_019_APPROVAL_DELL_DATASET_AUDIT_20261023.md). Older synthetic-test constraints in this guide document the original tests and must not be confused with the new limited Dell permission.

Settings contains one **Backup & Restore** panel. Development and acceptance use synthetic records only. The owner installation and original business profiles are never reset for testing.

## Backup Now

1. Select **Backup Now**. On first use, choose an existing folder in the Windows picker, preferably on another drive.
2. Wait for verification. Each backup gets a new dated, unique folder. The location is remembered in the current workspace only after a successful verified snapshot.
3. Next time, select **Backup Now** once. **Change Folder** selects another destination for the next backup.

The panel displays the last successful manual backup's time, folder and verification at creation. A restored copy contains settings as they stood when its snapshot was taken; the first-ever backup predates saving its own success/location record, so that particular restored copy may need a backup location chosen again. A failed attempt preserves the previous successful details. Removing a drive does not silently choose another location. Reconnect it or choose another folder. This is local storage, without encryption or remote upload.

Rust uses SQLite `VACUUM INTO` for a consistent committed snapshot, flushes it, and verifies the manifest, SHA-256, exact migration ledger, SQLite integrity, foreign keys and imported snapshot invariants. It never copies the active WAL files as a backup.

## Restore Backup

1. Select **Choose Backup** and choose the backup folder through the Windows picker. Verification runs automatically. Cancellation preserves your selection.
2. Review the business, backup date, invoice/Party counts and location. Confirm **Create a separate restored copy of this business. Keep my current workspace unchanged.**
3. Select **Restore Backup**. The app creates a unique workspace under the current profile's `restored-workspaces` folder, verifies it again, and upgrades only the new copy when necessary. Further restores from a verified restored workspace use siblings in that same container, rather than nesting containers repeatedly. The preview hash must still match; a different or changed backup must be selected again.
4. Select **Open Restored Data** when ready. The same application window opens that workspace. Its verified identity is selected for the next normal shortcut launch. No shell, shortcut editing or manual profile argument is required.
5. Check records and reconciliation before using the copy. Keep the original backup as evidence; a working restored database changes as you use it and is no longer the untouched backup. Create another backup of the working copy when needed.

Until step 4, the active backend, records and draft stay unchanged. The switch excludes in-flight database operations, rejects queued commands from the previous workspace generation and reloads the UI. Failed verification or selection publication keeps the current workspace active. Original database and backup files are never overwritten. Imported provenance is retained and never relabelled synthetic.

Before opening a restored business, the app verifies its restored identity and creates a verified safety snapshot from the copy read-only. If that snapshot fails, the current workspace and pristine restored copy remain unchanged; resolve the reported local-folder problem and retry **Open Restored Data**. An original backup is never opened as a working workspace. Windows SQLite paths preserve the canonical extended form, including snapshot destinations; no Windows security or long-path setting changes are required.

A versioned `xl-restored-profile.json` identifies the restored workspace independently of later billing writes. `xl-active-profile.json` atomically selects it, including business/workspace identity checks on restart. Explicit disposable-profile launch arguments continue to override normal selection for isolated testing; they do not modify the owner's default selection. Missing or invalid selection fails visibly instead of silently opening another business.

## Automatic safeguards and diagnostics

Automatic startup backups and verified pre-upgrade snapshots remain enabled. They are stored beside the relevant database and are never pruned automatically. Same-disk backups do not protect against loss of the disk. Prefer another drive for manual backups.

**Technical Details** contains paths, schema/checksum and automatic backup details. **Database diagnostics** retains read-only integrity checks. Older exact-path APIs and explicit profile arguments remain available for diagnostics/test tooling, but are unnecessary in the normal GUI workflow.

A failed automatic backup is shown as a visible error in Backup & Restore even when **Technical Details** is closed. Last successful manual-backup details remain visible; they do not imply that a later automatic backup succeeded.

Supported backups have an exact reviewed schema-1 through schema-6 history. Verification never upgrades the source. Restore preserves its original manifest when upgrading the new clone. Future/modified/incomplete ledgers, corruption, sidecars, broken references, links and existing destinations are refused. Recovery does not schedule backups, prune versions, overwrite the active database or authorize live cutover.

Focused coverage: `workspace_tools.rs`, `backups.rs`, `profile.rs`, `opening_receivables_qa.rs`, `unified_legacy.rs`, `LocalBackup.test.tsx`, and the Windows `-WorkspaceToolsOnly` acceptance mode. Actual clean-account installed shortcut behavior, removable-drive failures, security prompts and power-loss durability require owner/platform acceptance. Never run installer upgrade/uninstall tests against the owner's installation.
