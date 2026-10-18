# Project charter and instruction precedence

18 October 2026 follow-up authorization: simplify Backup & Restore in Settings, add an explicit in-app restored-copy switch, and add optional manual opening balance/date to Party creation and invoice quick-create. Reuse the existing financial allocation/correction authority, preserve unified source `6fc2520` and evidence `49eb117`, use synthetic data, and commit verified work locally. Owner data, installer lifecycle, push, merge, deployment and Actions remain unauthorized.

18 October 2026 owner authorization supersedes the archive-only strategy below: integrate verified legacy invoices and embedded receipts into regular Sales, Payments, Parties and Reports. Invoice debt must never be duplicated as opening debt. Independent source openings require explicit reconciliation approval. Preserve existing opening profiles, use synthetic data only, and keep all work local on `feature/local-mvp-finalization`. A Windows owner candidate and installer may be built, but the owner installation, actual customer JSON and cutover remain untouched. See [unified migration](LEGACY_MIGRATION.md).

17 October 2026 local authorization supersedes earlier scope limits below: complete owner-acceptance support on `feature/local-mvp-finalization` from `5b731de`, including checksummed legacy JSON preview/import into a new profile, a read-only historical archive, audited Party opening receivables and mixed receipts. All implementation/testing uses synthetic records. Local verified commits are authorized. Production JSON will be freshly exported and explicitly approved at cutover; no actual owner-data access/import, push, merge, Actions dispatch, deployment or live billing is authorized now. Existing PRs #1 → #2 → #6 → #11 remain stacked and unchanged. See [migration workflow](LEGACY_MIGRATION.md).

Current authorization: [Issue #5](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/5) extends the earlier scope below to Phase 1B + 1C synthetic-only beta implementation and a Draft PR. Work is on `feature/rapid-mvp-beta`, targeting `feature/repository-architecture-agents`. The owner explicitly required fetching branches and verifying starting HEAD `d44cf366b44dc11754fb63ed882c65397cf5ab5e`; both checks preceded implementation. No merge, deployment, real-data access/import or live billing is authorized. [The sprint record](RAPID_MVP_SPRINT.md) records current delivery and evidence.

The owner asked on 15 October 2026 to read the entire attached master blueprint and implement Phase 0 and Phase 1A. The retained original is [the master blueprint](reference/XL_BILLING_CODEX_MASTER_BLUEPRINT.md).

The owner's direct updated request supersedes its old repository instructions:

1. Build the new Tauri 2 / React / TypeScript / Rust / SQLite application in `nileshkchaubey-glitch/xl-billing-desktop`, intended to be private.
2. `billing-2` is strictly read-only source reference for business rules, workflows, and test scenarios. `Xl-billing` is also read-only. No code, data, or configuration may be changed in either.
3. Implement only Phase 0 and Phase 1A first, using specialized agents and synthetic test data. Do not deploy, merge, migrate real data, or expand into Phase 1B without approval.

The existing selected `xl-billing-desktop` checkout was empty and unborn. GitHub API access was initially blocked, then became available. It confirmed the intended owner and empty repository, but revealed the target was public. The integration could not change visibility (HTTP 403), so no code was uploaded. The owner then changed it to private; a fresh API read independently confirmed `isPrivate: true` before any code push. This empty selected repository is the new project's target; neither reference repository is repurposed. Work stays on `feature/desktop-billing-phase1a` with a minimal review base on `main`. No merge or deployment is authorized.

This milestone is a test-profile preview. It has no production switchover or legacy import. Phase 1C backup/restore and Windows installer/print acceptance are required before considering live business use.
