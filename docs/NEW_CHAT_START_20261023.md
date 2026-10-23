# NEW CHAT START — XL Billing Desktop (23 October 2026)

**SUPERSEDED AS PRIMARY NEW-CHAT ENTRYPOINT:** Start every new agent/chat at [START_HERE.md](START_HERE.md) and [DOCUMENTATION_INDEX.md](DOCUMENTATION_INDEX.md), NOT the old instructions further below. Current approval: 0.1.9 owner-approved controlled customer pilot; independent upgrade/window acceptance still incomplete. Owner approved a reviewed GitHub feature-branch documentation push in this conversation only. Preserve this dated file as a historical 23 October handoff; verify actual branch/HEAD and owner permissions anew on future tasks.

**MOST RECENT OWNER APPROVAL / VALIDATION:** Owner explicitly approved 0.1.9 **controlled live pilot** (customer outcomes owner-reported), and Dell current-data testing. Dell active restored profile was audited via read-only online SQLite snapshot (schema 1–9; integrity ok; 0 FK violations; 16/16 targeted financial consistency checks PASS; 185 imported hashes verified). Only Tauri NSIS bundle-type marker three bytes explain the installed/frozen EXE SHA mismatch. Details: `docs/OWNER_019_APPROVAL_DELL_DATASET_AUDIT_20261023.md`. **No installed-profile writes**, installer rebuild, customer-PC actions, push or merge; don't confuse pilot approval with independent upgrade/production certification. First future check: isolated native A5 long-invoice PDF test on copied Dell data. Read the rest of this historical kickoff for guards, but latest status here supersedes earlier 'pilot not approved' wording.

**LATEST ADDENDUM (23 Oct, after disk cleanup):** Read `docs/CLEANUP_AND_019_GATE_BLOCKED_20261023.md` before relying on the historical status below. Integration HEAD `357df657`, C: free 20.19 GiB. Prior ignored QA artifacts were partially deleted (historical raw evidence incomplete). Frozen 0.1.9 installer/EXE hashes match; however the Dell installed application presently reports 0.1.9 and its EXE hash differs from the frozen standalone EXE; the previously documented installed 0.1.8 is no longer a current assertion. No owner SQLite was opened. Independent disposable Windows installed acceptance remains **0/4 executed, all BLOCKED** because no safely accessible VM/account was verified. Do not install or upgrade on the owner profile. Next one action: provision disposable Windows 11 x64 with known-good synthetic 0.1.8 baseline and verify the four release items once.


**FIRST STEP FOR A NEW CHAT:** Read this file, `AGENTS.md`, `docs/CHATGPT_READY_TO_USE_CONTROL.md`, `docs/CURRENT_HANDOFF.md`, `docs/ARCHITECTURE.md`, and `docs/REPOSITORY_MAP.md` from the **live Dell workspace** before deciding what to do. Verify `git status --short --branch`, `git rev-parse HEAD` and currently active Codex work. ChatGPT Project Sources are not automatically synchronized with the local repo. The records below reflect the actual state when this document was created.

## Live branch and project identity

- Repository: `nileshkchaubey-glitch/xl-billing-desktop`, application stack Tauri 2, React, TypeScript, Rust, SQLite, offline-first Windows.
- **Current development checkout:** `C:\dev\xl-billing-integration`, branch `feature/f02-f04-integration`; inspect current HEAD on arrival (was clean at `e7dc7497fae558fe8d3774bd3321e52b8f1d9ac1` before writing this new-chat handoff).
- **Immutable 0.1.9 binary source SHA:** `3bbbb5db37965c4ce56250065aff2b2fe26fe667`. Documentation-only later commits must **NOT** be confused with packaged app-source SHA.
- Other worktrees `C:\dev\xl-billing-desktop` (`feature/ui-redesign`), `C:\dev\xl-billing-f02`, `C:\dev\xl-billing-f04` should not be changed casually. Old `Xl-billing` and `billing-2` websites are read-only references.
- Active Codex process query showed two `codex.exe` processes, **neither with integration workspace in its process command line**. Re-check rather than assume ownership on the next turn.

## Completed and accepted — do not redo

- F01–F09 core offline billing workflows, fast keyboard-first New Sale, Party/Item history and rates, invoice numbering, payments, corrections/cancellations/history, audited financial data, reports, drafts, migration and print workflows have implementation and existing milestone evidence. Financial authority remains Rust exact integer paise; preserve unique numbering, immutable snapshots, allocations and transactionality.
- **Local verified backup/isolated restore**, invoice and receipt/statement PDF, C09/C10 Items/Parties CSV export + revision-protected atomic import, B05 native PDF, S01 analytics, U01 UI, and X01 styled Excel/CSV screen all have completed source milestones. **Owner visually approved X01.**
- **Offline release gate 1 PASS:** 50/50 focused React; 22/22 Rust backup/recovery/PDF; 11/11 architecture; TypeScript, lint, frontend build, normal and test-only Windows native check PASS. Evidence: `docs/OFFLINE_RELEASE_GATE1_BACKUP_PDF_20261023.md`. Older native/legacy/print acceptance documents remain available. **Do not rerun old suites merely to re-establish context.**
- Google Drive C01/C03 live OAuth stopped after Google HTTP 400 per owner instruction; **excluded from offline version production Settings and Tauri commands** at source commit `edcb584` (future isolated `test-support` code retained). No Google customer sync, no cloud restore promised.

