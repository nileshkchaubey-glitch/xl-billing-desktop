# 0.1.13 Dell acceptance checkpoint

Verified 26 November 2026. This is a documentation-only checkpoint, not authorization to distribute the candidate.

## Immutable identity

- Published base: `21255af733b4e34fd8d0dd251f22ffed67bca275`.
- Tested source: `3e4a37b0ae71a4f3b0db6bf25c4cdfa952cee94c`, branch `release/0.1.13-candidate`; GitHub branch verified at that SHA. Schema 11.
- Unsigned NSIS candidate: 3,881,047 bytes, SHA-256 `098364C3306CA91011CFFBD6BDEAA37966166E5A805D2B502D08C7E369CFCE09`.
- Installed executable SHA-256: `F6B92BC076BF627882DE0B99BBC62136BF30603077E0BCBCF9A448ABD860CB8E`.
- Protected 0.1.12 baseline installer: SHA-256 `ED0292616E7D5B70680E8A5B79C58A4968F87B91D4D0A40F24910E9810C9D182`.

## Native installed evidence

| Check                             | Result and boundary                                                                                                                                                                                                                                                                                                                                                                                                |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Dedicated standard-user lifecycle | PASS: fresh 0.1.12, upgrade to 0.1.13, preserve-data uninstall, reinstall, ordinary shortcut, draft recovery. Eight tables match; schema/integrity/foreign keys verified. Standalone clean 0.1.13 first-run and non-default workspace upgrade not covered by this lifecycle.                                                                                                                                       |
| Offline local recovery            | PASS: two verified generations, corrupt-copy and mismatched schema-manifest refusal, picker cancel, separate restore, explicit switch and normal restart. Eight tables and original backups preserved. No OneDrive configured in this account.                                                                                                                                                                     |
| Display scaling                   | PASS in scoped review: actual 100/125/150% (96/120/144 DPI), maximized 1920 x 1080, New Sale/Edit Invoice/Sales. Ten screenshots; invoice totals and actions visible. Sales actions at 150% require horizontal scrolling; mouse scrollbar worked, UI Automation scroll call did not. Original 100% restored. One-row editors and two invoices only; long-row scale stress and other resolutions remain unverified. |
| Storage fault handling            | PASS for missing remembered folder and actual NTFS create-directory denial. Last verified backup metadata unchanged; ordinary retry succeeded. Original ACL and destination restored, five backup hashes and both ledgers verified. Actual full volume, physical removal during backup and power-loss/write interruption remain untested. First busy-lock response cleared on normal retry without bypass.         |
| OneDrive restore and scheduling   | PASS for locally staged verified generation before setup, explicit separate copy/restart and nine-table comparison; first due close and not-due restart, automatic Safe. Recorded in regular Dell synthetic profile, not new-account lifecycle or cross-device download. Custom-folder-only first-run discovery and elapsed daily/weekly interval/startup/hourly triggers remain unverified.                       |
| A5 PDF                            | PASS for installed Save PDF, Classic and Compact, 23 and 40 rows, independent row/total/dimension/margin checks and nine rendered pages. Not the full hosted print matrix.                                                                                                                                                                                                                                         |
| Physical hardware                 | Owner-reported PASS for candidate keyboard and A5 printer, no independent physical trace. Owner reconfirmed the physical keyboard PASS; do not repeat without a new failure or changed build. Customer keyboard incident [#19](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/19) remains open; customer cause not established.                                                                |

## Local evidence index

Raw QA files remain in the disposable account's `XL-Billing-QA-0113-Evidence` directory; not committed or uploaded. Report digests were re-read from that account when preparing this checkpoint.

| Report                      | SHA-256                                                            |
| --------------------------- | ------------------------------------------------------------------ |
| LIFECYCLE_RESULT.json       | `F69334EE5E082D526EF4102CDC332B1C177135094E4384C7D2DABD981B736395` |
| LOCAL_RECOVERY_RESULT.json  | `02EC6708381F20A5E6D0F7A117ADDD4CD462287A0B2E44DB094CD088F2721B31` |
| DISPLAY_SCALING_RESULT.json | `88AE2DDA4AAF41EEE4C88655B9581219719C3FA7EE66ABE9A3EB67D2D418BFC3` |
| STORAGE_FAULT_RESULT.json   | `1678D1640181177AA484196AB6C9E390C61D5BF34329C532168D7DF00A494C71` |

Earlier regular-account synthetic evidence is retained in the candidate worktree under `artifacts/owner-test-acceptance-20261126/OWNER_ACCEPTANCE.md`, `first-run-restore/`, `scheduled-backup/` and `owner-pdf-matrix-summary.json`. The disposable lifecycle supersedes the earlier blocked preflight, not the historical record. QA account Git ownership and script execution guards were not changed.

## 27 November hosted navigation follow-up

- The frozen installed Dell binary independently exposed Show navigation as an enabled Button with ExpandCollapsePattern only, not InvokePattern. Calling Expand() from Collapsed rendered the exact synthetic restored business. QA probe `HOSTED_NAVIGATION_PATTERN_PROBE.json`, SHA-256 `4028378F43012B3767A9F9E89B857D73738AF1A8BD87829277A17422E4388882`.
- Focused downstream probe on the same installed restored workspace reached Settings, exact signed-out OneDrive message, Diagnostics and exact selected database path; normal close succeeded. A local PowerShell extended-path construction error was corrected without application changes. QA probe `HOSTED_DOWNSTREAM_PATTERN_PROBE.json`, SHA-256 `BAA0B3653993E3884CDA83BACC1AE9BDA5BA0FC65BED9ED41197005E0EC58321`.
- Test-only correction selects the enabled visible Button, requires a collapsed ExpandCollapse control and expands it. Exact rendered business, restored database path, two normal launches, uninstall-preservation and synthetic guards are unchanged. Dell 49/49 no-execution prerequisite regressions and PowerShell syntax passed; local evidence `artifacts/installer-navigation-20261127/preflight-tests.json`, SHA-256 `A84B66EC1A201940A97D8E9A9AEEF465A835DA46DA6E359DF172078A9A0A55BE`.
- No app rebuild, installer execution or full suite repetition in this correction. The new test-only revision has not passed hosted lifecycle. Preserve the original failed run and frozen installer; a further source-matched hosted gate remains necessary unless explicitly revised by the owner.

## 27 November independent Dell installer extraction

- PASS on the original frozen Dell package at source `3e4a37b0ae71a4f3b0db6bf25c4cdfa952cee94c`. Official 7-Zip 26.06 MSI SHA-256 `6DC822569E777D9A3ECD5FFCBC22B55600AF87E6C5D9810A64E8566CF5A4AF9F` was verified; its command-line extractor was unpacked locally without installing software.
- The installer and standalone hashes matched the frozen identity. Exactly one application EXE was independently extracted (16,409,600 bytes). Its SHA-256 `F6B92BC076BF627882DE0B99BBC62136BF30603077E0BCBCF9A448ABD860CB8E` matched both the earlier QA report and a fresh direct read of the installed QA executable. Forbidden acceptance markers were absent. The installer remains unsigned.
- Report: `artifacts/installer-payload-20261127/payload-verification.json` in the correction worktree, SHA-256 `2318BCA00F7AFE93C49A81C1A14BE5022471C559758EF38F92711170495CC2EF`. No installation, application launch, rebuild or hosted CI run occurred. This closes only the independent Dell package payload check, not the hosted lifecycle/PDF gate or publisher approval.

## 27 November evidence reconciliation (no repeat testing)

- Re-read the dedicated-account lifecycle, local recovery, display scaling and storage fault reports; all four SHA-256 digests match the evidence index. The owner-account acceptance report records first-run restore, scheduled backup and 23/40-row A5 output. Later dedicated-account and extraction evidence supersedes the older pending entries in that historical report.
- Exact frozen-source hosted run 45879535688 logged PASS for native 1/6/8/15/40-row page scrolling and unclipped choices in STANDARD and DETAILS. The separate installed Dell report passed actual 100/125/150% scaling with one-row editors. Both checks are complete in their stated scopes; only their combined long-invoice/high-DPI case remains unverified. Do not rerun either completed matrix merely to reconcile the checklist.
- The same hosted run logged PASS for Rust regressions `interrupted_owner_backup_is_refused_and_retry_uses_new_child` and `interrupted_state_can_be_rebuilt_and_invalid_destinations_remain_ineligible`. Together with the Dell missing-folder and NTFS-denial results, these establish the covered logical fault handling. Real removable-volume exhaustion/disconnection and abrupt interruption remain unverified, not a demonstrated failure.
- Dell currently has no removable test volume and only the regular owner session active. Do not fill the shared system volume, change the owner display, bypass account guards or repeat previously verified financial or installation checks. Physical keyboard and paper acceptance remain owner-reported. The full hosted gate and publisher/rollout approval are unchanged.

## Remaining release gates

- Exact-source hosted Windows acceptance: [run 45879535688](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/45879535688) completed FAIL on the frozen tested SHA. All 20 native GUI/IPC scenarios and native regressions passed, as did production build, silent install and extracted-payload equality for the hosted installer. The restored-business navigation failed with UI Automation Unsupported Pattern; independent PDF/owner-byte inspection was skipped and artifact uploads exceeded quota. The hosted installer bytes differ from the Dell-tested installer; do not substitute them. The earlier [run on 49c3388](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/45617812400) completed with overall failure despite 20 native GUI/IPC scenarios passing. Local manual lifecycle and independent Dell extraction do not replace the hosted harness or its skipped PDF/owner-byte inspection.
- Remaining device-only scope: actual full/removable volume and abrupt interruption, and combined long-invoice/high-DPI coverage. The separate scrolling and scaling matrices and logical interruption regressions are already PASS. No safe removable test volume or active QA session is currently available.
- Review remaining clean first-run/non-default lifecycle and publisher signing. Separate owner approval for release, customer devices and updater.
- Preserve the frozen tested SHA. Documentation-only follow-up does not retest a new source revision. See [release playbook](RELEASE_PLAYBOOK.md) and [tasks](TASKS.md).
