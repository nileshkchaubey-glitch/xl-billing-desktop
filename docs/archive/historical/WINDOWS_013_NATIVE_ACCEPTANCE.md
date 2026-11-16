# Windows 0.1.3 no-install native recovery acceptance

21 October 2026. **Acceptance execution completed with recovery failures; not customer-release approval.** Branch `feature/ui-redesign`, inspected/tested application HEAD `afdb30b10bd7d322d70dd6b82814b6939acd266e`. One worktree, initially clean tracked files, no competing active editor. Both untracked reference folders remain unopened and unchanged. Only bounded Windows QA code and documentation changed; no application/Rust/SQLite schema/financial/printing code or binary was changed or rebuilt.

## Executable and scope

The exact archived production EXE is [XL-Billing-Preview-0.1.3.exe](../../../artifacts/windows-013/candidate-20261021/XL-Billing-Preview-0.1.3.exe), **14940672 bytes**, product/file version **0.1.3**, Authenticode **NotSigned**. Independently recomputed SHA-256 before launch and on every restart:

`a1529d70680563e200945d4426d82734f292e0b1a87d14f3ed02c2eb0ae6ba65`

Current application-source digest: `d0a0c81e8f2c130274222a62bf059bb23e90043f97ed0afc6358d358eec82f5d`; per-file hashes are in the [native report](../../../artifacts/q13-mvi8mzd6/results.json). The archive manifest lacks an original source SHA/build-command attestation. Current version/source alignment and archived build log support provenance, but this audit did not reproduce the build or independently prove source-to-binary equivalence.

This is actual embedded Tauri/WebView2/native IPC/SQLite evidence, **not a browser bridge or installed application test**. Each attempt created a new marked synthetic database and isolated WebView2 cache. APPDATA, LOCALAPPDATA, TEMP and TMP were redirected only for the owned child process into its fresh repository-contained root. Explicit synthetic/imported arguments scoped both database access and selection-pointer writes; no launch used default owner app-data. No NSIS, uninstall, registry/account/security/display/printer changes, customer data, reference-folder access, remote Git operation or deployment occurred.

## Results and exact reconciliation

[Independent assessment](../../../artifacts/q13-mvi8mzd6/independent-assessment.json) is the final verdict; it supplements, without rewriting, the raw six-case report. The raw run exited zero because its six explicit criteria passed; independent health review additionally caught a failed automatic backup. The harness now classifies that status as FAIL rather than silently accepting it.

| Check                                                           | Result                | Actual evidence                                                                                                                                                    |
| --------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Production startup and isolated native database                 | PASS                  | Schema 6, integrity `ok`, zero FK violations; explicit owned path                                                                                                  |
| GUI fictional import and independent-opening approval           | PASS                  | Blocked before approval/revalidation, then three invoices/one cancelled; original workspace and JSON unchanged                                                     |
| Reimport/checksum safeguards                                    | PASS                  | Same batch/profile on retry, stale source SHA rejected, no extra destination or original-table mutation                                                            |
| Draft/restart/F8/idempotency                                    | PASS                  | Exact Party/Item/rate/received/note/key recovered; one new invoice, no duplicate; draft cleared only after save                                                    |
| Receipts, allocations and historical Reports                    | PASS                  | Exact paise below; historical cash preserved, non-cash discount excluded, cancelled invoice excluded from active debt                                              |
| Immutable snapshots and restart                                 | PASS                  | Saved historical snapshots unchanged except derived current received/balance; four normal exit-zero closes, no renderer errors                                     |
| Manual backup verification and corruption rejection             | PASS                  | Two unique GUI-created verified backups, remembered destination; same-size byte-flipped extra copy rejected; original backup/database bytes preserved              |
| Separate restore, explicit GUI switch and restored restart      | PASS on shorter root  | Restore is initially unconfirmed; source remains active until Open Restored Data; marker/pointer validated, native records and all 27 table fingerprints preserved |
| Deep-path GUI restore                                           | **FAIL**              | Longer root produces a generated 267-character database path and database-open/permissions error; shorter fresh root succeeds                                      |
| Restored automatic startup backup                               | **FAIL**              | Actual native health says `Automatic startup backup failed: Cannot write the billing database... Create a manual backup before continuing.`                        |
| Clean install / genuine 0.1.1→0.1.3 upgrade / ordinary shortcut | **BLOCKED / NOT RUN** | No verified authorized disposable Windows VM/spare machine; standalone explicit launch does not satisfy these gates                                                |
| Fresh-OS prerequisites, SmartScreen/security prompts            | **BLOCKED / NOT RUN** | Current-host execution and unsigned metadata do not certify a clean target                                                                                         |
| Windows pickers, printing, OS scaling matrix, broad suites      | SKIPPED               | Supported GUI path fields used; no printing or OS settings changed; unrelated completed suites not repeated                                                        |

