# Financial and persistence decisions

[Architecture](ARCHITECTURE.md) identifies the enforcing layers. [Tasks](TASKS.md) records approval and holds. Ask the owner before changing a business rule.

## Source-enforced financial decisions (current)

| ID     | Rule                                                                                                                                                                                          | Rust owner                                                                       |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| FIN-01 | Rust checks integer paise and persists totals. IPC money is decimal-string paise.                                                                                                             | `domain/money.rs`, `domain/billing.rs`, `application/invoices.rs`                |
| FIN-02 | Blank Packs means Open Box. Otherwise positive integer Packs × Qty gives final Qty. Qty uses Item precision 0–3. Rate applies to final units. Round half-up per line, then sum checked paise. | `domain/billing.rs`                                                              |
| FIN-03 | Financial-year serial, idempotent issue, immutable snapshots, initial receipt/allocation and audit share one transaction. Failure consumes no serial.                                         | `application/invoices.rs`, `domain/numbering.rs`                                 |
| FIN-04 | Master edits preserve issued/imported identity, quantity, rate, tax and source snapshots.                                                                                                     | `infrastructure/finance.rs`, `infrastructure/unified_legacy.rs`                  |
| FIN-05 | Independent Payment-In must be fully allocated to eligible debt for the same Party/business. Audited reversal is guarded. Initial invoice receipts are protected from independent reversal.   | `application/payments.rs`                                                        |
| FIN-06 | Eligible Sale amendments/cancellation require revision, reason and request key. Imported originals and ordinary paid edits with active allocations are blocked.                               | `application/revisions.rs`                                                       |
| FIN-07 | Private-v1 import preserves source dates, settlements and provenance. Cash requires transaction evidence. Invoice debt cannot also be independent opening debt.                               | `domain/legacy_import.rs`, `domain/legacy_unified.rs`                            |
| FIN-08 | Eligible Sale/Payment move-to-bin is audited and idempotent. ₹0 Sales and protected imported receipts are blocked. Restore and Permanent Delete are on hold.                                  | `application/recycle_bin.rs`, migrations 0010–0011                               |
| FIN-09 | Business dates are ISO internally and DD/MM/YYYY in entry. India-local dates govern relevant history. FY starts in April. UTC audit time is separate.                                         | `domain/numbering.rs`, invoice editor                                            |
| FIN-10 | Outstanding, allocations and adjustments use checked Rust arithmetic. Reject overflow and invalid writes.                                                                                     | `application/queries.rs`, `application/payments.rs`, `infrastructure/finance.rs` |

## Persistence, recovery and user interaction decisions

| ID     | Rule                                                                                                                                                                                                        |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SYS-01 | Tauri 2, React/TypeScript, Rust and SQLite in this repo. Rust owns saved money.                                                                                                                             |
| SYS-02 | Schema 11. Keep applied migrations 0001–0011 immutable. Approve and verify any additive upgrade.                                                                                                            |
| SYS-03 | Verify hash, ledger and integrity. Restore to a new copy, upgrade verified older schema only in that copy, then switch explicitly.                                                                          |
| SYS-04 | Preserve existing text handling, keyboard focus and drafts. Saved print uses immutable snapshots and the chosen A5 Classic/Compact default.                                                                                |
| SYS-05 | Live-account testing and customer uploads require separate approval. Encrypted local recovery remains available for the current schema. Any new cloud provider or app-connected AI requires separate scope. |
| SYS-06 | Use disposable synthetic profiles for verification. Keep browser, native and owner/device evidence distinct.                                                                                                |
| SYS-07 | Preserve protected installers, backups, old binaries and rollback worktree. Verify other worktree ownership before changes.                                                                                 |

## Current owner scope and explicit holds

Owner-only internal business use; follow autonomous batch delivery and risk-based QA in [AGENTS](../AGENTS.md) and [QA_PLAN](QA_PLAN.md). Hosted CI is consolidated when allowance permits; internal use requires the local and live-device safety gates, and explicit acceptance of any outstanding hosted or publisher risks. Commercial release remains separately gated. Signing, physical pendrive fault tests and updater activation are HOLD for the current scope. No change to source-enforced financial decisions or schema.

See [Tasks](TASKS.md) for scope and [Start Here](START_HERE.md) for release evidence. Imported date correction and extra A5 templates were cancelled.

## Original Phase 1A ADR history

Recover ADR-001–ADR-014 with `git show 1b95420:docs/DECISIONS.md`. They record the original phase and its permissions.
