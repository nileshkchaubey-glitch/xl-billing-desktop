# Live project context

Use Project Settings for the stable entry instructions and [AGENTS](../AGENTS.md) for repo rules. Read [START_HERE](START_HERE.md), [TASKS](TASKS.md) and [RELEASE_PLAYBOOK](RELEASE_PLAYBOOK.md) from the relevant revision. Find other guidance in the [documentation index](DOCUMENTATION_INDEX.md).

## Verify live sources

- GitHub main owns published code and docs. Resolve its exact commit and check live Issues, pull requests and Actions when reporting their current state.
- The canonical Dell checkout at `C:\dev\xl-billing-desktop` owns local edits, branches, worktrees and native evidence. Verify it before Dell work and compare its HEAD with live GitHub main.
- Project uploads and old handoffs are historical references. Current context comes from live reads, with zero recurring uploads. Mark an unavailable source or unverified claim explicitly.

## Close out within the approved task

Record the verified baseline and linked checks in [START_HERE](START_HERE.md). Record approved work, remaining decisions and live issue links in [TASKS](TASKS.md). Add meaningful user-visible changes under Unreleased in the [changelog](../CHANGELOG.md). Update relevant docs in the task's own change and report test evidence against the tested revision. Keep publishing and issue actions within the owner's authorization.

The owner selected in-task documentation updates. Reads and updates run during approved work without a background publishing bot.
