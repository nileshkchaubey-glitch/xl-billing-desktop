# Backup and isolated recovery

This beta handles **synthetic test records only**. Settings provides native SQLite backup, verification and recovery into a new disposable profile. Recovery never overwrites an existing directory or replaces the running application's database.

## Create and verify a backup

1. In Settings, enter an absolute path for a **new** backup directory inside an existing writable folder, for example `C:\XL-Billing-Synthetic\backup-2026-10-16-01`. Choose a new name for every backup.
2. Create the backup and wait for success. A failure leaves the active database untouched. Incomplete files created by the operation are removed where possible; an interrupted process can leave an incomplete directory, which verification refuses.
3. Verify the backup directory. Retain both `xl-billing-test-profile.sqlite3` and `manifest.json` together. Do not edit the database or manifest and do not open the backup database as a working profile.

The backend uses SQLite `VACUUM INTO`, which creates a consistent standalone snapshot including committed WAL data. It does not copy an active SQLite file. The source connection is serialized with other application operations. A versioned JSON manifest records schema version, UTC creation time, database byte length and SHA-256. A success response follows database/file flush and verification.

Database/manifest/marker payloads use OS file flushes. Unix also flushes the new directory's parent and completed directory entries. Windows directory-entry flushing is not provided by this portable implementation; Windows power-loss durability still needs platform acceptance. Storage hardware and OS behavior remain limits, so verify retained backups and run recovery drills.

The native app also starts one automatic verified snapshot per launch for an existing saved business, under `verified-backups/startup-<UTC-time>-<unique-id>` beside the active database. First-run empty profiles are skipped; the first automatic backup follows the next launch after business setup. Settings' database health result reports whether the startup backup is running, skipped, verified or failed. Refresh health to see its latest result. A failure keeps the app/profile intact and asks for a manual backup. Database operations may wait briefly while the snapshot holds the shared SQLite connection.

Before an existing schema-1 or schema-2 working profile upgrades to schema 3, database opening creates and verifies a standalone snapshot under `verified-backups/pre-upgrade-v<source>-to-v3-<unique-id>`. Failure to create, flush or verify that snapshot refuses the schema change. This also checks the immutable contiguous migration ledger, integrity and foreign keys first. The snapshot retains its original source schema and can use the same isolated restore workflow below. Migration 0003 adds optional structured Party City with blank values for existing Parties; it does not rewrite invoice snapshots or financial history.

Automatic snapshots are never pruned in this beta. Monitor disk space and retain/remove only your known synthetic backups deliberately. The adjacent folder shares the database's device: it helps recover application/profile mistakes, but does not protect against losing that device. Create manual verified backups in another protected local location when testing recovery across devices.

Verification checks the manifest format/schema/timestamp, exact database bytes/checksum, every applied migration's immutable checksum, `PRAGMA integrity_check` and `PRAGMA foreign_key_check`. Links, missing files, unexpected SQLite sidecars, unknown versions and changed checksums fail closed. SHA-256 detects accidental changes; this manifest is not a signed authenticity guarantee. Local OS-account access remains the trust boundary. Backups contain all saved records and drafts; keep them in a suitably protected local folder.

## Restore into a new test profile

1. Select the verified backup directory and an absolute path for a **new** recovery directory inside an existing writable folder.
2. Type `RESTORE TO NEW TEST PROFILE` and run recovery. Existing destinations, including the running profile and the backup directory itself, are refused.
3. Wait for success. The backend copies into the new directory, flushes it, then independently verifies the copied bytes, schema, integrity and foreign keys. A reviewed schema-1 or schema-2 backup is upgraded only in this new working copy to schema 3; the source database and original manifest stay unchanged. The result identifies the source and restored schemas separately, because migration changes the restored database checksum. Failure removes the newly created files where possible. It never resets the active profile. If an unexpected file or process interruption prevents cleanup, preserve that failed directory for inspection and retry with another new path.
4. Close the app normally, then open the recovered synthetic profile explicitly:

```powershell
& "C:\Path\To\XL Billing.exe" --synthetic-profile "C:\XL-Billing-Synthetic\recovered-01"
```

Use the installed executable's actual path. The same `--synthetic-profile` argument is available on Linux. A successful recovery writes `xl-synthetic-profile.json` containing `formatVersion: 1` and `syntheticOnly: true`; the native launcher requires that marker before selecting an alternate profile. Normal launches continue to use the normal preview profile. The restored profile is a separate working copy; opening it may create normal SQLite WAL/SHM files, and it should not then be reused as an untouched backup.

5. Check business identity, invoice numbers/snapshots, payments, statements and totals against the synthetic source. Create a new backup of the recovered working profile if needed. Preserve the original backup as recovery evidence.

## Recovery limits and drills

- Backup verification accepts only the exact reviewed schema-1, schema-2 and schema-3 migration histories. Verification is read-only and never upgrades the source. Restore validates the older source, copies it into a new destination, validates the copy against the original hash, migrates that copy transactionally, then writes and verifies a schema-3 manifest for the changed bytes. The source manifest is retained separately in the restore result. Unreviewed/future versions, missing or changed ledger entries, corruption, sidecars and broken references still fail closed. Existing destinations are never overwritten.
- Automatic startup snapshots, manual backup and explicit restore are available; this workflow does not claim timed scheduling, encryption, remote storage or replacement of an existing business profile.
- The restore API is designed for synthetic isolated recovery. It is not a production cutover command, and this beta is not approved for real business records.
- `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml --test backups` covers WAL snapshot fidelity, restart, no-overwrite/confirmation rules, manifest/database corruption, immutable migration checks, foreign-key failures and symlink refusal (Unix). Independent finance recovery checks live in `tests/rapid_mvp_qa.rs`.
- Browser bridge tests exercise Rust/SQLite over the test transport. Current Windows native installer/GUI/PDF evidence must be recorded separately; Linux/unit results do not establish Windows printer or owner acceptance.

If verification fails, preserve the original backup, stop using that candidate and choose another verified synthetic backup. Never repair a checksum manually to make verification pass, copy over an existing profile, delete its SQLite sidecars, or reset a profile to run an acceptance check.
