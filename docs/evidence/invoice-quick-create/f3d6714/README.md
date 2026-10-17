# Final Issue #3 test source

Application/acceptance build source: `f3d6714f3ddfcd02adda2bc9c04499a0e23d81f6`.
The production `apps` and `packages` trees are identical to the implementation source `5ed2d7d2b681e312a5ab8897af166842d8833ad3`. Subsequent commits strengthen native/browser acceptance for normal keyboard navigation, serialized WebDriver reads and selected-label verification after closing focused search. See [source identity](source-identity.json) and the [independent follow-up review](incremental-review.md).

The full local browser suite passed **33 tests, zero failures, zero skipped** on this source. [Browser results](browser-results.json) include every case, 3/7/41-row geometry and measured synthetic-scale timings. The two PNGs show the Linux Chromium/Rust-bridge Party and Item prefill flows; the Item image intentionally retains the rejected-rate validation message before a successful retry. Actual native Windows screenshots belong to the source-identified Windows evidence artifact.

[Hosted quality evidence](quality-ci.json) records the completed source-matched CI run: 62 frontend tests, 59 Linux Rust tests, 58 standard Windows Rust tests, 33 E2E tests, the separately executed release scale/lock drill, seven browser PDF inspections and the Windows release build. The PR merge checkout's application and test trees were compared with this head and are identical. The Unix-only symlink backup regression accounts for the standard Windows Rust count difference.

Windows results are decoded from the native/independent inspection jobs' generated JSON, with workflow and artifact identities retained. Independent PDF inspection reads the existing Windows bytes using Poppler; it does not regenerate PDFs. Installer and executable SHA256 values identify the precise owner-test bytes. Physical printing, system print dialogs, actual OS DPI and owner-device/font/security acceptance remain outside hosted certification; see [the verification report](../../../ISSUE_3_VERIFICATION.md).

The three earlier failed native attempts and their corrections are retained in the sibling `5ed2d7d`, `5f6433d` and `2f228a7` directories. Each passed all 20 retained checks and failed the added scenario. No original criteria were removed. The final report distinguishes those historical failures from the final source's results.
