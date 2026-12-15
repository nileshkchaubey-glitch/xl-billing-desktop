# Security policy

XL Billing is an offline Windows billing app. Business data stays in a local SQLite database on the user's PC. The app goes online only to check for signed app updates.

## Supported versions

| Version         | Security fixes              |
| --------------- | --------------------------- |
| 0.1.17 (latest) | Yes                         |
| Older           | No. Update to 0.1.17 first. |

## Report a problem privately

- Do not open a public issue, pull request or discussion for a security problem.
- Use GitHub private reporting: **Security → Report a vulnerability** on this repository ([direct link](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/security/advisories/new)).
- Include the app version, Windows version, steps to reproduce and what an attacker could do.
- Use made-up test data only. Never send real customer data, database files, backups, keys or passwords.

We reply within 7 days and keep you updated until it is fixed. Fixes ship as a signed app update. Tell us if you want to be credited.

## What matters most

- **Money and stock**: saving or changing invoices, payments, allocations, numbering or stock without the app's checks.
- **Data loss**: corrupted or lost data, backup and restore problems, an older app opening a newer database.
- **Updates**: installing an update that is unsigned, for a different version, or without a checked backup first.
- **Local data**: other Windows users or apps reading the database or backups.
- **This repository**: keys, passwords or customer data in Git history, issues, logs or release files.

## Not in scope

- Attacks that need the attacker to already control the same Windows account or an administrator account.
- The Windows SmartScreen warning for the unsigned installer. Installers are given privately by the owner to known customers.
- Problems in development-only tools that are not shipped in the Windows app.

## How the project stays safe

- Updates are signed with an updater key that is never stored in Git, are bound to their version, and install only after a checked backup.
- Rust owns all saved money math. Database writes use transactions, and database changes are additive.
- Secret scanning with push protection, Dependabot alerts and CodeQL code scanning are on. `main` is protected and changes go through pull requests with CI checks.
- Tests and examples use synthetic data only.

Rules for contributors and AI agents: [AGENTS.md](AGENTS.md) and [DECISIONS](docs/DECISIONS.md).
