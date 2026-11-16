# Changelog

**Status (16 November 2026):** Current verified source is **0.1.12 / SQLite schema 11**. Older entries describe their own checkpoints; documentation/CI-format commits do not create a new app version or installer.

## 0.1.12 — Controlled customer pilot (November 2026)

- Source-reviewed implementation baseline `c15c8457e4fe6264342c3e82404d47d53f439b44`, Tauri 0.1.12, checked SQLite migrations through schema 11.
- Implemented workflows include eligible audited full-page Sales Edit, guarded Sales/Payment move-to-bin, Item Sales Trace, saved A5 Classic/Compact defaults, unified historical import and local verified backup/isolated restore. Imported originals remain immutable.
- Protected unsigned customer candidate: `artifacts/customer-0112-candidate-20261115/XL-Billing-0.1.12-Customer-Pilot-CANDIDATE-UNSIGNED-x64-setup.exe`, SHA-256 `ED0292616E7D5B70680E8A5B79C58A4968F87B91D4D0A40F24910E9810C9D182`. Local hash proves file identity, not signing or the installed customer binary.
- One controlled customer pilot's data, functionality and physical print were **owner-reported OK**. Independent customer financial reconciliation, restore, signing and general Windows release certification remain unverified.
- Payment-In Edit, eligible paid Sales Edit, ₹0 Sales Delete, Restore/Hard Delete, purchases, stock and margin remain missing, blocked or on hold; see [TASKS](docs/TASKS.md).
- **Subsequent local maintenance, not a new app release:** `3f85cba` archived historical docs and removed unused `SortHeader.tsx`; `22ed14c` formatted twelve Markdown files and moved the bridge test module. Focused formatting, architecture, strict Rust Clippy and one bridge test passed locally; the owner withheld its push. Draft PR #13 remains unmerged.

## 0.1.11 — Intermediate development/QA (November 2026)

- Historical 0.1.11 source/QA checkpoints are retained in Git and local evidence. They do **not** independently certify 0.1.12; consult the [historical index](docs/archive/historical/README.md) for their exact test/source scope.

## 0.1.10 — Prior customer candidate (October 2026)

- Protected rollback worktree `C:\dev\xl-billing-manual-drive-20261028` on `release/0.1.10-customer-20261029` remains retained. The older app must never open schema-11 data; its historical pilot is not standing permission for new installation or release.

## 0.1.9 — Offline-first controlled customer pilot (owner approved 23 October 2026)

- Frozen application source commit `3bbbb5db37965c4ce56250065aff2b2fe26fe667`; per-user Windows NSIS owner-test package built once, unsigned; normal `desktop` feature excludes Google Drive production UI/IPC.
- Includes verified-in-source fast Sales/New Sale, numbering, local Payment-In and outstanding, guarded amendment/cancellation of eligible new invoices, unified historical invoice/payment import, draft recovery, reports, local verified backup/isolated restore, A5 print/PDF/settings and CSV/Excel UX. SQLite migrations through schema **9**.
- Owner approved one customer **controlled live pilot**, with owner-reported working A5 print, import, first invoices, backup/recovery and financial reconciliation. Dell selected approved dataset read-only snapshot: integrity ok, 0 foreign-key violations, **16/16** financial consistency checks and **185/185** imported snapshot SHA-256 matches. Do not extrapolate to all customer PCs.
- Remaining **not passed**: disposable native 0.1.9 NSIS/shortcut, long-item A5 PDF, independent in-place `0.1.8 -> 0.1.9` upgrade; the older gate was **4 BLOCKED** for lack of a safely isolated Windows environment/baseline. Full production approval not granted.
- Owner cancelled the former proposed extra A5 templates and imported invoice/date correction P1 on 24 October 2026; **do not implement them**. This does not reverse the already-built Premium Compact A5 0.1.10 candidate. See [current status](docs/START_HERE.md).
- Documentation organization/branch push updates do **not** constitute a new application version or installer.

## 0.1.0 — Phase 0 / Phase 1A preview

- Establish the independent desktop project, normalized SQLite migrations, exact money policy and narrow Rust IPC boundary.
- Implement business/party/item setup, fast invoice entry, atomic invoice/initial receipt persistence, sales detail, printable snapshots and SQLite draft resume.
- Add independent domain/persistence regression tests, UI tests and browser-to-Rust E2E checks using synthetic data.
- Leave later payment workflows, backup/restore, migrations, deployment and production acceptance gated.
