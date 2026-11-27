# Controlled Windows release

Use [START_HERE](START_HERE.md) for version, merged source and CI status. The limited customer pilot and any wider rollout are separate acceptance scopes.

## Protected release identity

| Property        | 0.1.12 controlled pilot                                                                                        |
| --------------- | -------------------------------------------------------------------------------------------------------------- |
| App source      | `c15c8457e4fe6264342c3e82404d47d53f439b44`                                                                     |
| Local candidate | `artifacts/customer-0112-candidate-20261115/XL-Billing-0.1.12-Customer-Pilot-CANDIDATE-UNSIGNED-x64-setup.exe` |
| File identity   | 3,824,796 bytes. SHA-256 `ED0292616E7D5B70680E8A5B79C58A4968F87B91D4D0A40F24910E9810C9D182`                    |
| Installer       | Unsigned NSIS x64, per-user, `in.xlbilling.desktop.preview`. Check WebView2 and VC++ runtime prerequisites.    |

The hash verifies bytes. Check publisher authenticity separately and preserve platform security controls. Retain the candidate, protected backups and rollback lineage.

## Gate before any customer-device upgrade

1. Get approval for the exact device, account, operation and release candidate. Verify source, version, publisher state and received SHA-256.
2. Close the app. Verify an immutable pre-upgrade backup and a separate recovery copy. Record selected profile, version, invoice numbers/counts/totals, Party and Item Unicode, receipts, allocations, outstanding and last transaction.
3. Upgrade only in the approved scope. Applied migrations are immutable. An older binary must not open a newer-schema workspace.
4. Restart normally and compare recorded values, selection, drafts and originals. Check Save, eligible Edit/Delete, Payment-In, backup and actual A5 printing using the agreed acceptance checklist.
5. If a check differs, stop writes and preserve both profiles. Recover via an isolated verified copy.

## 0.1.13 candidate evidence

The [26 November installed candidate checkpoint](RELEASE_0113_ACCEPTANCE.md) records tested source, unsigned installer and installed executable identities, native and owner-reported checks, evidence hashes and unresolved release gates. It is not a signed or authorized customer release. Keep the tested candidate ref unchanged until the exact-SHA gate is resolved. The owner deferred physical pendrive full/disconnect testing on 27 November; record this as deferred, not passed. Any later urgent customer update must follow the same device approval, verified backup and recovery gates. Automatic updates remain deferred.

## General-release gate

Before building a release candidate, require a passing Windows acceptance run on its exact source SHA. Reuse an existing pass or wait for an active run. If no run exists, dispatch Windows acceptance once on the candidate ref and verify the run SHA.

Use source-matched [QA](QA_PLAN.md), representative clean-user/default-profile Windows lifecycle, verified backup and restore, owner hardware checks, publisher/signing decision and explicit rollout approval. Hosted synthetic acceptance and owner-reported pilot checks provide distinct evidence. See the [owner checklist](../tests/windows/OWNER_TEST.md).
