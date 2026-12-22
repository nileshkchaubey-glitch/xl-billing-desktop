# XL Billing Desktop — rules for AI agents

Every agent (Claude, Codex, ChatGPT or any other) follows this file. It is short on purpose: read all of it before you start. If an older note, issue comment or handoff says something different, this file wins.

XL Billing is an offline, keyboard-first Windows billing app for the owner's business and a few known customers. Stack: Tauri 2, Rust, SQLite, React + TypeScript. Do not change the stack.

Talk to the owner in short, simple Hinglish. Code, UI text, commits, PRs and docs are in simple English.

## 0. No repeat work, no extra work

The owner's time and CI minutes are limited. These rules come before everything else in this file except money and data safety (section 5).

- **Check before you start.** Read the issue, its linked PRs, merged PRs, closed issues and `CHANGELOG.md`. If it is already done, say so and stop.
- **Check the impact before you change anything.** Before you rename or change a label, button, route, function, shared component or data field, search the whole repo for it: app code, `tests/e2e`, `tests/windows` and docs. Fix every use in the same PR, and list in the PR what you searched. A change that breaks a script elsewhere is not finished.
- **A check that passed is never run again on the same code.** Same commit, or a later commit where only docs changed, reuses the earlier result. Link it in the PR.
- **Do not run locally what CI will run anyway**, except quick checks you need while coding (typecheck and the tests of the file you changed).
- **One build per release**, and the installer that was tested is the installer that is delivered. No second build "to confirm".
- **When CI fails, fix the cause, then push once.** No exploratory reruns, no repeated "focused" hosted runs. Infrastructure failure: rerun only the failed job, once.
- **Root cause first.** When a test fails, first decide whether the app or the test is wrong, and fix that cause (section 4: never weaken a test).
- **A failing Windows or installer test: find the cause from the CI log and the failure screenshots in the run's evidence artifact, and check the later steps against the source** (labels, buttons, paths the script waits for) so one push fixes everything. Never use hosted CI to debug step by step; each Windows run costs about 100 billable minutes. Run the script on the Dell only when the cause is still unclear after that; the installer lifecycle needs the `xl-billing-qa` Windows account, so ask the owner to switch only in that case.
- **No new evidence files.** No local receipts, hash lists, inventories, checkpoint reports or long status comments. The PR description and the CI link are the record.
- **Do not rewrite docs that are already correct**, re-audit closed work, or re-investigate a closed issue unless the problem comes back.
- **Check before you report.** Say "green", "merged" or "deleted" only after you saw it on GitHub for that exact commit or branch. If CI did not run, say so.
- **Do only the approved scope.** No extra features, refactors, cleanups or "improvements" that nobody asked for. Write them as a new issue instead.

## 1. Source of truth

- Published state: live GitHub `main`, Issues, PRs and Actions. Local work: the Dell checkout `C:\dev\xl-billing-desktop`. Old chats, uploads and handoffs are history only.
- If a source cannot be read, mark that part UNVERIFIED and continue only with work that does not depend on it. Never guess.
- Finished work is recorded on GitHub (merged PRs, CI runs, closed issues, `CHANGELOG.md`). Missing local evidence never means work must be redone.

## 2. How work flows

1. **Issue first.** Work starts from a GitHub Issue labelled `approved`. The owner approves _what_ to build. An agent may draft an issue, but must not start coding until it has `approved`. Exception (**auto lane**): without waiting for `approved`, an agent may fix a reproducible bug in a green area, fix wrong docs or links, or add a missing test. Open the issue at the same time, label it `auto-fix`, and merge by the green rules. Anything red still waits for the owner.
2. **Claim it.** Check the issue has no `agent:*` label, no open PR and no active branch. Add your label (`agent:claude`, `agent:codex`), comment "Taking this", then re-read the issue to confirm no one else claimed it. One agent per issue, one writer per checkout. Never edit another agent's branch or PR.
3. **Branch** from the latest `main`: `<agent>/<issue>-<short-name>`, for example `claude/42-party-search`.
4. **Build and test** as in section 4. Stay inside the issue's scope.
5. **Open a PR** with the fields from section 9. Write `Closes #<issue>` and set the risk label. Keep it draft while pushing; mark it ready once, about 30 seconds after the last push (marking ready too soon cancels the new CI runs).
6. **Merge** by risk level (section 3). Use squash merge. Right after the merge, delete the PR's own branch only if its last commit is the merged PR head. Every other delete (other branches, worktrees, folders) needs the owner's approval by name.
7. **The owner tests only at release time** (section 6), not after every PR.
8. **The agent watches CI, not the owner.** After opening a PR, schedule one follow-up to read the result. Green: report "waits for merge karo" (red) or merge (green). Red: find the cause from the log and source, then push one fix.

