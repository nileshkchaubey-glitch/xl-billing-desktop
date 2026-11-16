# Future Update Backlog — Owner Direction, 21 October 2026

**CURRENT SCOPE NOTE (23 OCT 2026):** This is a _future backlog_, not an activation order. The released 0.1.9 normal production build is offline-only; Google Drive production UI/native actions are explicitly disabled; automatic publishing and paid services are not approved. The former **next-release** proposal for additional A5 templates and imported invoice/date corrections was **cancelled by the owner on 24 October 2026**. It is not an active backlog task; the already-implemented Classic and Premium Compact templates remain unchanged. Refer to [START_HERE.md](../../START_HERE.md) before following older installed-version or release-gate statements below.

**Status: FUTURE FEATURES ONLY.** The requested Google Drive backup, Google Sheets/Apps Script master exchange, invoice-management UX refinements, and app-access security are not yet implemented, enabled or approved for live data. This file records the owner's future roadmap; each feature requires separate authorization and verification.

## Current release boundary

The existing product is a Windows 11/10 offline-first Tauri 2 + React + TypeScript + Rust + SQLite billing application. SQLite and checked Rust financial services remain authoritative. The owner accepted **A5 sizing** on 21 October; further A5 layout refinements are deferred, while physical HP printer/output and clean header/footer settings have **not** been independently certified. Do not turn this sizing acceptance into a physical-paper PASS.

At the time of this note:

- Working branch: `feature/ui-redesign`, pre-note HEAD `376006725076904c96af954ac77a468bb7d6a573`. Protected untracked `XL_Billing_Legacy_JSON_Codex_Reference/` and `xl-billing-ui-reference/` remain untouched.
- Dashboard is committed and QA-verified; its owner visual direction is accepted for now, with cosmetic refinements deferred. The currently installed **0.1.1** candidate predates that Dashboard code.
- **Offline Smart Item Search is now verified and locally committed** as `691ac58ef18b443c35939579479444d4a98a6ba8` after independent ChatGPT QA: 217/217 React, 1/1 Chrome E2E, typecheck/lint/architecture/build PASS; see [acceptance](SMART_ITEM_SEARCH_ACCEPTANCE.md). It has not been incorporated into an installed Windows candidate. No competing Codex work is needed for this completed slice.
- Existing verified _local_ features: one-click folder-based manual backup, startup/pre-upgrade verified backups, checksummed snapshots, corruption rejection, isolated restored copy; audited unpaid-invoice amendments and cancellations; payments/reversals and accurate outstanding. **Google Drive, Google Sheets/Apps Script and application password-lock are NOT implemented.**

### Before an owner-approved customer pilot

1. Preserve the verified Smart Item Search implementation and its test evidence; perform actual Windows native UI/focus checks on the next source-matched release candidate. Do not duplicate completed React/browser work.
2. Decide the exact set of features included in the first pilot. Build a **new versioned Windows candidate** from its final committed source: the installed 0.1.1 binary does not include the latest Dashboard or the now-committed Smart Item Search. Run full relevant financial, migration, backup, print and actual installed Windows acceptance against the **new** candidate, not old evidence.
3. Check a clean Windows 10/11 x64 environment, WebView2 and VC++ prerequisites, real install/upgrade/rollback/data retention and expected unsigned-installer/SmartScreen behavior **without disabling security**.
4. Owner-observed printing: A5 sizing is accepted; physical HP LaserJet 1020 Plus paper, actual job A5 selection and headers/footers-free output remain **deferred/unverified**, and need an explicit conditional sign-off if hard-copy printing is needed for the pilot. Windows 125% is owner-deferred.
5. Owner-controlled synthetic-to-real legacy cutover: separately approve actual files, take/verify offline backups on independent storage, preview/import into an isolated workspace, reconcile invoices, receipts, allocations and independent openings, and confirm original data remains intact. Never use customer files in routine QA.
6. Confirm customer installation/rollback plan, retained data after uninstall, backup restoration drill, owner usability/keyboard review, business approval and customer-pilot authorization. Do not publish updates or activate signing before permission.

