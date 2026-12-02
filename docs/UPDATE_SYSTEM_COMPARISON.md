# Automatic update system comparison

Source review: 2 December 2026. Main baseline 3f5c34c30ff1c5307540244e724a053b0a6b299e. Development only, not release or activation authority.

| Capability            | Dell prototype 0f16b8b                                                                                                           | Claude policy 05f6089                                  |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Trust                 | Detached descriptor and installer Minisign verification, app/channel/platform identity, HTTPS origin, version-bound signed bytes | Requires signature text; no cryptographic verification |
| Schema                | Same schema 11 bridge only                                                                                                       | Permits higher schema; rejects downgrade               |
| Transport             | Opt-in bounded HTTPS feed and fresh nonce-bound release approval; no production endpoint                                         | Host allowlist and manifest parser, no network         |
| Consent               | Expiring one-time native offer ID, synthetic Settings preview                                                                    | Not implemented                                        |
| Backup                | Exclusive workspace guard, verified snapshot, durable pending restart checkpoint in prototype                                    | Pure backup-age and idle policy                        |
| Disk and ordering     | No standalone disk-budget gate or full ordered handoff model                                                                     | Conservative size budget and stage ordering            |
| Installation/recovery | Production coordinator, installer handoff and completed recovery remain missing                                                  | No actual installer or durable journal                 |

The Dell prototype is based on cadf3bfb46466d7a8503e73af6355dd97402717c and mixes updater work with older app/UI changes. Do not merge wholesale. Preserve both source refs. Claude historical evidence: 23 policy tests and Clippy on Rust 1.97.0 (not pinned); no Windows/hosted verification. Dell historical source documents signed fixture, native consent, backup and checkpoint tests; these results apply only to the old prototype, not the integration branch.

## Selected integration

Use the Dell signed descriptor, strict version/schema checks, offer identity, live release control and verified snapshot as the intended architecture. Do not import Claude's competing unsigned manifest parser or loosen the schema rule. Port the complementary disk and handoff ordering policy into domain/update_policy.rs using existing dependencies only.

The new pure policy defaults to disabled and refuses unknown evidence, schema changes, unverified artifacts, mismatched consent, missing fresh approval, busy workspace, unsaved drafts, missing fresh backup or separate recovery copy, zero sizes and arithmetic overflow. Budget is two installer copies plus three database copies on a single volume; native per-volume checks are still needed. The handoff-ready transition requires all facts again after verification and backup. It is an in-memory model, not a durable journal or installation authority. Native code must collect facts under exclusive ownership; do not trust UI booleans or timestamps alone.

## Verified integration evidence

Dell, Rust 1.96.0, locked offline cargo: code commit `30af72d28f956797313d8869e251bf505a800071` (tested working-tree source identical to commit). Focused update-policy tests 8/8, Rustfmt, Clippy -D warnings, architecture tests 19/19 and 81 TypeScript module/Rust domain boundary checks PASS. No installer build, Windows native preview, hosted CI or owner acceptance run on this integration. Existing prototype evidence is historical only.

## Signed verifier integration (2 December 2026)

Code commit `d4b6fe5f1ced633d266cb7294ae84e7fb16282cf` tested on Dell, pinned Rust 1.96.0: two verifier unit tests and seven signed-fixture integration tests PASS; Clippy -D warnings, no-default-feature compilation, default dependency isolation, architecture 19/19 and 81 module/domain boundaries PASS. All six synthetic fixture Git blob hashes match the original prototype exactly. Source-level checks against main confirm all React, migrations, application, infrastructure, workspace, commands, contracts and Tauri app configuration paths are unchanged. Optional `minisign-verify` 0.2.5 and already-locked `semver` 1.0.28 only; no unrelated lockfile updates. The missing cached Minisign crate was retrieved through the normal Cargo registry with the locked checksum. No production key, endpoint, HTTP transport, installer execution or app wiring. Dependency advisory audit, native UI and installer acceptance, hosted CI and owner acceptance were not performed. The verifier authenticates signed metadata and bytes, not Windows publisher identity or installation readiness.

## Bounded transport and release-control integration (2 December 2026)

Code commit `5c7c9a7e7c8dddf4a09c8ed83926083507d28e88` tested on Dell, Rust 1.96.0: 15/15 verifier and transport unit tests and 7/7 signed-fixture tests PASS, Clippy -D warnings, Rustfmt, default library compile and default dependency isolation, architecture 19/19 and 81 TypeScript/Rust module boundaries PASS. Current React, financial application, migrations, infrastructure, workspace, commands, IPC contracts and Tauri configuration paths match main. Reqwest 0.13.5 was already locked; the optional update-transport feature adds native TLS and 14 related lockfile packages with no existing version/checksum changes. The ordinary no-default-feature core graph excludes Reqwest and Minisign.

The native library uses HTTPS, no redirects, no automatic retries, no proxy or automatic decompression, three-second connect timeout, eight-second feed/control deadline and 120-second download deadline. Metadata/control bodies require no-store and have 20 KiB/4 KiB caps; descriptor and signature limits remain in the signed verifier. The release-control request sends only the channel and a new UUID nonce; response must match that nonce, channel, version and exact descriptor hash and must not be paused or revoked. Feed requests send only channel and installed version. Download requires a fresh release approval, HTTP 200, signed byte limit (at most 32 MiB), identity encoding, exact byte count, SHA-256 and cryptographic signature. It produces an opaque in-memory artifact tied to the verified release; no file is written or executed. Approval is not cached and must be obtained again immediately before future installer handoff.

This is a development-only client and synthetic parser/policy/byte verification, not an end-to-end network acceptance result. No production host, release key, requests, scheduler, Tauri commands, UI, workspace writes or installer execution were added. Actual HTTPS server behavior, certificate rejection, stalled/interrupted downloads and runtime deadlines still need controlled endpoint tests. OS-native TLS trust is used; no proxy support is an intentional conservative restriction that may prevent updates on some networks. The approval response relies on authenticated HTTPS plus the nonce and release identity, not a separate signed control response. Dependency advisory and cross-platform transport checks remain pending. No hosted CI, native installer or owner acceptance on this checkpoint.

## Remaining development gates

1. Signed verifier and fixtures selectively ported; strict DNS HTTPS origin, canonical versioned filename, signature bounds and exact descriptor identity. Bounded feed, release approval and in-memory verified download implemented; synthetic replay and revoked-offer checks PASS. Next implement expiring one-time consent and native coordination; controlled HTTPS and network-failure acceptance pending.
2. Wire consent, draft/backup ownership, real disk budgets and release recheck into one native coordinator. Verify separate-copy recovery, no writes after snapshot and durable restart checkpoint.
3. Implement and test installer handoff/restart reconciliation in a disposable Windows environment only after the applicable approvals. No success based on process exit alone.
4. Separate signing, hosting and activation decisions. No production network, keys, installer launch, schema changes or live billing in this batch.

See [Windows update safety plan](WINDOWS_UPDATE_SAFETY_PLAN.md), [issue #25](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/25), [Claude source](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/commit/05f6089e86faaf0b3a3563e8b53372a6a49ddd1d) and [QA plan](QA_PLAN.md).
