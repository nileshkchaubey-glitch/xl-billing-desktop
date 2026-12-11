# Tasks

The backlog lives in [GitHub Issues](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues). An agent codes only on issues labelled `approved` (see [AGENTS](../AGENTS.md)). This page lists current priorities, owner decisions and holds.

## Labels

| Label                         | Meaning                                              |
| ----------------------------- | ---------------------------------------------------- |
| `approved`                    | The owner agreed to build it. Agents may start.      |
| `needs-owner`                 | Waiting for an owner decision. Agents do other work. |
| `risk:green` / `risk:red`     | Who merges (AGENTS section 2).                       |
| `agent:claude`, `agent:codex` | Which agent is working on it. One agent per issue.   |

## Current work (approved before the new rules; keep its owner)

| Work                                                                                                                                                                           | Agent  | State                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ | ---------------------------------------------------------------------------- |
| [#25](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/25) / [PR #34](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/34) automatic updater | Codex  | In progress; uncommitted Dell work exists, do not reset it. Activation HOLD. |
| [#26](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/26) roadmap and owner policy                                                                          | Owner  | Standing decisions; read its comments before release work.                   |
| [PR #35](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/35) agent rulebook and docs cleanup                                                                  | Claude | Draft; docs only.                                                            |

**Small follow-ups that ride along with the next code PR** (its CI runs anyway, so no extra CI minutes): add `CLAUDE.md` (`Follow @AGENTS.md`), issue and PR templates, fix the UI guide link in `.agents/skills/xl-billing-ux/SKILL.md`, fix two archive links in `tests/windows/README.md` and `tests/windows/OWNER_TEST.md`.

## Waiting for owner decision

- [#16 Payment-In edit](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/16): approve the audited reversal + replacement rule.
- [#17 Sales sort persistence](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/17): on hold pending owner review.
- [#24 Pending Payment & Dispatch](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/24): describe the real dispatch and collection workflow first.
- [#28 Appearance themes](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/28): deferred until after 0.1.14.
- [#15 Retired Drive staging](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/15): historical; close when the owner agrees.

## Holds (do not build without a new owner decision)

- Editing a paid invoice that has active allocations; deleting ₹0 invoices; Recycle Bin restore or permanent delete.
- Updater activation, Authenticode signing, physical pendrive fault tests.
- Cancelled: correcting imported originals; extra A5 templates; Google Drive backup (retired, do not bring back).

## Future ideas (not approved)

Each needs an issue with the owner's business rules before work starts.

1. Purchases, suppliers and Payment-Out (decide numbering, openings, tax).
2. Expense register.
3. Stock ledger with weighted-average cost; negative stock allowed with a warning.
4. Bill-wise margin using the purchase rate saved on each bill line.
5. GST (last).
6. Friendly message when the database is from a newer app version.
