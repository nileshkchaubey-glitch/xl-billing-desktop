# XL Billing Desktop — Current Tasks (single active backlog)

**DOCS-ONLY MILESTONE - 16 Nov 2026:** DONE on local chore/repo-cleanup-20261116 branch from f97a154; documentation commits 5d72af2 and f7b7621; application source remains c15c845. PASS: verified 247-file pre-cleanup docs archive SHA256 EDB472FD51032B754868C7D44678CBEA2DBF6C98AEB3771D9A2351B71AACD9A0, scoped Markdown links/Prettier, frontend and architecture baseline. FAIL: none in final docs checks. NOT RERUN: full Rust/Vitest/E2E/Windows suites (no application change). SKIPPED: installer/debug-cache/Dell-original deletion and customer-device checks. Risks: pilot owner-reported and unsigned; historical links preserved; dirty worktrees protected. ONE NEXT ACTION: owner reviews the local docs commits, then begin approved installer/archive/old-debug staging with exact inventory; no push, merge or source refactor.**

**Last reviewed 16 November 2026.** Code version **0.1.12**, schema **11**. The owner's customer pilot is **owner-reported PASS**, not general-production certification. Source paths and DONE SHAs are in [START_HERE](START_HERE.md); tasks here do not authorize code or financial changes.

## Current work — exactly one action

| ID  | Task                                                                                                         | Status                                | Owner/verification                                                                    |
| --- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------- | ------------------------------------------------------------------------------------- |
| C0  | Docs/AI workflow cleanup on local `chore/repo-cleanup-20261116`                                              | **DONE (DOCS VERIFIED)**              | Approved; docs-only, links/index preserved; no push/merge                             |
| C1  | Archive old docs/evidence with verified backup and link index                                                | **DONE (DOCS VERIFIED)**              | Original files stay accessible until link-safe move; never delete unverified evidence |
| C2  | Stage same-hash 0.1.12 duplicates and old 0.1.11 installer; different-hash QA goes to verified archive first | **APPROVED / NOT STARTED**            | Retain exactly customer SHA `ED0292…D182`; never remove original QA reports           |
| C3  | Remove only isolated **old debug** build cache; keep Rust toolchain and current release cache                | **APPROVED / NOT STARTED**            | Exact target inventory and staged move before deletion                                |
| C4  | Archive protected Dell test-profile backups outside repo; ask again before original deletion                 | **APPROVED ARCHIVE / DELETE BLOCKED** | No customer/data writes; hash each archive                                            |
| C5  | Retain 0.1.10 worktree + rollback branch and **all dirty worktrees**                                         | **DONE — RETAIN**                     | No reset, cleanup or merge                                                            |
| C6  | Financial-source/component refactor, unused-dependency removal, Linux-script deletion                        | **ON HOLD**                           | Owner explicitly deferred; Linux scripts must remain                                  |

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

**One next action:** owner reviews the local docs-only commits; then stage approved exact-file old installers/debug cache and verified off-repo Dell-backup archive. Ask again before deleting original Dell backups. No push or app refactor.
