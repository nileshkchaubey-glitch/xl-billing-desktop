# Recycle Bin — historical design proposal

The approved single-table history and eligible audited Sales/Payment move-to-bin are implemented. Eligibility, reason, idempotency and allocation rules are enforced in Rust. ₹0 Sales and protected imported receipts remain blocked. Restore and Permanent Delete remain on hold.

See [current decisions](DECISIONS.md), [Tasks](TASKS.md) and the [original 5 November 2026 design](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/blob/a9867b9332181ab6003214385e8e83a397036810/docs/PROPOSAL_0112_UNIVERSAL_TRANSACTION_RECYCLE_BIN.md).
