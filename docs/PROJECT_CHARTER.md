# Project charter and instruction precedence

The owner asked on 15 October 2026 to read the entire attached master blueprint and implement Phase 0 and Phase 1A. The retained original is [the master blueprint](reference/XL_BILLING_CODEX_MASTER_BLUEPRINT.md).

The owner's direct updated request supersedes its old repository instructions:

1. Build the new Tauri 2 / React / TypeScript / Rust / SQLite application in `nileshkchaubey-glitch/xl-billing-desktop`, intended to be private.
2. `billing-2` is strictly read-only source reference for business rules, workflows, and test scenarios. `Xl-billing` is also read-only. No code, data, or configuration may be changed in either.
3. Implement only Phase 0 and Phase 1A first, using specialized agents and synthetic test data. Do not deploy, merge, migrate real data, or expand into Phase 1B without approval.

The existing selected `xl-billing-desktop` checkout was empty and unborn. Remote Git reads work but the GitHub API was blocked by network policy during initial inspection. Repository privacy, remote writes, repository creation and draft PR creation must therefore wait until API access can verify the exact target and privacy. Code can be built and tested locally on `feature/desktop-billing-phase1a` without those writes. A differently named public repository is not an acceptable substitute.

This milestone is a test-profile preview. It has no production switchover or legacy import. Phase 1C backup/restore and Windows installer/print acceptance are required before considering live business use.
