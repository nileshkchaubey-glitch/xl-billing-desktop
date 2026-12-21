# XL Billing Desktop — current state

Read [AGENTS](../AGENTS.md) first. This page says what is true now; resolve live `main` before relying on it.

## Version

| Item        | State                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `main`      | App 0.1.17, released 15 Dec 2026 ([v0.1.17](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/releases/tag/v0.1.17)): new sidebar, Sale and Payment-In register tools, short report names, Esc goes back, lists keep their filters. SQLite schema 11 (migrations 0001–0011) in 0.1.17; `main` has schema 15 (0012 party type, 0013 stock ledger, 0014 purchases, 0015 Payment-Out; not released yet).                                                        |
| Customer PC | 0.1.16 installed by the owner on 12 Dec 2026; backup, totals and A5 print checked by the owner. 0.1.17 is offered there through App Updates; the owner tells the customer when to press Update.                                                                                                                                                                                                                                                                        |
| Dell        | Owner's PC, test data only. 0.1.17 arrived by automatic update on 15 Dec 2026 (first real update; [#80](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/80)).                                                                                                                                                                                                                                                                                       |
| Updater     | Official Tauri updater ([#25](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/25)): signed, version-bound updates from `https://xl-billing-updates.nileshk-chaubey.workers.dev/latest.json` (backup: `xl-billing-updates.pages.dev`, blocked by some Indian providers); backup before install. 0.1.17 is live there. A missing backup folder stops an update safely ([#82](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/82)). |

## What the app does

- Offline, keyboard-first New Sale and Edit Invoice (Focus Mode), numbering, drafts, Ctrl+S / Ctrl+Shift+S / Ctrl+P.
- Sales register with search, filters, columns and sorting (sorting resets on restart, [#17](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/17)); Pending Payments with due-date filters.
- Payment-In with allocations and audited reversal; Party statements and outstanding.
- Eligible Sales Edit and audited Sales/Payment delete to Recycle Bin; Item Sales Trace.
- Parties and Items registers with search; quick-create from New Sale; CSV exchange.
- Reports workspace (0.1.14): compact report groups and filters, expand action, sticky first column; Daily Collections, Party Outstanding, Aging, Smart Insights; customizable Dashboard. Design notes: [P3_BUSINESS_INTELLIGENCE](P3_BUSINESS_INTELLIGENCE.md).
- A5 Classic and Compact print.
- Local verified backup and isolated restore; OneDrive backup with schedule; encrypted `.xlbenc` restore (schema 11 or older; older is upgraded in the restored copy).

## Known limits

- Not built: Purchases list and purchase edit (the New Purchase entry screen is built but not released), Payment-Out, expenses, stock, GST, Payment-In edit. See [TASKS](TASKS.md) and [KNOWN_LIMITATIONS](KNOWN_LIMITATIONS.md).
- OneDrive restore was verified only with a locally staged backup on the Dell; restore on another PC or from a custom folder only is **unverified**.
- Not verified: physical pendrive full/disconnect faults, Authenticode signing, direct 0.1.12 → corrected 0.1.13 upgrade, Reports at native 1920 width (blocked by the Dell screen size; browser check passed).
- Keyboard incident [#19](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/19) is closed as "no recurrence"; root cause unknown.

## Where things are

- Work: [GitHub Issues](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues) and [TASKS](TASKS.md).
- Code: [REPOSITORY_MAP](REPOSITORY_MAP.md) · design: [ARCHITECTURE](ARCHITECTURE.md), [DATA_MODEL](DATA_MODEL.md), [DECISIONS](DECISIONS.md).
- Setup: [DEVELOPMENT_GUIDE](DEVELOPMENT_GUIDE.md) · testing: [QA_PLAN](QA_PLAN.md) · releases: [RELEASE_PLAYBOOK](RELEASE_PLAYBOOK.md).
- Screens: [UI_GUIDE](UI_GUIDE.md), [SHORTCUTS](SHORTCUTS.md), [OWNER_GUIDE](OWNER_GUIDE.md).

## History

Detailed old evidence was removed from `docs/` on 11 Dec 2026. Permanent copies at commit `8bf1ca4`:

- [0.1.13 acceptance](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/blob/8bf1ca4fce3d8e57d5e1d254d3341b4004266b4a/docs/RELEASE_0113_ACCEPTANCE.md): candidate and installed hashes, DPI, 40-row and fault results.
- Old status pages: [before 0.1.14](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/blob/8bf1ca4fce3d8e57d5e1d254d3341b4004266b4a/docs/START_HERE.md) and [0.1.14 checkpoints](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/blob/d5c47b4/docs/START_HERE.md) (CI runs, PR #30, WP6 OneDrive, Reports native receipts); [old tasks](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/blob/d5c47b4/docs/TASKS.md).
- [Evidence index](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/blob/8bf1ca4fce3d8e57d5e1d254d3341b4004266b4a/docs/archive/EVIDENCE_INDEX.md): 149 historical evidence files; the private ZIP (SHA-256 `EDB472FD…D9A0`) is now in `C:\dev\_archive\evidence`.
- Dell cleanup record: [#26 comment](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/26#issuecomment-7612667739).
