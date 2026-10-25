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

0.1.9 is an **owner-approved controlled live pilot**, not unrestricted production. **Owner personally printed and APPROVED 0.1.9 Classic A5 on the customer PC: DONE, do not repeat.** Separate synthetic native 55-line WebView2 PDF passed. Independent installed lifecycle, backup/restore and true in-place-upgrade certification remain separate open gates; **0.1.10 Premium Compact customer physical A5 is NOT approved**. See [START_HERE](START_HERE.md). Reinstall is not an in-place upgrade.

**24 October 0.1.10 owner-test installer — BUILT, Dell installed/tested per owner 25 October; NOT customer-released:** Source `2bdeb8ddd54c6505da48a6f66be7cdc39d5c46b8` incorporates selectable Compact (`3d2cca7`) and Premium monochrome A5 / **Parcel(s) — Item name / Total Packed Units** refinement (`f7a7a2b`); Classic remains default. Unsigned owner-test NSIS already exists at `apps/desktop/src-tauri/target/release/bundle/nsis/XL Billing_0.1.10_x64-setup.exe`, SHA-256 `8cd6e899c7bc48df5f6fd8168c8f5a1798ab93c9186851d280e5a2526a9be30b`. Earlier initial Compact browser tests PASS but predate Premium refinement. **0.1.10 customer physical-print and independent installer acceptance remain pending.** This existing candidate is not a new build/release authorization. [Current status](START_HERE.md).

**25 October Dell owner feedback and print-only source fix:** Dell 0.1.10 owner-installed/tested (not customer deployment); reported missing Packing Summary row number/pack breakdown and optional Qty fields. Local integration source `c3dccffd98c0a4301c51d336f35a8b48c3449a33` addresses only print presentation/Settings; focused React 37/37, TypeScript, lint/format/diff PASS; native print and new installer SKIPPED. Requires separate owner approval before building/testing another installer. See [START_HERE](START_HERE.md) for the single status entry.

**Former P1 cancelled by owner (24 October 2026):** Do not implement extra A5 templates/Settings defaults or imported invoice/date corrections. Preserve customer-installed 0.1.9, Dell-installed 0.1.10 Premium Compact and immutable imported-source/payment protections. The removed proposal remains available only in Git history, not as an active task.

**Git:** push only the reviewed branch explicitly approved for the current action. Do not force-push, delete branches or change `main` without a separate owner decision. Documentation-only commits do **not** change the 0.1.9 installed binary.
