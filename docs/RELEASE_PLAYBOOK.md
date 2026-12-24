# Release playbook

A release is made only when the owner asks ("release banao"). Many merged PRs go into one release, so the owner tests once. Agents do the technical checks once; the owner does a short check on the customer PC.

## Release types

| Type                             | Who installs           | Gate                                                                                                                                                |
| -------------------------------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Owner's shop                     | Owner                  | Steps below.                                                                                                                                        |
| Known customer (private handoff) | Owner or that customer | Steps below; unsigned is allowed ([owner decision](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/26#issuecomment-7579876440)). |
| Public or mass distribution      | —                      | Not allowed yet. Needs code signing, clean-user lifecycle, off-device recovery proof and a separate owner decision.                                 |

## Agent steps

1. **Version PR** (risk red) from the latest `main` on `release/<version>`: bump `package.json`, the root version in `package-lock.json`, `apps/desktop/src-tauri/tauri.conf.json`, `apps/desktop/src-tauri/Cargo.toml` and the `xl-billing-core` entry in `apps/desktop/src-tauri/Cargo.lock`; write the new version's section in `CHANGELOG.md` from the `Changelog:` lines of the PRs merged since the last release (AGENTS section 7). Leave out lines that a later PR replaced.
2. **Checks run by themselves** on that PR: Quality, and Windows acceptance (the PR touches `src-tauri`). Windows acceptance runs native flows, builds the NSIS installer and checks install, restart and uninstall on synthetic data. Nothing else is run. If a check fails, fix the cause and push once.
3. **Take the tested installer.** Download the `owner-test` artifact of that Windows acceptance run (installer + `SHA256SUMS.txt`; kept for 3 days). This exact file is what the owner gets; do not build another one. Only if the artifact is missing (expired or upload quota): build once on the Dell from the same commit (`npm run tauri -- build --features desktop --config src-tauri/tauri.windows-beta.conf.json`), then install and restart it once on a Dell synthetic profile.
4. **Upgrade check, only if the release has a schema migration:** on the Dell synthetic profile, install over the previous release and confirm the same data opens after restart.
5. **Owner approves and the version PR is merged.** Create a draft GitHub Release `v<version>` with the CHANGELOG notes, commit SHA, installer SHA-256, "unsigned", and a short "not checked" line (for example printer, pendrive, real DPI). Put the installer in `releases/<version>/` on the Dell and remove releases older than the previous one.
6. **Send the owner** the installer, its SHA-256, what is new and the checklist below.
7. **Dell first (if the owner wants).** The Dell has the app with test data only. The agent may install the tested installer over the previous version there after making entries, and compare every table before and after. After publishing, test the automatic update on the Dell (previous version → Update ready → Back up and install) before the customer presses Update. Before any update, Backup Now must work: a missing backup folder stops the update.

Never rebuild or change an installer after it was given to the owner. Fix problems with a new version.

## Owner checklist (about 15 minutes, on the customer PC)

1. **Backup.** Settings → Backup & Restore → Backup Now. Wait for "Backup saved and checked". Copy that backup folder to a pendrive or another PC as well.
2. **Write down** (a phone photo is fine): next bill number (Settings → Bills; in 0.2.0 Settings → Invoices), number of invoices and total sales today, number of receipts and total received today, total outstanding (Who has to pay (Outstanding) report), To pay (Who I have to pay report) and Stock value (Stock Summary report).
3. **Check the file.** In PowerShell: `Get-FileHash <installer>`. It must match the SHA-256 the agent sent. If not, stop.
4. **Install.** Close the app and run the installer. Windows may say "unknown publisher" because the app is unsigned; only after step 3 matched, choose More info → Run anyway. If Windows blocks it with no Run option, stop and tell the agent; do not change Windows security settings.
5. **Compare.** Open the app; every value from step 2 must be the same. Open one existing invoice and print it on A5. For 0.3.0 also print one Sale list and one Party statement on A4: their print is new. Do not create test invoices on live data.
6. **Use it** for normal billing and try the new features from the release notes.
7. Tell the agent "release OK" or what went wrong. The agent then publishes the GitHub Release.

If any value in step 5 differs: **stop billing**, do not delete or restore anything over the live data, and tell the agent. Recovery always goes into a separate copy (see [BACKUP_AND_RESTORE](BACKUP_AND_RESTORE.md)).

## Rules

- Only the owner or customer installs on shop or customer PCs. Agents never operate them or their data.
- An older app must never open a newer database.
- Checks that were not done are written as "not checked" in the release note, never as passed.
- App updates: after "release OK", run `scripts/publish-update.ps1` on the Dell with the same tested installer. It signs it with the updater key (version-bound), deploys installer + `latest.json` to `xl-billing-updates.nileshk-chaubey.workers.dev` (main) and `xl-billing-updates.pages.dev` (backup; blocked by some Indian providers). PCs on an updater-capable version then see "Update ready"; PCs on 0.1.14 or older need one manual install first.
- Old release evidence: [0.1.12 and 0.1.13 records](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/blob/8bf1ca4fce3d8e57d5e1d254d3341b4004266b4a/docs/RELEASE_0113_ACCEPTANCE.md), [old playbook](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/blob/8bf1ca4fce3d8e57d5e1d254d3341b4004266b4a/docs/RELEASE_PLAYBOOK.md).