## Future Update A — App password and credential security

**Goal:** a simple optional `Lock App`, login on start/reopen, and automatic inactivity lock that works offline.

- Distinguish an app-access lock from full database encryption. Use a secure password/PIN verifier such as Argon2id with a unique salt; sensitive local secrets/tokens use Windows DPAPI/Credential Manager or a comparably protected OS store. Never store plaintext passwords, access tokens or service-account keys in SQLite, Google Sheets, logs or backups.
- Optional Windows Hello can be considered later; avoid introducing mandatory online sign-in or breaking offline invoices.
- Enforce bounded retries/rate limiting; auto-lock; deliberate unlock after restart; protected backup/restore actions; safe owner-approved recovery that does not silently erase business data.
- Decide explicitly whether the owner needs at-rest SQLite and backup encryption (separate design/key-recovery milestone; a UI password alone does not encrypt database bytes).
- Test wrong password, restart, offline unlock, lock during draft entry, lost credentials/recovery and protection of OAuth refresh tokens. No setup or activation without owner approval.

## Future Update B — Google Drive verified cloud backup

**Goal:** add two explicit options without replacing the current local verified-backup/isolated-restore system.

- UI: `Backup to Google Drive` button, optional `Automatic cloud backup` setting (initial default OFF), status `Verified / Pending / Failed / Last success`, `Retry`, `Open backup location`, and separate opt-in `Restore from Drive` preview.
- Use the existing Rust consistent SQLite snapshot + immutable manifest/SHA-256 verification first. Upload a **versioned backup package**, never the live SQLite or WAL as a synced database. Prefer encryption before upload after approved key-management/recovery design; no silent plaintext customer data upload.
- Choose an owner-owned Google account and a dedicated Drive folder with OAuth desktop authorization/least-privilege access (e.g., app-created files only). Store credentials using OS protection, not application source or sheet cells. Offline use remains fully functional.
- Automatic runs: define clear trigger (e.g., first successful startup or once per business day while app runs) and retry/backoff queue; do not block Save Invoice or overwrite a previous verified backup. Manual is one-click only _after first-time account/folder authorization_.
- Record remote file ID, upload status, size/hash, source business/workspace ID, schema version, created time and last verified success. Incomplete uploads do not count. Read-back/check remote metadata and perform a downloadable restore drill into a **new isolated workspace** before claiming end-to-end verified recovery.
- Maintain multiple immutable generations and an owner-approved retention policy. Keep local and independent-drive recovery; Google Drive availability or deletion must not become a single point of failure.
- Test offline, expired OAuth, cancelled upload, duplicate retries, quotas/rate limits, partial/multipart failures, wrong account/folder, interrupted power/network, manifest mismatch and actual restore reconciliation. No paid service or production credentials until specifically authorized.

## Future Update C — Google Sheets + Apps Script controlled reporting and bulk master updates

**Goal:** familiar Google Sheets reporting/export and owner-reviewed bulk **Items/Parties** updates. **Not** two-way live database synchronization.

