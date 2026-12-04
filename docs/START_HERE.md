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

- P1 updater IN PROGRESS (development only): signed verifier, bounded HTTPS client, release control, one-time consent, guarded backup and synthetic Settings/PDF preview integrated. [Comparison and evidence](UPDATE_SYSTEM_COMPARISON.md) preserves the earlier source-specific checkpoints. Latest tested code `16b15d43fbcce97f2ff4f8c9155761208fa83a43` (4 December 2026): Dell pinned Rust 1.96.0 with Windows desktop/test-support/update-transport, 37/37 updater tests PASS, including actual Windows workspace-volume free-space probe, low/unknown-space refusal and SQLite sidecar sizing. Architecture 19/19 and 82 module/domain boundaries PASS; Rustfmt and protected-source checks PASS. Settings commit `19832d21a19cb040e10290ff43b079e77d86885e`: 25 frontend cases passed (21 initial plus four timeout-only targeted retries), typecheck/scoped ESLint and 3/3 native preview unit tests PASS; no dependency changes in these batches. Normal frontend mode hides updates. No live network, installer or activation. Independent recovery, installer-volume capacity, detached-job/process ownership, durable restart checkpoint and actual HTTPS/WebView/installer acceptance remain pending. No hosted CI or owner acceptance on these batches.

## Safety and navigation

Updater development only; activation, hosting, signing and physical removable-media fault testing HOLD. No schema 12 or new financial rules approved. [QA plan](QA_PLAN.md) and [release playbook](RELEASE_PLAYBOOK.md) govern testing and release. [Repository map](REPOSITORY_MAP.md) and [documentation index](DOCUMENTATION_INDEX.md) locate relevant code and specialist docs.
