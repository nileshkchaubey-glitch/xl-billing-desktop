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

For setup see [development](DEVELOPMENT_GUIDE.md). Old evidence and audits are in Git history (removed from `docs/` on 11 Dec 2026). Ignored dependencies, build targets, caches, artifacts and reports are local outputs. The standalone item-search benchmark and manual native/PDF test helpers support optional QA.
