# XL Billing Desktop

**[Roadmap and issue index #26](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/26)** · [Open issues](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues) · [Implemented](docs/TASKS.md#implemented) · [Future backlog](docs/TASKS.md#future-backlog)

XL Billing is an offline Windows billing app for small businesses. It uses Tauri 2, React, TypeScript, Rust and SQLite. It supports keyboard-first invoice entry, Sales history and eligible corrections, allocated receipts, statements, A5 printing and local backup and restore.

Start with [engineering rules](AGENTS.md), [verified status](docs/START_HERE.md) and [current work](docs/TASKS.md).

## Local development

On the authorized Dell checkout at `C:\dev\xl-billing-desktop`, use the pinned Windows environment and existing dependencies:

```powershell
. .\scripts\local-native-env.ps1
npm run desktop:dev
```

See the [development guide](docs/DEVELOPMENT_GUIDE.md) for prerequisites and synthetic test modes. [Architecture](docs/ARCHITECTURE.md) explains finance and persistence boundaries. [Owner guide](docs/OWNER_GUIDE.md) covers daily operation. [Release playbook](docs/RELEASE_PLAYBOOK.md) governs installers and customer rollout.

## Safety, QA and deployment

Use only synthetic data for routine verification. Follow the [QA plan](docs/QA_PLAN.md) and [Windows acceptance guide](tests/windows/README.md).
