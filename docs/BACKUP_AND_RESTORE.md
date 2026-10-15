# Backup and restore

**Phase 1A status: backup/restore is not implemented or verified. Do not use this milestone for live business data. No restoration drill has been performed.** SQLite transactional persistence is not a backup and does not protect against PC loss, disk failure or accidental file deletion.

This document records the Phase 1C contract, not completed functionality. See [VERIFICATION.md](VERIFICATION.md) for actual evidence.

## Planned backup contract

- User selects an app-managed backup folder. Offer Backup Now, daily backups while the app runs, and a backup after every N successful invoices (default 10).
- Use SQLite Online Backup API or another documented consistent live snapshot. Do not copy an actively written database file without its WAL/journal semantics.
- Write a temporary file, verify open/integrity/foreign keys, compute a checksum, attach app/schema version and record counts, then rename atomically where supported. Mark success only after validation.
- Retain a bounded number of app-owned files. Never remove arbitrary files or unrelated backups from the chosen folder.
- Show last successful backup, pending/failure status and a visible noncritical warning without interrupting invoice entry. A scheduler cannot make backups while the app is closed.
- Backups are unencrypted unless a future explicit feature states otherwise. Restrict folder access through the OS. Credentials and customer data must never enter repository fixtures or logs.

## Planned restore contract

1. User explicitly chooses a candidate backup.
2. Verify checksum, supported format/schema, `integrity_check`, `foreign_key_check`, counts and business identity; show a read-only preview.
3. Make and verify an automatic safety snapshot of the current database before replacement.
4. Require explicit confirmation for the selected restore. A missed response is not approval.
5. Close database handles and perform a controlled atomic replacement/migration. Reopen and verify integrity, schema and counts.
6. Any failure returns to the intact original database and reports the failure. Never claim restoration from checksum alone.

## Required synthetic restoration drill

Create known synthetic invoices and initial receipts; back up while writes occur; reopen the snapshot; compare row counts, number sequence, line snapshots, total/paid/balance and audit data. Reject modified checksum, corrupt SQLite, foreign schema and incompatible version. Inject replacement/reopen failure and demonstrate the original remains intact. Repeat on Windows with the packaged app and document exact commands/files/results.

This drill is pending. Do not describe planned steps as a verified restore.

## Off-device protection

A folder on the same PC is local recovery only. Keep a separately verified second copy outside that PC. A sync folder may hold completed backup snapshots, but must not host the live database. There is no automatic cloud upload or off-device copy in this milestone.

Reference design: [SQLite Online Backup API](https://www.sqlite.org/backup.html), supplied by the owner blueprint. External page content was not fetched for this milestone; the final implementation must be checked against the selected `rusqlite` API and tested.