## One approved 0.1.9 owner-test installer is already BUILT

- Owner **explicitly approved the build**. Exactly one release invocation succeeded:
  `npm run tauri -- build --features desktop --config src-tauri/tauri.windows-beta.conf.json`.
- Regular **`desktop` production only; NO `test-support`**. Windows optimized EXE PASS and per-user x64 NSIS PASS, source-to-copy SHA-256 MATCH. No separate repeated QA suites.
- **Dell Downloads folder:** `%USERPROFILE%\Downloads\XL-Billing-0.1.9-Owner-Test-3bbbb5d`
  - `XL-Billing-0.1.9-Setup.exe` — **3,758,967 bytes**, SHA-256 `f723530f02fd8f2c47f6e0df63e2e28dca18dd530938c8db0fb04268e4a80d29`.
  - `XL-Billing-0.1.9.exe` — **15,738,880 bytes**, SHA-256 `3bde881bd6560b0dccdc6b4b8a79ad1a254ea4b43994afbba0a9586f1547c83c`.
  - `SHA256SUMS.txt`, `BUILD.txt`, `READ-ME-FIRST.txt` are present.
- Both binaries report File/Product version **0.1.9** and **NotSigned**. Do not bypass Windows security or represent as publisher-trusted. NSIS uses current-user install, WebView2 `skip` (WebView2/VC++ runtime prerequisites), and app identifier `in.xlbilling.desktop.preview` (retain namespace for data continuity).
- Dell owner's existing XL Billing installation remained **0.1.8**, untouched. Do not reinstall/upgrade the owner's actual account or access real billing databases. No GitHub push/merge, customer installation, signing purchase, release posting or disk cleanup performed.
- Detailed original installer evidence: `docs/OFFLINE_019_OWNER_CANDIDATE_20261023.md`. **Do not build 0.1.9 again** without a concrete defect and separate owner approval.

## SINGLE NEXT WORK ITEM — Fast final release safety gate

**Run or organize only ONE minimal independent disposable Windows VM/account acceptance with synthetic data, using the existing frozen 0.1.9 installer (never the owner's installed profile).** Check:
1. NSIS installed shortcut launches normally in a disposable VM/account, without synthetic CLI flags on customer shortcut.
2. Fresh synthetic local `Backup Now` verifies, and `Restore` creates an **isolated copy**, persists safe selection after restart without overwriting the original.
3. Synthetic A5 `Save PDF` creates a readable A5 file with exact totals (prior native PDF evidence exists; no broad repeat matrix).
4. A separate disposable synthetic baseline upgrades from previous **0.1.8 → 0.1.9**, preserving invoice/receipt/draft/backups/profiles; no downgrade.
Then record PASS/FAIL/BLOCKED and owner physical printer/125% DPI/backup-medium acceptance. If no safe disposable environment is available, mark BLOCKED and request its provision; **never use Dell's existing 0.1.8 owner installation as a shortcut.**

**Customer-ready/pilot is NOT yet approved.** Need separate explicit owner hardware + customer-pilot authorization. No automatic updating/cloud. Optional future work (X02 Sales CSV, GST, Purchases, inventory, AI, SaaS branding/cloud sync, repository migration, screenshots/GitHub minutes and disk cleanup) is deferred and **must not block this limited offline candidate unless owner changes scope**.

## Work style and mandatory guardrails

- Chat conversation **short Hindi**; Codex prompts, code, docs and UI **English**. Use compact owner-friendly labels, simple symbols; avoid developer jargon on UI.
- **NO repeated tests, no re-build, no broad E2E/WebDriver, no OAuth retries and no reimplementation** of already completed work. For newly changed code, run only directly relevant focused checks. For docs-only change, inspect Git diff and clean status, not application tests.
- Read actual local repo, not just an old screenshot, agent summary or GitHub remote. Do not overwrite active Codex branches/work. Do not touch customer data. Do not push, merge, deploy or sign without authorization.
- After a completed verified milestone, update both living docs `docs/CHATGPT_READY_TO_USE_CONTROL.md` and `docs/CURRENT_HANDOFF.md`, this handoff's relevant status, and `docs/TASKS.md`, with SHA, pass/block evidence, one next task.

## Minimal new-chat kickoff

`Continue XL Billing Desktop from docs/NEW_CHAT_START_20261023.md in the live Dell integration workspace. Verify branch/HEAD/status and active Codex; read living handoff/docs. The 0.1.9 owner-test NSIS already exists and is hash-verified; DO NOT rebuild or repeat old QA. Start with the one remaining minimal isolated Windows release acceptance. No owner/customer data, GitHub push/merge or customer installation. Report one next action in concise Hindi.`
