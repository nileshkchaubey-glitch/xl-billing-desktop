# XL Billing Desktop tasks

Verify current state in [START_HERE](START_HERE.md) and the linked GitHub issues before taking work. Issue acceptance is separate from authorization to change financial rules or access customer systems.

## Tracked work

| Issue                                                                        | Scope                                                                                                                                                       |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [#14](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/14) | Repository guidance and status reconciliation. This documentation change addresses it. Use GitHub for the final delivery state.                             |
| [#15](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/15) | Investigate workspace binding across Drive snapshot creation, validation and packaging. Isolate evidence before proposing any fix.                          |
| [#16](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/16) | Design audited Payment-In edit as reversal and replacement of an eligible receipt. Owner approval of financial semantics is required before implementation. |
| [#17](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/17) | Persist the selected Sales sort column and direction, preserving current sorting, filters and pages.                                                        |

## Future backlog

- Purchase-cost snapshots and labelled estimated margin. Preserve unknown historical costs as unknown.
- Supplier purchases, Payment-Out and expense register. Decide numbering, openings, tax treatment and corrections first.
- Optional stock ledger, weighted-average costing and accurate margin. Decide openings, adjustments, tracking defaults and negative-stock behavior.
- Archived cloud backup prototypes cover scheduling/retention, local encrypted outbox, profile binding, independent readback, relay, OAuth and recovery. Keep as future design work pending separate owner approval.
- Wider Windows rollout and off-device recovery verification require representative device evidence and approved release scope.

## Holds and recorded decisions

- Paid Sales edit with active allocations, zero-value Sales delete and Recycle Bin restore require an approved financial policy. Permanent deletion is outside the near-term backlog.
- Imported-original corrections and extra A5 templates were cancelled. Keep immutable originals and the existing Classic/Compact options.
- Preserve staged installers, protected backups and old worktrees. Financial refactors and dependency cleanup were dropped from immediate scope. Keep supported Linux dev scripts.
