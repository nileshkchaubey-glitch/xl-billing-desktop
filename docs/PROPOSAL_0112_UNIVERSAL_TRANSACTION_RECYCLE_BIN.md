# XL Billing Desktop 0.1.12 — Universal Transaction Recycle Bin (Design Proposal)

**CURRENT STATUS (source-reviewed 16 November 2026):** The 0.1.12/schema-11 app contains guarded, audited eligible Sales and independent Payment-In move-to-bin with a single-table UI (commits `2e63054`, `e082b53`, `7c22c10`). Original imported records and initial invoice receipts are protected. **₹0 Sales Delete remains blocked; Restore and Hard Delete are ON HOLD.** One customer pilot is owner-reported, not independently certified. Follow [TASKS](TASKS.md) and [DECISIONS](DECISIONS.md); historical proposals do not authorize new financial behavior.

## Historical design proposal and phased checkpoints (5 November 2026)

The original dated notes below are preserved for evidence, including now-superseded `PENDING`, schema-9 and app-0.1.11 statements. They are **not current implementation status**.

**Implementation checkpoint (5 Nov 2026):** B1 Payment backend `2e63054`, B2a Sales audited backend/schema11 `e082b53`, B2b connected simple UI `7c22c10` DONE in local isolated Dell branch, focused Rust 21/21 + Dell host React 60/60 + production/bridge Cargo checks PASS. Real explicit deleted entries only; original direct Cancel/Reverse remain history. Payment Restore and permanent purge HOLD. Zero-total Sales Move temporarily blocked by positive-only schema10 Bin amount constraint, normal zero invoices/Cancel unaffected. This proposal retains older design discussion below for historical evidence; current owner-approved UI is one simple full-width list with filters, no separate History tab or detail panel. Native GUI and 0.1.12 release acceptance NOT YET VERIFIED; app metadata 0.1.11, schema11. Do not release or install on customer profile.

**Status (updated 5 Nov 2026):** PHASE A SIMPLE READ-ONLY UI IMPLEMENTED in local app code commit `fcf3337d71f3357bebf3f7a60f986a8b97fba534` on `feature/0112-kickoff-20261104`; focused React 19/19 PASS and TypeScript/lint/format/architecture PASS, native GUI SKIPPED. Approved final UI has one table and filters, **no History tab, cards or details side panel** (supersedes earlier draft below); no backend query/index because schema 9 contains no actual trash entries, so real screen correctly shows empty. Prior Cancelled/Reversed history remains separate. PHASE B owner-approved implementation PARTIAL: B1 Payment-In backend DONE in `2e63054`, focused Rust B1 9/9 PASS, schema10, business-scoped list IPC; unpaid positive-total Sales handler B2a DONE in `e082b53`, schema11; B2b UI wiring PENDING. ₹0 Sales Move temporarily BLOCKED due schema10 positive amount CHECK, while ordinary zero-total issue/cancel remain allowed; owner policy/migration decision pending. Payment Restore and permanent purge HOLD. Payment Restore execution and permanent purge remain HOLD. No Rust, SQLite, contract or customer-data changes.

**Source checkpoint:** Dell `C:\dev\xl-billing-0112-20261104`, branch `feature/0112-kickoff-20261104`, HEAD `b07b58c31f0715b94ee61712008f99d7834e5e5b`; latest app feature SHA `2820b3c6f34599f9a5dacdc0a4ac00f24574ac6c`; SQLite schema 9. No overlapping active Codex implementation observed at audit. Other worktrees/installed apps protected.

## Evidence boundary and Vyapar benchmark

- User-provided Vyapar screenshot (5 Nov 2026): a single **Recycle Bin** displays `Sale` and `Payment-In` in the same table; transaction date, reference, party, transaction type, payment type, amount and deleted-on date; text search, custom date range and All Firms filter, single-row selection, `Restore`, `Delete Permanently`, and `Empty Trash`. This proves UI presentation, not backend cascade or permissions. Another user screenshot shows `Payment-In > Delete > confirmation`.
- Vyapar's official March 2022 v8.4.0 changelog names `Restore deleted transactions using Recycle Bin feature`: https://vyaparapp.in/release?page=2.
- Vyapar's official transaction reporting guide states deleted entries are absent from active reports and may be checked in Recycle Bin: https://vyaparapp.in/guides/how-to-check-transaction-reports-in-vyapar-app.
- Vyapar's official audit trail guide describes transaction change tracking and history retained on cancellation: https://vyaparapp.in/videos/how-to-use-audit-trail.
- Private `nileshkchaubey-glitch/research` and Dell `C:\dev\vyapar-rea-research-20261030` are **REA-only evidence**, not working vendor specification. No authenticated end-to-end Vyapar deletion/restore posting chain or original database schema was recovered. Do not copy vendor internal code or assert verified semantics for every transaction type.
- A screenshot of a `Delete Permanently` button does **not** establish the actual purge rules. Do not replicate dangerous financial purging on visual evidence alone.

## Existing XL Billing inventory — avoid duplication

