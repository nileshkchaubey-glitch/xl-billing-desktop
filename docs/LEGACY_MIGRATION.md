# Unified legacy history — retired import UI and immutable records

The 0.1.12/schema-11 app preserves existing imports. Production import UI and IPC were retired at `2569177`. Rust diagnostics remain in `application/legacy.rs`, `domain/legacy_import.rs`, `domain/legacy_unified.rs` and `infrastructure/unified_legacy.rs`. `LegacyArchive.tsx` reads imported history.

## What the retained diagnostic importer preserves

Original dates, numbers, document snapshots, provenance, source tax, verified cash allocations and noncash adjustments are retained. Inactive originals stay inactive. Independent opening debt must be explicit and must exclude imported invoice debt. Imported invoice and receipt originals remain protected. See [decisions](DECISIONS.md) and [format notes](LEGACY_FORMAT_NOTES.md).

## Diagnostic test flow — separate synthetic destination only

1. Protect the source export and SHA-256. Preview and validate a bounded synthetic private-v1 file at the requested cutoff.
2. Resolve Party mappings explicitly. Confirm counts, settlements and independent openings. Review warnings and block any reconciliation error.
3. Publish into a separate marked test profile. Verify checksum, idempotency, immutable original bytes and unchanged active workspace.
4. Reconcile Sales, Payments, Party balances, allocations, adjustments and reports. Check verified backup and isolated recovery.

## Validation / failure rules

Reject unsupported version, checksum mismatch, invalid dates, duplicate/ambiguous identities, unsupported opening/receipt evidence, excess settlements and material fractional paise. Use source descriptions for unresolved Items. Keep original audit and source state intact.

The pilot migration and reconciliation are owner-reported. New real imports, imported correction and cutover require separate owner approval. See [release gates](RELEASE_PLAYBOOK.md) and [historical unified import acceptance](archive/historical/UNIFIED_LEGACY_ACCEPTANCE.md).
