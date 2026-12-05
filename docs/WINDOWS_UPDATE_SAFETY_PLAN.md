# Windows update safety plan

Development approved; activation HOLD. See [source comparison](UPDATE_SYSTEM_COMPARISON.md). Current release authority is in the [release playbook](RELEASE_PLAYBOOK.md). Owner approval is required for version changes, signing, dependency/configuration, hosting and activation.

## Implementation stages requiring later authorization

1. Freeze an increasing consistent SemVer, source/toolchain, schema/ledger and artifact hashes. Keep normal release binaries independent from test features. Retain prior compatible packages.
2. Separate Authenticode publisher trust from Tauri updater signing. Protect keys, recovery and rotation. Verify actual distribution and Windows trust behavior.
3. Require explicit checks and narrow Rust-owned install authority. Verify signatures, HTTPS metadata, target architecture, increasing version and compatible schema. Keep normal billing offline.
4. Finish pending saves, preserve or resolve drafts, acquire workspace/process ownership and verify independent backup before exit/install. Journal the attempt and retain source/data identity. Refuse if backup or quiescence fails.
5. Use additive schema changes. Preserve financial data, snapshots and ledger. After migration, recover via a compatible verified copy or higher-version repair. Keep original data intact and reconcile intervening writes.
6. Verify interrupted download, invalid signature, disk/runtime failure, concurrency, migration rollback and restart in a disposable Windows VM. Retain reproducible compatible offline artifacts.

## Current development boundary

The opt-in `update-preflight` verifier is integrated and locally tested on the current source baseline. Only synthetic signed bytes and trusted configuration inputs are accepted in tests. Opt-in bounded HTTPS feed, release control and verified in-memory download are implemented; no actual endpoint or network acceptance, native consent, production key or installer is enabled. The [comparison](UPDATE_SYSTEM_COMPARISON.md) records exact source and test evidence. Native consent and same-volume backup/recovery preview are integrated in the opt-in library, with saved-draft refusal and retained workspace/backup locks. Synthetic-only Settings/IPC preview and workspace-volume disk gate verified with Windows unit tests; no production runtime wiring. Opt-in startup refusal and synthetic durable checkpoint/readback verified. Publication is test-only; normal feature-disabled binaries do not enforce it. Read-only same-schema reconciliation of verified standalone snapshots is implemented and tested across 29 tables. Synthetic native job reservation now covers queued database, detached cloud/restore, profile switch and startup/scheduled backup jobs; guarded preview reconciles the verified copies under existing PDF/workspace/backup guards. A test-only synthetic handoff/restart assessment now verifies exact retained checkpoint and fixture target identity and reconciles a new read-only-source snapshot; no real restart or clearance. Opt-in Windows desktop process ownership now uses an exclusive workspace-folder handle retained across database lifetime and verified restored-workspace switching. Actual child-process contention tests PASS. Old/default binaries and external writers are not covered; ownership transfer across installer restart remains pending. Full editor/other print jobs, installer-volume capacity, independent recovery, authenticated installed-target identity, durable protected handoff and authorized clearance remain separate gates.

## Activation gate

Require independently verified candidate signing and clean install, normal shortcut, restart, separate recovery, higher-version upgrade, uninstall/reinstall and owner DPI/printer/storage acceptance. See the [original proposal](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/blob/a9867b9332181ab6003214385e8e83a397036810/docs/WINDOWS_UPDATE_SAFETY_PLAN.md).
