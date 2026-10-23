# Changelog

## 0.1.9 — Offline-first controlled customer pilot (owner approved 23 October 2026)

- Frozen application source commit `3bbbb5db37965c4ce56250065aff2b2fe26fe667`; per-user Windows NSIS owner-test package built once, unsigned; normal `desktop` feature excludes Google Drive production UI/IPC.
- Includes verified-in-source fast Sales/New Sale, numbering, local Payment-In and outstanding, guarded amendment/cancellation of eligible new invoices, unified historical invoice/payment import, draft recovery, reports, local verified backup/isolated restore, A5 print/PDF/settings and CSV/Excel UX. SQLite migrations through schema **9**.
- Owner approved one customer **controlled live pilot**, with owner-reported working A5 print, import, first invoices, backup/recovery and financial reconciliation. Dell selected approved dataset read-only snapshot: integrity ok, 0 foreign-key violations, **16/16** financial consistency checks and **185/185** imported snapshot SHA-256 matches. Do not extrapolate to all customer PCs.
- Remaining **not passed**: disposable native 0.1.9 NSIS/shortcut, long-item A5 PDF, independent in-place `0.1.8 -> 0.1.9` upgrade; the older gate was **4 BLOCKED** for lack of a safely isolated Windows environment/baseline. Full production approval not granted.
- Owner next-release P1: selectable B&W A5 packing-focused templates and versioned correction/edit including date for imported invoices; **neither included** in 0.1.9. See [current status](docs/START_HERE.md) and [P1 plan](docs/NEXT_RELEASE_PRINT_AND_IMPORTED_CORRECTIONS.md).
- Documentation organization/branch push updates do **not** constitute a new application version or installer.

## 0.1.0 — Phase 0 / Phase 1A preview

- Establish the independent desktop project, normalized SQLite migrations, exact money policy and narrow Rust IPC boundary.
- Implement business/party/item setup, fast invoice entry, atomic invoice/initial receipt persistence, sales detail, printable snapshots and SQLite draft resume.
- Add independent domain/persistence regression tests, UI tests and browser-to-Rust E2E checks using synthetic data.
- Leave later payment workflows, backup/restore, migrations, deployment and production acceptance gated.
