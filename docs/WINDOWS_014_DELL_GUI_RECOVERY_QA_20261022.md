# Dell Windows 11 — 0.1.4 Isolated GUI Recovery and Payment QA

Date: 22 October 2026 (IST).

## Scope and identity

Task 3 was explicitly owner-approved for local Windows 11 GUI restore/workspace, restart and payment reconciliation using **only isolated fictional data**. No cloud upload, GitHub push, installer action, actual customer profile reads or financial changes to original customer data.

- Repository branch: `feature/ui-redesign`.
- Source HEAD at start: `b0fa7136d302558ecaf341dadfc6416d2aac2910`.
- Archived production EXE SHA-256: `8c9099b3600e1317bce4c2e7acff27dca37e8f00885b970a382a289f697ac9d3`.
- Source identity SHA-256: `d44687970106f63093088fb48a6453bb05365e69b3de5b2af3b91370401d8380`.
- Fictional JSON fixture SHA-256: `4fd4f99210afa0601e7ac8f7c45cdbe4e1d5da5df5d255f4c5928152441a3743`.
- Test: `tests/windows/owner-candidate-acceptance.mjs` with `XL_WINDOWS_ACCEPTANCE_SYNTHETIC=1`, `XL_NATIVE_RECOVERY_ONLY=1`, candidate identity manifest and exact binary hash.
- Evidence (ignored locally, not to upload): `artifacts/q14-mvjaf956/results.json`, fifteen **fictional-only** PNG screenshots and isolated SQLite workspaces.

## Actual execution

The unmodified, exact production 0.1.4 Windows EXE was launched through local WebView2/Playwright CDP with a brand-new explicit marked synthetic profile and process-local application data. All seven native GUI acceptance checks returned **PASS**:

1. Exact production EXE first run, isolated synthetic workspace and fictional source verified.
2. GUI legacy Import approval and fictional debt/receipt reconciliation; duplicate import and stale hash protections verified.
3. Draft close/restart and F8 sale, preserving immutable imported invoices.
4. GUI Payment-In mixing invoice and independent-opening allocations; idempotent receipt replay, Reports and exact fictional outstanding of **1,051,000 paise** after expected transaction.
5. GUI backup twice, unique versions and hash integrity, corrupted copy refused without mutating active workspace.
6. Restore into separate workspace via GUI, controlled pre-activation backup failure/retry, explicit `Open Restored Data` switch; original synthetic database and snapshots remained unchanged.
7. Automatic startup backup of restored workspace verified after restart.

All **7 PASS, 0 FAIL**, renderer errors **0**, forced cleanup **false**, **4/4 normal process exit codes 0**. Selected restored data matched prior fictional invoice/payment state. Protected owner's original and second real-business backup SHA-256 identities were checked post-run and matched the previously recorded baseline, without reading the contents of their invoices or customers. Existing user untracked directories remain untouched.

## Explicit limitations

- **Not tested:** ordinary installed Start Menu shortcut with **no explicit profile argument**. This harness intentionally uses explicit isolated arguments; its report states `installedShortcutSelection: NOT RUN - explicit profile argument overrides default selection`. Thus default owner installation selection must not be marked accepted.
- Owner live imported business was **not** opened or modified. The GUI exercise uses fictional data only.
- Physical A4/A5 printer output, user-facing visual polish, unsigned SmartScreen trust and Windows installer/release acceptance require their own owner-approved tasks.
- No customer pilot or production deployment approval follows from this milestone.

**Next task, requiring separate owner approval:** Task 4 — scoped Dell UI/UX final visual and keyboard/scrolling QA, record and resolve owner-approved issues without touching financial logic or real business data. Do not begin automatically.
