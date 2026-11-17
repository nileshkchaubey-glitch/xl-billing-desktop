# XL Billing Desktop — Start Here

**APPROVED CI ARTIFACT CLEANUP VERIFIED - 17 Nov 2026; baseline 63aab899a7b841a63a9c0f0d57bf1f79813e812f; 0.1.12/schema 11:** Current owner option 1 authorized only remote synthetic-test-evidence IDs 14210098820, 14239269321, 14251121643 and 14249220978. **PASS:** all four DELETE responses HTTP 204 and readbacks HTTP 404; exact before/after inventory difference is only those four IDs. Repository artifact storage changed 109 / 751,824,468 bytes to 105 / 453,854,810 bytes (-297,969,658 bytes). Every other artifact digest/size and the four workflow runs remain. All four complete off-repo Dell ZIP archives at `C:\dev\_evidence-archive\github-ci-quota-20261117` retain matching SHA256; full ZIP CRC recheck PASS before deletion. Archive manifest SHA256 `dab7484867faa913723d0ca88539329c66a0c9603ba1446c2fe9457289360d89`. Final audit `cleanup-deletion-results.json` SHA256 `b85325d297fe21e87d5a478b62e72533a56da010257cf5fd0b060899f5ac2b2d` is beside the archives. Account-wide quota/server recalculation remains **UNVERIFIED**. PDF verifier eda5d27 and installer guard 3da9498 remain locally verified (42/42 Dell guards); no runtime/data change, push, merge, installer execution or new CI. **NEXT:** Seek current owner approval to push the local PDF verifier, installer-preflight test/CI fixes and status commits to the existing PR #13 branch, triggering source-matched synthetic Quality and Windows CI, including installer build/lifecycle on disposable GitHub runners. No merge or Dell/customer installation is included.

**Current verified documentation checkpoint: 17 November 2026.** Read this after [AGENTS.md](../AGENTS.md), then [TASKS](TASKS.md) and [RELEASE_PLAYBOOK](RELEASE_PLAYBOOK.md). This document replaces the giant rolling status history; find all original bytes at Git commit `f97a1547253d9bfd05dd2ae9bce35efd2cf25ad5` and [archive index](archive/README.md).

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

**Phase 2 exact code/doc milestone:** local commit 3f85cba0f14b203b33510f8124cc19f638fae139 archived 67 historical docs and removed only dead SortHeader. The 0.1.12 pilot implementation (money, SQLite, printers, release identity) remains on its original frozen application lineage; broad certification is unchanged.

### Release state and evidence boundaries

The owner sent the verified 0.1.12 installer by WhatsApp and reports **customer-PC functional tests, data and physical printing OK**. This is an **owner-reported PASS**, not independently collected customer-PC binary hash, invoice-table/allocations reconciliation or backup/restore proof. No new customer device or broader release is authorized.

- Exact Dell-verified customer candidate: `artifacts/customer-0112-candidate-20261115/XL-Billing-0.1.12-Customer-Pilot-CANDIDATE-UNSIGNED-x64-setup.exe`, 3,824,796 bytes, SHA256 `ED0292616E7D5B70680E8A5B79C58A4968F87B91D4D0A40F24910E9810C9D182` (**unsigned**).
- **Independent Dell PASS:** QA package/hash, 437-file pre-uninstall backup, previous Dell DB/pointer preserved through reinstall, native two launches, actual installed WebView2 read-only Sales/Items/Payment-In **3/3**. See ignored `artifacts/owner-qa-0112-refresh-20261115/`.
- **NOT RUN / UNVERIFIED for general release:** full signed EdgeDriver W3C and current CI, fresh clean-account lifecycle, publisher signature, actual customer executable hash/recovery/financial-table proof. Historic Dell physical A5 check was **SKIPPED**; owner later reports customer physical print **PASS**.
- Do not silently infer general production certification from the controlled pilot.

## DONE register — check actual source before changing

