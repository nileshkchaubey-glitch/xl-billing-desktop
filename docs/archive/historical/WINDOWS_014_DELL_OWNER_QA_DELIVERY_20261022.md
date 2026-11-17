# Dell owner QA delivery — Windows 0.1.4

**Date:** 22 October 2026 (IST).
**Branch/source during QA:** `feature/ui-redesign`, `3046aa44fde433704d07749947ae8354d3f50c09`. No application/financial/database logic changes were made for this delivery.
**Application build baseline:** `5d3bd03b21d626d807855458de5c1a764e78e961`.

## Verified Dell package

Location: `C:\Users\Nilesh\Downloads\XL-Billing-0.1.4-Owner-QA-20261022\`.

- Owner ZIP: `XL-Billing-0.1.4-Owner-QA-20261022.zip`, 8,557,834 bytes, SHA-256 `546571d61408f4d9df70deac1a795dc080cae2fdbcfd7f9c84905ac1c846df7b`.
- Portable release EXE in `bin\XL-Billing-0.1.4-Portable-QA.exe`; SHA-256 `8c9099b3600e1317bce4c2e7acff27dca37e8f00885b970a382a289f697ac9d3`.
- Frozen NSIS installer in `installer-DO-NOT-USE-UNTIL-BACKUP\`; SHA-256 `9b215fb9085d71bfa0416b7ee99bf792583fb623f36c8845264092a13022c9d7`.
- `START-XL-BILLING-SAFE-TEST.cmd` is the **only recommended first launch**. It passes `--synthetic-profile` with a fresh empty SQLite file and a `formatVersion:1, syntheticOnly:true` marker, and scopes APPDATA, LOCALAPPDATA, TEMP and WebView2 storage to its own `QA-Data` folder. Standalone EXE and installer are separately located to reduce accidental unsafe direct launch.
- **Do not** run either EXE directly to evaluate the existing Dell profile. **Do not** execute the installer until all 0.1.1 local profiles/backups have been owner-verified and a rollback plan is approved.

## Fresh independently executed checks

- `npm run test:architecture`: PASS, 8/8 architecture rules.
- `npm run typecheck`: PASS.
- `npm run lint`: PASS.
- First default `npm test -- --run`: **216 PASS, 3 FAIL** under 5-second timeout/concurrent 8-GB load; failures were two test timeouts and a dependent input-focus assertion. Recorded honestly in ignored `artifacts\dell-014-readiness-20261022\frontend.log`.
- Focused retry with `npx vitest run apps/desktop/src/app/App.master-editing.test.tsx apps/desktop/src/features/invoice-entry/InvoiceEditor.test.tsx --maxWorkers=2 --testTimeout=15000`: **13/13 PASS**.
- Full controlled `npx vitest run --maxWorkers=2 --testTimeout=15000`: **219/219 PASS**, 37/37 files.
- `cargo test --locked --offline --manifest-path apps/desktop/src-tauri/Cargo.toml`: **146 tests PASS across 21 results groups**, zero recorded failures, exit 0.
- `npm run build`: PASS; existing third-party Zod annotation and >500-kB bundle warnings are nonfatal.
- `cargo fmt --manifest-path apps/desktop/src-tauri/Cargo.toml --check`: PASS.
- Release installer and portable EXE versions, SHA-256 identities and unsigned status previously verified; no new release binary rebuilt. Fresh Windows 11 owner GUI is not yet verified for this folder's portable launcher.

## Relevant previously verified independent acceptance (not rerun)

- 0.1.4 production native recovery/fictional import scenario: 7/7 PASS, recovery and backup protections, exact integer-paise reconciliation and source preservation. See `WINDOWS_014_RECOVERY_ACCEPTANCE.md`.
- AWS Windows Server 2022 normal-user interactive 0.1.1-to-0.1.4 upgrade: original synthetic business and 3 invoices preserved, outstanding **672,000 paise** (₹6,720), database integrity OK and **27/27 SQLite table content fingerprints unchanged**. See `WINDOWS_014_AWS_GUI_UPGRADE_DATA_PRESERVATION_20261022.md`.
- AWS Windows temporary and existing Linux instances were stopped after earlier testing; EBS may continue consuming free credits.

## Remaining release gates

**NOT VERIFIED:** Dell Windows 11 portable QA first open via this new launcher; owner final aesthetic acceptance; installed 0.1.4 legacy JSON wizard and Backup/Restore owner GUI behavior after a normal shortcut restart; physical printer A4/A5 output and scaling; code signing/SmartScreen acceptance. Until explicit hardware acceptance and pilot authorization, this is **not** a production-ready customer release.

**ONE NEXT TASK:** owner opens `START-XL-BILLING-SAFE-TEST.cmd` from the Dell Downloads QA folder, enters only synthetic records and captures any native GUI/print/restart defects for review. Then close remaining release gates before considering an installed customer pilot.
