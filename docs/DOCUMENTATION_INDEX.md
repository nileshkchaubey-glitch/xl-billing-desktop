# XL Billing Desktop — Documentation Index

**Active documentation (16 November 2026).** Read four primary controls first. **Phase 2 archived 67 old top-level status/acceptance documents**, with 464 link-safe relative rewrites; see [historical document index](archive/historical/README.md). Prior C1 indexed 149 evidence files in [evidence recovery index](archive/EVIDENCE_INDEX.md); the private ZIP and original Git history preserve bytes.

## Read first, in order

1. [AGENTS.md](../AGENTS.md) — durable finance, permission and duplicate-work rules.
2. [START_HERE.md](START_HERE.md) — **current live source and release status** (owner-reported vs independently checked).
3. [TASKS.md](TASKS.md) — one active task, DONE/MISSING/PLANNED backlog and owner decisions.
4. [RELEASE_PLAYBOOK.md](RELEASE_PLAYBOOK.md) — customer pilot evidence and distribution/backup gates.

Then open [AI_WORKFLOW](AI_WORKFLOW.md) for the Codex task/checklist templates. [REPOSITORY_MAP](REPOSITORY_MAP.md) is the **existing** source-file map; do not create `REPO_MAP.md`.

## Read only when relevant

| Need                                                 | Source                                                                                                                                                                |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source layout, where to add screen/migration/test    | [REPOSITORY_MAP](REPOSITORY_MAP.md)                                                                                                                                   |
| Focused tests vs Windows native/customer hardware    | [QA_PLAN](QA_PLAN.md), [development guide](DEVELOPMENT_GUIDE.md)                                                                                                      |
| Current release risks and blocked approvals          | [RISK_REGISTER](RISK_REGISTER.md)                                                                                                                                     |
| **Current finance rules, source-based architecture** | [DECISIONS](DECISIONS.md), [ARCHITECTURE](ARCHITECTURE.md), [DATA_MODEL](DATA_MODEL.md) (older table/ERD sections historical; migration 1–11 in code)                 |
| **Current local backup & restore**                   | [BACKUP_AND_RESTORE](BACKUP_AND_RESTORE.md), [OWNER_GUIDE](OWNER_GUIDE.md) (older operator guide; current playbook wins)                                              |
| **Current legacy import and limitations**            | [LEGACY_MIGRATION](LEGACY_MIGRATION.md), [KNOWN_LIMITATIONS](KNOWN_LIMITATIONS.md), [RELEASE_PLAYBOOK](RELEASE_PLAYBOOK.md)                                           |
| Historical acceptance/23 Oct plans                   | [Historical index](archive/historical/README.md), [evidence index](archive/EVIDENCE_INDEX.md); old [Issue #7 plan](archive/historical/ISSUE_7_IMPLEMENTATION_PLAN.md) |

**Phase 2 audit:** [Verified cleanup, tests, Rust Clippy warning, preserved assets and remaining risks](archive/PHASE2_CLEANUP_AUDIT_20261116.md).
**Phase 3 review:** restored three current source-based guides and archived the completed Issue #7 plan; the old Windows 125% blocked QA and conflicting future backlog remain historical. [Phase 3 audit](archive/PHASE3_DOC_AUDIT_20261116.md).

## History and source precedence

A verified owner-Dell docs-only ZIP of **247 original files** lives outside the repo; see [archive README](archive/README.md) for path/SHA and retrieval. The old four full status histories and original repository map are also at Git commit `f97a1547253d9bfd05dd2ae9bce35efd2cf25ad5`, e.g. `git show f97a154:docs/START_HERE.md`.

**Historical acceptance documents remain tracked in `docs/archive/historical/`** with link destinations corrected; the original 149 evidence files are recoverable by Git and the verified private ZIP. Older screenshots/PDF previously absent stay marked UNAVAILABLE. Historical release/status decisions do not supersede the four live controls.
