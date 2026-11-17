# Backup & Restore — XL Billing Desktop 0.1.12

**Current guide (source-checked 16 November 2026):** Tauri app **0.1.12**, SQLite schema **11**. Local Backup & Restore is implemented in `features/settings/LocalBackup.tsx` and Rust `application/backups.rs` / `profile.rs` / `workspace.rs`. The earlier 0.1.9/schema-6/9 text is historical; original wording is recoverable with `git show 1b95420:docs/archive/historical/BACKUP_AND_RESTORE.md`. This guide is **not** permission to access a customer device, replace the only original database or certify disaster recovery.

## Operator workflow: Backup Now

1. Open **Settings → Backup & Restore**. Choose **Backup Now**. On first use choose an existing writable location in the Windows folder picker, preferably on **independent removable/external storage**.
2. Wait for the verification result. Each successful backup receives its own destination directory and manifest. The chosen destination/last success are remembered **only after verification**; errors do not silently replace the last successful record.
3. On later use, **Backup Now** can reuse the recorded location. Use **Change Folder** to choose another location. A disconnected/readonly/full destination should fail visibly; it must not silently switch to another disk.
4. Keep multiple original backup generations. A successful same-drive backup is **not** protection against loss of that physical drive.

Rust uses a consistent committed SQLite snapshot (`VACUUM INTO`), flushes the snapshot and saves a versioned manifest with database SHA-256 and byte count. The source database and its WAL are **not** copied as mutable live files. The backup validation checks SQLite integrity, foreign keys, migration ledger/source checksums and imported financial snapshot invariants.

**Current schema behavior:** `infrastructure/sqlite.rs` registers migrations **1 through 11**; `backups.rs` validates backup manifest schema versions within reviewed `1..=SCHEMA_VERSION` and the exact corresponding ledger. Corrupt, modified, incomplete, unknown/future schemas or mismatched size/hash are refused. A verified old-schema backup is **never upgraded in place**.

## Operator workflow: Restore Backup

1. Select **Choose Backup**. Use the Windows picker to select its original backup directory; canceling preserves current selection.
2. Wait for read-only verification. Inspect business identity, timestamp, counts and location. Confirm **Create a separate restored copy of this business. Keep my current workspace unchanged.**
3. Select **Restore Backup** only for the intended verified backup. The backend rechecks source identity/checksum and creates a **new unique destination** in the profile's `restored-workspaces` area. It rejects existing destination directories and a destination inside the original backup.
4. If source schema is older than 11, only the **new verified copy** is migrated transactionally to current schema. The original backup and its original manifest remain intact; upgraded copy records the source manifest separately and is reverified.
5. **Open Restored Data** is a distinct explicit step. Before switching, the app verifies the restored workspace identity and creates a safety snapshot from the copy; failure leaves the previous active workspace selected.
6. Compare original and restored invoice numbers/counts, Party/Item Unicode, saved invoice snapshots, receipts/allocations, outstanding, business identity, backups and print settings **before any live use**. Do not convert this isolated verification into a customer data cutover without separate owner authorization.

The live workspace is not overwritten by clicking Restore. When opening a validated copy, `workspace.rs` coordinates identity-checked selection and rejects queued commands from the previous generation. The selector file (`xl-active-profile.json`) and restored marker (`xl-restored-profile.json`) support safe restart without editing Windows shortcuts. A restored workspace used for billing becomes **mutable working data** and is not the pristine original backup; keep the source package separately.

## Automatic backups, upgrade and failure policy

- On native startup with a saved business, automatic verified backups are attempted. Failed automatic backup status is shown in the Backup & Restore UI; an earlier successful manual backup result does **not** mean the latest automatic attempt passed.
- Upgrade safety snapshots protect source profiles before additive schema changes when needed. Applied migrations and their original checksums remain immutable.
- **No automatic pruning** of old startup or upgrade backups is approved. Monitor local free space and verify copies off-device. Do not use Git, browser localStorage, a cloud sync folder or the only internal drive as sole recovery.
- No app-wide periodic off-device scheduler or fully certified power-loss/drive-failure recovery is implied by these features.
- Source verification failure, full disk, failed snapshot, altered manifest or permission error means **stop**, preserve all originals, and use an isolated disposable copy. Never disable source checks or rename an incompatible manifest to force a restore.
- Some Google Drive source/UI modules exist in Settings, but **cloud storage, account access, automatic upload and customer-data transfer require specific current owner authorization and separate recovery verification**. This document covers the local verified workflow only.

## Verification and release boundary

Relevant source and focused tests: `src-tauri/src/application/backups.rs`, `src-tauri/src/infrastructure/sqlite.rs`, `src-tauri/src/profile.rs`, `src-tauri/src/workspace.rs`, `src-tauri/tests/`, `features/settings/LocalBackup.test.tsx` and [Windows owner acceptance checklist](../tests/windows/OWNER_TEST.md). Historical QA is indexed in [archive](archive/historical/README.md).

Current 0.1.12 pilot data/print success is **owner-reported**. Exact customer-device backup/restore, hardware failure, external drive disconnect and independent data/financial reconciliation have **not** been newly certified by this docs update. Use [RELEASE_PLAYBOOK](RELEASE_PLAYBOOK.md) for customer upgrade gates and [KNOWN_LIMITATIONS](KNOWN_LIMITATIONS.md) for open restrictions.

**One next action:** test any new recovery process only with synthetic disposable profiles and an approved test scope; do not touch customer/owner originals.
