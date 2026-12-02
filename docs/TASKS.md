# XL Billing Desktop roadmap

Read [START_HERE](START_HERE.md) for evidence, [AGENTS](../AGENTS.md) for approval boundaries, and [live roadmap #26](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/26) for issue navigation. GitHub Issues own live issue state; this queue owns approved priorities. Resolve exact source and inspect current work before edits.

## v0.1.14 owner priorities (2 December 2026)

| Order | Task                                                                                 | State / next action                                                                                                                                                                                                                                                                          |
| ----- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0-A  | Risk-based CI                                                                        | DONE on feature branch d656692; focused checks PASS. Integrate with P0-C in one batch; hosted execution pending.                                                                                                                                                                             |
| P0-B  | Dell and GitHub organization                                                         | Safe first pass DONE: eight remote branches, three worktrees removed. Further cleanup deferred where evidence, edits or protected refs exist.                                                                                                                                                |
| P0-C  | Documentation overhaul                                                               | DONE in integration branch; formatting, 52 relative links, preserved navigation anchors and whitespace PASS. Main integration pending.                                                                                                                                                       |
| P1    | [Updater #25](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/25) | IN PROGRESS, development only. Source comparison DONE; pure handoff/disk policy implemented. Signed verifier and fixtures DONE with opt-in dependencies. Next integrate bounded transport and one-time consent on current baseline; no old UI imports. Activation, signing and hosting HOLD. |
| P2    | Item register layout                                                                 | MISSING (new redesign). Keep existing keyboard-first behavior and data model. Review current register before editing.                                                                                                                                                                        |
| P3    | Reporting improvements                                                               | MISSING (new scope). Reuse existing authoritative reports, exact integer-paise data and pagination. New accounting rules/schema need approval.                                                                                                                                               |

Current development refs: Dell `feature/windows-updater-preflight` at `0f16b8b873e58d785fce0248edfb7316191d6a17`; GitHub `feature/auto-update-safety-core` at [05f6089](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/commit/05f6089e86faaf0b3a3563e8b53372a6a49ddd1d). Neither is an enabled production updater. See [update safety plan](WINDOWS_UPDATE_SAFETY_PLAN.md).

## Tracked work and holds

| Issue                                                                                               | Disposition                                                                                                                                                                                   |
| --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [#19 Keyboard incident](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/19)      | OPEN investigation; physical Enter/Tab/Escape/Backspace owner-verified on Dell 0.1.12; historical customer cause and pilot equivalence UNVERIFIED. Reuse relevant corrected release evidence. |
| [#28 Appearance themes](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/28)      | HOLD by owner; keep Modern Purple as sole appearance.                                                                                                                                         |
| [#24 Payment & Dispatch](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/24)     | Draft outside this release; use existing Party Ledger and Payment-In.                                                                                                                         |
| [#17 Sales sort persistence](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/17) | HOLD; no schema 12.                                                                                                                                                                           |
| [#16 Payment-In edit](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/16)        | Approval needed for audited reversal/replacement policy.                                                                                                                                      |
| [#15 Retired Drive staging](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/15)  | Historical open issue; WP1 removed path. Do not close without approval.                                                                                                                       |

## Release and acceptance

Corrected v0.1.13 QA DONE, shop working and first backup owner-confirmed. Independent shop received hash, recovery and financial reconciliation remain UNVERIFIED. Verify separate-copy backup recovery only when authorized. Signing, physical pendrive faults and updater activation HOLD. No commercial release authorization. See [START_HERE](START_HERE.md), [release acceptance](RELEASE_0113_ACCEPTANCE.md) and [release playbook](RELEASE_PLAYBOOK.md).

### WP6 acceptance

Scoped Dell PASS: locally staged OneDrive first-run restore and nine-table restart reconciliation. Cross-device and custom-folder-only recovery UNVERIFIED. Historical close/restart scheduling and prior upload evidence: [prior task record](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/blob/d6566924451b0b764fac408ef77bb455b9f6307a/docs/TASKS.md#wp6-acceptance).

## Implemented

Billing, Party/Item masters, receipt/reversal and eligible Sales corrections, guarded Recycle Bin, Item Trace, A5 print, local and OneDrive recovery, Option 3 layout/Focus Mode, due-date filters, dashboard views, report keyboard pagination and isolated QA tooling. See [current evidence](START_HERE.md) and [prior capability and evidence matrix](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/blob/d6566924451b0b764fac408ef77bb455b9f6307a/docs/TASKS.md#implemented). Existing Items search and reporting are implemented; P2/P3 are improvements, not claims of missing base functions.

## Future backlog

Not approved for implementation: friendly schema incompatibility startup message; purchase-cost snapshots and labelled estimated margin; purchases, Payment-Out and expenses; optional stock ledger, weighted-average costing and accurate margin; historical cloud prototypes. Keep unknown costs unknown. Decide opening balances, tax, numbering, adjustments and financial corrections before implementation.

## Holds and recorded decisions

Paid Sales edit with active allocations, zero-value Sales delete and Recycle Bin restore require approved financial rules. Permanent deletion outside near-term scope. Imported-original corrections and extra A5 templates cancelled. Preserve protected backups, installers, locked worktrees, evidence and pending edits. No unrelated refactors or dependency cleanup. Prior full roadmap and historical proof: [d656692 TASKS](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/blob/d6566924451b0b764fac408ef77bb455b9f6307a/docs/TASKS.md).
