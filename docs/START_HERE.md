# XL Billing Desktop — Current source of truth

**Last owner-confirmed status: 23 October 2026.** This is the canonical **current** status for ChatGPT, Codex, desktop agents, and GitHub readers. Read this before older dated acceptance, task or handoff files. The actual local Git branch/HEAD, code and tests remain authoritative over this document; never assume a pushed branch includes later local changes.

## Live project and version

- **Repository:** `nileshkchaubey-glitch/xl-billing-desktop` (private). Do not confuse it with `Xl-billing`, `billing-2`, `billing-desktop`, XL Traders B2B or XTRA Direct.
- **Current development checkout:** `C:\dev\xl-billing-integration`; branch `feature/f02-f04-integration`. Verify `git status --short --branch` and `git rev-parse HEAD` before every task. The verified checkpoint **before this documentation-only update** was `357df657c149bd3ae638c493a0c7439ade86ff99`. Later documentation commits do not change the packaged source.
- **Packaged application source:** `3bbbb5db37965c4ce56250065aff2b2fe26fe667`, **version 0.1.9** across npm, Cargo and Tauri. SQLite schema version **9**.
- **Other checkout worktrees:** `C:\dev\xl-billing-desktop` on `feature/ui-redesign`; `C:\dev\xl-billing-f02` and `C:\dev\xl-billing-f04`. Do not overwrite them or duplicate active Codex work.
- **GitHub `main`:** do not assume it includes the newer local integration feature branch. Pushing the feature branch is **not** permission to merge, tag a public release, install, deploy or ship an update.

## Release disposition and real-world evidence

**0.1.9 = OWNER-APPROVED CONTROLLED LIVE CUSTOMER PILOT, not unrestricted production-certified.** Owner confirmed on 23 October 2026 that the 0.1.9 app is on their Dell and the customer PC; owner-reported customer import/cutover issue resolved, printer A5 B&W output correct, initial invoice entry, existing balances and backup/restore/recovery verified. The customer PC was **not independently accessed** by the engineering audit.

- Dell installed 0.1.9 native app. Frozen NSIS owner-test setup SHA-256: `f723530f02fd8f2c47f6e0df63e2e28dca18dd530938c8db0fb04268e4a80d29`. Frozen standalone EXE SHA-256: `3bde881bd6560b0dccdc6b4b8a79ad1a254ea4b43994afbba0a9586f1547c83c`.
- Dell installed EXE hash differs **only by the three-byte Tauri bundle-type tag `NSS` vs `UNK`**; binary comparison ruled out other observed differences. Both report 0.1.9 and are unsigned. Do not claim publisher trust.
- On owner-approved Dell selected dataset, a read-only SQLite online copy yielded `integrity_check=ok`, **0 foreign-key violations**, migrations **1–9**, **16/16 focused financial consistency checks PASS**, and **185/185 imported snapshot hashes match**. Data shape at that observation: 1 business, 70 Parties, 154 Items, 188 invoices (185 imported), 116 payments. No live-profile write. Owner later confirmed the app was **closed manually**, not a crash. Full evidence: [Dell pilot and data audit](OWNER_019_APPROVAL_DELL_DATASET_AUDIT_20261023.md).
- Earlier synthetic release gate: 50/50 React, 22/22 Rust, 11/11 architecture PASS, with recorded TypeScript/lint/build/Windows native checks. [Source-specific gate](OFFLINE_RELEASE_GATE1_BACKUP_PDF_20261023.md). Do not claim these historical results were rerun in this documentation-only task.

## Confirmed implemented versus future

**Implemented in the 0.1.9 source:** offline keyboard-first billing, Party/Item masters and searches, recent rates/history, Packs x Qty and Open Box, atomic invoice save/numbering, draft recovery, Sales, Payment-In and guarded reversal, eligible new invoice amendments/cancellation, audited history, imported invoice/receipt integration, outstanding/reporting, A5 printing/PDF, local verified backup and isolated restore, Settings print-column/packing-summary toggles, Excel/CSV master workflows and owner-accepted Excel/CSV visual screen. Printing is **one A5 template**, not the proposed multi-template system.

