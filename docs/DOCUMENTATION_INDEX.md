# Documentation index

Start each batch with [AGENTS](../AGENTS.md), [START_HERE](START_HERE.md), [TASKS](TASKS.md) and [release playbook](RELEASE_PLAYBOOK.md) at the verified revision. Read specialist files only when relevant. Do not load archive files by default.

| Need                                | Authoritative entry points                                                                                                                                                                                        |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Current source and evidence         | [START_HERE](START_HERE.md), [release acceptance](RELEASE_0113_ACCEPTANCE.md)                                                                                                                                     |
| Approved priorities and issue state | [TASKS](TASKS.md), [live roadmap #26](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/26)                                                                                                      |
| Code ownership and local setup      | [Repository map](REPOSITORY_MAP.md), [development guide](DEVELOPMENT_GUIDE.md), [architecture](ARCHITECTURE.md)                                                                                                   |
| Tests and release                   | [QA plan](QA_PLAN.md), [release playbook](RELEASE_PLAYBOOK.md), [Windows QA bootstrap](WINDOWS_QA_BOOTSTRAP.md), [Windows acceptance](../tests/windows/README.md), [owner checks](../tests/windows/OWNER_TEST.md) |
| Financial/data behavior             | [Data model](DATA_MODEL.md), [decisions](DECISIONS.md), [known limitations](KNOWN_LIMITATIONS.md), [risk register](RISK_REGISTER.md)                                                                              |
| Operator workflow and design        | [Owner guide](OWNER_GUIDE.md), [shortcuts](SHORTCUTS.md), [UX spec](UX_SPEC.md), [UI blueprint](UI_UX_BLUEPRINT.md), [UI deviations](UI_DEVIATIONS.md)                                                            |
| Backup and update                   | [Backup and restore](BACKUP_AND_RESTORE.md), [Windows update safety](WINDOWS_UPDATE_SAFETY_PLAN.md)                                                                                                               |
| Historical migration and proposals  | [Legacy migration](LEGACY_MIGRATION.md), [archive index](archive/README.md), [evidence index](archive/EVIDENCE_INDEX.md)                                                                                          |
| AI context and boundaries           | [Project context sync](PROJECT_CONTEXT_SYNC.md), [AI integration](AI_INTEGRATION.md)                                                                                                                              |

## P0 documentation audit checkpoint (2 December 2026)

Inventory at d656692: 42 non-archived Markdown files (including root, skills and test guides), 70 archived files. Retain specialist documents and existing historical files. The short AI_WORKFLOW, CURRENT_HANDOFF and CHATGPT_READY_TO_USE_CONTROL redirects already point to canonical docs; keep them for compatibility instead of duplicating status. The full prior status and task records remain immutable at [START_HERE](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/blob/d6566924451b0b764fac408ef77bb455b9f6307a/docs/START_HERE.md) and [TASKS](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/blob/d6566924451b0b764fac408ef77bb455b9f6307a/docs/TASKS.md). The historical release acceptance file stays unchanged; use it only for source-matched evidence. [CHANGELOG](../CHANGELOG.md) retains release history.

Do not copy dated proof into current status or treat a historical pass as a new result. Keep task closeout concise: branch, exact tested SHA, checks, owner evidence, material limits and next action.
