# XL Billing 0.1.6 — UI Copy Audit and Compact Dashboard Candidate

Date: 22 October 2026 (IST)
Branch: `feature/ui-redesign`
UI source commit: `893a869ecfce86e8ca2de92b3ac54c2e536bb3b7`
Installer source/version commit: `f0544a40469f770a874e699ce838e806b8c39daa`

## Source audit and implementation

Inspected source for Dashboard, Local period summary, Business Insights, SalesTrend, New Sale entry/history/help, Payment-In/receipt history, Sales, Parties, Items, Reports, Opening receivables, Old Import Records, Import Existing Data, Settings and Backup/Restore.

- Dashboard main KPIs: retain exact INR values, now show compact invoice/open-bill counts and comparison trend pills. One existing **sales benchmark** yields a progress bar, with no target invented when absent.
- Business Insights: three compact local tiles (Invoices, Net cash, Open dues), with real baseline trend pills when available.
- Local period summary: numeric metric/current/baseline/change table, including sales, invoice count, cash receipts, reversals, discounts, net cash, due and open count. Zero baseline means "New" or 0%; negative baseline means unavailable. Percentage ratios use display-only BigInt integer-paise arithmetic without modifying stored source values.
- Removed the redundant secondary chart benchmark panel and repetitive on-screen comparison paragraph; retained accessible period comparison context.
- Shortened non-safety helper text on New Sale, Payment-In, Sales, Parties, Items, Reports, Opening receivables, Archive, Import, Settings and Backup/Restore. Existing error messages, file format warnings, import reconciliation consent, payment reversal confirmation, audited corrections, backup isolation and customer-data safety are retained.
- Corrected duplicate `role=status` on Items count pill; pagination status remains the sole live region. No finance or routing code touched.

## Verification

- `npm run typecheck`: PASS
- `npm run lint`: PASS, zero warnings
- `npm run build`: PASS. Existing nonfatal upstream Zod annotation and >500 KB bundle warnings remain.
- Dashboard focused tests: 12/12 PASS
- Comparison edge tests (exact BigInt ratios, zero/negative baselines): 2/2 PASS
- Items focused tests: 2/2 PASS after removing duplicate status region; an initial 1/2 failure identified that accessibility issue and was repaired.
- Prettier and Git diff --check: PASS.
- Tauri Windows x64 Rust release and NSIS installer build: **PASS**, exit 0.
- No slow E2E, WebView2, PDF/print automation, physical printer or display-scaling tests were run (owner cancellation preserved).

## New Windows candidate (not installed)

Product/version: XL Billing Preview **0.1.6**
Release EXE SHA-256: `4d835540907525392655ec20ae67d155aaf4e1b960641416733127cfb35a3624`
Unsigned NSIS SHA-256: `9cd21f3f9507978ea242a57ecb624c6d1ff6901384eeaaced3680ae3c2c461c2`
Installer size: 3,629,425 bytes.
Verified copy: `C:\Users\Nilesh\Downloads\XL-Billing-0.1.6-Compact-UI-20261022\XL-Billing-Preview-0.1.6-Setup-QA.exe`.
README with checksum and caution is alongside installer. Installer targets the **same** installed Preview product identity; running it can replace the existing app. Do not launch until owner separately authorizes installation and verifies rollback/backups.

## Outstanding

- **Unsigned / NotSigned** and not SmartScreen/pilot-approved.
- Owner installed GUI 0.1.6 aesthetics, default shortcut, display scaling and customer-hardware acceptance not exercised.
- Existing customer data and both protected backup copies were not read, modified or deleted. User reports a further independent real-data copy on another PC; not accessed.
- No GitHub push, merge, deployment, installer execution or data migration performed.

**One next owner-approved task:** short controlled owner visual review of 0.1.6 on an isolated profile, with explicit separate permission before installation; preserve original business data and backups. Do not resume the cancelled printing QA.
