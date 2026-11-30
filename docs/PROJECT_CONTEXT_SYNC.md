# Live project context

Project Settings contains the short entry instructions; [AGENTS](../AGENTS.md) is the repository engineering policy. Read [START_HERE](START_HERE.md) and relevant [TASKS](TASKS.md), [RELEASE_PLAYBOOK](RELEASE_PLAYBOOK.md) or [QA_PLAN](QA_PLAN.md) at the start of a coherent batch, not every sub-step. Find other guides in the [documentation index](DOCUMENTATION_INDEX.md).

- GitHub main owns published code and docs. Resolve its exact SHA and relevant live Issues, PRs and Actions when available.
- Dell `C:\dev\xl-billing-desktop` owns active local edits, branches, worktrees and native evidence. Verify before local work; compare with GitHub when reachable. Recheck only when source, ownership or task changes.
- Historical uploads and old handoffs are not live state. If either source is unavailable, mark the affected portion UNVERIFIED and continue independent safe tasks. Never overwrite unseen local work.
- Complete the approved batch autonomously; record the result, tested SHA, pending gates and linked evidence in START_HERE, TASKS and CHANGELOG as relevant. No recurring uploads, background bot commits or unnecessary CI.
