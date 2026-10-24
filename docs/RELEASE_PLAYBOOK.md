# XL Billing Desktop - Release checklist

**Process reference, not automatic release permission.** Before any work read [START_HERE](START_HERE.md), [AGENTS](../AGENTS.md), [TASKS](TASKS.md); verify live integration branch, commit, working tree, active Codex and actual application/version. Each build, push, merge, customer install or publishing action requires its own owner authorization. Never assume GitHub `main` includes the latest integration code.

## 1. Scope and code review

1. Confirm the exact requested change and owner approval. Resolve conflicting finance/import/payment/date/release rules **with the owner before modifying code**.
2. Codex implements **one small feature** across React -> typed IPC -> Rust financial authority -> SQLite/migration if needed. Preserve original/imported snapshots, exact paise, invoice numbering, idempotency, receipts, allocations, audit, drafts and versioned migration integrity.
3. ChatGPT independently inspects source/diff and failure/retry behavior. Run **focused relevant checks**, not repeated old suites. Use synthetic or approved disposable Dell data; never modify customer records without explicit approval.
4. Record **exact source SHA**, tests **PASS/FAIL/SKIPPED/BLOCKED**, outstanding risks and one next task in [START_HERE](START_HERE.md), [TASKS](TASKS.md), and short [control](CHATGPT_READY_TO_USE_CONTROL.md)/[handoff](CURRENT_HANDOFF.md) pointers. Update applicable reference guides; keep old acceptance as historical evidence.

## 2. Approved Windows release candidate only

1. Obtain **specific owner approval** to choose/bump a new version and build. Align npm, Cargo/Cargo.lock and Tauri version, retain `in.xlbilling.desktop.preview` app identifier/data namespace and freeze the build source SHA.
2. Use normal Windows **desktop** feature, never `test-support`. The existing per-user offline NSIS config is `apps/desktop/src-tauri/tauri.windows-beta.conf.json`; requires preinstalled WebView2/VC++. Record installer/source identities, SHA-256, signing status and immutable artifact location. No automatic paid code-signing or online publishing.
3. On a **disposable Windows account/VM**, verify install/shortcut, startup, draft, sale/payment, local verified backup -> isolated restore -> restart, native A5 PDF with long invoices and real B&W printer/scaling as appropriate. Verify genuine prior-version **in-place upgrade** preserves original profile, invoices, payments, opening/import evidence, numbering and rollback path.
4. A pre-upgrade verified off-device backup is essential. SQLite migration is additive/checksummed; don't force an old EXE onto newer schema. Restoring a verified earlier backup **into a new isolated profile** is not the same as uninstalling and calling it a database rollback.
5. Give owner a release summary with exact branch, source commit, installer hash, PASS/FAIL/BLOCKED results, risks and recovery steps. **Only after owner approval** distribute/install/merge/publish. Never push customers to a new installer based solely on a successful build or image.

## 3. Current gate / next version scope

0.1.9 is **owner-approved controlled live pilot**, **not unrestricted production**. Synthetic QA-only native WebView2 55-line A5 PDF PASSED; installed lifecycle, physical printer, backup/restore and true 0.1.8-to-0.1.9 upgrade gates remain open. See [START_HERE](START_HERE.md). Reinstall is not a tested upgrade.

**24 October bounded source implementation (committed locally, not installed/pushed):** Compact Wholesale A5 is selectable in Invoice Detail; Classic/open/F9 defaults and frozen installed 0.1.9 remain unchanged. Source commit `3d2cca76e9b52511fadbf62b15c64903788950e8`; focused checks and unchanged Classic markup PASS, browser A5 PDF/geometry PASS, source-matched Compact native PDF and physical printing PENDING; synthetic browser PDF/geometry (19/55 rows, 1/3 A5 pages) PASS. Frontend-only Vite bundle PASS; no installer produced. Review first; no installer/build/release authority is granted by the source-feature approval. [Current checks](TASKS.md).

**Other owner-selected P1 remains unimplemented:** further templates/Settings defaults and audited imported invoice edits including bill date. Payment, FY/cutoff and preserved-source treatment must be reviewed before implementation. [P1 details](NEXT_RELEASE_PRINT_AND_IMPORTED_CORRECTIONS.md).

**Git:** push only the reviewed branch explicitly approved for the current action. Do not force-push, delete branches or change `main` without a separate owner decision. Documentation-only commits do **not** change the 0.1.9 installed binary.
