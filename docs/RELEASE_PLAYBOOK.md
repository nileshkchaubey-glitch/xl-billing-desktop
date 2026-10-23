# XL Billing Desktop — Safe Windows release and agent delivery playbook

**Status:** Documentation/process only (23 October 2026). This does not authorize a build, push, merge, publication, customer install, or updater rollout by itself.

## Source-of-truth and scope

Start with [current state](START_HERE.md), [engineering rules](../AGENTS.md), [handoff](CURRENT_HANDOFF.md), and [architecture](ARCHITECTURE.md). Work from the **live Dell integration checkout/verified feature branch**, not automatically GitHub `main` or an older `C:\dev\xl-billing-desktop` checkout. Inspect Git status, HEAD, other worktrees and active Codex work before editing. Reserve one small task at a time; keep release/build source SHA separate from later documentation SHA.

## Change -> verification -> release sequence

1. **Triage and scope:** Record owner decision, user flow, exact files, financial invariants, required compatibility/migration and acceptance criteria. Verify code first to avoid duplicating completed work. Confirm any ambiguity about paid imported invoices, cross-FY edits, user-visible date corrections, printed receipts or immutable source history **with the owner before coding**.
2. **Implement safely (Codex):** React typed UI -> `BillingApi`/IPC -> Rust service/domain -> versioned SQLite migration if necessary. Never edit an applied migration, silently alter original import snapshots/paid history, or recalibrate amounts in React. For printing, use saved invoice snapshots and maintain clear page identity, totals and packing units.
3. **Review (ChatGPT):** Check full diff, source branch/SHA, ownership, tests and failure/retry paths. Run **only focused changed-code tests** plus appropriate TypeScript/lint/architecture/native checks. Prior passing gates are historical evidence, not fresh verification. Use synthetic test records or approved isolated Dell copy; never customer billing files without specific approval.
4. **Document checkpoint:** Update [START_HERE.md](START_HERE.md), [CURRENT_HANDOFF.md](CURRENT_HANDOFF.md), [CHATGPT_READY_TO_USE_CONTROL.md](CHATGPT_READY_TO_USE_CONTROL.md), [TASKS.md](TASKS.md) and relevant feature/owner guides with exact pass/fail/blocked, source SHA, risks and **one next action**. Link dated evidence; don't edit old acceptance to imply it tested new code.
5. **Release candidate authorization:** Owner approves chosen version and specific installer build. Bump npm/package-lock, Cargo/Cargo.lock and Tauri versions **together** and record application ID/data path. Do not bump from 0.1.9 until a next-version decision. Freeze an exact source SHA.
6. **One Windows production bundle:** Existing per-user x64 NSIS overlay `apps/desktop/src-tauri/tauri.windows-beta.conf.json` with normal `desktop` feature **only** (never `test-support`). Approved build command, from repo root:
   `npm run tauri -- build --features desktop --config src-tauri/tauri.windows-beta.conf.json`
   Record actual built/installed file version, size, hashes, signing status, WebView2 and VC++ prerequisites, bundle marker differences, release source commit and preserved immutable artifact path.
7. **Independent disposable installed QA:** On a verified clean Windows VM/account, check normal Start Menu shortcut/NSIS, backups -> **isolated restore** -> restart, A5 real PDF/physical printer with short and 50+ item cases, Windows display scaling and **actual previous-version in-place upgrade** preserving the correct existing app-data profile (database/migrations/invoices/receipts/draft/backup). Never use the owner's or customer's active profile for a destructive installer test. On a missing VM or baseline, mark **BLOCKED**, not PASS.
8. **Owner deployment decision:** Report exact version, source SHA, installer SHA, tests passed/failed/blocked, limits, and rollback strategy. Only after separate explicit owner approval, distribute/install/update. No unauthorised GitHub Release, merge, Actions workflow dispatch, paid signing, production Cloud OAuth or automated update publishing.

## Data migration and rollback

- Keep original 0.1.9 source/installer and at least one **verified, off-device** backup before upgrading. Local same-drive copies are insufficient disaster recovery.
- SQLite schema migration must be forward-versioned, checksum-checked and protected by pre-upgrade safety snapshot. Never silently downgrade a newer database schema with an older executable.
- `in.xlbilling.desktop.preview` is the existing profile namespace. Renaming it needs a separate reviewed profile migration. No install procedure should reset `xl-active-profile.json` or overwrite a selected restored/imported workspace.
- Test rollback as **restoring the appropriate verified pre-upgrade backup in a separate workspace**; do not claim that uninstalling the new binary alone safely rolls back the DB schema. Owner must approve any change that touches real customer data.
- In-place upgrade means actual old installed version -> new installed version, preserving records; **uninstall/reinstall with manually restored backup is a separate test**, not proof of in-place upgrade.

## Next-release owner-requested P1 scope (NOT delivered in 0.1.9)

- **Multi-template monochrome A5**: Classic preserved, A5 Standard and Packing Focus; Settings default and print-time override, long invoice pages with repeat headers/table labels; full packing-summary overflow into separate final pages, totals only once; A5 black-and-white physical readability.
- **Imported invoice corrections including date:** Versioned and audited correction workflow, retain immutable original source snapshots, payment evidence, numbering and allocations; safe paid/unpaid and cross-FY policies require owner approval **before code**. Do not remove existing database guards as a shortcut.
- Reference: [owner P1 design plan](NEXT_RELEASE_PRINT_AND_IMPORTED_CORRECTIONS.md). Other features remain separately gated.

## GitHub collaboration rules

- Private repo `nileshkchaubey-glitch/xl-billing-desktop`; **remote `main` is not the same as the live local integration feature branch** unless explicitly reconciled. No force-push, no branch deletion, no accidental PR merge.
- Push an explicitly owner-approved branch/commit after checking staged files, diffs, Git history and secrets. The current 23 October authorization allows a reviewed push to **`feature/f02-f04-integration` only**. If someone later wants latest work on `main`, request **separate merge authorization** and run reviewed PR acceptance before integrating.
- The GitHub remote source, ChatGPT Project Source attachments and Dell local docs **do not synchronize automatically**. Update current docs **at every completed milestone**; tell the next agent exact branch and SHA.
- Never push SQLite databases, exports, JSON of customer invoices, backup archives, customer screenshots, secrets, OAuth tokens, private keys, generated artifacts or logs. Preserve `.gitignore`, only stage intended paths.
