# XL Billing Desktop — current state

Read [AGENTS](../AGENTS.md) first. This page says what is true now; resolve live `main` before relying on it.

## Version

| Item      | State                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `main`    | App 0.3.1: Planner on Home and moving the parts of Home ([CHANGELOG](../CHANGELOG.md)). SQLite schema 17 (migrations 0001–0017) for 0.4.0: 0.3.1 and older have schema 16 or less and cannot open the newer data. Not published yet when this was written: see [Releases](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/releases).                                                                                                                                                                             |
| Customers | A few known customers use the app live on their own PCs; there is no owner's shop PC. All had 0.2.0. One updated to 0.3.0 with App Updates on 24 Dec 2026 and said it is fine; the others are **not confirmed yet**.                                                                                                                                                                                                                                                                                                         |
| Dell      | Owner's PC, test data only. 0.3.0 installed. A real 0.2.0 was updated to 0.3.0 here with App Updates on 24 Dec 2026: every old record and total was the same.                                                                                                                                                                                                                                                                                                                                                                |
| Updater   | Official Tauri updater ([#25](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/25)): signed, version-bound updates from `https://xl-billing-updates.nileshk-chaubey.workers.dev/latest.json` (backup: `xl-billing-updates.pages.dev`, blocked by some Indian providers); backup before install. 0.3.0 was published there on 24 Dec 2026. A missing backup folder stops an update safely, and the message names the folder ([#82](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/82)). |

## What the app does

- Offline, keyboard-first New Sale and Edit Invoice (Focus Mode), numbering, drafts, Ctrl+S / Ctrl+Shift+S / Ctrl+P.
- Profit of a saved bill and in the Sale list, hidden until Alt+P (for 0.4.0).
- Sales register with search, filters, columns and sorting (sorting resets on restart, [#17](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/17)); Pending Payments with due-date filters.
- Payment-In with allocations, Fill oldest first and audited reversal; Party statements and outstanding.
- Eligible Sales Edit and audited Sales/Payment delete to Recycle Bin; Sales history of an Item.
- New Purchase, Purchases list, purchase edit and cancel; Payment-Out with allocations and reverse; supplier statement and To pay.
- Stock: opening stock, stock count, adjust stock, fix cost, and a "Stock now" popup under the Item on New Sale.
- Parties (Customer, Supplier or Both) and Items registers with search; quick-create from New Sale; CSV exchange.
- Reports workspace (0.1.14): compact report groups and filters, expand action, sticky first column; Daily Collections, Who has to pay, Overdue by days, Business Summary, Purchase and Stock groups (0.2.0). Home with a Planner (jobs and notes) and Choose what shows. Design notes: [P3_BUSINESS_INTELLIGENCE](P3_BUSINESS_INTELLIGENCE.md).
- A5 Classic and Compact print of a bill; lists and reports print on A4.
- Local verified backup and isolated restore; OneDrive backup with schedule; encrypted `.xlbenc` restore (schema 17 or older; older is upgraded in the restored copy).

## Known limits

- Not built: the profit report and profit on New Sale ([#85](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/85)), expenses, GST, Payment-In edit. The Recycle Bin does not list reversed Payment-Outs yet ([#120](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/120)). See [TASKS](TASKS.md) and [KNOWN_LIMITATIONS](KNOWN_LIMITATIONS.md).
- OneDrive restore was verified only with a locally staged backup on the Dell; restore on another PC or from a custom folder only is **unverified**.
- Not verified: physical pendrive full/disconnect faults, Authenticode signing, direct 0.1.12 → corrected 0.1.13 upgrade.
- In the smallest window the Item list of New Purchase opens upwards over the Supplier.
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
