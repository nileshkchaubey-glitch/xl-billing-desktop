# Unified legacy history — retired import UI and immutable records

The 0.1.12/schema-11 app preserves existing imports. Production import UI and IPC were retired at `2569177`. Rust diagnostics remain in `application/legacy.rs`, `domain/legacy_import.rs`, `domain/legacy_unified.rs` and `infrastructure/unified_legacy.rs`. `LegacyArchive.tsx` reads imported history.

## What the retained diagnostic importer preserves

Original dates, numbers, document snapshots, provenance, source tax, verified cash allocations and noncash adjustments are retained. Inactive originals stay inactive. Independent opening debt must be explicit and must exclude imported invoice debt. Imported invoice and receipt originals remain protected. See [decisions](DECISIONS.md) and the format rules below.

## Diagnostic test flow — separate synthetic destination only

1. Protect the source export and SHA-256. Preview and validate a bounded synthetic private-v1 file at the requested cutoff.
2. Resolve Party mappings explicitly. Confirm counts, settlements and independent openings. Review warnings and block any reconciliation error.
3. Publish into a separate marked test profile. Verify checksum, idempotency, immutable original bytes and unchanged active workspace.
4. Reconcile Sales, Payments, Party balances, allocations, adjustments and reports. Check verified backup and isolated recovery.

## Validation / failure rules

Reject unsupported version, checksum mismatch, invalid dates, duplicate/ambiguous identities, unsupported opening/receipt evidence, excess settlements and material fractional paise. Use source descriptions for unresolved Items. Keep original audit and source state intact.

The pilot migration and reconciliation are owner-reported. New real imports, imported correction and cutover require separate owner approval. See [release gates](RELEASE_PLAYBOOK.md).

## Supported legacy backup format

### Source evidence

The diagnostic reader accepts only checksummed `xl-billing-private` version 1. It reads an explicitly selected export. SHA-256 covers the UTF-8 equivalent of `JSON.stringify({ format, version, createdAt, payload })`. Payload preserves ordered `records: [{ key, value }]` with the original raw storage strings. Reject unknown envelope fields, duplicate keys, incompatible ordering/checksum and unsupported versions.

### Financial mapping

- Original invoice dates, numbers and states survive. Compare `amt`, including zero, with `amount` when both are present. Saved `qty` is final. In packs mode verify `qtyPerPack × packCount` against it.
- Embedded cash must reconcile with source paid. `Discount` entries are noncash. Unsupported `openingPaid`, missing receipt evidence and unreconciled totals block integration.
- Independent, explicitly approved nonnegative `openingBal` is separate from invoice debt. Negative credits require a separate policy. Purchases/retail remain evidence outside receivables.
- Map ambiguous Party IDs explicitly. Missing Item identity can preserve a reconciled description. Missing identity and description block the line. Valid manual or previous bills can have no lines.
- The cutoff is a snapshot check using India business dates for timestamps. Reject later records. Checked decimal conversion permits representation noise up to one millionth of a paise. Reject meaningful fractional paise and unsafe JSON number precision.

### Masters, archive and limits

Preserve allowed master fields, explicit City, original source provenance and safe notes. Legacy Area stays archived. Require Qty precision 0–3, with defaults for recognized units and review for unknown units. Omit opaque collections, PINs, cloud credentials and arbitrary audit text. Missing optional purchases/retail yield visible warnings.

Bounds are 20 MiB, 10,000 storage entries, 50,000 collection rows, 300,000 nodes, depth 24, 1,000 object fields, 16,000-byte general strings and 500 bill lines.

## How the old browser app stored data

Historical read-only investigation pinned Xl-billing source at `780db1658c45d1b4fd20015f74f0d9aa0feb22db`. Inspect final effective `index.html` overrides, since later definitions can override earlier scripts. This is evidence for supported imported records.

- Saved Qty is final Qty. Pack count and per-pack fields explain it. They must not multiply a saved amount a second time.
- Preserve original numbers, dates, states, line quantities, rates and explicit zero amounts. Reconcile canonical `amt` and `amount` when both exist.
- Embedded receipt transactions establish cash. Legacy `Discount` payment entries are noncash adjustments. Paid aggregates and audit labels alone cannot establish receipts.
- Removed/cancelled/recycled source state stays inactive. Unknown cancellation dates can block as-of reports. Map Party IDs explicitly. Preserve unresolved Item descriptions without inventing masters.
- Validate checksum and payload before interpretation. Keep original exports private and unchanged.
