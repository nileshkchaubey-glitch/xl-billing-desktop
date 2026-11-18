# Supported legacy backup mapping

## Source evidence

The diagnostic reader accepts only checksummed `xl-billing-private` version 1. It reads an explicitly selected export. SHA-256 covers the UTF-8 equivalent of `JSON.stringify({ format, version, createdAt, payload })`. Payload preserves ordered `records: [{ key, value }]` with the original raw storage strings. Reject unknown envelope fields, duplicate keys, incompatible ordering/checksum and unsupported versions.

## Financial mapping

- Original invoice dates, numbers and states survive. Compare `amt`, including zero, with `amount` when both are present. Saved `qty` is final. In packs mode verify `qtyPerPack × packCount` against it.
- Embedded cash must reconcile with source paid. `Discount` entries are noncash. Unsupported `openingPaid`, missing receipt evidence and unreconciled totals block integration.
- Independent, explicitly approved nonnegative `openingBal` is separate from invoice debt. Negative credits require a separate policy. Purchases/retail remain evidence outside receivables.
- Map ambiguous Party IDs explicitly. Missing Item identity can preserve a reconciled description. Missing identity and description block the line. Valid manual or previous bills can have no lines.
- The cutoff is a snapshot check using India business dates for timestamps. Reject later records. Checked decimal conversion permits representation noise up to one millionth of a paise. Reject meaningful fractional paise and unsafe JSON number precision.

## Masters, archive and limits

Preserve allowed master fields, explicit City, original source provenance and safe notes. Legacy Area stays archived. Require Qty precision 0–3, with defaults for recognized units and review for unknown units. Omit opaque collections, PINs, cloud credentials and arbitrary audit text. Missing optional purchases/retail yield visible warnings.

Bounds are 20 MiB, 10,000 storage entries, 50,000 collection rows, 300,000 nodes, depth 24, 1,000 object fields, 16,000-byte general strings and 500 bill lines. See [diagnostic flow](LEGACY_MIGRATION.md) and [original mapping](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/blob/a9867b9332181ab6003214385e8e83a397036810/docs/LEGACY_FORMAT_NOTES.md).
