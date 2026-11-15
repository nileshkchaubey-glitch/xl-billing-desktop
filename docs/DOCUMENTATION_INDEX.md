# XL Billing Desktop — Documentation Index

**Active documentation (16 November 2026).** Read the four short primary documents first. Historical evidence is now indexed by original path and SHA256 in [the recovery index](archive/EVIDENCE_INDEX.md), the private verified ZIP and source Git commit f97a154.

## Read first, in order

1. [AGENTS.md](../AGENTS.md) — durable finance, permission and duplicate-work rules.
2. [START_HERE.md](START_HERE.md) — **current live source and release status** (owner-reported vs independently checked).
3. [TASKS.md](TASKS.md) — one active task, DONE/MISSING/PLANNED backlog and owner decisions.
4. [RELEASE_PLAYBOOK.md](RELEASE_PLAYBOOK.md) — customer pilot evidence and distribution/backup gates.

Then open [AI_WORKFLOW](AI_WORKFLOW.md) for the Codex task/checklist templates. [REPOSITORY_MAP](REPOSITORY_MAP.md) is the **existing** source-file map; do not create `REPO_MAP.md`.

## Read only when relevant

| Need                                              | Source                                                                                                                  |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Source layout, where to add screen/migration/test | [REPOSITORY_MAP](REPOSITORY_MAP.md)                                                                                     |
| Focused tests vs Windows native/customer hardware | [QA_PLAN](QA_PLAN.md), [development guide](DEVELOPMENT_GUIDE.md)                                                        |
| Current release risks and blocked approvals       | [RISK_REGISTER](RISK_REGISTER.md)                                                                                       |
| Original financial rules and architecture         | [DECISIONS](DECISIONS.md), [DATA_MODEL](DATA_MODEL.md), [ARCHITECTURE](ARCHITECTURE.md) (historical scope; verify code) |
| Backups, restore and support                      | [BACKUP_AND_RESTORE](BACKUP_AND_RESTORE.md), [OWNER_GUIDE](OWNER_GUIDE.md) (historical; current release playbook wins)  |
| Historical acceptance, audits, screenshots        | [Archive overview](archive/README.md), [per-file evidence index](archive/EVIDENCE_INDEX.md), Git history                |

## History and source precedence

A verified owner-Dell docs-only ZIP of **247 original files** lives outside the repo; see [archive README](archive/README.md) for path/SHA and retrieval. The old four full status histories and original repository map are also at Git commit `f97a1547253d9bfd05dd2ae9bce35efd2cf25ad5`, e.g. `git show f97a154:docs/START_HERE.md`.

**Historical acceptance documents remain tracked**, but their 84 evidence hyperlinks now point to the stable archive index. The original 149 files are recoverable by Git history and verified private ZIP; 20 originally missing image/PDF links are marked UNAVAILABLE, not silently invented. No release approval follows.
