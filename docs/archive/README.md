# Historical documentation and evidence — archive index

**This is documentation history, NOT current release authority.** Current files: [START_HERE](../START_HERE.md), [TASKS](../TASKS.md), [RELEASE_PLAYBOOK](../RELEASE_PLAYBOOK.md), [AI_WORKFLOW](../AI_WORKFLOW.md) and [REPOSITORY_MAP](../REPOSITORY_MAP.md).

## Verified off-repo archive (16 Nov 2026)

- Pre-cleanup source Git commit: `f97a1547253d9bfd05dd2ae9bce35efd2cf25ad5`.
- Dell-only ZIP: `C:\dev\_evidence-archive\xl-billing-docs-pre-cleanup-f97a154-20261116.zip`.
- Per-file hash manifest beside the ZIP: `xl-billing-docs-pre-cleanup-f97a154-20261116.zip.manifest.json`.
- Exact contents: 247 tracked files (all 246 `docs/**` + root `AGENTS.md`), **1,608,175 original bytes**; ZIP size **600,751 bytes**.
- ZIP SHA-256: `EDB472FD51032B754868C7D44678CBEA2DBF6C98AEB3771D9A2351B71AACD9A0`.
- **PASS:** all 247 entries were independently read from ZIP and matched to original file size and SHA256. No customer/owner-profile DBs in this docs ZIP.
- This private ZIP is **not in GitHub**; for a new AI/worktree use `git show f97a154:docs/TASKS.md` (or the required original path).

## Cleanup checkpoint C1-C4 (16 November 2026)

- **C1: DONE.** All 149 originally tracked evidence files matched original private ZIP bytes and SHA256 and were retired from the current Git working tree; the [per-file evidence recovery index](EVIDENCE_INDEX.md) exposes original path, size, SHA and Git recovery. Historical Markdown now uses 84 link-safe index references, including accurate unavailable markers for 20 preexisting broken image/PDF references.
- **C2: STAGED, not deleted.** Four old installer EXEs moved outside the repo to C:/dev/_cleanup-staging/xl-billing-20261116-c2-c3/. The exact source path, size and SHA for every installer are in STAGING_MANIFEST.json and EXACT_SOURCE_FILE_LIST_AND_SIZE.csv. The verified customer installer (SHA ED0292...D182) remains at its original location. The different-hash QA EXE and its original folder contents were archived first in C:/dev/_evidence-archive/xl-billing-0112-old-qa-different-hash-20261116.zip; SHA256 AE0611ED7CF3B0D8D1F47BFEC9339ADB42D55144FC76DAF233EAEF7F24533B2F. Original non-EXE QA reports remain.
- **C3: DELETED on explicit owner approval.** The 9,441 staged old debug files matched the exact CSV inventory (3,542,921,359 bytes) before removal. C: free changed from 15.341 to 18.317 GiB (+2.976 GiB). Current Rust toolchain and native debug/release cache remain.
- **C4: ZIP independently verified; original folders untouched.** Two protected Dell backup folders (870 source files, 388,721,078 source bytes) archived in C:/dev/_evidence-archive/xl-billing-0112-dell-protected-backups-20261116.zip; SHA256 A67427130AEC7FA60756543FB34EDA7282D47294E1D8F76711CB36D9D1B92C9E. All ZIP entries were read back and SHA256-compared. The original backup directories remain at their existing artifacts/ paths. Private per-file manifests accompany both ZIPs. These ZIPs remain on the SAME Dell drive, not a separate disaster-recovery medium.

**Scope:** Only C3 old debug staging was permanently deleted under explicit owner approval. Four C2 installer copies remain staged and Dell original backup folders intact. Any other deletion needs separate permission; no push/merge.

## Phase 2 historical document consolidation (16 November 2026)

