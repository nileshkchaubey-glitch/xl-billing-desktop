# Windows owner-acceptance candidate — 20 October 2026

Branch `feature/ui-redesign`; starting HEAD `09318504600d6cf3f72bba7aedb800c242beb43a`. Existing A5-first UI, authoritative Rust/SQLite, profiles and both reference directories are preserved. All new execution uses synthetic records. No push, installation on the owner account, merge, deployment or updater activation is authorized. Local phase commits and final artifact identities are recorded in `artifacts/owner-acceptance-20261020/delivery-identity.json` after each commit.

## Phase 1 — Financial QA

**PASS: three distinct current-UI browser scenarios**, through the synthetic Rust/SQLite test bridge:

- Manual two-invoice receipt, allocation validation, duplicate submission protection, restart and audited reversal. Debt becomes `6500 + 15000 = 21500` paise after receipt; reversal restores `10500 + 21000 = 31500`.
- Party statement date filtering and CSV values match the saved numerical totals.
- Unpaid amendment retains the original `10500`-paise printable revision, latest revision totals `12600`, cancellation preserves invoice identity/history, and restart retains cancellation. The next issued number ends `000002`; the cancelled number remains reserved.

The first reviewed run passed two scenarios and failed the amendment test's obsolete presentation selector. The approved UI hides that old heading but visibly shows CANCELLED INVOICE / Revision 3. Only the test was repaired to assert those visible saved-document values and the current Sales row's Cancelled / No amount due labels. Snapshot, audit, cancellation, restart and numbering assertions remain. The isolated failed scenario then passed. No application or financial behavior changed. A preceding restricted-process attempt did not reach the test server; it was interrupted, retained, then rerun with reviewed local browser/loopback access.

Logs: [initial reviewed run](../artifacts/owner-acceptance-20261020/phase1-browser-reviewed.log), [corrected scenario](../artifacts/owner-acceptance-20261020/phase1-amendment-fixed.log). The initial failure screenshot/trace remains under `phase1-browser-reviewed/`.

**Carried backend evidence, not rerun:** current native source/contracts exactly match verified master-editing source `0f24ed0d6442611ee4794ab94b017a0c96f994a2`. Invoice/payment/revision/report service files are unchanged from unified migration source `6fc252070a8f1ec6878ebc8413752e3163a85d32`; pure money/billing/numbering files are unchanged from `1b0c5c9e1bdcfc62f407bce3dfc9cd6f919c9668`. Existing [financial/invariant evidence](LOCAL_FINALIZATION_ACCEPTANCE.md), [unified reconciliation](UNIFIED_LEGACY_ACCEPTANCE.md) and [master-edit preservation](MASTER_EDITING_ACCEPTANCE.md) therefore remain applicable to exact paise, rounding, sequence races, rollback, paid-action restrictions and immutable snapshots. These are source-bounded retained results, not a fresh full Rust/native-suite pass.

Current TypeScript, scoped test lint/format and diff checks accompany this test-only milestone. **Next phase: current-source data safety and native recovery.**
