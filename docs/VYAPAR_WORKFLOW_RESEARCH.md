# Public workflow research

Research date: 15 October 2026. The owner requests an original desktop workflow inspired by public Vyapar interaction concepts. No proprietary installer was run, decompiled or reverse-engineered; no proprietary source or graphics are included.

## Access and evidence

All five original HTTPS requests initially failed with proxy CONNECT 403 while the package-manager-only policy was active. After the environment configuration changed, all five articles were successfully fetched on 15 October 2026 using the inherited proxy with TLS verification enabled. [Access evidence](evidence/public-research-access.json) records URLs, curl exit codes and response hashes.

These are observations of public documentation text, not hands-on inspection of the installed Vyapar product:

| Public source                                                                                               | Text verified in this task                                                                                                                                                                   | XL Billing implication                                                                                                                                                          |
| ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Offline sales guide](https://vyaparapp.in/guides/how-to-make-bills-offline-in-vyapar)                      | Describes local storage of parties/items/invoices, opening Sale, selecting customer/items, saving and printing/downloading PDF. It documents Alt+S; it also describes sync and tax features. | Use an original Party → Items → Save → Print flow. XL has no sync/tax implementation; its proposed shortcuts still require Windows verification.                                |
| [Bookkeeping / Payment-In guide](https://vyaparapp.in/guides/how-does-automated-bookkeeping-work-in-vyapar) | Describes Sale with Received Amount and Payment Mode, and separate Payment-In selecting customer, mode and amount to update the ledger.                                                      | Initial receipt belongs with invoice save. Independent Payment-In and explicit invoice allocation remain Phase 1B. No claim that Vyapar's exact allocation behavior was tested. |
| [Invoice customization guide](https://vyaparapp.in/guides/how-to-customize-your-invoice-in-vyapar)          | Distinguishes regular A4/A5 printers from thermal printers; describes company header fields, paper size/orientation and a live preview.                                                      | Provide saved-snapshot A4/A5 print previews now; broader column/printer preferences later. Do not copy its templates or regulated tax labels.                                   |
| [Discount guide](https://vyaparapp.in/guides/how-to-add-discounts-in-vyapar)                                | Describes fixed-amount or percentage discounts, with separate item-wise and transaction-wise settings.                                                                                       | Make the invoice-level discount mode explicit. Item discounts/profit displays are outside this milestone.                                                                       |
| [Ledger overview](https://vyaparapp.in/free/small-business-accounting-software/ledgers)                     | Describes sales, purchases, payments, receipts, party ledgers, reports and broader accounting capabilities.                                                                                  | Separate business tasks in original navigation. Phase 1A exposes only implemented screens and does not imply full accounting.                                                   |

No lawful Vyapar screenshots were supplied or captured. No exact screens, OS shortcut behavior, pricing, performance, accounting compliance or print output were independently tested. No screenshot reference is fabricated. Public marketing claims are not verification of the XL implementation. No proprietary graphics, source or installer were copied or executed.

Representative successful command:

```sh
curl --proto '=https' --tlsv1.2 -fsSL --max-time 30 \
  https://vyaparapp.in/guides/how-to-make-bills-offline-in-vyapar \
  -o /tmp/xl-vyapar-offline.html
# exit 0; public article text inspected with an HTML parser
```

## Requirements supplied by the owner

The blueprint describes Sale selection, Party/Item lookup, saving and printing; Payment-In with explicit allocation; column visibility; invoice discounts; and a sidebar grouped by business task. They remain owner requirements; the table above identifies which public descriptions were independently read. Exact interaction behavior remains untested.

The owner's wholesale-specific Packs rule is independently corroborated by source/test inspection of the read-only `billing-2` reference. See [MIGRATION_STRATEGY.md](MIGRATION_STRATEGY.md) for the pinned commit and exact files. This evidence concerns the owner's application, not Vyapar.

## Original XL Billing proposal

| Priority | Improvement                                                                                                | Stage                                     |
| -------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Must     | Party-first keyboard entry; Item selection; immediate visible final quantities and totals                  | Phase 1A                                  |
| Must     | Empty Packs means Open Box; numeric Packs means positive integer parcel count; explicit Qty-per-pack label | Phase 1A                                  |
| Must     | Last party-specific rate with editable override; stable row focus                                          | Phase 1A                                  |
| Must     | Atomic saved invoice, initial receipt, idempotency, SQLite draft recovery                                  | Phase 1A                                  |
| Must     | Print from saved snapshots and label tax exclusion clearly                                                 | Phase 1A preview; native validation later |
| Should   | Accessible Help, compact density, configurable columns and safe presets                                    | Phase 1C                                  |
| Should   | Clear visible backup age/failure without interrupting routine entry                                        | Phase 1C                                  |
| Later    | Deterministic Payment-In allocation, reversal and party statement                                          | Phase 1B                                  |
| Later    | GST, stock, accounting and authenticated reporting                                                         | Explicit later phases                     |

Use neutral surfaces, compact labeled controls and strong focus indicators. The visual hierarchy is independently authored; no pixel-identical reproduction or trademark imitation is intended.
