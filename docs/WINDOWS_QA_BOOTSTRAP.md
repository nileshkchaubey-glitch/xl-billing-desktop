# Fast, isolated Windows QA setup

This is a development-only convenience layer. It does not change production binaries,
financial rules, schema 11 or OneDrive behavior. Follow the current internal/commercial release gates in [RELEASE_PLAYBOOK](RELEASE_PLAYBOOK.md).
Use it on an independent Git worktree and never on a customer profile.

## Tested baseline / ownership

- Created on branch chore/qa-isolation-bootstrap from GitHub main
  f55b82f3be1687623d7b3a5669b8316c038dc22f (23 November 2026).
- Dell: Windows 11 Pro build 26100, 8 GB RAM, approximately 9 GB free on C:.
  A full local Windows VM is not appropriate while resources are this constrained.
- The existing C:\dev\tools\node-v24.22.0-win-x64 and Rust 1.96.0 match repository
  expectations. Reuse locked npm/Rust dependencies rather than globally upgrading.
- Existing Windows hosted acceptance and Quality workflows remain the source-matched
  isolated native verification. They skip draft PRs and preserve manual dispatch.

## One-time setup and repeat use (PowerShell)

Run `doctor` from any checkout. Use a separate linked worktree such as
C:\dev\xl-billing-qa-setup for the other modes:

    .\scripts\qa-bootstrap.ps1 -Mode doctor
    .\scripts\qa-bootstrap.ps1 -Mode deps
    .\scripts\qa-bootstrap.ps1 -Mode focused -TestPath apps/desktop/src/features/settings/CloudBackup.test.tsx
    .\scripts\qa-bootstrap.ps1 -Mode sandbox

- doctor: free RAM/disk, pinned Node/Rust, revision, dependencies and Sandbox
  readiness. Read-only; no dependencies installed and no tests executed.
- deps: npm ci --no-audit --no-fund using the repository lockfile and pinned
  Node 24 in this worktree. Only run when dependencies are missing or the
  lockfile changes. No global upgrades or app installer.
- focused: only the named colocated Vitest file, one worker. No full suite.
  More comprehensive checks belong to the existing QA plan and GitHub CI.
- sandbox: generate artifacts/qa-sandbox/xl-billing-offline-qa.wsb and an empty
  synthetic-input directory. Does not launch/install Sandbox or an app.
  Add only approved synthetic test files to this ignored staging directory.

## Isolation boundaries

1. **Source/dependencies:** separate worktree/branch; no mutation of canonical
   C:\dev\xl-billing-desktop, archived worktrees or customer files.
2. **Application data:** every automated test must create a synthetic profile.
   A worktree or folder alone is not an isolated Windows installation.
3. **Real native/installer verification:** choose affected checks under [QA_PLAN](QA_PLAN.md). Reuse verified local native/installer evidence for internal use; use the existing .github/workflows/windows-acceptance.yml at a consolidated integration checkpoint when allowance permits. Exact-source hosted acceptance is required for commercial/general release. Do not duplicate already covered scenarios.
4. **Optional local OS isolation:** generated .wsb disables networking,
   clipboard, printer redirection and virtual GPU, and maps only a read-only input
   folder. Windows Sandbox is not currently enabled on Dell; enabling it requires
   an elevated OS-feature change, potentially a reboot, and sufficient RAM.
   Do not automatically enable or launch it. Microsoft recommends 8 GB total
   RAM; Dell has limited free memory. Offline Sandbox cannot validate real
   OneDrive upload or sign-in, or physical printer output.
5. **Cloud/customer gates:** real-account OneDrive recovery and physical printer
   checks remain separate owner-approved scopes. Preserve backups and originals.
   Do not map OneDrive, AppData, live DB or credentials into QA.

## Smallest meaningful checks

| Change                | Local feedback                                     | GitHub/owner gate                         |
| --------------------- | -------------------------------------------------- | ----------------------------------------- |
| React UI              | Focused Vitest + relevant type/lint                | Quality PR                                |
| Rust finance/backup   | Focused Rust integration with synthetic DB         | Quality + native Windows if affected      |
| Windows IPC/installer | Focused build/preflight                            | Windows PR acceptance on exact SHA        |
| Printing              | Changed Playwright/PDF assertions                  | Native PDF / owner paper only when needed |
| Docs/test bootstrap   | PowerShell parse + doctor + sandbox XML inspection | No application test suite                 |

Do not weaken a failing assertion or call a skipped test PASS. Source SHA,
platform, scope, pass/fail and risks must be reported separately.
Reuse a prior successful native test only for an identical source tree and
compatible validation scope. Internal and commercial release decisions follow [RELEASE_PLAYBOOK](RELEASE_PLAYBOOK.md); do not repeat a native suite for documentation edits.

## Verified local checks (23 November 2026)

- Locked npm install: PASS (310 packages, no global upgrade); the install printed
  an esbuild lifecycle approval warning, but the focused test completed.
- CloudBackup Vitest: PASS, 11/11 tests in 4.42 seconds on the verified base SHA.
- PowerShell syntax: PASS (zero parser errors); Sandbox XML parsed and confirmed
  disabled networking, read-only mapping and 2048 MB configured memory.
- Existing pinned Node 24, Rust 1.96, MSVC, Windows SDK, WebView2 and Chromium
  are installed on Dell. Local Windows Sandbox actual execution: NOT RUN
  (feature not enabled, constrained free RAM). Native hosted CI is separate.

Reference: [Windows tests](../tests/windows/README.md),
[QA plan](QA_PLAN.md), [development guide](DEVELOPMENT_GUIDE.md),
[release gates](RELEASE_PLAYBOOK.md).
