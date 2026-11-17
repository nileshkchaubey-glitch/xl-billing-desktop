# XL Billing Desktop — Current Tasks (single active backlog)

**APPROVED CI ARTIFACT CLEANUP VERIFIED - 17 Nov 2026; baseline 63aab899a7b841a63a9c0f0d57bf1f79813e812f; 0.1.12/schema 11:** Current owner option 1 authorized only remote synthetic-test-evidence IDs 14210098820, 14239269321, 14251121643 and 14249220978. **PASS:** all four DELETE responses HTTP 204 and readbacks HTTP 404; exact before/after inventory difference is only those four IDs. Repository artifact storage changed 109 / 751,824,468 bytes to 105 / 453,854,810 bytes (-297,969,658 bytes). Every other artifact digest/size and the four workflow runs remain. All four complete off-repo Dell ZIP archives at `C:\dev\_evidence-archive\github-ci-quota-20261117` retain matching SHA256; full ZIP CRC recheck PASS before deletion. Archive manifest SHA256 `dab7484867faa913723d0ca88539329c66a0c9603ba1446c2fe9457289360d89`. Final audit `cleanup-deletion-results.json` SHA256 `b85325d297fe21e87d5a478b62e72533a56da010257cf5fd0b060899f5ac2b2d` is beside the archives. Account-wide quota/server recalculation remains **UNVERIFIED**. PDF verifier eda5d27 and installer guard 3da9498 remain locally verified (42/42 Dell guards); no runtime/data change, push, merge, installer execution or new CI. **NEXT:** Seek current owner approval to push the local PDF verifier, installer-preflight test/CI fixes and status commits to the existing PR #13 branch, triggering source-matched synthetic Quality and Windows CI, including installer build/lifecycle on disposable GitHub runners. No merge or Dell/customer installation is included.

**Last reviewed 17 November 2026.** Code version **0.1.12**, schema **11**. The owner's customer pilot is **owner-reported PASS**, not general-production certification. Source paths and DONE SHAs are in [START_HERE](START_HERE.md); tasks here do not authorize code or financial changes.

## Current work — exactly one action

| ID  | Task                                                                                          | Status                           | Owner/verification                                                                                                          |
| --- | --------------------------------------------------------------------------------------------- | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| C0  | Docs/AI workflow cleanup on local `chore/repo-cleanup-20261116`                               | **DONE (DOCS VERIFIED)**         | Existing cleanup branch later pushed to Draft PR #13; current owner authorized final push/merge after review and passing CI |
| C1  | Retire tracked docs/evidence to verified ZIP and indexed Git history; redirect Markdown links | **DONE / LINK-SAFE**             | 149 original files matched; 84 links updated; preexisting missing references marked unavailable                             |
| C2  | Stage non-customer installers; archive different-hash QA first                                | STAGED / NOT DELETED             | Four EXEs verified in off-repo staging; protected customer EXE remains                                                      |
| C3  | Delete exactly CSV-verified old debug staging; retain current native cache and toolchain      | **DONE / OWNER-APPROVED DELETE** | 9,441 files / 3,542,921,359 bytes; C: free 18.317 GiB (+2.976 GiB)                                                          |
| C4  | Archive both protected Dell backup folders off-repo; keep originals                           | ZIP VERIFIED / ORIGINALS KEPT    | 870 source files individually ZIP-hash-verified                                                                             |
| C5  | Retain 0.1.10 worktree + rollback branch and **all dirty worktrees**                          | **DONE — RETAIN**                | No reset, cleanup or merge                                                                                                  |
| C6  | Financial-source/component refactor, unused-dependency removal, Linux-script deletion         | **ON HOLD**                      | Owner explicitly deferred; Linux scripts must remain                                                                        |
| P2  | Archive 67 historical docs, remove unused SortHeader, read-only Rust Clippy audit             | **DONE / VERIFIED LOCALLY**      | 464 links safe, build PASS, 32/32 React, 7/7 architecture, Clippy exit 0 with one style warning                             |
| P3  | Refresh current architecture/decisions and 3 guides; archive old Issue #7 plan                | **DONE / DOCS VERIFIED**         | 0.1.12/schema11 checked; 4 moves, 35 links safe, formatting PASS; no code/test rerun                                        |
| P4  | Remove exactly three obsolete Sales Edit files and now-unused CSS/architecture references     | **DONE / FOCUSED TESTS PASS**    | Local `e68bc78`; 12/12 architecture, 45/45 Sales Edit UI, build/lint/Prettier PASS; no push                                 |

## Product backlog (not authorized by cleanup approval)

| Phase | Item                                                                                     | Verified implementation status              | Required approval/evidence                                                   |
| ----- | ---------------------------------------------------------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------- |
| 0     | Preserve 0.1.12 pilot data/print acceptance and document defects                         | **DONE for limited pilot (OWNER-REPORTED)** | Keep backups and prior source hash; no other customer deployment             |
| 1     | Payment-In **Edit** as audited reversal + replacement receipt                            | **MISSING** in source search                | Separate owner go-ahead; Rust allocation/audit/immutable receipt tests       |
| 1     | Eligible paid Sales Edit                                                                 | **NOT IMPLEMENTED / HOLD**                  | Owner reconfirms total ≥ already received, recheck allocation safety         |
| 1     | ₹0 Sales Delete eligibility                                                              | **BLOCKED**                                 | Schema constraint and separate owner financial decision                      |
| 1     | Wording, Sales deleted-row visibility, 3-dot menus, saved sorting, offline Smart Search  | **DEFERRED P1/P2**                          | Owner selects **one** bounded UI task; check for prior implementation        |
| 2     | Item purchase-rate field + historical sales-line rate snapshot + approximate bill margin | **MISSING / PLANNED**                       | Owner-approved schema 12 design, integer paise, unknown old costs (not zero) |
| 3     | Supplier flag in same Party list; purchases, Payment-Out, expenses                       | **MISSING / PLANNED**                       | Numbering, opening amounts, edit/cancel policy, CA/GST decisions             |
| 4     | Optional tracked stock per item; opening stock, stock ledger, weighted average           | **MISSING / PLANNED**                       | Owner decides per-item tracking default, negative warning, adjustment audit  |
| 5     | Accurate margin from stock ledger snapshots                                              | **MISSING / PLANNED**                       | Requires Phase 4 correctness and labelled costing method                     |

### Owner decisions already recorded / pending

The uploaded 15 Nov handoff records: supplier and customer share one Party register; purchases without GST **for now** pending CA; stock cost uses weighted average; negative tracked stock warns rather than blocks; historical invoice-line purchase rates are snapshots. **These are future requirements, not permissions to implement.**

Ask before adopting or changing a financial rule. **₹0 Delete**, stock tracking default, purchase numbering and supplier opening balances still require decisions. Restore/Permanent Delete are on **HOLD**. Imported-invoice correction and additional A5 templates were cancelled by owner; do not resurrect old plans from dated docs. No live cloud sync, tax filing, general-purpose AI or public release without separate scope.

### Test/ownership gate

Before starting any item: read four primary docs → verify live branch, HEAD, other worktrees, active Codex, source and focused tests → classify DONE/IN PROGRESS/MISSING/BROKEN/UNVERIFIED → one small task → affected checks. Record **PASS / FAIL / SKIPPED / BLOCKED / NOT RUN** and one next action.

**One next action:** Seek current owner approval to push the local PDF verifier, installer-preflight test/CI fixes and status commits to the existing PR #13 branch, triggering source-matched synthetic Quality and Windows CI, including installer build/lifecycle on disposable GitHub runners. No merge or Dell/customer installation is included.