The first source is only the known fictional fixture with SHA-256 `4fd4f99210afa0601e7ac8f7c45cdbe4e1d5da5df5d255f4c5928152441a3743`, copied unchanged into each fresh run. Source-envelope validation remains authoritative. Cutoff is 2026-10-10; source sales/receipt date is 2026-10-09. The explicit independent opening is not invoice debt.

| State (integer paise)             | Active invoice totals | Cash received | Non-cash adjustment | Invoice debt | Independent opening debt | Party outstanding |
| --------------------------------- | --------------------: | ------------: | ------------------: | -----------: | -----------------------: | ----------------: |
| Initial import                    |               1200000 |        300000 |              100000 |       800000 |                   250000 |       **1050000** |
| New sale, total 12345 / cash 2345 |               1212345 |        302345 |              100000 |       810000 |                   250000 |       **1060000** |
| Mixed cash receipt 9000           |               1212345 |        311345 |              100000 |       805000 |                   246000 |       **1051000** |
| Restored/restarted                |             identical |     identical |           identical |    identical |                identical |       **1051000** |

The mixed receipt allocates **5000** to LEGACY-ACTIVE-1 and **4000** to the independent opening. Invoice cash allocations total **307345**; plus opening allocations **4000** equals cash **311345**. Invoice balances **595000 + 200000 + 10000 = 805000**; plus opening **246000** gives **1051000**. Four invoice headers include one cancelled; three cash receipts, three invoice allocations, one opening allocation, one non-cash adjustment, one independent opening, zero drafts and ten audit events. Native number `XL/2026-27/000001` is unique; **XL** next sequence is **2** (the separately retained LEGACY series remains 1).

## Failures and bounded fixes

Original attempts are retained rather than overwritten:

- `artifacts/windows-013/native-1792594092577/`: sandboxed WebView2 endpoint unavailable before GUI acceptance. Authorized outside-sandbox execution with the same fresh-root protections succeeded.
- `native-1792594203882`, `native-1792594293542`, `native-1792594400814`: harness selectors corrected for actual navigation and concatenated label/help text.
- `native-1792594482372`: autocomplete test matched a hidden native select option; scoped named listbox plus actual Enter fixes the harness.
- [Deep restore failure](../../../artifacts/windows-013/native-1792594579456/results.json): five successful cases, then actual restore error. No timeout, assertion, data-size, checksum or application change was used to conceal it.
- `artifacts/q13-mvi8le8g/`: shorter-root restore succeeded; a harness health read raced the intentional renderer reload and was correctly rejected by the workspace-generation safeguard. Waiting for the actual New Sale reload fixes that read race; no financial command is retried across a workspace switch.
- [Final raw six-case run](../../../artifacts/q13-mvi8mzd6/results.json): six criteria PASS, four normal exits and 14 PNGs. [Independent assessment](../../../artifacts/q13-mvi8mzd6/independent-assessment.json) identifies the automatic-backup FAIL from that same native health response. Final startup-verdict code was verified against the captured real response plus PASS/pending classification controls, without rerunning the completed native workflow.

