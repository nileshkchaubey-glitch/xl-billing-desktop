# XL Billing Desktop - Documentation guide

**Purpose (30 October 2026):** Find the right file quickly. Do **not** read every historical Markdown file to start a task. Read four current documents first and inspect the **live code**; old source-specific records may describe a previous branch/version.

## Four primary agent documents

1. [AGENTS.md](../AGENTS.md) — Stable engineering boundaries, owner approval and safety rules.
2. [START_HERE.md](START_HERE.md) — Single source of **current application/release status**, verified evidence and one next action.
3. [TASKS.md](TASKS.md) — Small active worklist and approved/planned priority.
4. [RELEASE_PLAYBOOK.md](RELEASE_PLAYBOOK.md) — Safe, owner-gated version/build/QA/rollout sequence.

The old [control](CHATGPT_READY_TO_USE_CONTROL.md), [handoff](CURRENT_HANDOFF.md), and [new-chat handoff](NEW_CHAT_START_20261023.md) are **compatibility pointers**, not more required reading. [README](../README.md) is the brief public-facing developer overview; [CHANGELOG](../CHANGELOG.md) records versions.

## Open only the relevant reference

| Task area                                  | Source                                                                                                                                                                                    |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App boundaries and actual file locations   | [Architecture](ARCHITECTURE.md), [Repository map](REPOSITORY_MAP.md)                                                                                                                      |
| SQLite, amounts, migrations                | [Data model](DATA_MODEL.md), [Decisions](DECISIONS.md), actual `src-tauri/migrations/`                                                                                                    |
| Set up development / run focused tests     | [Development guide](DEVELOPMENT_GUIDE.md), `package.json`                                                                                                                                 |
| Owner use and recovery                     | [Owner guide](OWNER_GUIDE.md), [Backup/Restore](BACKUP_AND_RESTORE.md)                                                                                                                    |
| Imported history and source evidence       | [Legacy migration](LEGACY_MIGRATION.md), [Legacy source analysis](LEGACY_EFFECTIVE_SOURCE.md)                                                                                             |
| Existing restrictions and future work      | [Known limitations](KNOWN_LIMITATIONS.md), [Future backlog](FUTURE_UPDATE_BACKLOG.md)                                                                                                     |
| Former print/imported-correction P1        | **Cancelled by owner on 24 October 2026**; removed from active docs, preserved only in Git history. See [current tasks](TASKS.md).                                                        |
| Dell 0.1.9 owner-approved dataset evidence | [Dell financial audit](OWNER_019_APPROVAL_DELL_DATASET_AUDIT_20261023.md)                                                                                                                 |
| Prior 0.1.9 Windows/release gates          | [Offline gate 1](OFFLINE_RELEASE_GATE1_BACKUP_PDF_20261023.md), [0.1.9 installer](OFFLINE_019_OWNER_CANDIDATE_20261023.md), [blocked VM checks](CLEANUP_AND_019_GATE_BLOCKED_20261023.md) |
| Future AI/cloud plans                      | [AI plan](AI_INTEGRATION.md), [Future updates](FUTURE_UPDATE_BACKLOG.md)                                                                                                                  |

## Historical evidence - retained, not active instructions

All other dated `docs/*ACCEPTANCE*.md`, `*VERIFICATION*.md`, `*REVIEW*.md`, old phase/feature plans, and `docs/reference/` belong to **source-specific history**, not a list of current tasks. Search by feature name, then check the document's source SHA and actual code before using a previous PASS. Historical artifact directories deleted during earlier cleanup are **not assumed recoverable**.

To keep new agents from rereading two huge duplicate handoffs, their **complete unchanged pre-cleanup versions are retained in Git commit `c6248a3`**, which is on the pushed integration branch:

```powershell
git show c6248a3:docs/CHATGPT_READY_TO_USE_CONTROL.md
git show c6248a3:docs/CURRENT_HANDOFF.md
git show c6248a3:docs/TASKS.md
git show c6248a3:docs/NEW_CHAT_START_20261023.md
```

No financial test result, application code, private customer record, historical Git commit, or installer was removed by this documentation cleanup. GitHub `main` and installed versions are not automatically synchronized with the feature branch.

**Keeping docs short:** At each owner-approved, independently verified milestone, update the four primary documents and only the affected reference/evidence. Keep compatibility pointers short; do **not** append a duplicate full history, repeat old tests or invent new rules. Ask the owner before resolving genuine instruction conflicts, deleting historical records or changing release authority.
