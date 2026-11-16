# Windows 0.1.1 installer lifecycle acceptance

## Current acceptance — 21 October 2026

**AVAILABLE SAME-ACCOUNT WORK COMPLETE; CUSTOMER RELEASE STILL REQUIRES OWNER GATES.** This entry supersedes the earlier blanket BLOCKED status for the work actually executed below. Branch `feature/ui-redesign`, reviewed source/documentation HEAD `cc6fb41ba3a96637d9ece1f042a95e831134d915`; frozen 0.1.1 application source `dba1c6709725ee154db66631697d1b71edaf0f0d`. Application source, financial rules, migrations and dependencies were not changed or rebuilt.

### Authorization and environment

The owner explicitly requested testing in the existing Windows account, confirmed the old records were test data, and authorized removal/replacement of the test installation. This supersedes the earlier disposable-account restriction for this recorded run only. The reusable installer guards and Windows account/security/remote-access settings were not weakened. No account switch, production cutover, customer release, push, merge, deployment or paid service was performed.

Actual environment: Dell, `DELL\\Nilesh`, Windows 11 Pro `10.0.26100`, WebView2 `152.0.4191.53`. This is an existing-account per-user test, **not a fresh Windows VM or isolated-account certification**. Original profile directories had already been quarantined before the synthetic installation; they and the prior 0.1.1 synthetic context remain preserved.

### Frozen identities

| Artifact                                        | Version | SHA-256                                                            |
| ----------------------------------------------- | ------- | ------------------------------------------------------------------ |
| Upgrade baseline installer                      | 0.1.0   | `b1e831726fa922099c252efff0efb786614182dd814399fc2feed387969920a2` |
| Current installer                               | 0.1.1   | `79aabc33606491b1aae9effcfe1db0847526db587ae1ff03a85d6f0b0368e0ce` |
| Standalone production EXE                       | 0.1.1   | `43342595cb5f253007f021d5d4befb494ab2d9b9457d363180f2e2a9423d1a0e` |
| Installed EXE, unchanged across final reinstall | 0.1.1   | `798200f05a432c4d3e1937113018a82660a10a591963c9a6f5932b0112d10543` |

The installed payload and standalone hashes are recorded separately; they are not asserted to be equal. Installer and installed executable remain `NotSigned`.

### Executed results

| Case                                                        | Result and scope                                                                                                                                                                                          |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Per-user 0.1.1 installation/reinstallation and registration | **PASS for silent per-user execution**; fresh-OS GUI setup, SmartScreen and endpoint-warning handling **NOT RUN**                                                                                         |
| Ordinary installed Start Menu shortcut                      | **PASS**; empty arguments, production executable and expected business; desktop shortcut was not separately accepted                                                                                      |
| Normal close/restart and workspace selection                | **PASS** for original, GUI-restored and GUI-imported synthetic contexts; final normal exit code 0                                                                                                         |
| Genuine 0.1.0 to 0.1.1 upgrade                              | **PASS for native and expanded imported-invoice/payment/opening/draft/selection/backup fixtures**; both versions already use schema 6, so this does not prove a new schema-version upgrade                |
| Installed GUI backup/restore                                | **PASS**: first backup, remembered destination, unique repeat, cancelled picker, corrupt-copy rejection, isolated restored copy, explicit switch and unchanged-shortcut restart                           |
| Installed GUI legacy import                                 | **PASS**: unchanged fictional JSON, explicit reconciliation, new profile, ordinary-shortcut restart and all three historical invoices in Sales                                                            |
| Final populated uninstall/reinstall                         | **PASS**: both exit codes 0; executable, Start Menu shortcut and registration removed/recreated; all **119 pre-recorded files across five roots** byte-identical before first reopening                   |
| Post-reinstall financial preservation                       | **PASS**: original, restored and imported databases all integrity `ok`, zero FK violations; all financial table fingerprints unchanged                                                                    |
| Draft and selected workspace after reinstall                | **PASS**: unchanged shortcut selects the imported business; Resume draft recovers the exact QA note; draft content/key preserved, only normal save timestamp changes                                      |
| Backups and archived profiles                               | **PASS**: three independent SQLite backup-API snapshots match their source tables; **15 unique startup/manual backup manifests** verify; **105 backup/archive files** remain byte-identical after restart |
| Production print-dialog cancellation/retry                  | **PASS** through actual WebView2 print UI; invoice view returns after cancel                                                                                                                              |
| Windows system print-dialog entry                           | **PASS for entry/cancel only**; actual Windows Print host and Microsoft Print to PDF observed; that host reports print preview unsupported                                                                |
| Actual virtual-printer A5 output                            | **PASS for one imported one-line invoice**; manually committed A5 job setting, file output, one page, approximately 148 x 210 mm, row/total visually reviewed                                             |
| HP LaserJet 1020 Plus physical A5                           | **BLOCKED**: no HP queue/device available                                                                                                                                                                 |
| Initial clean-OS security acceptance                        | **NOT RUN**: this session used the owner's authorized existing account and silent installers                                                                                                              |

