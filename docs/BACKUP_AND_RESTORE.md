# Local backup and isolated restore

Use **Settings → Backup & Restore** on an approved workspace. Store verified copies on independent media as part of the recovery plan.

## Backup Now

1. Select **Backup Now**, choose a writable destination outside the active profile on first use and wait for verification.
2. A successful backup creates a unique directory containing a consistent SQLite snapshot and a versioned manifest. The app checks identity, SHA-256, byte count, migration history, integrity and foreign keys before remembering the result and path.
3. Repeat backups may reuse the remembered location and preserve previous copies. Use a verified backup for recovery and keep the original backup intact.

## Restore an encrypted backup on Windows

The app can recover a downloaded .xlbenc archive made by this or an older app version. An older backup is upgraded only in the new restored copy; the .xlbenc file is never changed. A backup from a newer app version is refused: update the app first. Use **Restore from encrypted file** in Business Setup before creating a business, or open **Settings → Backup & Restore → Cloud → Restore an old encrypted backup (.xlbenc)**. Enter the original passphrase and confirm creation of a separate copy. **Open verified restored data** is a separate, explicit step.

## Restore Backup

1. Choose the backup directory and confirm its business, date and counts. Recheck the selected identity after moving between workspaces.
2. **Restore Backup** validates the manifest and creates a separate profile copy. Schema upgrades, when required, apply only to that copy. Unsupported/newer or corrupt inputs must fail safely.
3. Reconcile invoice and receipt totals, allocations, outstanding and Unicode in the separate profile. Select **Open Restored Data** only after verification. Check that the same selection persists across a normal restart.

Cancel and failures leave the selected workspace intact. Handle unavailable/full storage and permissions without overwriting originals. Automatic startup or upgrade snapshots and same-disk copies are separate from independent recovery. Verify off-device restore in an isolated profile before depending on it. See the [release playbook](RELEASE_PLAYBOOK.md) for customer operations.
