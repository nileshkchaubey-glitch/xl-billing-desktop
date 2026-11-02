# Rapid MVP beta evidence

All data is synthetic. Each source directory identifies the code that produced its evidence; later reports do not relabel older measurements.

- Files at this directory root retain the initial `556f6ec` integration evidence.
- `215746d/` contains the final application browser screenshots/PDF, local scale measurements and source-file hashes. Its Linux smoke used a historical hardcoded schema-version field; use the newer smoke below for schema identity.
- `695ad70/` contains the rerun actual Linux native smoke with schema version read from the migration ledger, plus current source-file hashes. Application files under `apps/desktop` and `packages/contracts` are unchanged from `215746d`; subsequent changes concern acceptance tooling and reports.

- `d9bd00e/` contains final-source Linux native evidence and independent original/cancelled browser PDF inspection after clarifying cancelled documents as Original balance, plus exact committed source-file hashes. Earlier evidence above remains identified by its own source.

Windows results and executable hashes are extracted from hosted workflow logs and separately identified by tested source/run. Native Windows PDF bytes and screenshots are retained in the linked GitHub evidence artifact; the independent inspection job examines those existing files without generating replacement PDFs. The cloud workspace cannot directly download the private artifact ZIP, so no local visual review of Windows screenshots is claimed.

See [the final verification report](../../RAPID_MVP_VERIFICATION.md) for commands, outcomes, hosted artifacts and remaining owner-device checks. Historical evidence is preserved.
