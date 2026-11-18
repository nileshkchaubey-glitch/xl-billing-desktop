# Legacy effective source analysis

Historical read-only investigation pinned Xl-billing source at `780db1658c45d1b4fd20015f74f0d9aa0feb22db`. Inspect final effective `index.html` overrides, since later definitions can override earlier scripts. This is evidence for supported imported records.

- Saved Qty is final Qty. Pack count and per-pack fields explain it. They must not multiply a saved amount a second time.
- Preserve original numbers, dates, states, line quantities, rates and explicit zero amounts. Reconcile canonical `amt` and `amount` when both exist.
- Embedded receipt transactions establish cash. Legacy `Discount` payment entries are noncash adjustments. Paid aggregates and audit labels alone cannot establish receipts.
- Removed/cancelled/recycled source state stays inactive. Unknown cancellation dates can block as-of reports. Map Party IDs explicitly. Preserve unresolved Item descriptions without inventing masters.
- Validate checksum and payload before interpretation. Keep original exports private and unchanged. See [format rules](LEGACY_FORMAT_NOTES.md) and the [diagnostic guide](LEGACY_MIGRATION.md).

[Full original source analysis](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/blob/a9867b9332181ab6003214385e8e83a397036810/docs/LEGACY_EFFECTIVE_SOURCE.md).
