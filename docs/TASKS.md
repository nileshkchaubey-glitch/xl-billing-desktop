# Phase 0 / Phase 1A task board

This is the work breakdown, not the verification ledger. [VERIFICATION.md](VERIFICATION.md) records actual commands and results. The lead must update milestone status from integrated evidence before handoff.

| ID    | Task                             | Acceptance                                                                                 | Stage |
| ----- | -------------------------------- | ------------------------------------------------------------------------------------------ | ----- |
| P0-01 | Establish target and branch      | New `xl-billing-desktop`, isolated feature branch; no legacy write                         | 0     |
| P0-02 | Inspect read-only business rules | Pinned commit, source/test references, no private data                                     | 0     |
| P0-03 | Architecture and contracts       | Layer boundaries; paise/quantity/date rules; normalized schema; risks                      | 0     |
| P0-04 | Public workflow research         | Dated URLs; observed content versus blocked/unverified claims                              | 0     |
| P0-05 | Reproducible tooling and CI      | Lockfiles; type/lint/unit/Rust/E2E/build commands; no deploy action                        | 0     |
| A-01  | Masters                          | Business, Party and Item quick-create with repeated backend validation                     | 1A    |
| A-02  | Exact invoice maths              | Blank/numeric Packs, unit precision, half-up, discounts, overflow rejection                | 1A    |
| A-03  | Atomic service                   | Number, invoice/lines, initial receipt/allocation, audit, draft removal in one transaction | 1A    |
| A-04  | Duplicate/retry safety           | One saved invoice for repeated request; changed payload conflict rejected                  | 1A    |
| A-05  | Desktop entry                    | Keyboard party/item selection, last-rate fallback, stable row focus, visible totals/save   | 1A    |
| A-06  | Draft recovery                   | Debounced SQLite draft; resume/discard; no draft serial reservation                        | 1A    |
| A-07  | List/detail/print                | Saved immutable values reopen and match print preview                                      | 1A    |
| A-08  | Verification evidence            | Exact command output, screenshots and limitations; no false Windows claim                  | 1A    |
| A-09  | Reviewable delivery              | Focused commits and draft PR when remote capabilities permit; no merge                     | 1A    |

The next scope expansion requires review: independent Payment-In, reversals, edit/cancel, reports, automatic backup/restore, real migration, Windows release and business cutover are not implied by completion of the above tasks.

## Integrated milestone status

Phase 0 architecture, read-only reference inspection, accessible public-text research, scaffolding and test-only CI are complete. The Phase 1A invoice vertical slice is implemented and locally verified through Rust/SQLite tests, React tests, browser-to-Rust E2E, screenshots/PDF checks and native Linux business-setup IPC smoke. See VERIFICATION.md for exact results. Remote CI and Windows acceptance remain separate gates. Do not expand into Phase 1B before owner review.
