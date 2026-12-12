# Tasks

The backlog lives in [GitHub Issues](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues). An agent codes only on issues labelled `approved` (see [AGENTS](../AGENTS.md)). This page lists current priorities, owner decisions and holds.

## Labels

| Label                         | Meaning                                              |
| ----------------------------- | ---------------------------------------------------- |
| `approved`                    | The owner agreed to build it. Agents may start.      |
| `needs-owner`                 | Waiting for an owner decision. Agents do other work. |
| `risk:green` / `risk:red`     | Who merges (AGENTS section 2).                       |
| `agent:claude`, `agent:codex` | Which agent is working on it. One agent per issue.   |

## Current work

| Work                                                                                                          | Agent  | State                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| [#42](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/42) cleanup and auto-mode foundation | Claude | Approved 12 Dec 2026, before new features. Phase A (docs) now; B and C (old updater code, tests) wait for the owner's "merge karo". |
| [#26](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/26) roadmap and owner policy         | Owner  | Standing decisions; read its comments before release work.                                                                          |

Done and closed: official app updates (#25, shipped in 0.1.16), agent rulebook (#35), stale draft PR #31 and Drive staging #15 (closed 12 Dec 2026).

## Waiting for owner decision

- [#16 Payment-In edit](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/16): approve the audited reversal + replacement rule.
- [#17 Sales sort persistence](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/17): on hold pending owner review.
- [#24 Pending Payment & Dispatch](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/24): describe the real dispatch and collection workflow first.
- [#28 Appearance themes](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/28): deferred.

## Holds (do not build without a new owner decision)

- Editing a paid invoice that has active allocations; deleting ₹0 invoices; Recycle Bin restore or permanent delete.
- Authenticode signing, physical pendrive fault tests.
- Cancelled: correcting imported originals; extra A5 templates; Google Drive backup (retired, do not bring back).

## Future ideas (not approved)

Each needs an issue with the owner's business rules before work starts.

1. Purchases, suppliers and Payment-Out (decide numbering, openings, tax).
2. Expense register.
3. Stock ledger with weighted-average cost; negative stock allowed with a warning.
4. Bill-wise margin using the purchase rate saved on each bill line.
5. GST (last).
6. Friendly message when the database is from a newer app version.