Evidence root: [same-account execution artifacts](../../../artifacts/owner-account-installer-qa-20261021/). Primary machine-readable results:

- [True upgrade/read-only database audit](../../../artifacts/owner-account-installer-qa-20261021/independent-upgrade-database-audit.json): the startup backup captured at 20:41:43 UTC before the 20:43:12 upgrade matches all **27 tables** in the initially audited upgraded database.
- [Pre-lifecycle financial audit](../../../artifacts/owner-account-installer-qa-20261021/final-financial-audit-before-lifecycle.json), [actual uninstall/reinstall](../../../artifacts/owner-account-installer-qa-20261021/final-populated-uninstall-reinstall.json), [shortcut/draft recovery](../../../artifacts/owner-account-installer-qa-20261021/final-reinstall-shortcut-draft.json) and [independent post-lifecycle review](../../../artifacts/owner-account-installer-qa-20261021/post-lifecycle-independent-verification.json).
- [Backup repeat/cancel](../../../artifacts/owner-account-installer-qa-20261021/installed-backup-repeat-cancel.json), [corrupt-copy rejection](../../../artifacts/owner-account-installer-qa-20261021/installed-corrupt-backup-rejection.json), [copy before switch](../../../artifacts/owner-account-installer-qa-20261021/installed-restore-copy-before-switch.json), [restored-shortcut restart](../../../artifacts/owner-account-installer-qa-20261021/installed-restored-shortcut-draft-restart.json).
- [Installed GUI import](../../../artifacts/owner-account-installer-qa-20261021/installed-gui-legacy-import.json) and [corrected accessible-name restart assertions](../../../artifacts/owner-account-installer-qa-20261021/installed-imported-shortcut-restart-corrected.json).
- [Print cancel/retry](../../../artifacts/owner-account-installer-qa-20261021/installed-print-dialog-cancel-retry.json), [Windows Print entry](../../../artifacts/owner-account-installer-qa-20261021/installed-windows-system-print-dialog.json), [committed A5 setting](../../../artifacts/owner-account-installer-qa-20261021/installed-print-A5-settings.json), [actual A5 PDF](../../../artifacts/owner-account-installer-qa-20261021/installed-A5-dialog-output.pdf) and [rendered review page](../../../artifacts/owner-account-installer-qa-20261021/installed-A5-page.png).

### Exact reconciliation

The real upgrade fixture preserves invoice `XL/2026-27/000001`: **7650 paise total, 2000 paise cash/allocation, 5650 paise outstanding**, one Party and one Item.

The separate installed-import fixture contains **three invoices, one cancelled**. Active total `1200000` minus cash/allocation `300000` minus non-cash settlement `100000` gives invoice debt `800000` paise. The fixture separately declares `250000` paise independent opening, reconciled and explicitly approved in the synthetic wizard. Total outstanding is **1050000 paise**. Invoice debt was not duplicated as an opening. Original JSON SHA-256 remains `4fd4f99210afa0601e7ac8f7c45cdbe4e1d5da5df5d255f4c5928152441a3743`.

### Expanded version-upgrade closure

A second, separate fresh profile context closes the earlier richer-upgrade gap. The verified 0.1.1 test installation was uninstalled, both current default profile/cache directories were hash-verified and renamed to `.final011-preserved-20261021`, and 0.1.0 was installed against new empty default paths. **No 0.1.1 ledger was opened by the older binary.** Through its installed UI, 0.1.0 created an identifiable original business, imported the unchanged synthetic fixture with explicitly reconciled independent opening, created a verified backup with remembered destination, and saved `EXPANDED-010-011-DRAFT-20261021`.

