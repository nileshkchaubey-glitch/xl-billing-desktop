# XL Billing Desktop - Current Development Handoff

Repository: `C:\dev\xl-billing-desktop`

Branch: `feature/local-mvp-finalization`

Application source: `6fc252070a8f1ec6878ebc8413752e3163a85d32`

Unified historical invoice/payment migration is implemented and verified with synthetic records in regular Sales, Payments, Party statements and Reports. Source invoice debt is never duplicated as opening debt; genuine independent openings need explicit reconciliation approval. Existing opening profiles, prior commits and the content-driven invoice layout are preserved.

Observed checks: 82 focused Rust, 17 frontend, 3 browser, 2 native Windows (15 unrelated skipped), one independently inspected native imported A4 PDF, and two normal release EXE launches passed. Static checks, Clippy, builds and NSIS packaging passed. No real customer data or existing owner installation was touched; the untracked reference folder remains unopened/excluded.

[Acceptance report](UNIFIED_LEGACY_ACCEPTANCE.md) records exact source/binary identity, reconciliation, commands and evidence. Owner EXE and installer are under `artifacts/unified-legacy/owner-candidate/`, with hashes, owner instructions and a fictional export.

Remaining: clean disposable Windows-account installation, full native picker/ordinary-shortcut migration acceptance, OS scaling/security prompts and physical/system printing. Windows Sandbox is unavailable here. The installer was built, never executed. Native tests verified isolated profile selection and used explicit harness launches; do not present this as installed-account acceptance. Actual cutover still needs a fresh owner-approved export and reconciliation. Do not run upgrade/uninstall against the owner installation.

Work stays local. No push, merge, deployment, Actions dispatch, owner JSON access or live billing is authorized. GST, purchases, stock, a general ledger and remote access remain deferred.
