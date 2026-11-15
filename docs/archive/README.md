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

- **C1: ZIP verified, move pending.** All 149 tracked docs/evidence files and historical acceptance documents remain at their original Git paths; links still work. The private docs ZIP does not replace the tracked evidence.
- **C2: STAGED, not deleted.** Four old installer EXEs moved outside the repo to C:/dev/_cleanup-staging/xl-billing-20261116-c2-c3/. The exact source path, size and SHA for every installer are in STAGING_MANIFEST.json and EXACT_SOURCE_FILE_LIST_AND_SIZE.csv. The verified customer installer (SHA ED0292...D182) remains at its original location. The different-hash QA EXE and its original folder contents were archived first in C:/dev/_evidence-archive/xl-billing-0112-old-qa-different-hash-20261116.zip; SHA256 AE0611ED7CF3B0D8D1F47BFEC9339ADB42D55144FC76DAF233EAEF7F24533B2F. Original non-EXE QA reports remain.
- **C3: STAGED, not deleted.** The old apps/desktop/src-tauri/target/debug directory moved to the same staging root. All 9,441 files and 3,542,921,359 bytes matched by exact relative path and file size. Rust toolchain, current native debug cache and release cache remain.
- **C4: ZIP independently verified; original folders untouched.** Two protected Dell backup folders (870 source files, 388,721,078 source bytes) archived in C:/dev/_evidence-archive/xl-billing-0112-dell-protected-backups-20261116.zip; SHA256 A67427130AEC7FA60756543FB34EDA7282D47294E1D8F76711CB36D9D1B92C9E. All ZIP entries were read back and SHA256-compared. The original backup directories remain at their existing artifacts/ paths. Private per-file manifests accompany both ZIPs. These ZIPs remain on the SAME Dell drive, not a separate disaster-recovery medium.

**No permanent deletion is authorized.** The owner reviews the exact staging list before deciding on deletion of staging files or original Dell backups. No push, merge, new code, other-worktree cleanup or customer PC access.

## Why older links still work

Historical acceptance Markdown has inbound links to `docs/evidence/**` and other historical docs. **All original evidence and linked acceptance files remain at their original tracked paths during the docs-first phase.** The four primary documents alone were shortened, and their full old content remains in Git + ZIP.

| Category                                                   | Safe recovery                                                                                                                                      |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Four original long status documents                        | `git show f97a154:AGENTS.md`, `git show f97a154:docs/START_HERE.md`, `git show f97a154:docs/TASKS.md`, `git show f97a154:docs/RELEASE_PLAYBOOK.md` |
| `docs/evidence/` (149 tracked files)                       | Still present with original relative links and also in ZIP                                                                                         |
| Other historical acceptance/verification docs              | Still present in `docs/` and also in ZIP                                                                                                           |
| Private Dell test-profile backups, generated QA installers | **Not in this ZIP**; remain protected in ignored `artifacts/`                                                                                      |
| Customer 0.1.12 installer                                  | Protect only SHA256 `ED0292616E7D5B70680E8A5B79C58A4968F87B91D4D0A40F24910E9810C9D182`                                                             |

Do not bulk-delete or move old linked files. For a later archival-removal milestone, enumerate **exact** files, prove all references have replacements, preserve SHA proofs and obtain owner approval before destructive removal. This index grants **no** delete permission.
