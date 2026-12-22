# XL Billing Desktop — Limitations and Risk Controls

Current state: [Start Here](START_HERE.md). Holds: [Tasks](TASKS.md). Safety rules: [AGENTS](../AGENTS.md).

## Product and verification limits

- This is an offline billing application, not a complete GST, expenses or general-ledger system. Purchases, Payment-Out and stock are in the app since 0.2.0. Keep proposed accounting expansion in the future backlog.
- Eligible Sales Edit exists; imported originals and ordinary paid Sales edits with active allocations remain guarded. Payment-In reversal exists; do not assume receipt replacement/Edit exists.
- Recycle Bin history and eligible audited deletion exist. Zero-value Sales restrictions and Restore/Permanent Delete holds must not be bypassed.
- Initial invoice receipts and protected imported receipts cannot be independently rewritten/reversed as ordinary receipts. Independent Payment-In must satisfy the existing full-allocation policy.
- Import cannot manufacture missing Item/Party mappings, cash dates, cancellation times or financial settlements. Restrict/reject unsupported evidence rather than fabricate history or outstanding.
- A debounced draft can lose the latest unsaved keystrokes on sudden shutdown. An unsaved draft is not an issued invoice.
- Same-disk automatic backup is not independent disaster recovery. Original generations are not automatically approved for pruning.
- Browser simulations, native hosted runs, screenshots and synthetic PDFs establish different facts. Customer installed-binary identity, financial reconciliation and independent recovery need their own evidence.
- Existing cloud source modules do not grant consent for account access, live sync, automatic upload or app-connected AI. The historical pilot installer is unsigned.

## Operational caveats

SQLite WAL/FULL, foreign keys, busy timeout and checked migration ledgers reduce risk but do not certify every disk-full, permission, sudden-power-loss or hardware case. Validate changes against the affected failure modes.
