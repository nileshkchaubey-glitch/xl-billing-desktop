# Dell cleanup impact and 0.1.9 isolated acceptance gate — 23 October 2026

## Read-only observation and scope

- Workspace: `C:\dev\xl-billing-integration`, branch `feature/f02-f04-integration`, HEAD `357df657c149bd3ae638c493a0c7439ade86ff99`; existing uncommitted `.gitignore` ignore-pattern change retained. Separate UI worktree HEAD `ca2e351148f9d5b2c93e56e3c21790557f6fea4f`; untracked legacy and UI reference folders untouched.
- Current C: free space: 20.19 GiB; before previous cleanup: 10.58 GiB, an approximate 9.61 GiB increase. This is space recovery, NOT production acceptance.
- Previous cleanup removed regenerable integration Rust debug/release targets and UI worktree target. No native rebuild or existing application changes were performed by this audit.
- **Cleanup incident:** an earlier recursive deletion of ignored `C:\dev\xl-billing-desktop\artifacts` was stopped after partial deletion. Inventory before: 8,855 files, about 660 MiB; current: 3,183 files, 304.19 MiB. Current files include 501 SQLite/DB/WAL/SHM/backup-related candidates, around 151.72 MiB. This is NOT evidence that all earlier QA databases survived. Deleted ignored files cannot be reconstructed from Git automatically.
- Missing historical QA directories include `artifacts/owner-account-installer-qa-20261021`, `artifacts/rapid-mvp`, `artifacts/backup-simple-20261021`, `artifacts/invoice-import-easy-20261021`, `artifacts/smart-item-search`, and `artifacts/ui-final-review`. Some `artifacts/windows-013`, `windows-014`, `windows-125-owner-review` and `windows-dpi-review` remain. Documentation references to deleted raw artifacts should not be treated as live reproducible evidence.
- All Git-tracked application source and tracked `docs/evidence` / `docs/WINDOWS_011–016` files inspected remain tracked; no Git-tracked deletions were observed. No customer SQLite files or owner business-database directories were read, copied or deleted during this verification; only installed application EXE and uninstall-registry metadata were read. Historical evidence claims are not newly rerun passes.

## Installer and installed-profile identity (metadata only)

- Frozen 0.1.9 installer at `%USERPROFILE%\Downloads\XL-Billing-0.1.9-Owner-Test-3bbbb5d\XL-Billing-0.1.9-Owner-Test-3bbbb5d\XL-Billing-0.1.9-Setup.exe`: 3,758,967 bytes, SHA-256 `f723530f02fd8f2c47f6e0df63e2e28dca18dd530938c8db0fb04268e4a80d29` — MATCHES recorded candidate.
- Adjacent frozen 0.1.9 app EXE: 15,738,880 bytes, SHA-256 `3bde881bd6560b0dccdc6b4b8a79ad1a254ea4b43994afbba0a9586f1547c83c` — MATCHES recorded candidate.
- IMPORTANT live drift: `%LOCALAPPDATA%\XL Billing\xl-billing-desktop.exe` and HKCU uninstall metadata both indicate installed **0.1.9**, not handoff's earlier 0.1.8. EXE file timestamp 23 Oct 2026 15:34 local; observed process started 19:06 local. Installed EXE is 15,738,880 bytes but SHA-256 `e64c2e6511f6eb96f08620ba3c9eef406e642fa8ef530dc8b59e34562866e744`, DIFFERENT from frozen standalone release EXE. Exact installed package provenance and upgrade history are UNVERIFIED; this is not proof of malicious modification. Do not launch, upgrade, uninstall or test this installed owner profile.
- Historical 0.1.8 setup at documented `Downloads\XL-Billing-0.1.8-Owner-Test\XL-Billing-0.1.8-Setup.exe` was absent, and a filename-limited search in Downloads and both project worktrees found no `*0.1.8*Setup*.exe`.

## Minimal Windows acceptance: BLOCKED (0/4 executed)

- NSIS install and ordinary shortcut: BLOCKED.
- Fresh local synthetic backup -> isolated restore -> restart: BLOCKED.
- Synthetic A5 PDF file with exact saved totals: BLOCKED.
- Separate disposable 0.1.8 -> 0.1.9 data-preserving upgrade: BLOCKED (also need verified prior installer).
- Reason: current shell is Dell owner `dell\nilesh`, non-elevated; `Get-VM` returns access denied, Windows optional VM feature checks require elevation, and Windows Sandbox executable was not found. Existing `CodexSandbox*` local users are NOT a verified isolated Windows install environment and were not used. No safe accessible disposable VM/account was verified.
- 0 FAIL is not a PASS: NO installer execution, customer data, business profile, OS security changes, new installer, paid signing, Git push/merge, test reruns or live OAuth access were attempted.

## Production-readiness decision

**BLOCKED — NOT CUSTOMER/PILOT READY.** Historical source-level tests retain their original documented scope only. The frozen owner-test package is hash-verified but unsigned; independent disposable OS runtime validation, prior-version upgrade preservation, physical printer and 125% DPI owner acceptance, provenance review of installed EXE and explicit owner pilot approval remain outstanding.

**ONE NEXT ACTION:** Provision an isolated disposable Windows 11 x64 VM with WebView2/VC++ prerequisites and a known-good synthetic 0.1.8 installer/baseline, without connecting it to real owner/customer app data. Only then execute the four-item smoke once; preserve frozen 0.1.9 artifacts and all remaining QA records.