- **67 historical top-level Markdown documents moved** (664,831 original bytes) into [historical document index](historical/README.md). The original content is recoverable from Git commit `9169dc7`; filenames remain unchanged.
- **464 relative Markdown links rewritten** (38 inbound from unchanged files; 426 from moved files). Before/after target identity audit: **zero newly broken links**. Existing 268 historical missing-link occurrences were not fabricated or fixed by this move.
- **Confirmed dead UI:** `apps/desktop/src/components/SortHeader.tsx` removed only after baseline frontend build and targeted tests. Current Sales register owns sortable headings directly.
- **Retained, not proven dead:** `apps/desktop/src/features/invoices/InvoiceAmendment.tsx`. It has no active route import, but architecture-boundary tests and an explicit source guard refer to its path; changing those is out of this cleanup scope.
- **Rust Clippy:** diagnostics are review-only and cannot authorize deleting financial or backup code. See the current four controls and local audit report for the actual result.

**Full Phase 2 verification:** [Audit report with exact checks, risk boundaries and pending tasks](PHASE2_CLEANUP_AUDIT_20261116.md).

## Phase 3 source-based documentation refresh (16 Nov 2026)

- **Current source:** `docs/ARCHITECTURE.md` and `docs/DECISIONS.md` rewritten from live 0.1.12/schema-11 Rust, Tauri and current owner controls; superseded 0.1.9/schema-9/23 Oct baseline is retained in prior Git commit `1b95420`.
- **Restored current guides:** [BACKUP_AND_RESTORE](../BACKUP_AND_RESTORE.md), [KNOWN_LIMITATIONS](../KNOWN_LIMITATIONS.md), [LEGACY_MIGRATION](../LEGACY_MIGRATION.md) were moved back from historical archive and refreshed; original old bytes remain in Git history.
- **Historical archives retained:** [Windows OS125 owner acceptance](historical/WINDOWS_125_OWNER_ACCEPTANCE.md) remains an old BLOCKED QA record; [future update backlog](historical/FUTURE_UPDATE_BACKLOG.md) remains a dated roadmap, not implementation permission. Completed [Issue #7 plan](historical/ISSUE_7_IMPLEMENTATION_PLAN.md) moved into this archive.
- **Kept current pointers:** `docs/CURRENT_HANDOFF.md` and `docs/CHATGPT_READY_TO_USE_CONTROL.md` point to four primary controls, contain no independent work authorization, and stay in place.
- **Link-safe move:** four files relocated, 35 affected Markdown links had original resolved targets preserved. The Phase 2 original 67-file SHA inventory still exists in [historical index](historical/README.md), annotated for three restored guides and one new archived plan.
- **Phase 3 audit:** [Source review and link/status verification](PHASE3_DOC_AUDIT_20261116.md). No app code, customer data, installers, financial rules or backups changed; no push.

## Link-safe historical recovery

The original 149 evidence files no longer occupy the tracked working tree. Ten historical Markdown documents now link into [the recovery index](EVIDENCE_INDEX.md) with **84 stable links**. Original path/size/SHA256 and private ZIP recovery instructions are provided per file. Two former directory links are indexed. **20 originally missing screenshot/PDF links** (19 unique paths) explicitly point to UNAVAILABLE records rather than broken file links.

| Material                                      | Recovery                                                                                                                                           |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Four original long status documents           | `git show f97a154:AGENTS.md`; `git show f97a154:docs/START_HERE.md`; `git show f97a154:docs/TASKS.md`; `git show f97a154:docs/RELEASE_PLAYBOOK.md` |
| Historical evidence (149 files)               | [Per-file index](EVIDENCE_INDEX.md), verified docs ZIP, Git history f97a154                                                                        |
| Historical acceptance Markdown                | Still in `docs/` with updated relative links                                                                                                       |
| Protected Dell backups and customer installer | Kept outside this docs ZIP with separate archive/hashes as above                                                                                   |

Do not extract historical archives over the live repo or customer profile. Historical results are not current source-matched release PASS; further deletion and any push remain outside this approval.
