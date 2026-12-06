# Repository map

| Path                                                                       | Use                                                                                                                               |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| [apps/desktop/src/app](../apps/desktop/src/app/)                           | Application composition and navigation.                                                                                           |
| [apps/desktop/src/features](../apps/desktop/src/features/)                 | Invoice editor, Sales, receipts, masters, reports, dashboard, settings, legacy history and Recycle Bin.                           |
| [apps/desktop/src/components](../apps/desktop/src/components/)             | Shared controls and keyboard lookup.                                                                                              |
| [apps/desktop/src/design-system](../apps/desktop/src/design-system/)       | Screen styles and independent print rules.                                                                                        |
| [packages/contracts](../packages/contracts/)                               | BillingApi, DTOs, money and quantity transport.                                                                                   |
| [apps/desktop/src-tauri/src](../apps/desktop/src-tauri/src/)               | Tauri commands, Rust domain/application/infrastructure and workspace orchestration.                                               |
| [apps/desktop/src-tauri/migrations](../apps/desktop/src-tauri/migrations/) | Numbered additive SQLite migrations.                                                                                              |
| [scripts](../scripts/)                                                     | Development environment, synthetic bridge and check entry points.                                                                 |
| [tests](../tests/)                                                         | Architecture, browser and native acceptance. Rust integration checks live in [src-tauri/tests](../apps/desktop/src-tauri/tests/). |
| [docs/archive](archive/)                                                   | Dated evidence and historical decisions.                                                                                          |

For setup and active branch context, see [development](DEVELOPMENT_GUIDE.md) and [status](START_HERE.md). Ignored dependencies, build targets, caches, artifacts and reports are local outputs. The standalone item-search benchmark and manual native/PDF test helpers support optional QA.

## Dell workspace layout

Canonical checkout stays at C:/dev/xl-billing-desktop. For new XL Billing work, use project-specific subdirectories: _worktrees/xl-billing-desktop/<task>, _artifacts/xl-billing-desktop/<date-task-sha>, _cache/xl-billing-desktop/<tool>, _releases/xl-billing-desktop/<version-sha>, _archive/xl-billing-desktop/<date-task> and _temp/xl-billing-desktop/<task>. Keep existing tools paths, repo-relative outputs, other projects and live data untouched. The separate local workspace-organization branch at f0f2bdf records the earlier review-only inventory and policy; preserve its work.

Verified relocation on 4 December 2026, main 3f5c34c:

| Former C:/dev path                 | Current path relative to C:/dev                         | Preserved HEAD     |
| ---------------------------------- | ------------------------------------------------------- | ------------------ |
| xl-billing-ui-option3              | _worktrees/xl-billing-desktop/ui-option3                | cadf3bf            |
| xl-billing-keyboard-main-123def3   | _worktrees/xl-billing-desktop/keyboard-main-123def3     | 123def3 (detached) |
| xl-billing-quick-create-acceptance | _worktrees/xl-billing-desktop/quick-create-acceptance   | 49c3388            |
| 12 XL WP2–WP5 .b64 fragments       | _archive/xl-billing-desktop/20261121-transfer-fragments | Byte-identical     |

Used normal git worktree move, without force or deletion, after checking clean state, ancestry, active ownership, destination and references. Verified all 2,093 retained artifact hashes and 12 fragment hashes plus registered HEAD/branch and clean status. Local old/new map with SHA-256 manifest: C:/dev/_archive/xl-billing-desktop/20261204-layout-checkpoint/path-map-and-hashes.json (do not publish private artifact details). Root XL directories 21 to 18, loose XL .b64 files 12 to 0. Same-volume organization does not reclaim storage. All 23 registered worktrees retained. Five locked archives, active updater and CI worktrees, dirty installer worktree, and referenced evidence remain in place; installer-navigation-fix contains reparse points and was not moved. The other project's Git processes were not interrupted. Further relocation is a separate verified batch after updater closeout. Never use Explorer cut/paste for registered worktrees or force relocation of a dirty/locked/reparse-point workspace. Recheck source and path consumers; preserve historical evidence and record path mapping.
