# XL Billing 0.1.9 — offline-first owner-test installer (23 October 2026)

## Frozen application source

- Owner explicitly approved exactly **one 0.1.9 Offline Windows owner-test installer candidate build** after reviewing packaging prep.
- Code/source branch: `feature/f02-f04-integration`; **immutable build-source commit** `3bbbb5db37965c4ce56250065aff2b2fe26fe667`.
- Version: **0.1.9** in `package.json`, `package-lock.json`, `apps/desktop/src-tauri/Cargo.toml`, `apps/desktop/src-tauri/Cargo.lock`, `apps/desktop/src-tauri/tauri.conf.json`; version-only code change. No financial logic, DB migrations, invoice data, user UI/IPC changes since release gate `edcb584`.
- Same app identifier `in.xlbilling.desktop.preview`, preserving prior profile namespace. Normal release feature `desktop` only (**without** `test-support`). Owner's currently installed app remained **0.1.8**, not modified/updated.
- Per-user 64-bit NSIS uses `apps/desktop/src-tauri/tauri.windows-beta.conf.json` existing `installMode=currentUser`, `allowDowngrades=false`, `webviewInstallMode=skip`. Google Drive production Settings and native IPC remain disabled; OAuth code retained only in non-release test-support mode.

## Exactly one approved release build — PASS

Ran **once** from `C:\dev\xl-billing-integration`:

```powershell
npm run tauri -- build --features desktop --config src-tauri/tauri.windows-beta.conf.json
```

- Frontend production build (`tsc --noEmit` + Vite) PASS as an integral part of bundle creation.
- Optimized Rust Release executable and x64 NSIS: **PASS**. Windows build output:
  - `apps/desktop/src-tauri/target/release/xl-billing-desktop.exe`
  - `apps/desktop/src-tauri/target/release/bundle/nsis/XL Billing_0.1.9_x64-setup.exe`
- Retained frozen **owner-test artifact copies** under `%USERPROFILE%\Downloads\XL-Billing-0.1.9-Owner-Test-3bbbb5d`. Copies' SHA-256 independently compared against original build output: **MATCH**.
- Files in retained folder: `XL-Billing-0.1.9.exe`, `XL-Billing-0.1.9-Setup.exe`, `SHA256SUMS.txt`, `BUILD.txt`, `READ-ME-FIRST.txt`.

| File                         |      Bytes | SHA-256                                                            | Windows signature | File/Product version |
| ---------------------------- | ---------: | ------------------------------------------------------------------ | ----------------- | -------------------- |
| `XL-Billing-0.1.9.exe`       | 15,738,880 | `3bde881bd6560b0dccdc6b4b8a79ad1a254ea4b43994afbba0a9586f1547c83c` | **NotSigned**     | 0.1.9                |
| `XL-Billing-0.1.9-Setup.exe` |  3,758,967 | `f723530f02fd8f2c47f6e0df63e2e28dca18dd530938c8db0fb04268e4a80d29` | **NotSigned**     | 0.1.9                |

## Scope and safety

- **No new QA repeats:** Prior source evidence remains 50/50 focused React, 22/22 Rust backup/recovery/PDF, 11/11 architecture etc. These suites were **not rerun**; Tauri's own frontend compile is expected and not a separate test campaign.
- No customer SQLite, owner installed 0.1.8, Google account, cloud backup, customer installation, VM setup, GitHub push/merge, paid signing, release distribution or disk cleanup was accessed/changed.
- Historical unsigned installer status reproduced in this candidate. **Unsigned executable may show Unknown Publisher/SmartScreen**, do not disable Windows protections, do not claim trusted signed software.
- WebView2 Evergreen and VC++ x64 runtime prerequisites must already be installed; offline NSIS configuration skips WebView2 bootstrap.
- **The successful build, hashes and metadata are NOT a customer-ready safety acceptance.**

## One next bounded acceptance / outstanding blocker

Only a **minimal isolated disposable Windows VM/account smoke** before customer-pilot authorization: install/shortcut, synthetic local Backup Now → verified **isolated** Restore and normal restart, A5 Save PDF output/amounts, and data-preserving upgrade from a synthetic 0.1.8 baseline to this 0.1.9 candidate. Owner checks printing/display/backup medium on intended device. Record only these unique runtime release risks; skip duplicated frontend/Rust suites and broad E2E/visual tours. Never test by upgrading the owner's installed 0.1.8 or by using live customer data.

Obtain separate owner approval for pilot/customer installation and final R08 safe disk cleanup; no automatic deployment or software-update activation.
