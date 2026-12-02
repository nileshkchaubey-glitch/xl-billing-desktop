# Automatic update system comparison

Purpose: compare the two update designs side by side and choose one. Nothing here activates updates, creates signing keys or touches a live device. See the [update safety plan](WINDOWS_UPDATE_SAFETY_PLAN.md) for the staged requirements.

|                | Design A: `feature/auto-update-safety-core`                                                | Design B: Dell `feature/windows-updater-preflight`                                                                                                            |
| -------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Where it lives | This repository branch, pure Rust in `domain/update_policy.rs`                             | Dell checkout only (not on GitHub when checked)                                                                                                               |
| Status         | Safety policy done and unit tested (23 tests). No UI, no downloader, no installer handoff. | Reported by the ChatGPT audit as signed-metadata checks, update UI preview, draft protection and pre-update backup preview. Not independently inspected here. |
| Activation     | Off by default; empty host allow-list refuses everything                                   | Reported not activated                                                                                                                                        |
| Branch size    | Two source files plus docs                                                                 | Reported 80 files and 9 updater commits, with older UI changes mixed in                                                                                       |

## What Design A already enforces

- Feed size limit, strict `MAJOR.MINOR.PATCH` versions (no pre-release), numeric ordering.
- HTTPS only, approved host list, no embedded credentials, no numeric addresses.
- Installer size and SHA-256 must match after download.
- Refuses same-or-older versions and any update that would lower the data format.
- Publisher emergency halt, withdrawn versions, and a minimum starting version.
- Pre-install gate: idle workspace, no unsaved drafts, verified backup newer than the latest write, enough disk space.
- Attempt journal stages: the installer stage cannot be reached before download, verification and backup.

## Not done in Design A (needs later approval or a Windows machine)

- Cryptographic publisher signature verification (to be done by the Tauri updater layer; the policy only requires a signature to be present).
- Network download, installer handoff, restart and recovery.
- UI, IPC contract and application-layer wiring of real backup/draft facts.
- Signing key, hosting location and private feed. These are owner decisions.
- Disposable Windows VM checks for interrupted download, bad signature, disk failure, migration rollback and restart.

## How to compare

1. List which of the six stages in the safety plan each design covers.
2. Run each design's own tests; compare the failure cases covered (bad hash, bad signature, downgrade, interrupted download, busy workspace, missing backup).
3. Check that the update can never start before a verified backup newer than the last write.
4. Prefer the smaller change set that keeps billing data safe. Merge selectively; do not merge Design B's whole branch because it contains unrelated older UI work.
5. Keep activation OFF until signing, hosting and a disposable-VM acceptance run are approved.

Evidence for Design A: `cargo test --lib update_policy` passed 23/23 and clippy `-D warnings` was clean on Rust stable 1.97.0 (the repository pins 1.96.0, which could not be installed in the review sandbox). No hosted CI, Windows or architecture-script run yet.
