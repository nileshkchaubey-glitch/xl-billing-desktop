# Tauri-signed Windows updater pilot (QA only)

Owner approved implementation and isolated QA on 10 December 2026. This does not approve production activation, public/customer delivery, a Windows trust exception, or a change to the verified manual handoff. This branch is stacked on Draft PR #33; keep pilot changes separate from the Reports candidate.

## Trust contract

- The standard updater keeps its existing signed descriptor, package authentication, and pinned Windows Authenticode publisher requirement. It remains disabled. Never fall back from a Windows publisher rejection into the pilot.
- The pilot QA verifier is compiled only with `update-pilot-qa`; it has no installer launch path, renderer command, runtime endpoint, production keys, or customer enablement. Its reserved channel is `tauri-pilot-qa`. The installed pilot would need independently provisioned native trust configuration and a separately verified, owner-installed bootstrap if the current app lacks those pins.
- The v2 descriptor uses an independently pinned release metadata key. The exact package requires another pinned Tauri signing key and a signed version matching the approved release. The descriptor binds application, channel, platform, strictly newer SemVer, supported schema 11, canonical same-origin HTTPS URL, byte count, SHA-256, source commit, and expected successor executable/uninstaller hashes. Claimed source is authenticated metadata, not independent proof that the build came from that commit; retain build provenance and exact hashes.
- Preserve native HTTPS certificate/hostname validation and the existing no-redirect, bounded download policy. Retain a fresh signed, nonce-bound release authorization immediately before installation, plus the deny-by-default emergency stop. Do not expose keys, workspace identifiers, or billing data in the update feed.
- Keep private signing material offline with a protected recovery copy. Plan rotation from already trusted keys before provisioning. A compromised or lost key is not fixed by accepting an untrusted feed-provided key; pause updates and use a separately verified bootstrap as needed.
- Tauri signatures do not confer Windows publisher identity or remove OS warnings. Preserve SmartScreen, Smart App Control, and organization policy; cancel/stop on any block, no silent mode or Windows trust changes. Signing itself has no certificate fee. Hosting/access and disposable Windows test capacity are separate.
- Never replace the old v0.1.14 bytes under their release version. A staged successor needs its own newer version and exact release provenance. Test fixture version labels are not production release assignments.

## Implementation/QA boundary

The disposable fixture runner uses the installed Tauri CLI to sign **inert text**, independently sign the v2 descriptor, exercise role swaps, verify the same bytes under the correct pins and reject wrong channel, tamper and a non-newer version. It generates only throwaway local keys and never executes the fixture. Run `tests/windows/tauri-pilot-preflight.ps1` with the existing installed project dependencies and cached Rust crates; it is not Windows installer lifecycle evidence.

Before any native pilot install can be admitted:
1. Gate a separate native install path on pinned pilot trust, exact approved NSIS invocation and peak disk capacity, consent, and fresh release authorization. Reopen and pin the authenticated bytes and constrain all installer arguments. Do not use Tauri's unconditional Windows exit as the ownership handoff.
2. Maintain the existing independent physical recovery copy, consistent SQLite backup, reservation and persistent no-write fence across close, interrupted launch, restart and recovery. Authenticate the receiving helper and successor, check the actual package, running executable/uninstaller, profile and database identities, then reconcile integrity, schema and financial totals before any clearance. Reject unverified recovery or an unexpected process and keep a verified manual recovery path.
3. Qualify exact NSIS successors on isolated Windows with default protections, separate recovery media, observable refusal/cancellation, and real interruption and restart cases. If normal Windows policy rejects a package, record the result and keep the pilot disabled. Prove ordinary shortcuts and alternate cooperating startups cannot reopen for writes during a pending handoff. Existing Reports and manual installer evidence are separate.

References: [Tauri updater](https://v2.tauri.app/plugin/updater/), [Windows reputation and trust](https://learn.microsoft.com/windows/apps/package-and-deploy/smartscreen-reputation), [updater Issue #25](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/25).

Dell QA, 10 December 2026: Tauri CLI 2.12.3 fresh-key preflight PASS (1 focused case with independent signer-role and tamper assertions); v1 package verification compatibility PASS (1 focused case in the combined feature build). No install, restart, physical restore, web feed rollout, or customer activation attempted. Dell inventory reported one onboard SATA disk and no independent recovery media available.

## Follow-through: signed successor files (10 December 2026)

The pilot target verifier now refuses separately signed executable metadata that conflicts with the release descriptor’s executable hash. The uninstaller byte verifier checks the same release’s uninstaller hash and bounded size. On Dell, the **new** focused Tauri CLI fixture passed: matching successor and uninstaller accepted, mismatched and empty uninstaller refused, and validly signed conflicting target metadata refused. Rustfmt passed. The earlier preflight success was reused. No installer ran and no runtime handoff, file-handle continuity, or restart clearance is enabled by this proof.

Owner deferred **physical USB acceptance**, not the runtime independent recovery requirement. No additional backups of the disposable Dell workspace were made. The Reports-only NSIS QA candidate is a separate build from PR #33 without pilot features; do not confuse it with a revised combined installer or an approved customer release.

## Follow-through: native read-only successor identity (10 December 2026)

The feature-gated pilot adapter now requires the verified download and signed target to originate from the same authenticated release object. It requires the exact compiled successor version and a matching independently approved native source-commit pin. It reuses the standard Windows current-user registry/directory and ownership resolver, retains the installed executable and uninstaller read-only handles, requires both signed hashes and verifies the executable length. It only reports identity; it does not launch files, replace the publisher gate, transfer ownership or clear a fence.

Dell Rust 1.96.0: the new exact locked/offline native fixture passed on code commit 97358a74cfb44670cd7f2dddd6c42126c3a3bdc1 with desktop, test-support, update-transport and update-pilot-qa. It verified the exact pair and denied concurrent writes while the handles were held, and refused an unsigned-pilot-ineligible standard release, separate release objects, wrong or missing source pins, wrong versions and a mismatched uninstaller. The fixture used the retained v1 signed bytes with synthetic pilot identity injected only in the test; the earlier real two-key Tauri CLI cases were not rerun. Rustfmt and Git whitespace checks passed.

Native successor launch, continuous transfer of workspace ownership, a real isolated installation/restart, independent physical recovery, and post-restart reconciliation/clearance remain UNVERIFIED. No customer data, installer, activation, trust policy or GitHub Actions changed.
