# Live project context

Use Project Settings for stable entry instructions and [AGENTS](../AGENTS.md) for authoritative repository operating rules. Read [START_HERE](START_HERE.md), [TASKS](TASKS.md) and [RELEASE_PLAYBOOK](RELEASE_PLAYBOOK.md) from the relevant revision. Reuse those reads within an unchanged batch; read [QA_PLAN](QA_PLAN.md) for test selection and other guidance only as relevant. See the [documentation index](DOCUMENTATION_INDEX.md).

## Verify live sources

- GitHub main owns published code and docs. Resolve its exact commit and check live Issues, pull requests and Actions when reporting their current state.
- The canonical Dell checkout at `C:\dev\xl-billing-desktop` owns local edits, branches, worktrees and native evidence. Verify it before Dell work and compare its HEAD with live GitHub main.
- Project uploads and old handoffs are historical references. Current context comes from live reads, with zero recurring uploads. Mark an unavailable source or unverified claim explicitly.

## Close out once per coherent approved batch

Record the verified baseline and linked checks in [START_HERE](START_HERE.md). Record approved work, remaining decisions and live issue links in [TASKS](TASKS.md). Add meaningful user-visible changes under Unreleased in the [changelog](../CHANGELOG.md). Update relevant docs in the task's own change and report test evidence against the tested revision. Keep publishing and issue actions within the owner's authorization.

The owner selected autonomous completion of approved batches, local-first risk-based testing and in-batch documentation updates. Reads and updates run during approved work without a background publishing bot; no repeated uploads or routine approval requests. Preserve live billing and parallel work. Follow the separate internal and commercial release gates.
