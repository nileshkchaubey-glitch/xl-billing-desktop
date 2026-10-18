# XL Billing Desktop — Current Development Handoff

Repository: nileshkchaubey-glitch/xl-billing-desktop
Branch: feature/local-mvp-finalization
Last committed application checkpoint: d014f46

## Completed milestones
- Offline billing foundation
- Invoice and payment workflows
- Verified backup and isolated restore
- Legacy JSON compatibility and synthetic import
- Invoice layout improvement

## Current P0 — In Progress
Unified historical invoice and payment migration.

Imported historical invoices must appear in regular Sales.
Imported receipts must appear in normal Payments.
Outstanding balances must never be duplicated.

Existing uncommitted migration changes must be preserved.

## Verification still required
- Rust financial reconciliation
- Transaction rollback and idempotency
- Existing opening balance profile compatibility
- Unified Sales and Payment integration tests
- GUI-only import and automatic workspace activation
- Windows installer and owner acceptance

## Deferred
GST, purchases, stock and inventory.

## Rules
- Synthetic data only
- Rust owns financial integrity
- Never alter the legacy Chrome billing repository
- No merge or production deployment without owner approval
- Read actual local Git state before continuing
