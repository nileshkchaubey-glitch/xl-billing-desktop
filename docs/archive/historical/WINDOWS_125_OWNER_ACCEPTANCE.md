# Windows 125% owner acceptance

**OWNER DECISION — 20 October 2026: DEFERRED.** Do not change the existing 100% Windows scale. The first owner/customer pilot is limited to Windows at 100% scale; 125% native compatibility is best-effort and **unverified**, scheduled for follow-up after first-release priorities. The retained 125% matrix remains 0 PASS / 0 FAIL / 7 BLOCKED and must not be converted to PASS by inference, CSS inspection or emulation. Keep this document as a future acceptance checklist, not a request to change the owner's settings today. The next active release task is A4/A5 print acceptance at the existing Windows 100% scale with synthetic data.

20 October 2026. **Preparation verified; actual 125% screen acceptance BLOCKED.**

Application revision `900f094478f46f163496a154583c6e5198af7862`, branch `feature/ui-redesign`. The completed polish remains unchanged. No application changes, rebuild, installation, printing or business-data operations were performed for this preparation.

## Verified preparation

- Read-only Win32 probe at **2026-10-20 05:35:25 UTC**: Windows build 26100, one 1920×1080 monitor, 1920×1032 work area, **100% display scale / 96 DPI**, accessibility text size **129%**. No Windows setting was changed.
- Existing acceptance EXE SHA-256 matches the completed delivery: `fc41d099ac09cf7c412d1227fe3c4bd533a49fdd783bb028605b8f493bcdb44a`. All five runtime source-file hashes in the delivery manifest match. No rebuild is needed unless a reproduced UI defect requires a source change.
- The existing profile's explicit synthetic marker and known path were verified. Its database was not opened or changed. The candidate was not launched at 100% just to repeat passed checks.
- [Current preflight evidence](../../../artifacts/windows-125-owner-review/preflight.json), [raw display probe](../../../artifacts/windows-125-owner-review/display-preflight.json), [completed application identity](../../../artifacts/windows-dpi-review/delivery-identity.json). These local artifacts are intentionally untracked. The preparation commit identity is recorded in `artifacts/windows-125-owner-review/delivery-identity.json` after committing.

## Owner participation and safe resume

The owner has been asked to select **Settings → System → Display → Scale → 125%** and confirm readiness. Leave accessibility text size unchanged unless separately approved. Display Scale and accessibility text size are separate settings. This task cannot certify 125% while the OS reports 100%.

After confirmation, re-run the read-only display probe and require successful monitor queries reporting **125% / 120 DPI**. Record text size separately. Launch only this verified test candidate with the existing marked synthetic profile:

- EXE: `artifacts/windows-dpi-review/native-1792469983324/xl-billing-ui-dpi-test.exe`.
- Profile: `artifacts/windows-dpi-review/native-1792469983324/synthetic-profile`.
- Use a fresh WebView user-data directory inside the new evidence folder. Confirm native health identifies this profile's `xl-billing-test-profile.sqlite3`, and the owned window reports 120 DPI. Do not use the installed owner application or its default profile.

The profile contains a six-row synthetic saved draft. Resume it for New Sale. Other-screen navigation requires the existing discard confirmation; do not silently discard it. If automated checks temporarily exercise this synthetic draft lifecycle, retain the exact original draft and restore it through the existing API in cleanup. Compare the resulting draft and issued records with their original values. Never seed replacement business records or run the old fresh-profile harness against this profile. `tests/windows/ui-display-review.mjs` creates and seeds a new profile and expects OS100; it is unsuitable for this task unchanged.

## Screen checklist and current results

For every screen, inspect Segoe UI readability, spacing, visible focus, page/table scrolling, horizontal access and unclipped controls. Capture the actual native screenshot and geometry with OS scale, text size, window DPI, renderer DPR and client dimensions. Review screenshots visually before marking PASS.

| Screen          | Specific acceptance                                                                                                                                                                 | Actual OS125 result   |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| New Sale        | Six rows remain reachable; Qty→Rate opens five prices; popup and Escape work; final-row focus clears visible Save/Print actions. Check actions visually without saving or printing. | **BLOCKED — not run** |
| Sales           | Search/filter controls, exact amounts, horizontal table access, sort/menu keyboard focus and pagination remain usable.                                                              | **BLOCKED — not run** |
| Payment-In      | Select the existing Party; amount/allocations stay blank; final allocation can receive focus above the visible Save receipt bar. Do not submit a receipt.                           | **BLOCKED — not run** |
| Parties         | Balances and statement references remain readable; reach the last column; open/cancel Edit and verify focus restoration.                                                            | **BLOCKED — not run** |
| Items           | Names/rates and row actions remain readable; open/cancel Edit and verify dialog visibility and restored focus.                                                                      | **BLOCKED — not run** |
| Reports         | Report/date controls, exact amount columns and Party-balance navigation remain usable; retain the authoritative report scope.                                                       | **BLOCKED — not run** |
| Backup/Settings | Backup status/actions and workspace sections remain reachable by scrolling/keyboard. Do not create or restore a backup for this layout review.                                      | **BLOCKED — not run** |

Attempt 1024×768 and 1366×768 logical client sizes only where the physical monitor work area supports them. At 125% plus the retained 129% text setting, the current monitor may not fit these full logical sizes. Record measured supported sizes and mark unsupported dimensions BLOCKED; never move the window offscreen or substitute browser emulation for native acceptance.

**New verification:** EXE identity, five source hashes, synthetic marker/path and OS probe PASS. **Screen results:** 0 PASS, 0 FAIL, 7 BLOCKED; 0 new application screenshots. Earlier actual OS100 screenshots and tests remain valid only within their [recorded scope](WINDOWS_UI_POLISH_ACCEPTANCE.md). Frontend, financial and native suites were not repeated because application code did not change. Documentation formatting, link/path and diff checks cover this preparation.

**One next task:** owner confirms Windows 125%, then run and visually review this seven-screen matrix using the existing synthetic profile. Fix only reproduced layout defects. No new push, merge or deployment.
