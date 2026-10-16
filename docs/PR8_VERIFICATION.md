# PR #8 desktop entry verification

Branch `fix/desktop-entry-ux-backup`; [Draft PR #8](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/8) targets `feature/rapid-mvp-beta`. Starting clean PR head `38c2f6b2fe0c5371724f46bdd0ad5a6b357bde1a` was fetched and checked out before editing. Application changes: `a6ba0b5c68206f45bb758f96da971a2bab1c5fec`. Local browser candidate: `0c21fb9f2f6f03d83884ddfafe0311c781f464df`, which strengthens the persisted-Qty wait before restarting. Final Windows test candidate: `7e0df5ed2c409590d85a04aebb16f1df0bc017a9`, which adds bounded DOM-render waits before existing revision/cancelled-invoice assertions. Application files are unchanged since `a6ba0b5`; local browser test files are unchanged between `0c21fb9` and `7e0df5e`. Synthetic data only; no merge or deployment.

## Reported failures and fixes

- [Previous quality run](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/38925423610) failed formatting of `tests/e2e/invoice-entry-regression.spec.ts`; it is now formatted. Its new seven-row scenario also used an obsolete accessible name, now corrected to the actual New Sale F2 button.
- [Previous Windows run](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/38925414936) ended with 10 PASS, 4 FAIL, 0 BLOCKED. Five-line balance bottom 1037.5 exceeded footer top 1014; 40 lines did not internally scroll. Restart/payment count failures cascaded from unsaved invoices.
- Removed the unbounded desktop override and retained the grid scroll, sticky header and fixed action bar. Focus and grid resize reveal the active row inside the grid. Summary and balances stay above the fixed controls.
- Autocomplete uses a fixed-position body portal, follows nested/document scroll and resize, flips above when necessary and reserves the grid Add row controls and fixed actions. Arrow navigation scrolls the active option; Enter/Tab select, Escape closes, reverse Tab retains behavior, and pointer selection survives blur. Popup UI is excluded from print.
- Add action is outside the ARIA listbox. The item count badge uses sufficient contrast; neither accessibility rule was disabled.
- Original Party Address + authoritative Outstanding and backup guidance improvements are preserved. Structured City remains Issue #7.

The `0c21fb9` Windows run passed the original 1/5/40-line layout checks and receipt/reversal checks and the new twelve-configuration scrolling matrix, ending **18 PASS / 1 FAIL / 0 BLOCKED**. The remaining failure was an immediate DOM text read during the asynchronous unpaid-revision/cancel/reopen flow. The final native harness waits for those required rendered nodes and retains the original text/money/PDF/restart checks; it also logs full failure stacks. [Final native rerun](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/38949077003) and [quality rerun](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/38949088805) both passed; final results are below.

## Final verification — PASS

Final application/test build source: `7e0df5ed2c409590d85a04aebb16f1df0bc017a9`. [Final quality CI](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/38949088805) and [complete Windows acceptance/installer/inspection](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/38949077003) both passed. All local application/browser files are unchanged from the identified earlier local test sources.

| Check                                                                                  | Result                                                                                                                                                                                  |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend tests                                                                         | PASS, 50 tests / 14 files                                                                                                                                                               |
| Rust regressions                                                                       | PASS, 46 locally and 46 Windows native support tests; explicit scale benchmark run separately                                                                                           |
| Typecheck, lint, architecture, formatting, cargo fmt, strict native Clippy, diff check | PASS                                                                                                                                                                                    |
| Production frontend / embedded Linux / Windows release builds                          | PASS                                                                                                                                                                                    |
| Actual Linux Tauri smoke                                                               | PASS, synthetic business through native IPC, integrity and audit; WebKit sandbox retained                                                                                               |
| Complete local E2E, scale enabled                                                      | PASS, 27 / 27, 0 skipped; exact totals, draft recovery, payments/reversals, amendment/cancel and restore                                                                                |
| Hosted browser E2E                                                                     | PASS, 26 + 1 opt-in scale skip; release backend 10k Item / 5k invoice drill separately PASS                                                                                             |
| Independent local browser PDFs                                                         | PASS, 7 standard A4/A5 documents                                                                                                                                                        |
| Actual Windows Tauri GUI/IPC                                                           | **PASS 19 / FAIL 0 / BLOCKED 0**                                                                                                                                                        |
| Original native 1/5/40-line checks                                                     | PASS: exact Packs/Qty/paise, duplicate-save protection, summary above fixed controls, internal 40-row scroll, snapshots/restart, valid/incomplete drafts, Unicode, payments and reports |
| New native scrolling matrix                                                            | PASS, all 12 configurations below; active options hit-test correctly, keyboard selection works, no financial records changed                                                            |
| Windows native PDFs, independent Ubuntu Poppler inspection                             | PASS, 6 standard A4/A5 plus original/cancelled revision PDFs; existing native bytes inspected without regeneration                                                                      |
| Installed owner release                                                                | PASS: exact extracted NSIS payload matches installed bytes, acceptance/debug features excluded, restored business and actual database path visible through Windows UI Automation        |
| Launch/close/restart/uninstall                                                         | PASS: two restored-profile launches close normally with exit 0; uninstall removes executable and preserves database SHA256                                                              |
| Independent owner artifact inspection                                                  | PASS, source identity and both executable hashes verified against downloaded bytes                                                                                                      |

Windows runner: NT 10.0.26100 x64; Node v24.21.0, Rust 1.96.0, WebView2/EdgeDriver 154.0.4258.62; actual GUI, not headless. Native CSV download passed. Browser host: Linux x86_64, Node 24.19.0, Rust 1.96.0, Chromium 154. Browser evidence uses the Rust/SQLite bridge; native evidence uses Tauri IPC. System print dialog, physical printing and actual OS scaling remain separate owner gates.

| Columns  | Rows | Browser 1366×768 | Browser 1920×1080 | Windows 1366×768 | Windows 1920×1080 |
| -------- | ---- | ---------------- | ----------------- | ---------------- | ----------------- |
| STANDARD | 3    | PASS             | PASS              | PASS             | PASS              |
| STANDARD | 7    | PASS             | PASS              | PASS             | PASS              |
| STANDARD | 41   | PASS             | PASS              | PASS             | PASS              |
| DETAILS  | 3    | PASS             | PASS              | PASS             | PASS              |
| DETAILS  | 7    | PASS             | PASS              | PASS             | PASS              |
| DETAILS  | 41   | PASS             | PASS              | PASS             | PASS              |

## Windows build and exact evidence

[Unsigned x64 owner-test ZIP](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/38949077003/artifacts/12068962881), version 0.1.0, source `7e0df5e`, includes installer, standalone EXE, BUILD.txt, SHA256SUMS and checklist. Requires preinstalled WebView2; current artifact expiry 14 January 2027. No release publication or deployment.

| File                                     | Bytes      | SHA256                                                             |
| ---------------------------------------- | ---------- | ------------------------------------------------------------------ |
| `XL Billing Preview_0.1.0_x64-setup.exe` | 3,114,255  | `e96803e470a5041741af3eb6e1365b5458a888601e124856351737479edbf513` |
| `XL-Billing-MVP-Beta.exe`                | 12,436,992 | `630652c539d7a24ea6c7e08ba4788226a9dea15f91311049f3e65eccfde2eb05` |

[Windows screenshots/PDFs](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/38949077003/artifacts/12068932939) · [independent inspection artifact](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/actions/runs/38949077003/artifacts/12068703633). Exact extracted log JSON: [native environment, 12 geometry configurations and PDF results](evidence/desktop-entry-pr8/7e0df5e/windows-native-verification.json), [installed lifecycle](evidence/desktop-entry-pr8/7e0df5e/windows-installer-results.json), [owner byte verification](evidence/desktop-entry-pr8/7e0df5e/windows-owner-verification.json), [artifact identities/digests](evidence/desktop-entry-pr8/7e0df5e/windows-artifacts.json), [quality CI](evidence/desktop-entry-pr8/7e0df5e/quality-ci.json).

The NSIS payload differs legitimately from the standalone EXE because Tauri patches bundle metadata. Installed bytes are compared with that exact extracted payload, while both published executables have separate hash checks. Private Windows ZIPs were inspected by the independent Actions job; local visual review of Windows screenshots is not claimed. Browser screenshots below were visually reviewed.

## Local evidence

[Exact local results](evidence/desktop-entry-pr8/0c21fb9/local-verification.json), [12-case measured geometry](evidence/desktop-entry-pr8/0c21fb9/browser-layout-geometry.json), [committed source hashes](evidence/desktop-entry-pr8/0c21fb9/source-identity.json), [browser PDF inspection](evidence/desktop-entry-pr8/0c21fb9/browser-pdf-verification.json), [actual Linux native smoke](evidence/desktop-entry-pr8/a6ba0b5/native-linux-smoke.json).

Screenshots show real synthetic browser-to-Rust integration, not Windows certification: [3 rows](evidence/desktop-entry-pr8/0c21fb9/popup-standard-3-1366x768.png), [7 rows](evidence/desktop-entry-pr8/0c21fb9/popup-standard-7-1366x768.png), [41 rows](evidence/desktop-entry-pr8/0c21fb9/popup-standard-41-1366x768.png), [DETAILS 41 rows](evidence/desktop-entry-pr8/0c21fb9/popup-details-41-1366x768.png), [7 rows at 1920×1080](evidence/desktop-entry-pr8/0c21fb9/popup-standard-7-1920x1080.png), [41 rows at 1920×1080](evidence/desktop-entry-pr8/0c21fb9/popup-standard-41-1920x1080.png). All twelve screenshot/geometry attachments are also in the full browser report.

## Separate final review

[Retained final review evidence](evidence/desktop-entry-pr8/7e0df5e/final-review.json). Review scope: final diff against original PR head, original acceptance assertions and independent renderer/PDF/byte checks. Rust financial/domain/application code, contracts, schema, backups, snapshot and draft-persistence code have no diff against the stacked base. All original native numerical/save/restart/40-row/PDF assertions remain; the 40-row scroll criterion now additionally covers 41 rows. New tests measure focused input vs sticky header/grid bounds, selected-option hit testing, summary vs footer geometry, horizontal overflow, keyboard selection, exact saved amounts and draft restart. The prior seven-row browser test now requires internal scrolling and a fully visible choice without forcing the choice into view.

## Platform limits

Browser-to-Rust/SQLite tests establish local integration, not Windows IPC. Hosted Windows WebView2 renderer PDF output does not certify Windows system print dialogs, physical printers, owner security prompts or actual OS 100/125/150% display scaling. Use the [existing owner checklist](../tests/windows/OWNER_TEST.md) for those separate gates. No financial or recovery policy was changed; [existing limits](KNOWN_LIMITATIONS.md) still apply. The [Issue #7 implementation plan](ISSUE_7_IMPLEMENTATION_PLAN.md) was prepared after these checks passed; this PR introduces no City schema change.
