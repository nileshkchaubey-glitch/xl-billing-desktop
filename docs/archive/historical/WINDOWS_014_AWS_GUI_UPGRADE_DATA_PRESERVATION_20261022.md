# Windows 0.1.1 to 0.1.4 Genuine GUI Upgrade - Synthetic Acceptance

**Date:** 22 October 2026 (IST)
**Git source baseline:** feature/ui-redesign at 7bc33a68830eab5b3566b6bfcf618c45c3201ce2 (documentation before this report).
**Environment:** disposable AWS Windows Server 2022, Fleet Manager interactive RDP as local user xlqa-clean; **not** target Windows 10/11 or a real customer environment.

## Executed, independently verified

1. Owner installed frozen 0.1.1 NSIS to the normal local Windows user, created fictional business XL Billing QA Test 011 and three fictional invoices. Screenshot confirmed 0.1.1 Sales list and totals.
2. On user-confirmed app close, AWS SSM confirmed zero xl-billing-desktop.exe processes. Copied the complete SQLite triplet (main database, -wal, -shm), verified component SHA-256 before/after copying, ZIP round-trip, and stored an encrypted private S3 copy. Frozen before-upgrade ZIP SHA-256: 58c765d8ca18b4e62a90e511f96cf183bdf5ca06b58edc74742671f35c114404.
3. Downloaded before-upgrade ZIP to Dell under ignored artifacts/aws-windows-011-upgrade-baseline-20261022/. The ZIP SHA-256 matched. Read-only Python SQLite queries confirmed PRAGMA integrity_check=ok; PRAGMA foreign_key_check=0; three issued invoices; 2,496,000 paise sales, 1,824,000 paise allocated cash, and **672,000 paise outstanding**. Captured content fingerprint (sorted rowid, all values) for all **27** SQL tables in financial-baseline.json.
4. Owner ran SHA-verified unsigned XL Billing 0.1.4 NSIS installer interactively and selected Uninstall before installing. 0.1.4 GUI reopened the original business and showed the same three invoice numbers, totals and balances. Independent AWS registry inspection identified version **0.1.4** installed for **xlqa-clean**, not SYSTEM.
5. After owner again closed app, SSM independently confirmed zero billing processes. Created a second full SQLite triplet snapshot and verified its ZIP round-trip. Frozen post-upgrade ZIP SHA-256: 3ff5f64e981660a99400a3285a6ad7ab1b0b979a9a8e49500d4d7a3f4a1cb58a. Uploaded it encrypted to private temporary S3, removed temporary write-only IAM permission, and downloaded to Dell with exact hash verification.
6. Dell read-only SQLite comparison against the frozen baseline: PRAGMA integrity_check=ok; zero FK violations; the **same three invoice rows**, cash payment allocations, all totals, and **27/27 table content fingerprints unchanged**. Independent evidence: ignored local artifacts/aws-windows-011-upgrade-baseline-20261022/financial-baseline.json and after-upgrade-financial-audit.json. Both backups remain under that ignored local artifact directory; private S3 has one-day object expiry.

**PASS:** true normal-user installed Windows Server 2022 0.1.1 -> 0.1.4 upgrade, existing original business selection, invoice/payout totals, SQLite referential/integrity safety, and table-by-table financial/data preservation. Three invoice snapshots: XL/2026-27/000001 = 1,824,000 paise fully paid; 000002 = 336,000 paise due; 000003 = 336,000 paise due. Outstanding **672,000 paise = ₹6,720**.

## Important boundaries / NOT verified

- This confirms **data preservation during upgrade**, not 0.1.4's end-to-end legacy JSON import, installed backup/restore wizard, automatic backup recovery, later save and restart, true Windows 10/11 compatibility, physical A4/A5 printing, or SmartScreen/code-signing acceptance. Those remain separate gates.
- Source architecture and Rust recovery are covered by prior native suites, not rerun in this acceptance. This user profile was fictional only; owner Dell application and all actual customer data remained untouched.
- This is a Windows Server 2022 temporary, unsigned beta candidate. It **is not production-ready or approved for customer pilot**.
- Installer identity: 0.1.1 SHA-256 79aabc33606491b1aae9effcfe1db0847526db587ae1ff03a85d6f0b0368e0ce; 0.1.4 SHA-256 9b215fb9085d71bfa0416b7ee99bf792583fb623f36c8845264092a13022c9d7.

**Next recommended single task:** With a marked disposable profile, validate 0.1.4's actual installed backup/restore and synthetic legacy-import workflow with full reconciliations, then perform owner-side Windows 11 A5 print and hardware approval. Leave AWS compute stopped when idle.