| Class                                                          | Existing evidence                                                                                                                                       | Proposed Recycle Bin behavior                                                                                                                                                             |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Sales Invoice (new, issued)**                                | `application/revisions.rs::cancel_invoice` and `InvoiceDetail.tsx`; cancellation preserves number/revisions and requires an unpaid non-imported invoice | Eligible only after Rust preflight; use existing audited cancellation semantics; never reuse invoice numbers. Do not claim Cancelled = deleted unless a distinct trash event is recorded. |
| **Payment-In (independent)**                                   | `application/payments.rs::reverse_payment`, `infrastructure/finance.rs`; atomic ACTIVE→REVERSED with reason, idempotency and audit                      | Eligible only where existing reversal allows. A proposed trash event could annotate the intent; re-use reversal calculation; preserve original receipt and allocations.                   |
| **Imported invoices/receipts**                                 | `unified_legacy.rs` and imported-guard in `revisions.rs` / `payments.rs`                                                                                | EXCLUDED from delete/restore. Original imported snapshots, receipts, identity and provenance immutable; owner cancelled imported corrections.                                             |
| **Invoice-initial auto receipt**                               | Payment IDs whose idempotency key starts `invoice:`                                                                                                     | EXCLUDED from independent deletion; invoice issuance and initial receipt are a coupled event.                                                                                             |
| **Opening receivables / old source adjustments**               | Versioned sources and audited opening ledger; historical immutable records                                                                              | EXCLUDED pending a separate source-correction policy; they are not ordinary transactions to trash.                                                                                        |
| **Parties, Items, Drafts, backup files**                       | Master-data and recovery workflows                                                                                                                      | OUT OF SCOPE for financial transaction Recycle Bin.                                                                                                                                       |
| **Purchase, Payment-Out, Expense, Returns/Credit Notes, etc.** | Not yet active financial transaction modules in the verified XL Billing branch                                                                          | FUTURE ADAPTER ONLY. No stub that fabricates accounting support.                                                                                                                          |

**Status:** Existing audited reversals/cancellations and their balance/report tests DONE; universal bin index/UI/intent classification MISSING; true restoration (especially Payment-In), permanent purge and per-type rules NOT IMPLEMENTED.

## Prior UX proposal (superseded by approved simple single-table UI on 5 Nov 2026)

The earlier details-pane and history-filter ideas below are archival design options, **not** part of the approved or implemented Phase A UI. Actual UI is a single full-width table with deleted-on filters, search, selection and disabled action buttons.

- Navigation: **Utilities > Recycle Bin**, plus `Move to Recycle Bin` action only for currently eligible transactions.
- Compact table: selected action, transaction date, number/reference, party, type, payment method, amount, deleted at (India local), reason, and source. Search and filter by date, type, party and current business profile. Multi-firm behavior is NOT promised; do not silently cross profile boundaries.
- Separate detail pane: immutable original document/reference, deletion actor/reason/time, affected invoice/opening IDs, recalculated current balances before/after, linked audit events, and `Why action unavailable`.
- Before deletion: Rust-generated impact preview explaining financial effect and dependencies; user must enter a reason and explicitly confirm. On failure, no half-deleted state and no automatic cascade that silently reverses another receipt.
- `Restore`: visible but **disabled with “Not yet supported — financial restore is on hold”**, or withheld entirely until policy accepted; never render a button that implies a working action.
- `Delete Permanently` and `Empty Trash`: **disabled/absent** for posted financial records pending explicit owner/data retention policy; app must not destroy source snapshots, immutable audits, ids, accounting evidence or used invoice numbers.
- No bulk financial delete in the first phase. One record per atomic command; keyboard focus, Escape/Cancel, Unicode and offline accessibility supported.

## Proposed accounting/state model (NOT APPROVED)

```text
Eligible active document
     | Rust validation + read-only impact preview
     v
Owner confirms reason -> Rust BEGIN IMMEDIATE
     | use existing per-type financial cancellation/reversal
     | append immutable trash-intent + financial audit event
     | commit together or rollback everything
     v
Recycle Bin index (historical original remains in SQLite)
     | Restore requested
     v
HOLD — no Payment Restore executor; future type-specific policy.
```