| Feature                                                           | Code/history proof                                             | Focused verification or location                                                                                                                 |
| ----------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Configurable saved default A5 Classic/Compact                     | `2820b3c`                                                      | `features/settings/InvoicePrintSettings.tsx`, focused tests                                                                                      |
| Recycle Bin + audited eligible Sales/Payment Delete               | `fcf3337`, `2e63054`, `e082b53`, `7c22c10`, UI label `e16ac39` | `application/recycle_bin.rs`, `migrations/0010*.sql`, `0011*.sql`, Rust recycle tests, native record `cdd3d3b`                                   |
| Sales full-page Edit, quick search/last price, audited amendments | `01741c7`, `44bc4b2`                                           | **Active:** `features/invoice-entry/InvoiceEditor.tsx` + `useInvoiceAmendment.ts`; old modal/helper/CSS removed at `e68bc78` after scoped checks |
| Read-only Item Trace Sales history                                | `8b4c276`                                                      | `features/masters/ItemSalesTrace.tsx`, native acceptance `c0b34a6`                                                                               |
| Schema 9→11 migration/isolated restore                            | `a0751f5`                                                      | `migrations/`, synthetic native upgrade evidence                                                                                                 |
| Payment amount, Sales and Items table layout                      | `a5b8b0c`, `79b85cf`, `4ca153b`                                | Focused host React and Edge layouts; installed native pages PASS                                                                                 |
| Dell owner-QA install + refreshed customer candidate              | `0c2b6e6`, `317493b`                                           | Ignored local `artifacts/owner-qa-0112-refresh-20261115/` and customer candidate                                                                 |
| Customer pilot handoff/owner report                               | `f97a154`                                                      | Owner reported data, print and manual testing OK; not agent-verified customer data                                                               |

## Current documentation and cleanup gate — no app behavior change

C1/C3 prior cleanup remains verified. Phase 3 restored [backup](BACKUP_AND_RESTORE.md), [legacy import](LEGACY_MIGRATION.md) and [limitations](KNOWN_LIMITATIONS.md) as current references; source-based [architecture](ARCHITECTURE.md) and [decisions](DECISIONS.md) now reflect 0.1.12/schema 11. Historical [index](archive/historical/README.md) records old Issue #7/OS125/future backlog. C2 staged installers and C4 Dell originals remain intact; **no push or application edit**.

- **Baseline inventory (before C1/Phase 2):** 636 tracked files (5,091,287 bytes) at original audit; after C1 149 historical evidence files were retired, and Phase 2 moved 67 historical documents (not discarded), deleted only one unused `SortHeader.tsx` source file. Do not mistake this historical baseline for current `git ls-files` count.
- **C3 disk result:** 9,441 staged old debug files (3,542,921,359 bytes) deleted after exact path/size match. Free C: 15.341 to 18.317 GiB (+2.976 GiB). Customer installer, Rust toolchain, current native debug/release cache and Dell originals remain. C1 evidence is indexed in [archive](archive/EVIDENCE_INDEX.md) and in the verified private ZIP.
- Six worktrees exist. `cloud-policy` (26 changes), `pr12-ci-e2e` (3), `integration` (1), `ui-redesign` (2 untracked folders) were dirty when audited; do not reset them. Keep the 0.1.10 rollback worktree and branch.
- **Latest remote evidence:** Candidate 98e4b2e, Quality run 44023825768: browser 119/119, React 444 and core/Windows build PASS. Browser PDF customer/scope verification FAIL; downstream performance SKIPPED; uploads fail on artifact quota. Windows run 44023820772: GUI/IPC 20/20 and installer build PASS; lifecycle BLOCKED on the default-workspace guard. The pushed scroll-only correction is verified on Linux; full merge/release gates remain open.

**One next action:** Seek current owner approval to push the local PDF verifier, installer-preflight test/CI fixes and status commits to the existing PR #13 branch, triggering source-matched synthetic Quality and Windows CI, including installer build/lifecycle on disposable GitHub runners. No merge or Dell/customer installation is included.
