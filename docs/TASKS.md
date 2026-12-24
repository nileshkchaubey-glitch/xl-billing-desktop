# Tasks

The backlog lives in [GitHub Issues](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues). An agent codes only on issues labelled `approved` (see [AGENTS](../AGENTS.md)). This page lists current priorities, owner decisions and holds.

## Labels

| Label                         | Meaning                                              |
| ----------------------------- | ---------------------------------------------------- |
| `approved`                    | The owner agreed to build it. Agents may start.      |
| `needs-owner`                 | Waiting for an owner decision. Agents do other work. |
| `risk:green` / `risk:red`     | Who merges (AGENTS section 3).                       |
| `agent:claude`, `agent:codex` | Which agent is working on it. One agent per issue.   |

## Current work

| Work                                                                                                                                                                                                                                                                                                                                         | State                                                                                                                                      |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| [#122](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/122) one design style on every screen                                                                                                                                                                                                                              | All screens are done and ship in 0.3.0. Closed after the release.                                                                          |
| [#103](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/103), [#104](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/104), [#105](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/105) profit (part of [#85](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/85)) | Approved, not started.                                                                                                                     |
| [#49](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/49) new Item Register                                                                                                                                                                                                                                               | Approved, not started.                                                                                                                     |
| [#47](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/47) unified registers                                                                                                                                                                                                                                               | Approved; the left Parties list ([#87](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/87)) is done and ships in 0.3.0. |
| [#188](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/188) planner on Home: jobs to tick and short notes                                                                                                                                                                                                                 | Approved; starts after the 0.3.0 release.                                                                                                  |
| [#64](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/64) safe public repository                                                                                                                                                                                                                                          | Approved, open.                                                                                                                            |
| [#26](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/26) roadmap and owner policy                                                                                                                                                                                                                                        | Standing decisions; read its comments before release work.                                                                                 |

Done and closed: purchases, stock and Payment-Out (#88–#102, shipped in 0.2.0), official app updates (#25, shipped in 0.1.16), cleanup (#42), agent rulebook (#35), stale draft PR #31 and Drive staging #15 (closed 12 Dec 2026).

## Waiting for owner decision

- [#16 Payment-In edit](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/16): approve the audited reversal + replacement rule.
- [#17 Sales sort persistence](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/17): on hold pending owner review.
- [#24 Pending Payment & Dispatch](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/24): describe the real dispatch and collection workflow first.
- [#120 Recycle Bin: reversed Payment-Outs](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/120): approve or leave.
- [#28 Appearance themes](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/28): deferred.
- [#143 Update ESLint tools](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/143): security reports in developer tools only, not urgent; approve or leave.

## Holds (do not build without a new owner decision)

- Editing a paid invoice that has active allocations; deleting ₹0 invoices; Recycle Bin restore or permanent delete.
- Authenticode signing, physical pendrive fault tests.
- Cancelled: correcting imported originals; extra A5 templates; Google Drive backup (retired, do not bring back).

## Future ideas (not approved)

Each needs an issue with the owner's business rules before work starts.

1. Expense register.
2. GST (last).
3. Friendly message when the database is from a newer app version.