The actual higher-version NSIS upgrade to 0.1.1 exited 0. Immediately afterwards **58 recorded files and all 27 table fingerprints in each of the original/imported databases were unchanged**, including invoices, cash/allocation, independent opening, draft, backup settings and the active-profile pointer. Ordinary shortcut restart selected the correct imported business, offered Resume draft and restored the exact note; normal close exited 0. After that intentional save, only draft `updated_at` changed; content/key and every financial table remained identical, and **50 protected files** remained byte-identical. Independent SQL confirms three invoices/one cancelled, `1200000` active total, `300000` cash/allocation, `100000` non-cash adjustment, `250000` independent opening and **1050000 paise outstanding**; the baseline backup destination is preserved.

Evidence: [fresh context](../../../artifacts/owner-account-installer-qa-20261021/expanded-upgrade/context.json), [0.1.0 import](../../../artifacts/owner-account-installer-qa-20261021/expanded-upgrade/baseline-import.json), [before state](../../../artifacts/owner-account-installer-qa-20261021/expanded-upgrade/before-upgrade.json), [actual upgrade](../../../artifacts/owner-account-installer-qa-20261021/expanded-upgrade/installer.json), [immediate preservation](../../../artifacts/owner-account-installer-qa-20261021/expanded-upgrade/after-install.json), [shortcut/draft](../../../artifacts/owner-account-installer-qa-20261021/expanded-upgrade/shortcut-restart.json), [post-restart audit](../../../artifacts/owner-account-installer-qa-20261021/expanded-upgrade/after-restart.json), [exact reconciliation](../../../artifacts/owner-account-installer-qa-20261021/expanded-upgrade/reconciliation.json).

**Final device state:** 0.1.1 remains installed and closed normally. The ordinary shortcut points to the selected synthetic profile under `artifacts/owner-account-installer-qa-20261021/expanded-upgrade/imported/`. The earlier verified original/restored default context remains in the Roaming `.final011-preserved-20261021` archive; its earlier external imported profile and backups are untouched. Other older quarantines and both reference directories remain preserved. Do not run 0.1.0 against the current 0.1.1 workspace.

### Print limits and retained corrections

The application's invoice selector is A5, but the real printer dialog initially used **Letter**. The first virtual-printer PDF is retained as [Letter evidence](../../../artifacts/owner-account-installer-qa-20261021/installed-printer-default-letter.pdf), not mislabelled A5. Explicitly committing **More settings > Paper size > A5** produced the verified A5 PDF (`419.51999 x 595.32001` points; SHA-256 `97cdf5ca3f1e6a471dcdeac86f0cc83e70a66815d6b89f939847b04d548958ab`). Printer headers/footers are still enabled in this evidence and add date/title/URL/page labels; the operator should disable them for the final invoice. A clean-output rerun and physical HP acceptance remain owner printer work. No printer driver/default, Windows scaling or application print code was changed. Earlier multi-line/test-support PDF evidence retains its original scope.

Earlier raw false/incomplete harness observations are retained, including premature window readiness, null exit handles, a close request waiting on the expected Keep draft & close dialog, full accessible invoice button names and stale diagnostic boolean comparisons. Fresh SQLite integrity, FK, migration and financial queries establish the final values rather than rewriting those files. The initial final-audit inventory incorrectly treated a mutable restored workspace's creation manifest as an immutable backup; [the correction](../../../artifacts/owner-account-installer-qa-20261021/audit-inventory-correction.txt) and initial generated snapshots are retained. These tooling observations do not establish an unresolved product defect.

### Remaining owner gates and one next action

No customer pilot is approved by this report. Remaining gates are physical HP A5 output and operator print settings, unsigned-installer/security-warning acceptance on the intended customer Windows environment, and final owner approval. The expanded version-upgrade combination was subsequently executed and passed as described above; fresh-OS security/prerequisite behavior remains outside this existing-account evidence. Fresh-OS installation/prerequisite behavior is unverified. Windows 125% remains owner-deferred, and removable-drive/power-loss scenarios are not certified by same-disk backup checks.

**ONE NEXT ACTION:** when the HP printer is available, run one owner-observed A5 job with A5 selected in both app and printer dialog and printer headers/footers off; inspect paper, margins, rows and totals. Then review the explicit remaining security/coverage limits before authorizing a customer pilot. No additional feature development or rebuild is needed for this checkpoint.

The local documentation checkpoint SHA is recorded after commit in `artifacts/owner-account-installer-qa-20261021/delivery-identity.json`. No automated application suites were repeated: runtime source is unchanged; focused actual installed execution, independent SQLite/hash/PDF checks and documentation formatting/diff checks are the relevant validation.

## Historical 20 October blocked checkpoint

