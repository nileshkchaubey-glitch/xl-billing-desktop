# XL Billing Desktop status

## Current baseline

- Published pre-P0 main: `3f5c34c30ff1c5307540244e724a053b0a6b299e`. Resolve live main before each new batch.
- Current installed release: corrected v0.1.13, SQLite schema 11, owner-only internal business use. Owner reports shop operation and first backup OK on 2 December 2026. Independent shop recovery and financial reconciliation remain UNVERIFIED.
- Canonical Dell checkout: `C:\dev\xl-billing-desktop`. Use [TASKS](TASKS.md) for the approved queue and [AGENTS](../AGENTS.md) for scope and data safeguards.

## Delivered capabilities

- Offline keyboard-first invoice entry, quick-create, Sales, eligible Edit, guarded Recycle Bin, Payment-In, allocation and Item Trace. Classic/Compact A5 printing.
- Option 3 Modern Purple navigation, Sales filters/columns, Focus Mode, compact billing footer and Ctrl+S, Ctrl+Shift+S and Ctrl+P. No theme switching.
- Items and Parties search, stored due-date filters, Dashboard formats, report pagination and existing reports.
- Local backup and verified isolated restore; OneDrive WP1–WP5 merged in [PR #18](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/18) and [PR #20](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/20). WP6 locally staged first-run restore and nine-table restart reconciliation PASS on the frozen candidate; cross-device and custom-folder-only recovery UNVERIFIED. Schema 11 encrypted-file recovery retained.

## Release evidence

| Scope             | Result                                                                                                                                                                                                                                                                                                                                            |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Corrected v0.1.13 | [PR #30](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/30) merged at `0f0f0e91b78bdf409f851b865e3c2ac9cb04c64b`; candidate `a3f7e72d18c05bd446278fcc3d62d4d0541a2d25` and Quality checkout `6ad982ee14e3a3fb01ca204272addc8c489aa765` match published tree `7f15c795811f719251e4f5bd4daaa8b7a73f6665`.                         |
| Hosted Quality    | [46726963641](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/46726963641) PASS: 120/120 browser, 14/14 PDF checker, independent PDF, 10k-item/5k-invoice benchmark, lock recovery and Windows build. [46753122945](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/46753122945) PASS on merge. |
| Native Windows    | [46726960537](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/46726960537) PASS: 20/20 native scenarios, scoped lifecycle, 6/6 native PDF inspections and owner binary checks.                                                                                                                                           |
| Dell synthetic    | Corrected installer build `60bbd3e`: exact demo upgrade and 29-table reconciliation PASS. Installer SHA-256 `6ba5750de1eec7124149c7e5aab8a971237f1dbaa952a548f12542a8c531007d`.                                                                                                                                                                   |
| Shop              | Owner-reported working and backup complete. Received hash, device/account, publisher risk acceptance, pre-upgrade recovery, financial reconciliation and independent separate-copy restore UNVERIFIED.                                                                                                                                            |

Full installer identity, prior failures, physical versus simulated scope and recovery evidence: [release acceptance](RELEASE_0113_ACCEPTANCE.md) and [historical status at d656692](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/blob/d6566924451b0b764fac408ef77bb455b9f6307a/docs/START_HERE.md). Earlier installer ZIP remains HOLD. Do not substitute hosted bytes. Direct 0.1.12-to-corrected upgrade and corrected physical 150% DPI remain distinct. See [release gates](RELEASE_PLAYBOOK.md).

## v0.1.14 engineering checkpoint

- [PR #27](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/27) DONE; [Quality 46822879270](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/46822879270) PASS on `3f5c34c`. Shared Linux QA and isolated runner available on demand; historical runner evidence applies only to matching scope.
- P0-A: CI optimization branch `chore/risk-based-ci-0114` at [d656692](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/commit/d6566924451b0b764fac408ef77bb455b9f6307a). Dell 19/19 architecture tests, 81 module/domain checks, 9/9 trigger probes, syntax, formatting and whitespace PASS on the change set over 3f5c34c. Hosted execution of new logic pending.
- P0-B: 8 merged GitHub branches removed (30 to 22); 3 clean merged Dell worktrees removed (25 to 22). Preserve five locked worktrees, uncommitted installer docs, evidence-bearing worktrees and both updater foundations.
- Dell Git metadata recovery: corrupt 46-byte all-zero packed-refs quarantined outside repo on 2 December; loose refs, main, worktrees and CI branch readable; git fsck --connectivity-only PASS. Cause of corruption UNVERIFIED. Four optional local merged branch labels still retained.
- P0-C: compact live status and task queue; immutable prior full documentation linked rather than duplicated. See [documentation index](DOCUMENTATION_INDEX.md). No application/schema changes, rebuild, live installation or new CI dispatch.

## P2 Item Register development checkpoint

Verified base on 5 December 2026: main `3f5c34c30ff1c5307540244e724a053b0a6b299e`. P2 code and tests are in `3f8a459bceddd4bb6b7bad03d2b35cd83699739a` on `feature/p2-item-register`. The separate updater development preview is at `524cebb2c1e076cf9febc99be8d8dfd4ffe6536f` and activation stays on HOLD. Draft PR #31 tracks the docs and CI workstream.

- **Item Master** shows the current master sale rate, exact rate sorting, text and unit filters, optional columns and reset.
- **Sales Rate History** matches partial current Item and Party names independently or together. Issued invoice rows show the original saved names, date, reference and rate. Imported rows require a verified Item link. Date limits are inclusive and pagination returns up to 25 lines at a time.
- Item-only, Party-only and date-only SQLite query plans use existing indexes. Partial name matching reads business master names, and imported lines use saved snapshots. Column choices apply while the register view is open.

- **Local PASS:** 36 focused frontend cases, 16 architecture tests, lint and typechecked production build. Focused Chromium review covers master edit focus, Item/Party/date filters, exact saved-rate sorting and invoice open. Layout checks passed at four logical viewports.
- **Windows Rust PASS:** 57 scoped core, bridge, entry history, master editing and legacy tests. Strict Clippy passed for the core and test bridge. The 500-invoice correctness and timing test read the last 25 matched lines 20 times.
- **Windows WebView2 PASS:** Embedded development EXE with a fresh marked schema-11 profile, at 1060 × 596 logical pixels and device pixel ratio 1.29. Checked master rate, keyboard column reset, Party-only and combined search, inclusive dates, exact rate sort, saved invoice open and equal before/after bootstrap data. Wide values scroll inside the table. EXE SHA-256 `88b5949912f3d2246d41a0d8a099cf3016d8e21b2508e6ce989c51d1af8d44cb`.
- **Scale PASS:** Windows debug Rust bridge with in-memory SQLite, 10,000 Items, 100 Parties and 5,000 invoices. Across 25 reads per case, p95 was 14.8 ms for Item-only, 2.6 ms for Party-only and 101.7 ms for combined names with rate sorting. The larger Chromium run timed out in invoice fixture setup before the Item Register measurements.
- **Hosted and owner:** Hosted exact-source acceptance and owner review are pending. This is a development checkpoint on schema 11. The installer and live-device gates remain in the [release playbook](RELEASE_PLAYBOOK.md).

## Safety and navigation

Updater development only; activation, hosting, signing and physical removable-media fault testing HOLD. No schema 12 or new financial rules approved. [QA plan](QA_PLAN.md) and [release playbook](RELEASE_PLAYBOOK.md) govern testing and release. [Repository map](REPOSITORY_MAP.md) and [documentation index](DOCUMENTATION_INDEX.md) locate relevant code and specialist docs.