- **Central index is not a replacement ledger.** Prefer a future additive versioned migration after approval, with `recycle_bin_entries` as searchable intent/index (business_id, kind, original_id, deleted_at, effective_business_day, actor, reason, original_snapshot_hash, event_id, state) and an append-only `transaction_lifecycle_events` trail. Unique active trash membership, idempotency and expected revision/consistency checks prevent duplicate processing. Database migrations must be append-only; do not change schemas 1–9.
- Each type must have its **own Rust policy handler** (`SalesInvoiceTrashPolicy`, `IndependentReceiptTrashPolicy`, later additional types); a generic SQL `is_deleted` toggle cannot safely implement accounting. The shared UI invokes typed IPC; Rust determines eligibility and consequences.
- Payment reversal currently changes `payments.status` to `REVERSED` but keeps `payment_allocations` and `opening_allocations`. Current balances query active payments; as-of reports have dated reversal records. Reuse this verified model instead of manual client-side “cascade recalculation”.
- Sales invoice cancellation is already audited, preserves source snapshots and issued numbering, and rejects active allocations. For an invoice with payments, **BLOCK** deletion with explicit references; don't auto-delete/reverse other independently valid receipts. Even after linked receipts reverse, imported/source protections still apply.
- If a receipt has multiple allocations, a single atomic reversal affects every linked invoice and opening. Financial projections (outstanding, ledgers, aging, collections, statement, as-of reports) must read the same authoritative transaction state/event date. Invalidate React query caches only after the Rust commit succeeds.
- **Critical distinction:** existing business `CANCELLED` and `REVERSED` states do not automatically mean `moved to bin`. A distinct, auditable trash-intent event is required; do not retroactively re-label historical reversals or cancellations as deletions.
- **Permanent delete = NO** in proposed v1. Future retention rules need owner/legal review; never physically purge posted financial source evidence on an ordinary operator click.
- **Restore execution = HOLD**, including direct REVERSED→ACTIVE mutation. A future design must preserve as-of reporting chronology, compensate/append events, revalidate original allocations against newly made payments, prevent overpayment and numbers reused, and keep both original and reverse history. Neither `Restore original ID` nor `Create replacement receipt` is approved here.

## Phased implementation status (updated 5 Nov 2026)

**Phase A — Read-only UI DONE (`fcf3337`):** Owner-approved single-screen Recycle Bin, only Sale and Payment-In type filters for currently supported transaction classes; empty production data without a bin index; no detail pane or history tab; existing reversed/cancelled remain their original history, not deleted. 19/19 focused React tests PASS, no Rust/SQLite API/migration or financial writes. A separate read-only bin index/query is deferred until approved lifecycle event storage exists.

**Phase B — Audited Move-to-Bin for eligible existing types:** After owner approval of deletion meaning and edge cases, introduce additive schema + typed Rust commands. Begin with independent Payment-In reusing `reverse_payment` and unpaid, non-imported Sales invoices reusing `cancel_invoice`; explicit before/after dependency preview, reason and one atomic state+trash event. Payments already reversed by older actions remain history, not automatically moved to bin.

**Phase C — Future financial transaction adapters:** Only when real Purchase, Expense, Return, Payment-Out modules are implemented and their own posting/reversal semantics are independently approved; never add dummy generic deletes.

**Phase D — Restore design/testing:** On HOLD. No Payment Restore production execution, no direct `status='ACTIVE'` update. Invoice and other restore executors also require separate owner-approved rules; disabled initially.

## Acceptance matrix before any financial code

1. Synthetic independent receipt allocated to multiple invoices and an opening; trash candidate affects _all_ balances atomically, keeps allocation rows and audit, survives restart.
2. Invoice with any active receipt must be blocked; no silent payment removal. Unpaid eligible invoice uses existing cancellation and immutable numbering/version behavior.
3. Imported originals, invoice-initial receipts, openings/source adjustments, already reversed/cancelled records, wrong business and incompatible dates must be blocked or correctly classified.
4. Validate before/after party outstanding, invoice settlement, aging, daily collection, cash flow where currently implemented, statement as-of cutoff and audit chronology; no future event changes a past cutoff.
5. Concurrent/duplicate requests, crash/SQLite write failure, audit insertion failure, stale preview and retry must rollback or idempotently yield same outcome. Backup/recovery preserves lifecycle evidence.
6. UI read-only list, filters, selection, explicit disabled Restore/Empty Trash, keyboard navigation, Unicode, accessibility and no access to another profile. Native Windows tests use disposable synthetic data only.
7. Compare relevant existing Rust tests (`rapid_mvp_qa.rs`, `finance_regressions.rs`, `opening_receivables_qa.rs`, `unified_legacy.rs`) without rerunning large previously passed suites unnecessarily.

## Owner approval gates (NOT YET RESOLVED)

1. Does `Move to Recycle Bin` for **Payment-In** mean an audited permanent-on-history reversal _plus_ trash intent? **Recommended yes**, not a reversible bookkeeping edit.
2. Does the equivalent **Sales Invoice** action use existing unpaid-only cancellation? **Recommended yes**; paid/allocated invoices blocked; originals/imported protected.
3. Shall `Delete Permanently` / `Empty Trash` remain unavailable for any posted financial record? **Recommended yes** to avoid destroying evidence.
4. Do historical `REVERSED/CANCELLED` entries appear in a separate history filter rather than falsely as `Deleted`? **Recommended yes**.
5. On Payment Restore, no action can execute until the owner separately specifies original reactivation vs compensating new receipt, conflict resolution, event dates and audit/report treatment; current directive is HOLD.

**Implementation note (5 Nov 2026):** Phase A owner-approved React-only UI code and tests were implemented and locally committed; no schema migration, Rust/financial API, test-data mutation, binary/installer, push, merge or customer release. Phase B still requires owner financial rule approval; Restore execution remains HOLD.