20 October 2026. Branch `feature/ui-redesign`; starting verified HEAD `29b4f604e48e347ef61bf19719af4a0622829c5c`. **Installation tests remain BLOCKED. No installer, application, upgrade or uninstaller was executed in this check.** Existing source, profiles, financial evidence and both reference folders are unchanged.

## Fresh environment check

Read-only inspection at **17:17:17 UTC / 22:47:17 IST** found:

- Current account is neither a dedicated QA account nor an administrator.
- Local-account enumeration succeeded: **no `xl-billing-qa` or supported suffixed QA account exists**.
- Windows Sandbox executable is absent. Hyper-V inventory is denied to this account; this does not prove that no VM exists.
- No VirtualBox/VMware command tool was found in the inspected standard installation paths. No accessible, disposable, authorized VM was verified.
- No account, VM, Windows feature, security setting, installation or customer profile was created, opened or changed.

[Environment evidence](../../../artifacts/installer-lifecycle-20261020-171717/environment.json). The read-only account guard correctly refused the current account even with disposable opt-in; this is a **safeguard PASS**, not an installation PASS. [Guard result](../../../artifacts/installer-lifecycle-20261020-171717/account-guard.json).

## Artifact checks and prepared QA kit

Existing artifact SHA-256 and PE versions were reverified; no rebuild was needed:

| Artifact                            | Version | SHA-256                                                            |
| ----------------------------------- | ------- | ------------------------------------------------------------------ |
| Retained upgrade-baseline installer | 0.1.0   | `b1e831726fa922099c252efff0efb786614182dd814399fc2feed387969920a2` |
| Current installer                   | 0.1.1   | `79aabc33606491b1aae9effcfe1db0847526db587ae1ff03a85d6f0b0368e0ce` |
| Current production EXE              | 0.1.1   | `43342595cb5f253007f021d5d4befb494ab2d9b9457d363180f2e2a9423d1a0e` |

[Live verification](../../../artifacts/installer-lifecycle-20261020-171717/artifact-verification.json). The 0.1.1 application/version source is `dba1c6709725ee154db66631697d1b71edaf0f0d`; baseline 0.1.0 source is `4fca75f58d5d621aa580015ae0802b9f25722f3c`. Both installers are unsigned and retain the same application identifier/per-user installation. No signing or warning acceptance is inferred.

A [local QA kit](../../../artifacts/installer-lifecycle-20261020-171717/qa-kit/) contains unchanged copies of those three files, `BUILD.txt`, `SHA256SUMS.txt`, and the existing **fictional** `independent-legacy-synthetic.json`. All four copies match their recorded source hashes. The JSON SHA-256 is `4fd4f99210afa0601e7ac8f7c45cdbe4e1d5da5df5d255f4c5928152441a3743`; it was not edited or imported. [Staging manifest](../../../artifacts/installer-lifecycle-20261020-171717/qa-kit/staging-manifest.json). Kit files remain local/untracked, outside the Git commit.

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
4. Follow [OWNER_TEST.md](../../../tests/windows/OWNER_TEST.md) through the ordinary installed shortcuts, without profile arguments. Create/import only synthetic data. Record all known original/imported/restored workspace and backup identities before changes. Use verified backups, confirm SQLite integrity/foreign keys through diagnostics, and compare saved invoice/payment/allocation/opening/draft records and exact balances after each transition. After normal close, hash all known database/backup files before and after uninstall; preserve source JSON and original backup bytes.

The staged export's established initial reconciliation is **3 imported invoices (one cancelled), active invoice debt 800000 paise, one source cash receipt 300000 paise and non-cash settlement 100000 paise**. Only if the test explicitly approves the separate **250000-paise independent source opening**, initial Party outstanding is **1050000 paise**. No invoice debt becomes an extra opening. The prior native scenario's later `1300000` balance includes additional synthetic transactions; do not mistake it for this file's initial import balance. Record any new QA transactions separately and reconcile them exactly.

The legacy automated installer subset additionally needs PowerShell 7, 7-Zip and its own completed source-matched native report/restored-profile prerequisites. It covers explicit-profile launches and one restored-database hash, **not** the complete ordinary-shortcut/upgrade/all-profile-preservation flow. Do not fabricate report fields or relax its guards to reuse an incompatible focused report; use the full manual checklist for the requested lifecycle acceptance.

**One next action:** provision/sign into the clean disposable QA environment above, with the prepared kit and runtimes, then resume the installed lifecycle matrix. No push, merge or deployment.
