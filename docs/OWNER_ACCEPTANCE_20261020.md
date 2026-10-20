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

Current TypeScript, scoped test lint/format and diff checks accompany this test-only milestone.

## Phase 2 — Data safety

**PASS: two current-source native focused runs, each 2 PASS / 0 FAIL / 0 BLOCKED / 15 unrelated SKIP.** The acceptance EXE was rebuilt from Phase 1 commit `ee14d3c64334bbcf2da472e2e974fd1c7a567537`; SHA-256 `71005b2f77fa5254a3acb214d89396acc42e060843f7449e4dd2bc15d31d168a`. This debug/test-support EXE is separate from the production installer candidate.

- [Native workspace recovery](../artifacts/windows-local-20261020-131447-26bf5266848a4fc98c8234874dfc21d0/results.json): real Windows folder pickers/cancellation, unique verified backups, remembered destination, corrupt backup rejection, confirmation, separate restored copy, explicit in-app switch and restart. Opening `123457`, partial receipt `23457`, remaining `100000`, reversal back to `123457` paise; original workspace and first backup preserved.
- [Native unified migration](../artifacts/windows-local-20261020-131701-a78811c1f8eb44f4a4fe8b5756dfa392/results.json): historical invoices/receipts in regular modules, original dates, mixed payment/reversal, numbering, restart and isolated recovery. Source invoice debt `800000` plus only the approved independent opening `250000`; final outstanding `1300000`, cash `350000`, non-cash settlement `100000` paise. Original workspace and source JSON bytes unchanged. Normal installed-shortcut activation is not established by explicit-profile relaunches.
- **2 focused browser backup tests PASS** against real Rust services: schema 6/checksum, unique/remembered backups, automatic verification/confirmation, occupied-target and overwrite refusal, corruption rejection, preserved original database/backup/restored bytes and unchanged active records. Only the OS picker is simulated. [Log](../artifacts/owner-acceptance-20261020/phase2-backup-browser.log). Actual Open Restored Copy activation is covered by the native run, not claimed from the browser bridge.

The two browser tests had obsolete advanced-path controls/schema-5 expectations and were aligned with the existing simplified workflow, retaining and strengthening preservation assertions. The first native migration attempt reached printing but its keyboard helper still assumed A4 was the first option. W3C Home/End selection now matches A5-first ordering; the migration sample uses A5. Its [failed report](../artifacts/windows-local-20261020-131537-d8e69e5811024723a62ed81ed494ffab/results.json) remains intact; only the migration selection was rerun successfully. No product, money, schema or recovery-service change was needed.

Carried unchanged-backend tests retain rollback, import idempotency, unsafe/unresolved-source rejection and earlier-schema preservation coverage in [unified](UNIFIED_LEGACY_ACCEPTANCE.md) and [workspace](WORKSPACE_TOOLS_ACCEPTANCE.md) acceptance. Removable/full-drive and controlled power-loss behavior remain owner-environment checks. **Next phase: latest-source A5-only native PDFs and saved-document review.**
