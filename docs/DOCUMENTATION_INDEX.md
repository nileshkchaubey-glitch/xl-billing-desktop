# XL Billing Desktop — Documentation Index

**Active documentation (16 November 2026).** Read four primary controls first. **Phase 2 archived 67 old top-level status/acceptance documents**, with 464 link-safe relative rewrites; see [historical document index](archive/historical/README.md). Prior C1 indexed 149 evidence files in [evidence recovery index](archive/EVIDENCE_INDEX.md); the private ZIP and original Git history preserve bytes.

## Read first, in order

1. [AGENTS.md](../AGENTS.md) — durable finance, permission and duplicate-work rules.
2. [START_HERE.md](START_HERE.md) — **current live source and release status** (owner-reported vs independently checked).
3. [TASKS.md](TASKS.md) — one active task, DONE/MISSING/PLANNED backlog and owner decisions.
4. [RELEASE_PLAYBOOK.md](RELEASE_PLAYBOOK.md) — customer pilot evidence and distribution/backup gates.

Then open [AI_WORKFLOW](AI_WORKFLOW.md) for the Codex task/checklist templates. [REPOSITORY_MAP](REPOSITORY_MAP.md) is the **existing** source-file map; do not create `REPO_MAP.md`.

## Read only when relevant

| Need                                              | Source                                                                                                                                    |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Source layout, where to add screen/migration/test | [REPOSITORY_MAP](REPOSITORY_MAP.md)                                                                                                       |
| Focused tests vs Windows native/customer hardware | [QA_PLAN](QA_PLAN.md), [development guide](DEVELOPMENT_GUIDE.md)                                                                          |
| Current release risks and blocked approvals       | [RISK_REGISTER](RISK_REGISTER.md)                                                                                                         |
| Original financial rules and architecture         | [DECISIONS](DECISIONS.md), [DATA_MODEL](DATA_MODEL.md), [ARCHITECTURE](ARCHITECTURE.md) (historical scope; verify code)                   |
| Backups, restore and support                      | [BACKUP_AND_RESTORE](archive/historical/BACKUP_AND_RESTORE.md), [OWNER_GUIDE](OWNER_GUIDE.md) (historical; current release playbook wins) |
| Historical acceptance / QA / 23 Oct handoffs      | [67-file historical document index](archive/historical/README.md), [evidence recovery index](archive/EVIDENCE_INDEX.md) and Git history   |

**Phase 2 audit:** [Verified cleanup, tests, Rust Clippy warning, preserved assets and remaining risks](archive/PHASE2_CLEANUP_AUDIT_20261116.md).

## History and source precedence

A verified owner-Dell docs-only ZIP of **247 original files** lives outside the repo; see [archive README](archive/README.md) for path/SHA and retrieval. The old four full status histories and original repository map are also at Git commit `f97a1547253d9bfd05dd2ae9bce35efd2cf25ad5`, e.g. `git show f97a154:docs/START_HERE.md`.

**Historical acceptance documents remain tracked in `docs/archive/historical/`** with link destinations corrected; the original 149 evidence files are recoverable by Git and the verified private ZIP. Older screenshots/PDF previously absent stay marked UNAVAILABLE. Historical release/status decisions do not supersede the four live controls.
