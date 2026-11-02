# XL Billing 0.1.9 — Owner pilot approval and Dell dataset audit (23 October 2026)

## Owner authorization

On 23 October 2026, the owner explicitly **approved the 0.1.9 version status** and authorized application testing on the **current Dell PC dataset**, which the owner designated non-production-critical and permitted to be modified or deleted if needed for testing. This does **not** authorize manipulating the customer PC, customer files, publishing, pushing, merging, installer replacement, unverified database deletion or treating the app as unrestricted production-certified.

**Current disposition: owner-approved controlled customer live pilot of 0.1.9** (owner reports installed billing entry, legacy import, backup/restore, printer and balance reconciliation PASS). Independent disposable Windows upgrade/install certification remains separate and NOT completed. This newer owner approval supersedes _only_ previous notes asserting pilot approval was not yet granted; keep their historical observations and original evidence.

## Live identity and scope

- Dell integration repository: `C:\dev\xl-billing-integration`, branch `feature/f02-f04-integration`, HEAD `357df657c149bd3ae638c493a0c7439ade86ff99`.
- Frozen 0.1.9 packaged source: `3bbbb5db37965c4ce56250065aff2b2fe26fe667`; Tauri/npm/Cargo 0.1.9.
- Dell current-user installed `xl-billing-desktop.exe` 0.1.9; at audit start its normal app process was running and responding. At audit close, no XL Billing process was active. Queried Windows Application crash events (IDs 1000/1001/1026 over last three hours) showed no related event. **Owner confirmed in the next conversation turn that they manually closed the app. This is an expected normal close, not a demonstrated crash.** No attempt was made to relaunch or force-stop the app.
- Installed/frozen standalone EXE hashes differ because the Tauri bundle-type marker is `NSS` in the installed NSIS EXE and `UNK` in the frozen standalone EXE: binary comparison isolated **three differing bytes** within `__TAURI_BUNDLE_TYPE_VAR_...`. This is expected packaging identity behavior, not evidence of changed financial code.
- Codex app/VS Code/cloud support processes exist. No command-line proof they own this integration checkout. Preserve all existing uncommitted edits, including `.gitignore` and living-doc changes.
- Current selected Dell profile resolves through `xl-active-profile.json` to a `restored-workspaces` profile. No customer machine, other profiles or source backup exports were opened.
- **No installer build, reinstall, Google OAuth, app/source edit, push, merge or customer-data access.**

## Actual fresh Dell validation

Used Python standard `sqlite3` on the selected Dell dataset through a read-only SQLite source connection. Created a **temporary online SQLite backup** to get one consistent committed test copy, executed checks against that copy only, then automatically deleted the temporary copy. Original database left unchanged. No raw Party/Item/customer names or record payloads were copied into repository or exposed in this report.

- Snapshot created: **PASS**
- `PRAGMA integrity_check`: **ok**
- `PRAGMA foreign_key_check`: **0 violations**
- Applied schema migrations: **1–9 contiguous**
- Data shape: **1 business, 70 Parties, 154 Items, 188 invoices (185 imported), 116 payments, 116 invoice payment allocations, 308 audit entries, 1 import batch**.
- **16 aggregate financial consistency checks: 16/16 PASS; 0 issues**:
  1. Case-insensitive invoice-number uniqueness
  2. Invoice idempotency-key uniqueness
  3. Valid invoice gross/discount/total ranges
  4. Positive receipt amounts
  5. Payment amount equals all allocations
  6. Same Party/business across payment allocations
  7. No issued invoice with active cash + adjustments greater than total
  8. Non-imported invoice has lines
  9. Non-imported invoice line subtotal reconciles
  10. Non-imported invoice header total equals subtotal minus discount
  11. No payment dated earlier than its invoiced sale
  12. No legacy request missing its imported snapshot
  13. No duplicate invoice revision number
  14. Valid invoice status
  15. **185/185 imported snapshot JSON SHA-256 hashes match**
  16. Positive payment allocation amounts
- **Actual customer PC** remains outside this tool session; customer installation/printing/import success is **owner-reported**, not independently exercised by this audit.
- **Not tested now**: live app UI keyboard/navigation, Save PDF visual/page dimensions, power-loss recovery, actual installer uninstall/reinstall, in-place 0.1.8-to-0.1.9 upgrade, or 125% Windows scaling. Historical source tests remain prior evidence, not new passes.

## Risks and boundaries

1. Current Dell data matches tested integrity invariants; these checks are not a full guarantee of financial correctness for every workflow, application crash, or customer deployment.
2. Keep verified off-device daily backups and reconcile first live invoices/payments/outstanding. Existing backups on the same C: drive do not cover drive loss.
3. Prior ignored QA artifact cleanup reduced raw historical evidence. Do not assume a prior missing artifact exists.
4. Unsigned Windows candidate remains a trust/SmartScreen concern; customer pilot permission does not imply signing or wider product certification.
5. Existing 0.1.9 imported-invoice edit/date correction restrictions and fixed-template A5 print remain intentional/current limits; the previously proposed next-release P1 was **cancelled by the owner on 24 October 2026** and its document removed from the worktree (recoverable in Git history). It is not an implementation instruction.
6. `docs/BACKUP_AND_RESTORE.md` still describes reviewed schema 1–6 even though current code implements 1–9. Correct separately after owner confirms whether updating the older user guide is in scope; do not alter historical release test claims.

## One next action

**One focused native A5 PDF/large-invoice print verification using a disposable copy of the approved Dell dataset** (not on the currently running working profile). No old broad test-suite reruns and no new installer without separate review. Prior 0.1.8→0.1.9 disposable in-place upgrade remains a distinct unverified gate requiring a suitable 0.1.8 baseline.

## Git/documentation

This is an informational test/approval milestone. Living docs updated with a pointer; no source code or Git commit performed, and unrelated in-progress changes preserved.
