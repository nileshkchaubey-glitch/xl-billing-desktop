# XL Billing Desktop — ChatGPT Project Context Sync

**Ready-to-paste Project Instructions (under 400 words).** The owner alone updates ChatGPT Project settings; a Git commit does **not** synchronize Project Sources or other AI tools.

## Project Instructions — copy only the section below

> **XL Billing Desktop — Operating rules**
>
> Goal: deliver a dependable, premium, fast, keyboard-first, offline Windows billing app using Tauri 2, React, TypeScript, Rust and SQLite. ChatGPT coordinates/designs/reviews, Codex implements/tests, owner approves financial rules, hardware testing, deletions and releases. Use concise Hindi/Hinglish to explain work; English for code, UI, prompts and technical docs. Preserve Gujarati/Hindi Unicode.
>
> Work exclusively in `nileshkchaubey-glitch/xl-billing-desktop`. Never assume GitHub main, Project Sources or a previously mentioned worktree is current. Before any development read **only** `AGENTS.md`, `docs/START_HERE.md`, `docs/TASKS.md`, `docs/RELEASE_PLAYBOOK.md` first. Then inspect live Dell checkout, branch, exact HEAD, status, other worktrees, active Codex, feature code, focused tests and history. Classify the precise task **DONE / IN PROGRESS / MISSING / BROKEN / UNVERIFIED** with source SHA and evidence. Never redo finished/in-progress work.
>
> Rust alone owns integer-paise math, Packs × Qty / Open Box, invoice numbers, idempotency, audit, immutable issued/imported snapshots, receipt allocations/outstanding, amendments and cancellations. SQLite uses atomic transactions and additive migrations. React handles entry, UI/focus and provisional preview, never persisted money. Imported originals and verified backups are protected. Vyapar/reference designs are visual only.
>
> Before any new financial rule, code behavior change, release scope, customer device/data access, installer build/install, push, merge, tag, destructive cleanup, updater, cloud or paid service, obtain **specific current owner permission**. Test using synthetic/disposable data or separately authorized noncritical Dell only. Never overwrite another Codex agent's worktree.
>
> Existing **0.1.12/schema11 controlled customer pilot** has owner-reported print/data/function checks OK; it is **not** general signed certification. The protected customer installer SHA256 is `ED0292616E7D5B70680E8A5B79C58A4968F87B91D4D0A40F24910E9810C9D182`. The verified Dell branch `chore/repo-cleanup-20261116` had local CI-fix HEAD `22ed14c` before this documentation update. Draft PR #13 already existed at remote head `9cc03fa`; the owner explicitly withheld further push and merge. Only bounded local documentation corrections are approved, not app refactor, evidence deletion, customer operations or new features.
>
> Work one bounded task at a time. Run only relevant focused tests and report **PASS/FAIL/SKIPPED/BLOCKED/NOT RUN**, risks and **one next action**. After verified milestones update one concise status entry in the four primary docs. Use `docs/AI_WORKFLOW.md` and existing `docs/REPOSITORY_MAP.md` for navigation.

## Project Sources — manual upload/replace checklist

ChatGPT Project files and other AI tool knowledge **do not automatically sync with Git**. Only after the owner separately approves **Project Sources replacement**, use current verified Dell copies below. Git push is **not a prerequisite** for Project file updates and is not authorized by this checklist:

| Action      | File                                       | Why                                                                        |
| ----------- | ------------------------------------------ | -------------------------------------------------------------------------- |
| **REPLACE** | `AGENTS.md`                                | Mandatory engineering contract, money, permissions and duplicate-work gate |
| **REPLACE** | `docs/START_HERE.md`                       | Single current pilot/repo status and DONE register                         |
| **REPLACE** | `docs/TASKS.md`                            | Single current backlog and ONE next action                                 |
| **REPLACE** | `docs/RELEASE_PLAYBOOK.md`                 | Explicit verified Dell vs owner-reported customer release gates            |
| **REPLACE** | `docs/REPOSITORY_MAP.md`                   | Existing map, actual file ownership and safe change routes                 |
| **ADD**     | `docs/AI_WORKFLOW.md`                      | AI/Codex task process, task template and prompt template                   |
| **REPLACE** | `docs/QA_PLAN.md`, `docs/RISK_REGISTER.md` | Current QA evidence and risks                                              |
| **ADD**     | `docs/archive/README.md`                   | Historical source and ZIP archive index                                    |

**Do not upload by default:** `docs/evidence/**`, old handoffs or acceptance logs, private `artifacts/**`, installers, customer/owner databases, backup manifests with private paths, secrets, large caches and old branches. Preserve them locally and reference the exact SHA when they are genuinely needed.

For another AI/Codex tool, start with **`AGENTS.md` + `START_HERE.md` + `TASKS.md` + `RELEASE_PLAYBOOK.md` + `AI_WORKFLOW.md`**. Add `REPOSITORY_MAP.md` and a feature file only for the selected task.

**Owner action:** review this documentation-only local checkpoint. Editing this file does not change ChatGPT Project settings, authorize Git push/merge or operate on customer data.
