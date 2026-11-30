# Controlled Windows release

Use [START_HERE](START_HERE.md) for version, merged source and CI status. The current scope is the owner's internal business software; commercial distribution is a separate future acceptance scope. Follow [AGENTS](../AGENTS.md) and the [QA plan](QA_PLAN.md).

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
2. Finish pending work; create and verify an immutable pre-upgrade backup on independent storage and a separate recovery copy, then close normally. Record selected profile, version, invoice numbers/counts/totals, Party and Item records, receipts, allocations, outstanding, last transaction and drafts. Stop if protection or recovery verification fails.
3. Upgrade only in the approved scope. Applied migrations are immutable. An older binary must not open a newer-schema workspace.
4. Restart normally and compare recorded values, selection, drafts and originals. Check Save, eligible Edit/Delete, Payment-In, backup and actual A5 printing using the agreed acceptance checklist.
5. If a check differs, stop writes and preserve both profiles. Recover via an isolated verified copy.

## Internal business release

Prepare and verify a frozen local installer without requiring hosted CI first. Reuse matching local test and artifact evidence. An internal release may proceed only when the affected billing, financial integrity, backup/restore, installer and restart checks are sufficient, no known critical data-safety defect remains, and the owner explicitly approves the exact live-device operation and accepts any outstanding hosted or device-test risk. Record the accepted exceptions as pending/deferred, never PASS. If evidence is insufficient, stop the live upgrade, not unrelated development.

Unsigned internal packages are permitted by owner decision when the target Windows security policy allows them. Verify received SHA-256, version and publisher state; never disable security protections. No signing purchase or automatic updater activation. Physical pendrive tests are on hold until the owner requests them; this does not waive verified independent backup/recovery for any actual upgrade.

## Hosted and commercial release

Keep hosted CI available for independent verification. Batch related changes and reuse existing exact-SHA passes or active runs; dispatch only the required run when free allowance is verified. If allowance or access is unavailable, record the pending gate and continue safe local work. No paid usage without approval. Do not relabel a failed or skipped hosted check as passed.

Before external/commercial distribution, require exact-source passing Windows acceptance, appropriate clean-user lifecycle, source-matched [QA](QA_PLAN.md), representative recovery and hardware verification, trusted publisher signing and explicit commercial rollout approval. See the [owner checklist](../tests/windows/OWNER_TEST.md). The owner may defer commercial work; internal acceptance never certifies external distribution.
