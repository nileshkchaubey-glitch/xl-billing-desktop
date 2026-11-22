# XL Billing Desktop — Limitations and Risk Controls

Current acceptance is in [Start Here](START_HERE.md). For approved work and holds, see [Tasks](TASKS.md).

## Product and verification limits

- This is an offline billing application, not an implemented complete GST, purchases, expenses, stock or general-ledger system. Keep proposed accounting expansion in the future backlog.
- Eligible Sales Edit exists; imported originals and ordinary paid Sales edits with active allocations remain guarded. Payment-In reversal exists; do not assume receipt replacement/Edit exists.
- Recycle Bin history and eligible audited deletion exist. Zero-value Sales restrictions and Restore/Permanent Delete holds must not be bypassed.
- Initial invoice receipts and protected imported receipts cannot be independently rewritten/reversed as ordinary receipts. Independent Payment-In must satisfy the existing full-allocation policy.
- Import cannot manufacture missing Item/Party mappings, cash dates, cancellation times or financial settlements. Restrict/reject unsupported evidence rather than fabricate history or outstanding.
- A debounced draft can lose the latest unsaved keystrokes on sudden shutdown. An unsaved draft is not an issued invoice.
- Same-disk automatic backup is not independent disaster recovery. Original generations are not automatically approved for pruning.
- Browser simulations, native hosted runs, screenshots and synthetic PDFs establish different facts. Customer installed-binary identity, financial reconciliation and independent recovery need their own evidence.
- Existing cloud source modules do not grant consent for account access, live sync, automatic upload or app-connected AI. The historical pilot installer is unsigned.

## Consolidated risks and controls

| Prior ID | Risk / required control                                                                                                                       | Owning detail               |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| R01      | Upgrade/import corrupts original records: preserve immutable source, pre/post evidence and compare finance before writes resume.              | RELEASE_PLAYBOOK; DECISIONS |
| R02      | Wrong totals, overpayment or duplicate Save: checked Rust paise, atomic transactions, idempotency and focused rollback/replay/overflow tests. | DECISIONS; QA_PLAN          |
| R03      | Unsafe downgrade/restore: never point an older app at newer-schema working data; recover into a separate verified workspace.                  | BACKUP_AND_RESTORE          |
| R04      | Delete/reversal changes history or outstanding incorrectly: enforce eligibility, allocations, reason and audit; preserve holds.               | DECISIONS; TASKS            |
| R05      | Unapproved customer/cloud/data operation: require explicit scoped consent and protect secrets/originals.                                      | AGENTS                      |
| R06      | Unsigned installer or driver trust: verify provenance and agree trust/signing scope; never bypass Windows security controls.                  | RELEASE_PLAYBOOK            |
| R07      | Actual printer differs from PDF: owner/device-specific A5 size, margins and paper acceptance remain separate.                                 | QA_PLAN                     |
| R08      | False PASS: keep source/run identity, skip/block reasons and automated/device evidence separate.                                              | START_HERE; QA_PLAN         |
| R09      | Parallel work overwritten: inspect worktrees/active Codex ownership; never reset someone else's changes.                                      | AGENTS                      |
| R10      | Cleanup deletes backups/installers/evidence: exact target approval and verified recovery before destructive action.                           | AGENTS; RELEASE_PLAYBOOK    |
| R11      | Stale docs override reality: live source and current owner decisions outrank an old status snapshot for their respective roles.               | START_HERE; AGENTS          |
| R12      | Speculative features cause regressions: separate roadmap ideas from approved work; one bounded task.                                          | TASKS                       |
| R13      | Large files impede review: use the map and focused ownership; split only for an approved demonstrated need.                                   | REPOSITORY_MAP              |
| R14      | Build outputs/backups exhaust disk: inspect current space; retain required toolchains/caches and protected evidence; no bulk deletion.        | BACKUP_AND_RESTORE; AGENTS  |
| R15      | Keep UTF-8 and check that party and item names are saved, restored and printed exactly as entered.                                            | QA_PLAN                     |
| R16      | A backup exists but cannot recover: hash/integrity/ledger checks plus isolated restoration and reconciliation; preserve untouched source.     | BACKUP_AND_RESTORE          |

## Operational caveats

SQLite WAL/FULL, foreign keys, busy timeout and checked migration ledgers reduce risk but do not certify every disk-full, permission, sudden-power-loss or hardware case. Validate changes against the affected failure modes.