The longer generated restore database path is 267 characters; the shorter successful restored database path is 247. Its automatically nested startup-backup path is longer again. This supports **path-length-sensitive native SQLite opening failures**, but the application masks the underlying system error as a generic permissions message. No permissions were changed. Arbitrary long-path recovery and restored automatic safeguards are **not accepted**. Manual backup success before restore is not evidence that automatic backup succeeded afterward. Application fixes require a separate task; the archived candidate remains untouched.

Raw main-file hashes are frozen after normal close/checkpoint and compared while inactive. Live SQLite WAL checkpointing can legitimately alter main-file bytes; logical table hashes, audit rows and immutable records are used while active. Original synthetic database, imported inactive database, source JSON, both backup databases and manifests remained preserved. Owner profiles/backups were neither read nor compared; no claim about inspecting those bytes is made.

Workspace selection evidence covers the synthetic-root import pointer, explicit Open Restored Data switch and restored marker/pointer identity. **Explicit profile arguments override the pointer on restart**, so correct record recovery does not establish ordinary installed-shortcut selection.

## Reproduction and focused checks

Use the existing local Node 26.2.0 runtime (`node:sqlite` is QA-only), Playwright and the pinned archived EXE. No build/server/bridge is needed:

```powershell
$env:XL_WINDOWS_ACCEPTANCE_SYNTHETIC='1'
$env:XL_NATIVE_RECOVERY_ONLY='1'
$env:XL_CANDIDATE_APPLICATION='C:\dev\xl-billing-desktop\artifacts\windows-013\candidate-20261021\XL-Billing-Preview-0.1.3.exe'
$env:XL_CANDIDATE_SHA256='a1529d70680563e200945d4426d82734f292e0b1a87d14f3ed02c2eb0ae6ba65'
$env:XL_CANDIDATE_SOURCE_REVISION='afdb30b10bd7d322d70dd6b82814b6939acd266e'
node tests/windows/owner-candidate-acceptance.mjs
```

The source-revision opt-in must match the inspected local HEAD. After the QA/documentation commit, substitute that exact HEAD only if the application-source digest remains the one above; this does not relabel the archived binary's provenance. The final harness now exits nonzero for a failed/pending restored automatic backup. Every invocation creates a new root and refuses to reuse another profile.

Fresh checks: `node --check` for both harness files, scoped ESLint/Prettier, architecture **8/8** plus boundaries, exact read-only SQLite counts/sequence, three startup-verdict classification assertions and documentation links/diff checks. Full frontend/Rust/financial/installer suites and rebuild were not required or rerun. The initial scoped lint's two unused destructuring variables were fixed; an initial post-run sequence check selected the LEGACY row and was corrected to the authoritative XL prefix, without database writes.

Actual screenshots: [gallery](../../../artifacts/q13-mvi8mzd6/review.html), [draft recovery](../../../artifacts/q13-mvi8mzd6/draft-recovered.png), [saved source invoice](../../../artifacts/q13-mvi8mzd6/imported-saved-snapshot.png), [receipt](../../../artifacts/q13-mvi8mzd6/mixed-receipt-allocations.png), [corruption rejection](../../../artifacts/q13-mvi8mzd6/corrupt-backup-rejected.png), [restore before switch](../../../artifacts/q13-mvi8mzd6/restore-ready-before-switch.png), [restored restart](../../../artifacts/q13-mvi8mzd6/restored-restart-settings.png). These are actual native-window captures, not a fresh OS-DPI matrix. The QA/report delivery commit is recorded in `artifacts/q13-mvi8mzd6/delivery-identity.json` after the local commit.

**ONE next task:** fix and regress the reproduced nested-path restore/automatic-backup failure with actionable native errors, then rerun only those affected recovery cases on a new versioned candidate. Installer/security acceptance remains a separate blocked gate; no customer installation is approved.
