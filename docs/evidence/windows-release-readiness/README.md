# Local Windows release-readiness evidence

Application checkpoint `04a6477ca0c959a93f88515654d4bdb30da1f7f6`; guard commit `77f7245965876bf442c1c2c309efa367ce851eca`. All execution was local Windows, 19 October 2026. No installer or application was launched, no installation changed, and no customer data was opened.

| Evidence | Meaning |
| --- | --- |
| [Artifact inspection](artifact-inspection.json) | Recorded-build source/manifest, actual unchanged EXE/NSIS hashes, sizes, MZ and excluded test/debug strings; no payload-install or publisher claim |
| [Signatures and versions](authenticode-and-versions.json) | Actual `NotSigned` status and `0.1.0` EXE/installer resources |
| [Isolation capabilities](isolation-capabilities.json) | Sandbox executable absent; actual Hyper-V/feature queries permission-blocked; no accessible disposable environment established |
| [Owner-account refusal](owner-account-refusal.json) | Actual entry point refused the current account in preflight; no installer/app launch or target evidence-directory creation |
| [Preflight regressions](preflight-tests.json) | 22 synthetic guard/evidence/path tests, including actual owner-account refusal even with forged runner flags; not lifecycle/SQLite/native GUI acceptance |
| [Syntax](powershell-syntax.json) / [guard order](guard-order.json) | Three parsed scripts and explicit restored-profile/native evidence/account guards before the first installer launch |
| [Platform](platform.json) / [identity and hashes](identity.json) | Actual PowerShell/Windows versions, application/guard revisions, unchanged application-source scope and SHA-256 evidence bindings |

The placeholder database and fake native-report inputs used for path/guard tests stay under ignored `artifacts/release-readiness/preflight-*`; they are not valid SQLite/native acceptance records and are not committed. No real database, backup, installer, signing key or customer JSON is included here. The old candidate remains in its original artifact folder unchanged.

[Readiness and blockers](../../WINDOWS_RELEASE_READINESS.md), [GUI-only acceptance checklist](../../../tests/windows/OWNER_TEST.md) and [inactive update plan](../../WINDOWS_UPDATE_SAFETY_PLAN.md) describe the remaining disposable-environment and owner hardware gates. Existing native/financial evidence remains source-specific; it was not rerun or relabelled as current installed-app acceptance.
