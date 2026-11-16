# Issue #7: Party City and Current Balance

Delivery status: implemented in [Draft PR #9](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/pull/9). The owner's implementation request superseded the branch advice below: use the existing `feature/party-city-current-balance` at `db66933f39581f63ec5bcc620011223e34035c4c`, targeting `feature/rapid-mvp-beta`. See [the verification report](archive/historical/ISSUE_7_VERIFICATION.md) for tested source identity and results. The original ordered plan is retained for traceability.

Prepared after [PR #8 final verification](archive/historical/PR8_VERIFICATION.md) passed at application/test build source `7e0df5ed2c409590d85a04aebb16f1df0bc017a9`. This is the next implementation plan; City is not implemented in PR #8. [Issue #7](https://github.com/nileshkchaubey-glitch/xl-billing-desktop/issues/7) is the requirement source.

## Branch and scope

Create `feature/party-city-current-balance` from the latest reviewed PR #8 head. If PR #8 remains unmerged, target its `fix/desktop-entry-ux-backup` branch with a separate Draft PR. Preserve existing work and previous PR branches. Use synthetic profiles exclusively; no merge, deployment or live-data import.

Deliver a real optional City maintained by the user, plus the existing Rust-authoritative current outstanding in invoice Party lookup. Preserve issued invoice snapshots, numbering, payment calculations and draft recovery. Never derive City from Address or postal codes.

## Ordered implementation

1. **Migration and upgrade safety.** Add `migrations/0003_party_city.sql`, with a `city TEXT NOT NULL DEFAULT ''` column, and advance the reviewed schema registry in `infrastructure/sqlite.rs`. Keep migrations 0001/0002 and their recorded checksums immutable. Existing Parties get blank City. Generate genuine synthetic schema-2 fixtures and test v2→v3, v1→v3, migration failure rollback, integrity/FK checks and preservation of issued invoices, allocations, revisions and numbering. Protect an existing synthetic profile with a verified pre-upgrade snapshot before applying migration 3.

2. **Contracts and Party service.** Extend `packages/contracts/index.ts` and Rust `src/contracts.rs`, accepting omitted City in old creation requests as blank. Reuse trimmed Unicode-safe text validation with one agreed City length limit, and preserve duplicate-Party rules. Update `application/masters.rs`, `infrastructure/writes.rs` and `queries.rs`; retain transaction/audit/business-scope guarantees. Return outstanding through current Rust reconciliation, including after City maintenance.

3. **City maintenance.** Add optional City to Party creation. Existing Parties currently lack an edit action, so add a bounded Edit City flow in `PartyRegister`/`MasterDialogs` and an audited City update command. Update that field without overwriting name, address or phone. Retain the original immutable Party snapshots on issued invoices. Cover blank, whitespace, length, Unicode, wrong-business/unknown-ID and failed-save cases.

4. **Lookup and current balance.** Update `InvoiceMetadata` to show Name first, then City or a neutral City-not-provided fallback and exact Current outstanding ₹. Keep Address explicitly identified wherever shown. Extend the typed autocomplete search input to match Name and City while retaining PR #8's popup, active-option scrolling, keyboard order and screen-reader relationships. Refresh the authoritative Party result after receipts/reversals; do not add a UI balance store or money arithmetic.

5. **Schema-2 backups.** Current backup validation requires the exact current schema, so a schema bump needs explicit compatibility work in `application/backups.rs`. Recognize only reviewed v2/v3 formats and migration ledgers. Verify a v2 source read-only, including its original manifest/hash/size/integrity/FK checks; copy into a new disposable destination, upgrade that copy transactionally, then verify schema 3 before completing restore. Preserve the source backup bytes and active profile. Report source schema separately from restored schema because migration changes the restored checksum. Reject unknown/future schemas, altered ledgers, corrupt files and occupied destinations. On failure, clean up only the new destination. Do not remove the schema guard or relabel an old manifest as v3.

6. **End-to-end numerical and recovery proof.** Test legacy City-blank requests/records, create and Edit City, duplicate validation, Unicode Name/City search, keyboard selection and exact outstanding after partial/multi-invoice receipt and reversal. Restart an invoice draft after City maintenance; assert Party ID, quantity, money and saved invoice snapshots remain correct. Test v2 backup→v3 isolated restore with finance/history and nondefault preferences explicitly seeded and compared, alongside current-schema roundtrip and rollback failures.

7. **Full review and delivery.** Run typecheck, lint, architecture, frontend/Rust tests, strict Clippy, formatting, frontend/native builds, the complete opt-in-scale browser suite and actual Windows native/installer acceptance. Extend Windows City/search/balance/restart cases and retain all original numerical, grid, PDF and recovery criteria. Independently inspect existing native PDFs/owner bytes, review the final diff, then deliver a separate Draft PR with exact source SHA, PASS/FAIL, synthetic screenshots, build hashes and limitations.

## Acceptance gates

| Scenario                                   | Required outcome                                                                                               |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Existing Party with blank City             | Valid; neutral fallback, unchanged address and exact current outstanding                                       |
| Unicode City create/edit/search            | Roundtrips correctly; predictable keyboard selection; immutable issued snapshots                               |
| Payment / reversal / restart               | Lookup current outstanding reconciles with Rust reports and source allocations                                 |
| Draft save/reopen                          | Party ID and billing inputs survive; City is current master data                                               |
| Schema-2 profile upgrade                   | Verified safety snapshot, atomic v3 migration, original financial history unchanged                            |
| Reviewed schema-2 backup                   | Original bytes preserved; isolated upgraded copy verified and clearly identified as v3                         |
| Corrupt/unknown backup or failed migration | Refused safely; existing profiles and original backups unchanged                                               |
| Original and extended acceptance suites    | PASS without disabled assertions, widened tolerances or synthetic results presented as owner hardware approval |

Physical printer/system-dialog, actual OS DPI and owner-device security approval remain the existing separate gates. Do not start unrelated master editing, ledger, GST, inventory, sync or production migration as part of this issue.
