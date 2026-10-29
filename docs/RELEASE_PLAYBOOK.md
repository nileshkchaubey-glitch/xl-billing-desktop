# XL Billing Desktop - Release checklist

**Current release is NOT APPROVED; packaging PAUSED.** Application source `13b6be12f273baef5cdef172ac75650c956413b3` on `release/0.1.10-customer-20261029` removes the legacy JSON import UI regression. Existing unsigned OWNER-REVIEW CANDIDATE from `546b095` / recovery source `2df1933` is **STALE, NOT CUSTOMER-READY**; exact unchanged artifact record: [START_HERE](START_HERE.md#owner-review-candidate-not-certified). Focused React/flag tests, TypeScript, scoped lint/format and architecture checks PASS; no unresolved executed regression-test FAIL. Build/install/print/finance/Drive baseline reruns SKIPPED. Genuine prior-version upgrade and automated native error-path acceptance remain BLOCKED. Full historical offline-release test compatibility is UNVERIFIED because its unconditional cloud exclusion predates approved manual Drive.

## Current authorized gate

**Latest owner instruction overrides earlier conditional packaging authority: NO build, installer, Tauri packaging or installation now.** Only bounded audit, importer UI removal, focused synthetic checks and local commits are authorized. Preserve all existing artifacts and owner recovery acceptance. No push/merge/customer-PC installation, deployment, paid services or real-data changes; printing source/tests frozen. **One next action:** pause for owner UI/UX improvement preferences.

Additional explicit owner authorization allowed one unsigned owner-review NSIS before acceptance. That candidate was built and statically verified but not certified or installed during the original Codex build. The later owner-tested 0.1.10 installation has not been hash-bound to this artifact. It used existing local Windows/VS tools, Cargo `--offline --locked`, exact Drive frontend flag, required native features without `test-support`, and isolated ignored target/output paths. No OAuth ID/secret was supplied; one-click OAuth is not preconfigured and the existing manual fallback remains. Existing archived candidate and Drive Test NSIS were preserved. No repeated implementation, printing, OAuth/Drive acceptance, native GUI or upgrade testing.

## Owner-executed backup/recovery acceptance — 29 October

Owner reports **PASS** for a full Dell 0.1.10 fresh-install, Google Drive encrypted backup, uninstall **including local data deletion**, and in-app encrypted restore with all business records recovered accurately. Screenshots show backup controls, locally connected Google account and a "Backup restored and verified" result. The exact installed binary hash and post-recovery ledger counts were not independently captured in this new cycle. Do not repeat this successful owner test or the existing A5, Google Drive engine, downloaded decrypt and prior 190-invoice/119-payment drill merely to duplicate evidence.

This is **not** a previous-version installer-over-existing-profile upgrade. The release still needs isolated genuine in-place upgrade/invariant acceptance; previous native GUI automation was blocked, while the owner has accepted its happy-path operation. Customer-ready certification is NOT APPROVED.

## Later acceptance gates (paused; not an execution order)

1. Verify actual repository/worktree/branch/HEAD/status, active work and C: free space >=1.5 GB before and during each stage; stop below that threshold, never clean automatically. Preserve source/QA/artifact identities separately.
2. Finish native GUI recovery on a new synthetic profile: picker/cancel, masked words, errors/retry, authenticated decrypt, schema/size/hash/integrity, separate-copy creation, explicit activation and restart. Service/browser tests alone do not certify this gate.
3. On an accessible disposable Windows account/VM, establish the exact previous-version installer baseline. Record installer/source hashes and a verified pre-upgrade backup. Run a genuine installer-over-existing-install upgrade; retain the production app identity. Never run this drill under the owner's installed profile, and never use reinstall or restored-copy testing as upgrade proof.
4. Compare invoices, payments/allocations, Parties, Items, settings, numbering, immutable import evidence/snapshot hashes and full data checksums before/after upgrade and restarts. Preserve exact results and rollback evidence; any unavailable item is BLOCKED, never PASS. Current execution measured none of these across an upgrade.

## Future package requirements (fresh action-specific approval required)

- Keep npm/Cargo/Cargo.lock/Tauri at 0.1.10, product **XL Billing**, identifier **in.xlbilling.desktop.preview**, normal binary `xl-billing-desktop`; no `drivetest` identity.
- Use Windows native features **desktop,manual-drive-backup,custom-protocol** and exact frontend flag **VITE_ENABLE_MANUAL_DRIVE_BACKUP=true**. Never `test-support`, acceptance/debug endpoints or browser bridges in a customer package. Keep relative `frontendDist` so assets are embedded.
- Use `apps/desktop/src-tauri/tauri.windows-beta.conf.json` for current-user offline NSIS; existing WebView2/VC++ are prerequisites. If already configured, pass only the public desktop OAuth Client ID through existing `XL_GOOGLE_OAUTH_CLIENT_ID`; invent no ID/secret. Upload passphrase and consent remain mandatory.
- Build into a new artifact directory; never overwrite the old owner-test installer or earlier 0.1.10 candidate. First verify whether an exact matching final package already exists. Record exact frozen application SHA, final absolute EXE path, bytes, SHA-256, features, frontend identity and signing status; independently inspect package contents and runtime. A successful build is not release approval.
- Owner-review EXE path/bytes/hash: [verified candidate record](START_HERE.md#owner-review-candidate-not-certified). Customer certification remains **BLOCKED / NOT APPROVED** until remaining native GUI acceptance scope and the genuine disposable-upgrade requirements pass. A new build is not needed merely to repeat completed packaging; any later source change requires a separately identified artifact. Customer distribution/install remains outside this authorization.

## Rollback

No installed/real-profile changes occurred during this execution. Keep source commits and existing binaries; a reviewed source revert of `2df1933` can remove this recovery addition while preserving manual Drive integration `311beff`. Never reset protected worktrees or discard untracked work.

Before a future upgrade retain verified off-device/pre-upgrade backups and original profile selection. Migration is additive/checksummed. Restore verified older evidence only into a fresh isolated profile; do not replace the only original, silently downgrade schema or run an older executable against newer data. Keep installer rollback distinct from data recovery.

Historical dated acceptance and prior release narratives remain in Git history and linked evidence. Owner printing assertions are not independently rerun physical PASS claims. Never promote this source checkpoint into customer-release readiness.
