# Windows 0.1.1 installer lifecycle acceptance

20 October 2026. Branch `feature/ui-redesign`; starting verified HEAD `29b4f604e48e347ef61bf19719af4a0622829c5c`. **Installation tests remain BLOCKED. No installer, application, upgrade or uninstaller was executed in this check.** Existing source, profiles, financial evidence and both reference folders are unchanged.

## Fresh environment check

Read-only inspection at **17:17:17 UTC / 22:47:17 IST** found:

- Current account is neither a dedicated QA account nor an administrator.
- Local-account enumeration succeeded: **no `xl-billing-qa` or supported suffixed QA account exists**.
- Windows Sandbox executable is absent. Hyper-V inventory is denied to this account; this does not prove that no VM exists.
- No VirtualBox/VMware command tool was found in the inspected standard installation paths. No accessible, disposable, authorized VM was verified.
- No account, VM, Windows feature, security setting, installation or customer profile was created, opened or changed.

[Environment evidence](../artifacts/installer-lifecycle-20261020-171717/environment.json). The read-only account guard correctly refused the current account even with disposable opt-in; this is a **safeguard PASS**, not an installation PASS. [Guard result](../artifacts/installer-lifecycle-20261020-171717/account-guard.json).

## Artifact checks and prepared QA kit

Existing artifact SHA-256 and PE versions were reverified; no rebuild was needed:

| Artifact                            | Version | SHA-256                                                            |
| ----------------------------------- | ------- | ------------------------------------------------------------------ |
| Retained upgrade-baseline installer | 0.1.0   | `b1e831726fa922099c252efff0efb786614182dd814399fc2feed387969920a2` |
| Current installer                   | 0.1.1   | `79aabc33606491b1aae9effcfe1db0847526db587ae1ff03a85d6f0b0368e0ce` |
| Current production EXE              | 0.1.1   | `43342595cb5f253007f021d5d4befb494ab2d9b9457d363180f2e2a9423d1a0e` |

[Live verification](../artifacts/installer-lifecycle-20261020-171717/artifact-verification.json). The 0.1.1 application/version source is `dba1c6709725ee154db66631697d1b71edaf0f0d`; baseline 0.1.0 source is `4fca75f58d5d621aa580015ae0802b9f25722f3c`. Both installers are unsigned and retain the same application identifier/per-user installation. No signing or warning acceptance is inferred.

A [local QA kit](../artifacts/installer-lifecycle-20261020-171717/qa-kit/) contains unchanged copies of those three files, `BUILD.txt`, `SHA256SUMS.txt`, and the existing **fictional** `independent-legacy-synthetic.json`. All four copies match their recorded source hashes. The JSON SHA-256 is `4fd4f99210afa0601e7ac8f7c45cdbe4e1d5da5df5d255f4c5928152441a3743`; it was not edited or imported. [Staging manifest](../artifacts/installer-lifecycle-20261020-171717/qa-kit/staging-manifest.json). Kit files remain local/untracked, outside the Git commit.

## Results

| Lifecycle check                                                                                                     | Result                               |
| ------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Clean 0.1.1 installation, registration and security prompts                                                         | **BLOCKED — no safe QA environment** |
| Desktop/Start Menu shortcut targets and ordinary startup                                                            | **BLOCKED — not executed**           |
| Normal close/restart and imported/restored workspace selection through unchanged shortcuts                          | **BLOCKED — not executed**           |
| Real 0.1.0 → 0.1.1 upgrade                                                                                          | **BLOCKED — not executed**           |
| Uninstall/reinstall and program/shortcut removal                                                                    | **BLOCKED — not executed**           |
| SQLite, saved invoices, payments/allocations, openings, drafts and all backups preserved across installed lifecycle | **BLOCKED — not executed**           |

**Lifecycle totals: 0 PASS / 0 FAIL / 6 BLOCKED.** Artifact/version/hash verification, staged-copy verification and account refusal PASS. No reproduced application defect was found because installation could not safely begin. Previously passed standalone EXE, native financial/recovery and UI checks retain their recorded scope; they are not installed-lifecycle evidence.

One stale acceptance-document defect was corrected: the upgrade instructions said both available builds were 0.1.0. They now identify the real upgrade pair and require a separate clean upgrade context, preventing an attempted downgrade of the 0.1.1 clean-install workspace. Documentation formatting, local evidence links and Git diff checks are the focused checks for this documentation-only change; no frontend, Rust, financial or installer suite was repeated.

## Exact setup needed

1. **Provision and sign into a disposable Windows 10/11 x64 QA VM**, preferably with a local `xl-billing-qa` account and an empty saved baseline. A dedicated fresh account on a machine without any matching machine-wide owner installation is an alternative; accounts still share machine registrations/runtimes, so a VM is preferred. Never bypass the existing-installation guard.
2. Preinstall **Microsoft WebView2 Evergreen** and **VC++ 2015–2022 x64 runtimes**. The retained installer does not install these prerequisites. Keep security protection enabled; record unsigned-installer warnings without bypassing a protection block.
3. Copy the prepared QA kit and verify `SHA256SUMS.txt`. Use **two independent clean QA contexts**: one installs 0.1.1 for clean-install/shortcut/restart/uninstall/reinstall checks; the other starts with 0.1.0 for a genuine upgrade. Never install 0.1.0 over the 0.1.1 context or reuse its newer ledger.
4. Follow [OWNER_TEST.md](../tests/windows/OWNER_TEST.md) through the ordinary installed shortcuts, without profile arguments. Create/import only synthetic data. Record all known original/imported/restored workspace and backup identities before changes. Use verified backups, confirm SQLite integrity/foreign keys through diagnostics, and compare saved invoice/payment/allocation/opening/draft records and exact balances after each transition. After normal close, hash all known database/backup files before and after uninstall; preserve source JSON and original backup bytes.

The staged export's established initial reconciliation is **3 imported invoices (one cancelled), active invoice debt 800000 paise, one source cash receipt 300000 paise and non-cash settlement 100000 paise**. Only if the test explicitly approves the separate **250000-paise independent source opening**, initial Party outstanding is **1050000 paise**. No invoice debt becomes an extra opening. The prior native scenario's later `1300000` balance includes additional synthetic transactions; do not mistake it for this file's initial import balance. Record any new QA transactions separately and reconcile them exactly.

The legacy automated installer subset additionally needs PowerShell 7, 7-Zip and its own completed source-matched native report/restored-profile prerequisites. It covers explicit-profile launches and one restored-database hash, **not** the complete ordinary-shortcut/upgrade/all-profile-preservation flow. Do not fabricate report fields or relax its guards to reuse an incompatible focused report; use the full manual checklist for the requested lifecycle acceptance.

**One next action:** provision/sign into the clean disposable QA environment above, with the prepared kit and runtimes, then resume the installed lifecycle matrix. No push, merge or deployment.
