# Rapid MVP Sprint — Phase 1B + 1C

Status: **beta candidate verified; Draft PR ready for owner review**. Owner approved a rapid synthetic-only MVP development effort. This is a living handoff, not a claim of completed code or an approval for production use.

## Source of truth

- [GitHub Sprint Issue #5](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/5): complete engineering scope and acceptance criteria.
- [Payment-In Issue #4](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/4): detailed first vertical slice.
- [Post-core Quick Create Issue #3](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/3): deferred until core has been completed.
- Existing `AGENTS.md`, `docs/REPOSITORY_MAP.md`, `docs/PHASE_ROADMAP.md`, and `docs/ARCHITECTURE_VERIFICATION.md` remain binding.

## Branching and ownership

- Starting source: reviewed architecture PR #2 commit `30f9d4d5f3dd2f5b8bf67bc3a14dffe8bfb9ddeb`.
- Sprint branch: `feature/rapid-mvp-beta`.
- Integration Draft PR target: `feature/repository-architecture-agents` (PR #2, stacked on PR #1). Do not target the sparse `main` branch or alter previous PR branches.
- Financial service / migration / IPC changes require a **single integration owner** to avoid conflicting schema edits; specialist agents can own disjoint components and QA. Run contract integration before frontend/backend separation becomes stale.

## Delivery priority (short-cycle)

1. **Payment-In vertical slice:** multi-invoice partial allocations and audited reversal; verify receipt/history, outstanding reconciliation, idempotency, rollback and old Phase 1A initial receipts.
2. **Invoice edit/cancel vertical slice:** full revision history, immutable audit/snapshot consistency and non-reusable number. Until business policy is approved, block edit/cancel of paid invoices rather than silently changing allocation.
3. **Statements, balances and reports:** accurate business/Party/date filtering, consistent data export.
4. **Backup/restore and release safety:** operational backups, verified restores on isolated test profiles, immutable migration tests and recovery UX. Printing/Windows installer and normal GUI regression.
5. **Entry/settings/performance/accessibility:** streamlined, keyboard-first experience, layouts/presets, high-cardinality measurements and targeted improvements.

Aim for a usable feature-complete **beta in 24–48 hours**, conditional on results. Do not trade away financial-integrity or backup/restore checks to hit an arbitrary deadline. Document anything unresolved explicitly instead of silently declaring success.

## Required verification and handoff

For each vertical slice record:

- Scope and changed files / exact application SHA;
- Independent numerical and integrity regressions, including failure/restart/replay cases;
- Typecheck, lint, architecture, Rust, frontend, E2E and Windows native evidence, distinguishing tests actually run from inherited earlier results;
- Screenshots of material workflow changes; A4/A5 PDF checks when printing changes;
- Upgrade from synthetic schema v1 and restore fidelity, including `integrity_check` and foreign-key checks;
- Residual risks and any policy decision blocked on the owner.

Keep this document updated with work actually done, status and next task. If a Cloud session must stop, leave an exact resumable handoff. **Do not claim background execution** or merge/release without explicit approval.

## Live progress

- [x] Sprint issue created and scoped.
- [x] Integration branch established from verified PR #2 source.
- [x] Codex Cloud implementation started after fetching branches, safely checking out `feature/rapid-mvp-beta`, and verifying clean HEAD `d44cf366b44dc11754fb63ed882c65397cf5ab5e`.
- [x] Phase 1B feature slices implemented and integrated; final source acceptance pending.
- [x] Phase 1C code integrated: verified startup/manual snapshots, isolated restore/reopen, entry/sales presets, density, paginated Item register, worker IPC and Windows installer harness.
- [x] Automated full regressions and Windows native evidence pass.
- [x] Draft PR with testable Windows beta and owner checklist.
- [ ] Owner release review and physical Windows printer acceptance.

## Integration notes before final source verification

Specialists owned finance/schema/contracts, React flows, backup/recovery, independent QA and performance/native responsiveness. The lead owned branch verification, integration, packaging and evidence. All data is synthetic; original migration v1 and historical evidence remain unchanged.

Payment-In is fully allocated, exact and audited. Initial invoice receipts cannot be independently reversed. Amend/cancel retains Party/FY/number and blocks active receipts. Receipts cannot backdate before the latest amendment/reversal effective business day; reversals use the later of their receipt date and recorded India-local day. Reports reconstruct revisions at an as-of day and guard CSV pages with a full-dataset token.

Local development checks have exercised 45 Rust regressions and 44 frontend regressions before the final entry preset addition. Native Linux Tauri business-save smoke passed after reviewed read-only WebKit namespace access; the initial sandbox launch was blocked by UID-map restrictions. These are development observations, not final-SHA/Windows claims. Final commands, exact source identity, screenshots, measurements, Windows results and owner artifact links will be recorded after source freeze.

Recovery never replaces an existing profile. See [recovery policy](../../BACKUP_AND_RESTORE.md), [current limits](../../KNOWN_LIMITATIONS.md), and [owner checklist](../../../tests/windows/OWNER_TEST.md). System print dialogs, physical printers, actual OS display scaling and owner hardware remain separate acceptance gates.

## Resumable integration checkpoint

Application committed and pushed: `556f6ec047158102f3a2e92e4eefac6bbe6dbc88`. Draft PR #6 is open against the requested architecture branch. Local final checks now pass: 45 frontend +45 Rust regressions, strict native Clippy, all 14 browser scenarios including opt-in scale, seven independent browser PDF checks, final Linux embedded build/native smoke, release 10k/5k scale, formatting and boundaries. Windows run `38901143111` and quality PR run `38901223151` are in progress; inspect actual results before claiming Windows/installer PASS. Detailed report/evidence preparation is in `docs/RAPID_MVP_VERIFICATION.md` and new `docs/evidence/rapid-mvp-beta/`; historical evidence is preserved. Next: resolve any Windows failure, download/inspect native PDFs and owner installer, complete final report, commit evidence/docs, push and update PR.

Follow-up source `defa683f51e5d5cf3d7253c5020b3dae69842f68` fixes historical reprint selection and pins migration SQL LF bytes. A new unit test and actual original-revision PDF scenario pass; final frontend suite is 46 tests and browser suite all14 passes. Initial Windows quality failed the migration golden hash because legacy Git CRLF checkout changed v1 bytes. Exact known CRLF v1 checksum compatibility (without ledger rewrite) is being validated before another source commit; do not loosen arbitrary checksum verification. Latest relevant native run is queued for defa683 (`38902022089`), while first native run `38901143111` finishes. Preserve all evidence and existing changes.

Current frozen candidate: `215746d37bb0ecb22e5f77356616723d9e36ad70`; final local checks pass46frontend/46Rust/all14browser plus final native smoke and 10k/5k release drill. Cancelled documents remain searchable/reopenable after restart with zero balance and explicit status; reports continue excluding them. Windows acceptance `38903292565` and PR quality `38903300760` are now running this source. Native job `116981179346`; quality Windows `116980768400`, Linux `116980768762`. No runtime source edits pending. Next action: wait for Windows results, fix only actual failures, download/inspect artifacts/PDFs/installer, finalize `docs/RAPID_MVP_VERIFICATION.md`, commit evidence/docs and update Draft PR #6. `docs/evidence/rapid-mvp-beta/215746d/` holds source-identified local evidence; earlier source evidence is preserved separately.

Final print clarification source: `d9bd00e0afc08100f589fea43656de0ad499506c`. Read-only finance review found cancelled snapshots intentionally retain original figures; their printable balance label is now Original balance beside the no-amount-due banner. Original snapshots and backend history are unchanged. All46 frontend tests, typecheck/lint/architecture/build, all14 browser scenarios, nine independent browser PDF inspections, rebuilt Linux executable and fresh native smoke pass. Final Windows run `38909841222` and quality `38909850194` are active; earlier `695ad70` quality passed but is not final-print evidence. Next: inspect final native GUI/installer and independent artifact jobs, retain exact JSON/hashes/artifact links, finalize report, commit/push guidance/evidence and update Draft PR #6.

## Final beta handoff

Final application/test source `d9bd00e0afc08100f589fea43656de0ad499506c` passes all46 frontend tests, all14 local browser scenarios (scale enabled), native Linux smoke, and final hosted quality. Windows workflow `38909841222` passed46 native Rust regressions,18 actual GUI/IPC checks (0 FAIL/0 BLOCKED), real CSV download, installed-owner restore/launch/normal-close/restart/uninstall with unchanged database hash, eight independent native PDF inspections and both owner executable hash checks. Quality run `38909850194` passed Linux/core/web plus Windows release build. See [final verification and Windows build](RAPID_MVP_VERIFICATION.md) for immutable source identity, exact commands, screenshots, artifacts, hashes and limitations. Final follow-up commit contains documentation/evidence only. Draft PR #6 targets the requested architecture branch. No merge or deployment. Owner physical printer, system print dialog, actual OS scaling, unsigned-device review and final approval remain open. Earlier resumable checkpoints above are historical.
