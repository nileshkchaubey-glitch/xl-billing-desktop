# XL Billing Desktop roadmap

## Current ordered v0.1.14 batch

See the [current integration checkpoint](START_HERE.md#current-v0114-integration-checkpoint-10-december-2026) for verified progress. Continue from the recovered updater source, not the older published updater branch. Do not install on customer devices, weaken trust, or issue a new installer before required candidate checks.

Read [START_HERE](START_HERE.md) for evidence, [AGENTS](../AGENTS.md) for approval boundaries, and [live roadmap #26](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/26) for issue navigation. GitHub Issues own live issue state; this queue owns approved priorities. Resolve exact source and inspect current work before edits.

## v0.1.14 owner priorities (2 December 2026)

| Order | Task                                                                                 | State / next action                                                                                                                                     |
| ----- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0-A  | Risk-based CI                                                                        | DONE on feature branch d656692; focused checks PASS. Integrate with P0-C in one batch; hosted execution pending.                                        |
| P0-B  | Dell and GitHub organization                                                         | Safe first pass DONE: eight remote branches, three worktrees removed. Further cleanup deferred where evidence, edits or protected refs exist.           |
| P0-C  | Documentation overhaul                                                               | DONE in integration branch; formatting, 52 relative links, preserved navigation anchors and whitespace PASS. Main integration pending.                  |
| P1    | [Updater #25](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/25) | IN PROGRESS. Opt-in preview, restart assessment and native volume check pass. Real handoff and clearance pending. Activation, signing and hosting HOLD. |
| P2    | Item register layout                                                                 | Development DONE. Dell browser, Rust and scoped WebView2 verification passed. Consolidated QA and owner review pending.                                 |
| P3    | Reporting improvements                                                               | Reporting Center, browser QA and bounded synthetic historical/scale checks DONE. Native acceptance and real-history calibration pending.                |

Current P1 source: [4479791](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/commit/447979177d60ca685ccbb630e0ed21980f9af6d5). See the [updater checkpoints](START_HERE.md#p1-updater-development-checkpoint), including the [Windows backup permission fixture](START_HERE.md#windows-backup-permission-fixture-7-december-2026).

P1 next gate. The [durable handoff checkpoint](UPDATE_SYSTEM_COMPARISON.md#durable-handoff-checkpoint) retains the current native ownership and returns a typed refusal at the transfer boundary. Obtain approval for a disposable signed lifecycle and successor process authority. Verify exact device/account, current and target hashes, publisher pin, capacity manifest, separate physical recovery and controlled HTTPS. Ownership transfer, authorized restart clearance and hosted/owner acceptance remain **UNVERIFIED**. Signing, hosting and activation remain **HOLD**.

## P2 Item Register

Item Master supports exact sale-rate sorting, unit and text filters, and column selection/reset. Sales Rate History uses Item and Party searches, inclusive dates, saved rate and source invoice links. See the [P2 checkpoint](START_HERE.md#p2-item-register-development-checkpoint).

## P3 reporting system

Reporting Center V2 groups Financial, Sales & Purchase History and Smart Business Intelligence. The grouped navigation, applied filter scope, authoritative totals and full CSV routes passed the standalone Windows browser checks. The [P3 evidence](START_HERE.md#p3-reporting-center-v2) and [historical and scale checkpoint](START_HERE.md#p3-historical-and-scale-validation) record source and test results. Customer-history calibration, WebView2 and owner acceptance remain pending.

## v0.1.14 owner-approved execution order (6 December 2026)

The bounded P3 historical and scale batch and P1 native capacity batch passed. P0, P2, P3 and P1 were combined on the local integration branch with the updater disabled by default. See [integrated QA](START_HERE.md#v0114-local-integrated-qa) for exact source, checks and remaining gates. Automatic updater is a primary deliverable, not a future feature; only production activation, signing, hosting and live installation retain separate approval gates. Preserve schema 11 and the current installed version. Reconcile P0, P2, P3 and updater workstreams in a controlled integration batch. Before any release freeze, publication or live installation, present the consolidated tested checkpoint, unresolved risks and owner review checklist; incorporate further owner-requested fixes before release. No implicit authorization for paid services or production keys.

The app-wide source and synthetic-browser usability pass is **DONE** under [issue #26](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/26). See the [usability checklist](RELEASE_PLAYBOOK.md#v0114-usability-review-checklist) and [local evidence](START_HERE.md#app-wide-usability-and-integration-readiness). Integrated WebView2 and owner usability review remain **UNVERIFIED**.

Final local source integration is **DONE** at `74036265cef51115a2b6b98efa5e7d32bb3ea184`. The [final integration checkpoint](START_HERE.md#v0114-final-local-integration-checkpoint-7-december-2026) records exact-parent ancestry, the verified local bundle and scoped QA. The missing real backup-permission case passed 1/1 in the [ordinary Dell acceptance](START_HERE.md#ordinary-dell-backup-permission-acceptance-7-december-2026), completing coverage of all 132 library cases across separate runs on the same binary. [Ordinary Dell native acceptance](START_HERE.md#ordinary-dell-integrated-native-acceptance-7-december-2026) covered all 20 original native scenarios across a 19/20 full run and a 2/2 focused rerun using unchanged application bytes; the missing case passed after a test-only folder identity correction. Remaining native report-specific, hardware, installed lifecycle and owner checks are still **UNVERIFIED**. Next: resolve the [updater lifecycle prerequisites](START_HERE.md#updater-lifecycle-readiness-7-december-2026), including the approved signing/test scope, controlled HTTPS and separate physical media. The existing native receivables CSV pass is hash-verified; do not repeat completed tests. The P1 signed successor, restart clearance, separate physical recovery, hosted and owner acceptance remain **UNVERIFIED**. Release and activation remain **HOLD**.

## Owner decision — 7 December 2026

The owner defers physical separate-media acceptance to a later personal check on a customer PC and instructs development to continue without waiting for it. This is **DEFERRED / UNVERIFIED**, not a passed recovery test or permission to bypass runtime recovery gates. No live customer operation is authorized by this deferral. The owner authorizes isolated synthetic test signing and controlled HTTPS preparation/testing. Use a test-only identity and endpoint, no production keys or public release, no OS trust-policy weakening, paid services, live installation or production activation. Continue independent release preparation and tests; preserve the fail-closed recovery, publisher, consent and ownership gates. An actual installed successor/restart claim still requires matching signed artifacts and real applicable recovery evidence. Keep the integrated updater-disabled candidate independently recoverable.

## Updater QA checkpoint

Controlled Rust HTTPS **DONE** (1/1 focused) on test revision a7843e9, with signed QA installer and target verification and invalid CA/hostname/revoked/tampered refusals. A trusted publisher, matching signed release-version successor, authorized installed ownership transfer, exact installer capacity and restart clearance remain **UNVERIFIED**. Separate physical recovery is owner-deferred. Reuse the passed transport evidence and keep the runtime gates. [Controlled HTTPS evidence](UPDATE_SYSTEM_COMPARISON.md#ordinary-dell-controlled-rust-https-acceptance-7-december-2026)

## v0.1.14 local manual installer candidate

Production profile isolation, exact corrected 0.1.13 → 0.1.14 upgrade on the expressly authorized existing Dell synthetic profile, ordinary shortcut/restart, production raw fixture refusal, keyboard invoice open, Receivables CSV, A5 invoice and statement PDFs, separate GUI restore and complete financial/schema reconciliation are **DONE**. Build `821793ae05c95d91ac4dfaac645813ff075e36b2`; installer SHA-256 `99883bcb6ae40c3ace8ca7d6ee9131a0b36b54fbdfa4868d25c51d15b57de383`; final manual receipt `3cfed07bb45e4cd1654753a78eef5fd8239c1976ba33ed83043aab9153d22cf9`. All 80 original database/WAL/identity files and 29 tables preserved; verified local consistent backup/recovery. No redundant clean-account setup or reinstall. Clean-user 0.1.14 install/uninstall/reinstall, exact-source hosted acceptance and owner hardware/physical checks remain **UNVERIFIED**. Keep the unsigned candidate for QA — customer release **HOLD**. [Dell existing-installation evidence](START_HERE.md#v0114-existing-dell-installation-acceptance-9-december-2026).

**P1 updater, 9 December:** Native successor assessment and synthetic Windows duplicated-handle continuity probe **DONE**, tested code `7c6a35c63ce6cea4a412130a553a35d2aa508fe8`; publisher, installed-file, capacity, independent-recovery and durable-fence requirements remain fail closed. Final targeted native 4/4, opt-in compile and strict Clippy PASS; 42 distinct scoped cases covered across runs. **IN PROGRESS:** actual trusted signed exact successor, installer/helper authenticated transfer and continuous reservations, independent physical recovery and authorized marker/fence clearance. No clearance based on exit code or synthetic proof. Activation, signing, publication and customer release remain **HOLD**. [Updater evidence and remaining gates](UPDATE_SYSTEM_COMPARISON.md#native-successor-restart-admission-and-fenced-ownership-probe-9-december-2026).

## Owner decision - 10 December 2026

[Standing manual release policy](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/26#issuecomment-7579876440): Windows Authenticode signing is optional for controlled manual installers for known customers and owner-only use. Do not block an otherwise qualified manual release for signing or ask for recurring approval. Owner/customer installs; agent delivers verified installer and instructions only. Retain applicable test, artifact identity, backup, recovery and live-upgrade safeguards. Public/commercial mass distribution remains outside scope. This supersedes earlier manual-signing HOLD notes. Updater activation and its current package signature, publisher and recovery gates remain separate and unchanged.

Hosted retained-installer lifecycle follow-up [48501127536](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/48501127536) SUCCESS on test-only 60f39c2be73343bd18b96efb5b610031613debf1 over build 821793ae05c95d91ac4dfaac645813ff075e36b2. Reuse passing evidence. Reconcile test-only changes, clean-user evidence and the manual delivery checklist before customer handoff. Do not rebuild or rerun prior PASS checks solely for documentation. Continue updater development independently under issue #25; actual successor transfer and restart clearance remain IN PROGRESS.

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
