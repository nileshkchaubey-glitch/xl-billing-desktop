# Controlled Windows release

Use [START_HERE](START_HERE.md) for version, merged source and CI status. The owner is the only current user. Internal business use and future commercial/general distribution have separate release gates. Historical customer-pilot labels identify earlier evidence, not a separate current customer.

## Protected release identity

| Property        | 0.1.12 controlled pilot                                                                                        |
| --------------- | -------------------------------------------------------------------------------------------------------------- |
| App source      | `c15c8457e4fe6264342c3e82404d47d53f439b44`                                                                     |
| Local candidate | `artifacts/customer-0112-candidate-20261115/XL-Billing-0.1.12-Customer-Pilot-CANDIDATE-UNSIGNED-x64-setup.exe` |
| File identity   | 3,824,796 bytes. SHA-256 `ED0292616E7D5B70680E8A5B79C58A4968F87B91D4D0A40F24910E9810C9D182`                    |
| Installer       | Unsigned NSIS x64, per-user, `in.xlbilling.desktop.preview`. Check WebView2 and VC++ runtime prerequisites.    |

The hash verifies bytes. Check publisher authenticity separately and preserve platform security controls. Retain the candidate, protected backups and rollback lineage.

## Gate before any live business-device upgrade

1. Get approval for the exact device, account, operation and release candidate. Verify source, version, publisher state and received SHA-256.
2. Close the app. Verify an immutable pre-upgrade backup and a separate recovery copy. Record selected profile, version, invoice numbers/counts/totals, Party and Item records, receipts, allocations, outstanding and last transaction.
3. Upgrade only in the approved scope. Applied migrations are immutable. An older binary must not open a newer-schema workspace.
4. Restart normally and compare recorded values, selection, drafts and originals. Check Save, eligible Edit/Delete, Payment-In, backup and actual A5 printing using the agreed acceptance checklist.
5. If a check differs, stop writes and preserve both profiles. Recover via an isolated verified copy.

## 0.1.13 candidate evidence

The [installed candidate checkpoint](RELEASE_0113_ACCEPTANCE.md) records the frozen source, installer and installed executable identities, native and owner evidence, and outstanding coverage. Preserve the tested candidate and existing staging ZIP unchanged. Policy approval is not live-device authorization. See the internal-use gate below for deferred hosted CI and signing; preserve historical evidence and do not relabel failures or holds as PASS.

## Internal business release

- Freeze source and installer identity; reuse matching verified installer bytes. Apply [risk-based QA](QA_PLAN.md), native Windows checks for affected behavior, verified backup and recovery, representative installer/upgrade checks and relevant owner hardware acceptance.
- A hosted CI shortage must not block development, local QA or preparation of an internal package. Record hosted results honestly and complete the consolidated hosted run when allowance is verified. An internal live rollout before hosted acceptance requires the owner's explicit acceptance of the specific outstanding risks, the exact device/account/installer and the live-device gate above. A demonstrated material product/data-safety failure blocks rollout.
- Trusted publisher signing is deferred for owner-only use. An unsigned package may be considered only with explicit publisher-risk acceptance, verified bytes/provenance and intact Windows security policy. Hash verification is not publisher authentication.
- Physical pendrive full/disconnect testing is HOLD at owner request. Preserve the unverified physical fault scope; logical fault checks remain required when affected. Automatic updater remains HOLD. No customer deployment or commercial release is implied by policy approval.
- No redundant clean-install or full-suite testing where source-matched evidence covers the required scenario. Document genuinely missing coverage and its disposition.

## v0.1.14 usability review checklist

Owner scope and examples are in [issue #26](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/26#issuecomment-7462557982). Review short English actions, recognizable icons with text, status conveyed by words, keyboard and focus order, readable contrast, and clear data-safety confirmations on each screen.

- [x] Startup and Settings first pass. Startup has one loading heading and a Try again action. Settings categories use shorter headings, retain their icons and keep a visible wait message during a busy operation. The test update screen says Test only, with Preview update and Later actions and an explicit completion message.
- [x] Dashboard, New Sale, Edit Invoice, Invoice Detail and print previews. Simplified Dashboard balance labels and locked-invoice guidance. Synthetic browser coverage includes draft entry, amendment history and both A5 templates.
- [x] Sales, Payment-In and Pending Payments. Simplified due and payment wording. The reversal confirmation identifies the receipt, Party, amount due again and retained history. Browser coverage includes keyboard invoice actions and real synthetic allocation and reversal.
- [x] Parties, Items and Reports. Reviewed search, saved rates, Applied scope and source references. Synthetic browser coverage includes Party history, master editing, complete CSV and receipt-ledger navigation.
- [x] Business setup, profile selection, local and cloud backup, restore, Opening receivables, Old Import Records and Recycle Bin. Reviewed recovery wording and original/copy distinctions. Synthetic checks cover setup recovery affordances, a separate restored profile, preserved history navigation and disabled financial actions.
- [ ] Complete integrated WebView2 keyboard, layout and accessibility checks, then owner review. Real updater restart and recovery messages need acceptance with the authorized successor lifecycle.

## Commercial/general-release gate

Require passing exact-source hosted Windows acceptance, source-matched QA, representative clean-user/default-profile lifecycle, verified off-device backup/recovery, relevant physical checks, trusted publisher signing and explicit rollout authorization. Reuse an existing exact-source pass or active run; otherwise dispatch once on the frozen candidate ref when allowance permits. Hosted synthetic and physical owner evidence remain distinct. See [owner checklist](../tests/windows/OWNER_TEST.md).