**Big work (for example stock or purchase).** First write a short spec: screens, data, money and quantity rules, and the owner's business questions as numbered choices. The owner approves it once. Then split the work into sections with one issue each (for example data and Rust rules, entry screen, register, reports). One issue = one session = one PR. Two sessions never change the same files at the same time. The plan and status live in the issues, not in chats, so a new session continues from the issue and nothing is done twice.

**Plan and code apart.** The owner's planning chat writes specs and issues, reviews PRs and asks the owner. Code is written in separate coding sessions: one issue, one session, one PR. The session ends when its PR is merged or handed off; the next issue gets a new session.

**Keep PRs small.** Aim for under 1,000 changed lines (lock files not counted). If an issue needs more, split it before coding. If it cannot be split, say why in the PR.

**Handoff.** If you stop half way, comment on the issue in three lines: branch, done, left. Remove your `agent:*` label. Another agent may take over an existing branch or PR only after the owner or the previous agent agrees in the issue; it keeps the branch and history.

**Work started before these rules** (#25, #26, PR #34) stays approved with its current owner. Add the missing labels; do not restart it or ask for approval again.

## 3. Risk levels — who merges

**Red** — the owner approves the final PR (or comments "merge karo") before merge. If later commits change the scope, ask again. Red covers:

- anything that saves or changes money, quantity or stock; invoices, payments, allocations, numbering;
- anything that **shows** money or balances: reports, outstanding, totals, statements, print layouts with amounts;
- keyboard or button behaviour on New Sale, Edit Invoice, Payment-In or any save, delete or submit action; drafts;
- delete and Recycle Bin; database schema or migrations; backup, restore, import;
- installer, updater, release; CI workflows; dependency upgrades; security settings;
- changing or removing an existing test assertion; changing these rules.

**Green** — everything else: colours, spacing, labels and text, navigation, non-money screens and filters, new tests, ordinary docs, dev scripts. The agent merges a green PR only when the Quality run on the final commit succeeded (skipped or cancelled does not count) and the PR has no conflicts with `main`.

If unsure, it is red. If CI cannot run, do not merge; tell the owner.

**Ask the owner first** (in the issue, as numbered choices) only for: a new business or money rule, a schema change, deleting real data, backups or installers, anything on a customer PC or the live shop database, paid services, a release. Label the issue `needs-owner` and continue other work. Decide everything else yourself and mention it in the PR.

## 4. Testing — enough, not more

Before every push run `npm run check` (typecheck, lint, format, unit tests).

| Change                                              | You run while coding                                   | CI covers                                                    |
| --------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------ |
| Docs only                                           | `npm run format:check`                                 | Quality (formatting only, about 2 minutes)                   |
| Green UI                                            | `npm run typecheck`, tests of the changed area         | Quality (unit, browser, Windows build)                       |
| Red, frontend (money display, billing keys, drafts) | Above, plus add or update the test that proves it      | Quality (browser flows)                                      |
| Red, Rust (money, schema, backup, contracts)        | `npm run test:rust` for the changed module, plus tests | Quality + Windows acceptance (runs by itself on these paths) |

- **Red changes must add or update a test** that proves the money or data rule. That test, passing in CI, is the proof.
- **Native Dell checks** only for what CI cannot test (real printer, real DPI, OneDrive sync, pendrive) and only once, on the release candidate, if this release changed that area.
- Do not repeat installer lifecycles, DPI matrices, printer or pendrive checks per PR.
- Never weaken a test to make it pass. Never report a skipped check as passed. Say plainly what was not checked.
- Details and commands: [QA plan](docs/QA_PLAN.md).

## 5. Money and data safety (never break)

- Rust owns all saved money math: checked integer paise, Packs × Qty / Open Box, rounding, numbering, allocations, outstanding and audit. Money crosses IPC as decimal-string paise. React only handles forms, focus and previews.
- SQLite writes use atomic transactions. Migrations are additive and numbered; never edit an applied migration. An older app must never open a newer database.
- Issued invoices, receipts and imported records stay unchanged; corrections go through audited operations.
- Use synthetic data only. Never put customer data, typed customer text, backups, keys or passwords in Git, issues, PRs or prompts.
- Full rules: [DECISIONS](docs/DECISIONS.md).

## 6. Releases

- Only when the owner says "release banao". Follow [RELEASE_PLAYBOOK](docs/RELEASE_PLAYBOOK.md).
- Only the owner or customer installs on a shop or customer PC. Agents never operate those PCs or their data.
- Unsigned installers are allowed for known customers delivered privately by the owner. Public distribution needs code signing and a separate owner decision.
- App updates use the official Tauri updater, turned on by the owner (11 Dec 2026). Every update is signed with the updater key (kept only on the Dell and the owner's backup, never in Git), bound to its version, and installed only after a checked backup. Publishing an update is part of a release.

## 7. Docs — short and current

- Docs describe what is true now. History lives in Git, PRs and CI; old evidence is linked from [START_HERE](docs/START_HERE.md#history).
- Do not edit `CHANGELOG.md` in a normal PR. Write a `Changelog:` line in the PR description for each change the user will notice, or `Changelog: none`. The version PR collects these lines from the PRs merged since the last release.
- In the same PR, update [START_HERE](docs/START_HERE.md) only when the version, a release, a main feature or a known limit changed. Keep START_HERE under 60 lines.
- Issue and PR comments: short. One comment when a batch finishes, not a running log. #26 is the roadmap, not a diary.

## 8. Dell PC

- One main checkout: `C:\dev\xl-billing-desktop`. Extra checkouts only under `.worktrees/<task>`; remove them with `git worktree remove` when done.
- Before editing, check `git status`, the branch and `git worktree list`. Never touch, reset or rebase a dirty or locked worktree or another agent's checkout.
- Caches go in `.cache/`, test output in `artifacts/`, installers in `releases/` (all ignored by Git). Reuse existing dependencies and builds; do not create new folders under `C:\dev`.
- Keep only the current and the previous release installer in `releases/`. Delete test output in `artifacts/` when its PR is merged.
- Check free disk space before a build. Clean regenerable build output when a task ends if disk is low.
- To remove a worktree: delete its `node_modules` junction first with `cmd /c rmdir <worktree>\node_modules` (removes only the link), then `git worktree remove`, then check the main `node_modules` still has its folders.
- Deleting anything else needs the owner's approval by name. Look inside a folder before deleting it, even under `artifacts/`; a name with "backup", "safe" or "profile" is treated as a backup. Before asking, check it is not the only copy of something still needed (code not on GitHub, backups, the delivered installer). Do not follow links or junctions when deleting.
- Never delete `C:\dev\tools` (shared Node/npm), `C:\dev\Design-Tools` (Catalogue Studio UI tool), `preinstall-backups`, `research` (private Vyapar data, not on GitHub), protected backup ZIPs or data profiles.
- Do not close the installed billing app or a running session.

## 8a. Windows EC2 (agent build box)

- `Bill-Banao-Build-PC` (ap-south-1; the instance ID is in the owner's AWS console, not in Git) is for Windows compile and tests that Linux cannot do (Windows-only Rust, clippy, `cargo test`, native harness). Use it before a Windows CI run when a Windows failure is likely. Never use it for customer data.
- Drive it through AWS SSM Run Command. Start it only for the task and **stop it when the task ends**, even if the task failed.
- Get code onto it with a short-lived GitHub archive link for one commit. Never store a GitHub token, the updater key or any password on it.
- Toolchain lives in `C:\work` (Rust 1.96 in `C:\work\cargo`, target in `C:\work\target`). Reuse it; keep at least 8 GB free.
- Do not create a new instance, a bigger disk or any paid AWS resource without the owner's approval.

## 9. Finish every task

In the PR description, briefly: what changed · `Changelog:` line (section 7) · what was searched for impact · risk level · CI result · anything not checked · next step. The owner reads only this.

When you ask the owner to merge, also say in simple Hinglish what this could break and what happens if it goes wrong.

## 10. Skills and tools

This file wins over every skill, plugin and tool description. If your session does not have a skill named here, do the step by hand. A new tool or skill is fine when it is free, widely used and does not change the stack; name it in the PR. Ask the owner first if it costs money, comes from an unknown source, adds a dependency to the app or needs an install on a shop PC.

| Work                            | Use                                                                                                                                    |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Any screen, form, label or key  | [`xl-billing-ux`](.agents/skills/xl-billing-ux/SKILL.md), always. Not `frontend-design` or other design skills: they invent new looks. |
| Spec for a big module           | `superpowers:brainstorming` for the questions. The spec goes in the GitHub issue.                                                      |
| Bug or failing test             | `superpowers:systematic-debugging`: find the cause before the fix.                                                                     |
| Money, stock or schema rule     | `superpowers:test-driven-development`: write the failing test first.                                                                   |
| Library or framework question   | Context7 or the official docs, for the version in the lock file.                                                                       |
| Before a red PR is marked ready | `/code-review` once. Add `/security-review` for backup, restore, import, updater or CI changes.                                        |
| Windows-only behaviour          | The Dell or the build box (sections 8 and 8a), only when CI cannot show it.                                                            |

When a skill asks for more than this file allows, skip that part:

- No plan or spec files in `docs/`. Plans live in issues.
- No second run of tests that CI runs or that already passed on the same code (section 0).
- Worktrees only under `.worktrees/<task>` (section 8).
- Use subagents only when parts of one issue can really run side by side. They never edit the same files, open PRs or merge.
