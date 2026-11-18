# Architecture

The Windows app is offline by default. The frontend calls typed native commands. Rust owns persisted billing and SQLite is the local ledger.

```text
React / TypeScript → BillingApi DTOs → Tauri IPC → Rust domain and services → SQLite
```

| Layer                                                                                                              | Responsibility                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| [Frontend](../apps/desktop/src/)                                                                                   | Keyboard workflows, form state, navigation, previews, print layout and accessible presentation.                    |
| [Contracts](../packages/contracts/index.ts) and [native adapter](../apps/desktop/src/services/billing-api.ts)      | Typed requests and responses. Represent money as decimal-string paise and exact quantities as canonical strings.   |
| [Native commands](../apps/desktop/src-tauri/src/commands.rs)                                                       | Validate inputs and route commands to the active workspace/backend.                                                |
| [Rust domain](../apps/desktop/src-tauri/src/domain/) and [application](../apps/desktop/src-tauri/src/application/) | Calculate totals, validate quantity and allocations, issue serials, handle safe replay and preserve audit/history. |
| [SQLite infrastructure](../apps/desktop/src-tauri/src/infrastructure/)                                             | Transactional storage, migration registry, immutable snapshots and checked repository queries.                     |

## Invoice and recovery

Entering a draft reserves no invoice number. Issue validates the request and writes sequence, invoice snapshots, optional initial receipt, audit and draft update in one transaction. Printing uses the saved snapshot. See [financial decisions](DECISIONS.md) and [data model](DATA_MODEL.md).

Local backup produces a verified snapshot and manifest. Restore stages a new profile and switches only on explicit selection. Workspace generation protects command routing across a switch. See [Backup and Restore](BACKUP_AND_RESTORE.md).

## Testing and packaging

The synthetic Rust bridge is a separate test entry. Windows acceptance runs a native Tauri/WebView2 test build in an isolated profile. The normal desktop build excludes test-only commands. The [repository map](REPOSITORY_MAP.md) routes implementation and [QA](QA_PLAN.md) routes verification.
