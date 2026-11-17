# XL Billing Desktop — Phase 2 Cleanup Audit (16 November 2026)

**Status: locally verified; not a new customer release or general certification.** No push, merge, installer build/install, customer-PC access, Rust/SQLite source changes or Linux-script removal.

## Source and scope

- Repo: `nileshkchaubey-glitch/xl-billing-desktop`; Dell checkout: `C:\dev\xl-billing-0112-20261104`.
- Branch: `chore/repo-cleanup-20261116`, starting HEAD `9169dc7b761a78b5b795655c8c8f958970f4dcdc`.
- **Verified local Phase 2 code/docs commit:** 3f85cba0f14b203b33510f8124cc19f638fae139 (67 Git renames, one dead TS file deletion, no Rust edits).
- Frozen 0.1.12 app baseline `c15c8457e4fe6264342c3e82404d47d53f439b44`; SQLite schema **11** unchanged. Phase 2 removes one unused TS component only.

## 1. Historical documentation — DONE

- **67** obsolete acceptance/verification/October handoff/status documents, **664,831 original bytes**, moved from `docs/*.md` to `docs/archive/historical/*.md`, with original names retained. Content is still tracked in Git (renames, not permanent destruction).
- [Exact 67-file manifest with original sizes/SHA-256](historical/README.md). Pre-move original content: `git show 9169dc7:docs/<original-filename>.md`.
- **464** relative Markdown links corrected: **38 inbound** from unchanged files and **426 from moved documents**. Source/destination identity comparison **PASS**.
- Full Markdown link scan: **658 local link occurrences**, **390 resolving**, **268 historically missing artifact-link occurrences** (265 unique targets). **No newly broken links** after move.
- Historical index links: **67/67 PASS**. Existing prior C1 archive covers 149 evidence files via [evidence index](EVIDENCE_INDEX.md), private verified ZIP and Git commit `f97a154`.
- Core references `ARCHITECTURE.md` / `DECISIONS.md` remain top-level with historical-provenance disclaimer; current authority remains the four primary controls.

## 2. React dead-code decision

| Candidate                                                                | Direct import/route/test evidence                                                                                                                                                 | Action                                                                                                                             |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `apps/desktop/src/components/SortHeader.tsx` (797 bytes)                 | Zero production imports, routes or test usages; only older UX guidance mentioned it                                                                                               | **REMOVED** after baseline frontend build + focused tests PASS; live `SalesRegister.tsx` already handles semantic sortable headers |
| `apps/desktop/src/features/invoices/InvoiceAmendment.tsx` (14,657 bytes) | No active route import, but `tests/architecture/boundaries.test.mjs` explicitly tests that source path and `scripts/check-architecture.mjs` retains file-specific allowlist edges | **RETAINED**; not confirmed safe to delete without a separate architecture-test change                                             |

The active Sales Edit uses `features/invoice-entry/InvoiceEditor.tsx` and `useInvoiceAmendment.ts`. Current `START_HERE`, `REPOSITORY_MAP`, `UI_UX_BLUEPRINT` and `.agents/skills/xl-billing-ux/SKILL.md` were corrected accordingly.

## 3. Tests, build and Rust diagnostics

| Check                                                                                 | Result                                                                 |
| ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Baseline TS + Vite production build before deletion                                   | **PASS**, 259 transformed modules                                      |
| Baseline Sales Register + Invoice Editor Vitest                                       | **32/32 PASS** (2 files)                                               |
| Baseline architecture-boundary test                                                   | **7/7 PASS**                                                           |
| Post-removal `npm run build`                                                          | **PASS**, same 259 modules                                             |
| Post-removal focused Vitest                                                           | **32/32 PASS** (2 files)                                               |
| Post-removal architecture boundary tests                                              | **7/7 PASS**                                                           |
| Post-removal `node scripts/check-architecture.mjs`                                    | **PASS**, 81 production TS modules plus Rust boundaries                |
| Historical doc link identity audit, current-index links                               | **PASS**, zero new broken links                                        |
| Prettier on current docs, UX skill, historical index                                  | **PASS**                                                               |
| Rust Clippy (`desktop,test-support`, `--all-targets`, `-W dead_code`)                 | **PASS exit 0**, one existing style warning; **no dead_code warnings** |
| Whole Rust financial regressions, full Vitest/CI/native Windows, fresh physical print | **NOT RERUN** (out of scoped cleanup)                                  |

Rust command: `cargo clippy --locked --manifest-path apps/desktop/src-tauri/Cargo.toml --all-targets --features desktop,test-support -- -W dead_code`. Pinned Rust 1.96 Windows toolchain, native cache `.cache/native-0112-target` retained.

**Clippy issue, report only:** `clippy::items_after_test_module` in `apps/desktop/src-tauri/src/bin/billing_bridge.rs` (test module near line 10 precedes dispatch/main at 38/236). **No Rust code modified.** No dead-code warnings for this feature set do not prove all Rust code is live under every configuration. Ignored local Clippy log `.cache/phase2-rust-clippy-20261116.log`, SHA256 `471ACFF9E1AF26C384744596AA9850AB87F89EE86C16E90089950EB8644AB5E4`.

Vite still reports existing third-party Zod PURE-comment and >500 KB JS chunk warnings; neither caused build failure.

## 4. Protected assets and what remains

- **Customer 0.1.12 installer protected:** exact SHA256 `ED0292616E7D5B70680E8A5B79C58A4968F87B91D4D0A40F24910E9810C9D182`; no new installer or deployment.
- **C2 four previous installer copies:** STAGED, **NOT DELETED**, at `C:\dev\_cleanup-staging\xl-billing-20261116-c2-c3\installers`.
- **C4 Dell backup originals:** untouched; verified ZIP remains on the same Dell drive (not off-site).
- **C3 previous cleanup:** already owner-approved 9,441-file old debug staging deletion, not repeated here.
- **Current Rust toolchain and native debug/release caches:** retained. Clippy rebuilt native intermediates; disk space before Clippy ~18.31 GiB free, after Clippy ~16.85 GiB free.
- **0.1.10 rollback worktree/branch and all dirty parallel worktrees:** retained; no reset, merge, push, tag or active customer data touch.
- **No Rust, migrations, finance, production billing behavior, Linux scripts, CSS, or broader React refactor changed.**

## 5. Open risks / later work

1. Old `InvoiceAmendment.tsx` is a separate **test-guarded review candidate**, not authorized for removal.
2. **268 historical local broken artifact links** predate Phase 2 (most target ignored/missing `artifacts/`); no fake screenshots or test PASS claims were added.
3. One **Clippy style warning** in test-support bridge; any fix requires new bounded approval.
4. Customer 0.1.12 pilot is **owner-reported success**, not independently signed/full Windows general-production certification.
5. **C2 installer staging** still needs a separate owner decision before deletion. Linux scripts, legacy Rust and large CSS remain untouched.

**One next action:** owner reviews the local Phase 2 commit and this audit. No automatic C2 deletion, customer rollout, source refactor or Git push.