**Deliberately absent/restricted:** imported historical invoice amendment/date change, imported receipt rewrite, robust selectable multi-page packing-focused A5 templates. Owner requested these as **next-release P1**; they are planned, **NOT implemented**. Google Drive OAuth/backup is **disabled in the normal offline production build** (test-support source only). GST, purchases, inventory, full accounting, AI integration, cloud/mobile sync and automatic updater are out of scope until separately approved. [P1 plan](NEXT_RELEASE_PRINT_AND_IMPORTED_CORRECTIONS.md).

## Outstanding gates / risks

1. **Not yet independently passed:** clean disposable Windows 0.1.9 NSIS shortcut/install, native backup -> isolated restore -> restart, native A5 PDF long-invoice rendering, and true data-preserving **0.1.8 -> 0.1.9 in-place upgrade**. Earlier attempt was **4 BLOCKED / 0 executed** due to missing isolated VM and verified 0.1.8 baseline. Owner's backup -> uninstall/reinstall -> restore does **not** prove in-place upgrade. [Original blocker record](CLEANUP_AND_019_GATE_BLOCKED_20261023.md).
2. Installer is **unsigned**; offline NSIS `webviewInstallMode=skip` requires existing WebView2/VC++ prerequisites. Retain application identifier `in.xlbilling.desktop.preview` to protect the data namespace. Do not build production with `test-support`.
3. Verified daily backups **on separate physical storage** and daily Sales/Payments/Outstanding reconciliation remain important throughout pilot. Same-disk startup copies do not cover disk failure. No automatic backup pruning. New drafts debounce for ~550 ms, so closing safely matters.
4. Historical `artifacts/` QA files were partially deleted in a previous cleanup; do not claim missing raw files are recoverable just because markdown describes earlier passes. Historical documents can contain obsolete versions/authorizations; use this page for latest precedence.
5. Any financial or database defect: **stop affected workflow**, preserve backups/source, reproduce on an isolated copy, then make a reviewed fix. Never patch customer DB in place without explicit separate consent.

## One recommended next action

**Perform one focused native A5 PDF/long-invoice and packing-summary acceptance using an isolated copy of the owner-approved Dell data (or synthetic fixtures), without using the live profile.** Record PASS/FAIL/BLOCKED, rendered paper sizes, line-item pagination, totals and print limitations. The independent installer/in-place upgrade gate remains required before _wider_ rollout and next installer.

## Agent operating contract

1. Read [AGENTS.md](../AGENTS.md), this file, [CURRENT_HANDOFF.md](CURRENT_HANDOFF.md), [CHATGPT_READY_TO_USE_CONTROL.md](CHATGPT_READY_TO_USE_CONTROL.md), [ARCHITECTURE.md](ARCHITECTURE.md), [REPOSITORY_MAP.md](REPOSITORY_MAP.md), and [DOCUMENTATION_INDEX.md](DOCUMENTATION_INDEX.md). Identify local branch/HEAD/status, active Codex ownership, installed version and relevant actual code before planning.
2. Respect the owner's **latest explicit** decision over older dated documents, but **ask the owner** before resolving a new conflict in financial rules, data retention, scope or release approval. Do not equate build/screenshot/agent text with successful live QA.
3. Implement **one bounded task at a time**; Codex handles code, ChatGPT independently reviews. Preserve exact integer-paise Rust authority, atomicity, immutable source snapshots, receipts/allocations/audit, unique invoices, versioned migrations, backups, Windows offline usability and Unicode.
4. Use synthetic/disposable data unless the owner has explicitly approved a **specific** Dell dataset/test scope. The current Dell approval does **not** extend to the customer's PC or authorize automatic deletion of backups.
5. For each verified milestone, refresh **this current page**, **both living control/handoff docs**, [TASKS.md](TASKS.md) and affected guides with branch, exact SHA, implemented/not implemented, tests PASS/FAIL/BLOCKED, risks and **one next action**. Preserve historical evidence instead of wholesale rewriting it.
6. Push/merge/release rights are **action-specific**. This conversation authorizes a reviewed **GitHub documentation/feature-branch push only**, not merging to `main`, publishing a GitHub Release, installing on customer devices, enabling cloud or activating paid services. See [RELEASE_PLAYBOOK.md](RELEASE_PLAYBOOK.md).

## What this page cannot do

A markdown file cannot auto-sync GitHub, customers' installations or ChatGPT Project attachments. Agents must **read the live checkout/ref every time** and update these files at each accepted milestone. See [documentation index](DOCUMENTATION_INDEX.md) for historical versus current status.