- Architecture: SQLite/Rust is the single source of truth. A narrow, authenticated Apps Script/Google adapter moves bounded snapshots and approved master mutations. Apps Script and Google Sheets are **transport/staging surfaces**, not authorities for money, invoice numbers, receipts, allocations, debt, audit history or transactions.
- `Export Report to Sheets` is **read-only**: date filters, business/workspace identity, export timestamp, authoritative revision, precise paise/formatted amounts and source labels. Derived dues/totals in the sheet are informational, not pushable to SQLite.
- Master sheet template: `record_id` (opaque permanent Item/Party ID), `base_revision` or row version, allowed editable columns, non-editable metadata and `sync_status`. Do not use row position or names as identity. New rows require explicit creation intent and duplicates preview.
- Push (PC to Sheet): generate a consistent snapshot, create an export/batch ID, write to a versioned/staging tab or scoped range under Apps Script LockService; preserve human-edited ranges, use idempotent batch IDs and read-back verification. A failed/partial push is marked incomplete, never announced as synced; retry reconciles and must not overwrite user edits.
- Pull (Sheet to PC): download to a **staging preview**, validate complete schema, duplicate IDs, Unicode, name uniqueness and per-field types, size/unit semantics, empty vs delete, data lengths and cross-business IDs; compare `base_revision` with current SQLite revisions. Show counts and **per-row diffs/conflicts** (Create / Update / Unchanged / Conflict / Invalid), then require an explicit `Review and Apply` confirmation.
- Commit an approved batch in one SQLite transaction with current-version compare-and-swap and an idempotency key/audit event. On any validation/version conflict, default to **no mutation** and retain the downloaded proposal for correction; an owner-authorized partial nonconflicting batch is a separate explicit choice, never silent.
- Never delete local records merely because a row is missing from Sheets. Deletion/cancellation needs its own separately approved action. Do not allow Sheets to alter paid/saved invoice snapshots, balance, payment or the authoritative Rust totals.
- Apps Script endpoint must not be public unauthenticated. Review OAuth/Google Workspace permissions, minimal scopes, deployer account, rate/quota/concurrency limits, input allowlists and audit logs. Use text-safe Sheet writes to avoid formula injection, locale/date/numeric precision loss; retain exact canonical integer-paise strings where exported.
- Test simultaneous PC + Sheet edits, conflict/no-change, reordered/renamed rows, duplicate IDs, partial network failure, retries, 1k+ masters, Unicode and formula-like values, cross-business rejection and full rollback. No automatic bidirectional master sync in the first iteration.

## Future Update D — Simpler safe invoice editing/cancellation

**Goal:** fewer clicks and clearer workflows, _not destructive record deletion_.

- From Sales and invoice detail add obvious `Edit invoice`, `Cancel invoice`, reason and confirmation, and view of earlier revisions with impact preview; preserve invoice number and immutable snapshots/audit.
- Reuse existing Rust rules: ordinary amendments/cancellation remain permitted only when payment/allocation restrictions allow them. For an invoice with receipts, show a clear next permitted operation and source impact; any future paid-invoice correction/reversal must be its own approved financial policy and audited transaction, not a React-side shortcut.
- **Never physically DELETE an issued financial invoice.** Treat owner's "delete" request as `Cancel invoice / Void` with visible status and history. A truly unsaved draft may be discarded; synthetic-only QA data deletion can be a separate developer tool with no customer access.
- Retain reserved invoice numbers, idempotency, receipts/allocations, outstanding, Party statement and printer snapshots. Test cancel-and-restart, paid-invoice safeguard, amendment errors/rollback, duplicate clicks and historical reports.

## Priority after pilot and acceptance gates

1. **First release/pilot closeout:** existing Smart Item Search QA, source-matched release candidate, clean Windows/security and printer policy, owner migration/restore drill, acceptance.
2. **Security foundation** for cloud credentials and operator privacy; decide password/PIN, encryption and recovery policy before connecting a Google account.
3. **Google Drive backup:** manual verified cloud upload first; then opt-in scheduled/automatic and isolated download/restore with failure drills.
4. **Google Sheets/Apps Script:** report export first; explicit approved Item/Party bulk editing second; conflict-safe staged push/pull later.
5. **Invoice UI simplification:** can be developed independently sooner after pilot, but audited correction/cancellation must stay intact.

**Delivery policy:** one small verified Codex milestone at a time. Update `docs/CHATGPT_READY_TO_USE_CONTROL.md` and `docs/CURRENT_HANDOFF.md` after each completed verified milestone; preserve original reference folders and unfinished Smart Item Search work. No push, merge, cloud account connection, customer data, paid activation, installer or live migration without separate owner authorization.
