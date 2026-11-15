# XL Billing Desktop — Start Here

**DOCS-ONLY MILESTONE - 16 Nov 2026:** DONE on local chore/repo-cleanup-20261116 branch from f97a154; documentation commits 5d72af2 and f7b7621; application source remains c15c845. PASS: verified 247-file pre-cleanup docs archive SHA256 EDB472FD51032B754868C7D44678CBEA2DBF6C98AEB3771D9A2351B71AACD9A0, scoped Markdown links/Prettier, frontend and architecture baseline. FAIL: none in final docs checks. NOT RERUN: full Rust/Vitest/E2E/Windows suites (no application change). SKIPPED: installer/debug-cache/Dell-original deletion and customer-device checks. Risks: pilot owner-reported and unsigned; historical links preserved; dirty worktrees protected. ONE NEXT ACTION: owner reviews the local docs commits, then begin approved installer/archive/old-debug staging with exact inventory; no push, merge or source refactor.**

**Current verified documentation checkpoint: 16 November 2026.** Read this after [AGENTS.md](../AGENTS.md), then [TASKS](TASKS.md) and [RELEASE_PLAYBOOK](RELEASE_PLAYBOOK.md). This document replaces the giant rolling status history; find all original bytes at Git commit `f97a1547253d9bfd05dd2ae9bce35efd2cf25ad5` and [archive index](archive/README.md).

## Live source: verify; do not assume

| Item                           | Last independently observed state                                                                     |
| ------------------------------ | ----------------------------------------------------------------------------------------------------- |
| Repository                     | `nileshkchaubey-glitch/xl-billing-desktop`                                                            |
| Dell checkout                  | `C:\dev\xl-billing-0112-20261104`                                                                     |
| Application source             | `c15c8457e4fe6264342c3e82404d47d53f439b44` (UI/finance source frozen for the 0.1.12 pilot)            |
| Source baseline before cleanup | `feature/0112-kickoff-20261104`, HEAD `f97a1547253d9bfd05dd2ae9bce35efd2cf25ad5`, clean               |
| **Docs-only cleanup branch**   | `chore/repo-cleanup-20261116`, created locally from that exact HEAD; verify current HEAD before edits |
| Native version / SQLite schema | `0.1.12` / `11` — from `tauri.conf.json` and `src/infrastructure/sqlite.rs`                           |
| Customer scope                 | **Controlled 0.1.12 pilot, owner-reported acceptance**; no signed or general-production certification |

### Release state and evidence boundaries

The owner sent the verified 0.1.12 installer by WhatsApp and reports **customer-PC functional tests, data and physical printing OK**. This is an **owner-reported PASS**, not independently collected customer-PC binary hash, invoice-table/allocations reconciliation or backup/restore proof. No new customer device or broader release is authorized.

- Exact Dell-verified customer candidate: `artifacts/customer-0112-candidate-20261115/XL-Billing-0.1.12-Customer-Pilot-CANDIDATE-UNSIGNED-x64-setup.exe`, 3,824,796 bytes, SHA256 `ED0292616E7D5B70680E8A5B79C58A4968F87B91D4D0A40F24910E9810C9D182` (**unsigned**).
- **Independent Dell PASS:** QA package/hash, 437-file pre-uninstall backup, previous Dell DB/pointer preserved through reinstall, native two launches, actual installed WebView2 read-only Sales/Items/Payment-In **3/3**. See ignored `artifacts/owner-qa-0112-refresh-20261115/`.
- **NOT RUN / UNVERIFIED for general release:** full signed EdgeDriver W3C and current CI, fresh clean-account lifecycle, publisher signature, actual customer executable hash/recovery/financial-table proof. Historic Dell physical A5 check was **SKIPPED**; owner later reports customer physical print **PASS**.
- Do not silently infer general production certification from the controlled pilot.

## DONE register — check actual source before changing

| Feature                                                           | Code/history proof                                             | Focused verification or location                                                                                       |
| ----------------------------------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Configurable saved default A5 Classic/Compact                     | `2820b3c`                                                      | `features/settings/InvoicePrintSettings.tsx`, focused tests                                                            |
| Recycle Bin + audited eligible Sales/Payment Delete               | `fcf3337`, `2e63054`, `e082b53`, `7c22c10`, UI label `e16ac39` | `application/recycle_bin.rs`, `migrations/0010*.sql`, `0011*.sql`, Rust recycle tests, native record `cdd3d3b`         |
| Sales full-page Edit, quick search/last price, audited amendments | `01741c7`, `44bc4b2`                                           | `features/invoices/InvoiceAmendment.tsx`, `features/invoice-entry/useInvoiceAmendment.ts`, native acceptance `ae0ac5d` |
| Read-only Item Trace Sales history                                | `8b4c276`                                                      | `features/masters/ItemSalesTrace.tsx`, native acceptance `c0b34a6`                                                     |
| Schema 9→11 migration/isolated restore                            | `a0751f5`                                                      | `migrations/`, synthetic native upgrade evidence                                                                       |
| Payment amount, Sales and Items table layout                      | `a5b8b0c`, `79b85cf`, `4ca153b`                                | Focused host React and Edge layouts; installed native pages PASS                                                       |
| Dell owner-QA install + refreshed customer candidate              | `0c2b6e6`, `317493b`                                           | Ignored local `artifacts/owner-qa-0112-refresh-20261115/` and customer candidate                                       |
| Customer pilot handoff/owner report                               | `f97a154`                                                      | Owner reported data, print and manual testing OK; not agent-verified customer data                                     |

## Now: approved cleanup, **no app behavior change**

The owner approved **documentation/AI workflow first** on a new local branch, no push, merge or installer. The cleanup scope, classified evidence and **protected files** are in [TASKS](TASKS.md) and [archive index](archive/README.md).

- Live repository inventory: **636 tracked files (5,091,287 bytes)**, `docs` 246 files; all 15 tracked PNGs are required app icons.
- Ignored build outputs (not source): `.cache` ~8.78 GiB; `src-tauri/target` ~3.30 GiB; `artifacts` ~0.396 GiB. **No cache/installer/backups were deleted in the docs-first stage.**
- Six worktrees exist. `cloud-policy` (26 changes), `pr12-ci-e2e` (3), `integration` (1), `ui-redesign` (2 untracked folders) were dirty when audited; do not reset them. Keep the 0.1.10 rollback worktree and branch.
- **Fresh baseline (no application code change):** `npm run build` PASS; `node scripts/check-architecture.mjs` PASS (82 TS modules + Rust boundary); Vite zod annotation/large-chunk warnings. Full Rust/Vitest/Windows suites **NOT RERUN**, not a new PASS.

**One next action:** owner reviews local docs-only cleanup commits; next stage is exact-file old-installer/debug staging and verified Dell-backup archive, with separate consent before original deletion. No automatic customer-device action.
