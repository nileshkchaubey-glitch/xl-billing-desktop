# XL Billing Desktop — AI/Codex Workflow (one task at a time)

**Purpose:** another AI should understand the live project without repeating finished work. The [engineering contract](../AGENTS.md), [current state](START_HERE.md), [tasks](TASKS.md), and [release gates](RELEASE_PLAYBOOK.md) are authoritative **only after live verification**.

## Start in two minutes

1. **Read only four primary docs first:** `AGENTS.md`, `docs/START_HERE.md`, `docs/TASKS.md`, `docs/RELEASE_PLAYBOOK.md`. Then read this workflow and [REPOSITORY_MAP](REPOSITORY_MAP.md) if relevant.
2. **Check the actual machine** with `git remote get-url origin`, `git branch --show-current`, `git rev-parse HEAD`, `git status --porcelain=v1`, `git worktree list`. Confirm current Tauri version and `SCHEMA_VERSION` in Rust. Check other Codex/build agents and their branch ownership.
3. **Duplicate-work gate:** inspect relevant feature files, relevant tests, `docs/TASKS.md` and `git log -- <paths>`. Classify **DONE / IN PROGRESS / MISSING / BROKEN / UNVERIFIED** with SHA, branch, source/test evidence. A handoff's next task is not proof.
4. **Get explicit owner permission** for a new financial rule, feature implementation, code push, merge, installer build/install, cloud/paid service, customer PC/data access or destructive cleanup. Past permission is not reusable.
5. **One bounded change:** plan the smallest patch, preserve Unicode/paise/snapshots and neighboring worktrees. Delegate implementation to the existing Codex owner if work is already active.
6. **Run focused verification:** React, Rust finance, architecture, UI layout, WebView2, backup or print **only as required by the code changed**. No mass rerun of already accepted suites without a changed path or new defect. Report PASS/FAIL/SKIPPED/BLOCKED/NOT RUN.
7. **Independent review:** inspect git diff, staged file list, expected code commit and test evidence. Never mislabel a browser/synthetic PASS as customer hardware PASS.
8. **Update one status entry** in the four current docs after verified milestone: code commit, docs commit (if separate), PASS/FAIL/SKIPPED/BLOCKED, residual risk and **one next action**.
9. **Stop after delivery:** wait for owner to approve push, merge, install, financial decisions or the next task.

## Task template — English

```text
Task ID and title:
Owner-approved scope:
Repo / exact live branch / HEAD:
Worktree status and other active agents:
Classification: DONE | IN PROGRESS | MISSING | BROKEN | UNVERIFIED
Evidence: source paths + tests + code/history commit:
Behavior/invariants that MUST NOT change:
Smallest bounded implementation:
Focused tests (PASS / FAIL / SKIPPED / BLOCKED):
Independent review:
Risk and rollback:
ONE next action / owner decision:
```

## Codex prompt template — English

```text
Work ONLY in nileshkchaubey-glitch/xl-billing-desktop. Verify the live
checkout, branch, exact HEAD, clean status, worktrees and active Codex first.
Read AGENTS.md, docs/START_HERE.md, docs/TASKS.md,
docs/RELEASE_PLAYBOOK.md. Inspect the relevant source, tests and Git
history; classify the task before implementing. Never duplicate DONE or
IN PROGRESS work.

Approved bounded task: <one exact change>.
Allowed paths: <exact files>.
Do not alter Rust money rules, applied SQLite migrations, imported original
records, customer data, unrelated UI or install/build outputs.
Keep Unicode and keyboard-first UX. No push/merge/installer/customer access.

Execute only focused checks for changed paths, record failures/blocks,
report exact Git diff, source SHA, PASS/FAIL/SKIPPED/BLOCKED, risks and ONE
next action. Leave all changes local for independent review.
```

## Source, docs, tests and history are different kinds of evidence

| Question                        | Where to verify                                                                                             |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Does feature exist?             | **Live source** and Git history at exact SHA                                                                |
| What business rule is approved? | Current owner instructions + `docs/DECISIONS.md`, ask on conflict                                           |
| Does financial behavior work?   | Focused **Rust** test + saved SQLite/transaction evidence                                                   |
| Does screen render?             | React and actual Windows WebView2, separately labelled                                                      |
| Is installer production-ready?  | [RELEASE_PLAYBOOK](RELEASE_PLAYBOOK.md), owner hardware and distribution authority                          |
| What happened before?           | Archived source-specific evidence at [archive index](archive/README.md), never a substitute for live checks |

**Local coordination checkpoint (16 November 2026; verify live):** Dell branch `chore/repo-cleanup-20261116` had local CI-fix HEAD `22ed14c` before this docs refresh. That commit passed Prettier, Rust fmt, architecture, strict Clippy and the focused bridge test locally; **owner withheld further push**. Draft PR #13 remote was at `9cc03fa` and remains unmerged. Preceding source-checked documentation history remains in the [Phase 3 audit](archive/PHASE3_DOC_AUDIT_20261116.md). C2 staged EXEs, original backups and customer installer remain protected; no installer, deletion or app logic change was authorized.
