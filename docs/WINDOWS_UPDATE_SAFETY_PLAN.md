# Update safety

App updates use the official Tauri updater (issue [#25](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/25)), live since 0.1.16. Release steps are in the [release playbook](RELEASE_PLAYBOOK.md).

## How an update stays safe

1. Every update is signed with the updater key and bound to its version. The app refuses an unsigned or wrong-version file.
2. The key stays only on the Dell and in the owner's backup. It is never in Git, issues or prompts.
3. The app saves a checked backup first. If that fails, nothing is installed.
4. Normal billing works offline.
5. Migrations are additive. An older app must never open a newer database.
6. Only the owner publishes an update, after the tested installer passed on the Dell. Publishing is `scripts/publish-update.ps1`. One customer updates first, the others after a day.
7. App Updates never shows the installer pages. The installer file run over an older version can show a box "Delete the application data": a tick there deletes all data at once, without a second question.

## Not verified yet

- The first real automatic update (0.1.16 to 0.1.17) ran on the Dell with test data on 15 Dec 2026 ([#80](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/80)). If the saved backup folder is missing, the update stops and data stays unchanged; since 0.2.0 the message names the folder ([#82](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/82)).
- 0.2.0 to 0.3.0 with App Updates ran on the Dell with test data on 24 Dec 2026: every old record and total was the same. Not verified: the customers' own PCs and data.
- Authenticode (publisher) signing is not done. Unsigned installers are allowed only for known customers, delivered privately by the owner.

## Old custom updater

An earlier custom updater (`update-preflight` and `update-transport` features) was never enabled in any build. It was removed in [#42](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/42). Its design notes stay in Git history.
