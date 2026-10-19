# XL Billing Desktop - Current Development Handoff

Repository: `C:\dev\xl-billing-desktop` · Branch: `feature/local-mvp-finalization`

Current UI stage (19 October): application `43cc1ff7a0bd18ad982265191652c4f34eaca332` extends the desktop design foundation and modernizes Sales plus compatible Invoice Entry presentation. Shared menus/sorting/status/header/icon controls, exact amount ordering, view-local columns/density and accessible dialog focus restoration are implemented. Focused frontend 38, browser UI 4, selected invoice-scroll 10, print-layout 1 and architecture 7 tests passed; TypeScript, lint, owned formatting and frontend build passed. Full formatting still flags two untouched untracked reference files. [UI acceptance and screenshots](UI_MODERNIZATION_ACCEPTANCE.md), [blueprint/component inventory](UI_UX_BLUEPRINT.md) and [skill provenance](UI_SKILL_REVIEW.md) record this stage. Actual Windows DPI/native WebView2 acceptance remains unverified; existing EXE/installer artifacts below predate these UI changes. No Rust/schema/IPC or financial implementation changed.

The following records the preserved workspace-tools milestone and its owner artifacts.

Application source: `4fca75f58d5d621aa580015ae0802b9f25722f3c`.

Settings now has one customer Backup & Restore workflow with remembered verified backup location, automatic restore verification, explicit confirmation, isolated copy creation and an in-app workspace switch. Add Party and invoice quick-create both support an optional exact manual opening/date, atomically created with audited provenance and idempotency. Existing Payment-In, reversal, correction, statement and outstanding services remain authoritative. Schema 6 preserves existing legacy openings/allocations and old serialized correction replay records.

Unified source `6fc252070a8f1ec6878ebc8413752e3163a85d32`, evidence `49eb117666982b2cb0a0c353066fc14b93e86697`, invoice-entry layout and all earlier work remain preserved. Invoice debt is never duplicated through manual openings. No owner JSON, business database or installed application was accessed or changed. The untracked reference folder remains unopened and excluded.

Owner candidate: `artifacts/workspace-tools/owner-candidate/XL-Billing-Workspace-Tools.exe` and `XL-Billing-Workspace-Tools-Setup.exe`. Release and NSIS packaging passed; two normal release EXE launches/closes passed against the synthetic restored profile. The unsigned installer was built, never executed. Exact hashes, build/cache warnings and GUI testing steps accompany the artifacts.

Current checks: 59 unique focused Rust regressions, 22 frontend, architecture guards/boundaries, TypeScript, scoped lint/formatting, desktop Clippy and embedded native build passed. Actual Windows acceptance: 2 PASS, 0 FAIL/BLOCKED, 15 unrelated SKIP; real folder pickers, manual receipts/reversal, corruption rejection, restore, in-app selection and restart. Native evidence: `artifacts/windows-local-20261018-164330-69bcfb0e8f1e4b72ba9f8758e6b4dce8/`. [Current acceptance](WORKSPACE_TOOLS_ACCEPTANCE.md) records commands, reconciliation, source/platform identities and limits. [Unified-history evidence](UNIFIED_LEGACY_ACCEPTANCE.md) remains a separate historical milestone.

Backup preferences are snapshot state. The first-ever backup predates its own successful location/status record; restoring that particular snapshot may require choosing a backup location again. Original-workspace restart persistence and latest-snapshot restored preferences passed.

Remaining owner gates: clean disposable-account installation and ordinary installed-shortcut reopening of the GUI-selected restored copy, actual removable-drive failures/security prompts/display settings and power-loss durability. Windows Sandbox is unavailable. Do not run upgrade/uninstall against the owner installation. Native acceptance used explicit disposable profiles; it does not establish installed-account behavior. Real-data access/import and cutover still require separate owner action and reconciliation.

No push, merge, deployment or Actions dispatch. GST, purchases, stock, a general ledger and remote access remain deferred.
