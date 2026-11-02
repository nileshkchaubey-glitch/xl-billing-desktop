# Legacy effective source analysis

Read-only inspection on 18 October 2026 used public `Xl-billing/index.html` at
[`780db1658c45d1b4fd20015f74f0d9aa0feb22db`](https://github.com/nileshkchaubey-glitch/Xl-billing/blob/780db1658c45d1b4fd20015f74f0d9aa0feb22db/index.html).
`git ls-remote` identified that HEAD; the revision-pinned raw file was downloaded
to a temporary analysis copy. Its SHA-256 is
`2e7d49fb889b078c942ed37058dbc8f01b0900782ba83d57446c5976f8bf7097`.
No legacy application was launched, storage read, customer JSON opened, or remote
repository modified. This document records source behavior and importer design
constraints; it does not claim implementation or acceptance of those constraints.

Line references below address that exact file. Later assignments to `window`
replace earlier implementations unless the replacement explicitly delegates to a
captured predecessor. Strings inside documentation examples are not executable
overrides.

## Effective entry points

| Behavior                  | Effective source / retained chain                                                                                          |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Invoice read              | `getInvoices`, lines 911–929: `shop4_invoices`, absent means empty                                                         |
| Invoice save              | Final entry validation, 10317–10334 → audit wrapper, 8664–8678 → Party/item validation, 3576–3605 → save/update, 1253–1325 |
| Invoice edit              | `editInvoice`, 1340–1369; reuses saved line objects and existing ID/number                                                 |
| Sales list                | Final V16 `renderSalesList`, 9467–9604; supersedes V8/V13 renderers                                                        |
| Invoice view              | Final wrapper, 6800–6826 → A5 wrapper, 5433–5451 → brand wrapper, 5337–5387 → original renderer, 1459 onward               |
| Cancellation              | `cancelInvoice` / `restoreInvoice`, 6626–6652                                                                              |
| Deletion/recovery         | `invoiceStore` / `moveInvoice` / `delInvoice` / `restoreRecycledInvoice`, 8524–8599                                        |
| Payment aggregation       | Final `getAllPayments`, 4217–4237                                                                                          |
| Payment Ledger            | Final `renderPaymentLedger`, 4117 onward; filter/page state, 4093–4114                                                     |
| Invoice Payment-In        | Final audit wrapper, 8683–8696 → discount-aware `savePayment`, 2659–2686                                                   |
| Standalone Payment-In     | `saveStandalonePayment`, 3546–3571; still attached to one selected invoice                                                 |
| Multi-invoice settlement  | `saveSettlement`, 8843–8887; amount autofill, 8815–8827                                                                    |
| Payment correction/delete | Final `saveEditPayment`, 4072–4091; `deletePayment`, 3508–3519; modal delete, 6872–6884                                    |
| Party detail              | Wrapper, 8892 onward → original detail, 7025 onward; transaction projection, 8943–8962                                     |
| Sales report              | Final `renderSaleRep`, 7228 onward                                                                                         |
| Party ledger              | Final `renderPartyLedger` / local `buildLedger` / `filterLedger`, 10070–10126                                              |
| Outstanding               | Final `renderOutstandingRep`, 10147–10204                                                                                  |
| Item report               | Final `renderItemRep`, 9929 onward                                                                                         |
| Quantity entry            | Final `updateQuantity`, 10270–10284, and numeric/packing wrappers, 10286–10315                                             |
| Private export            | `createXLCompleteBackup`, 699–820; `encode` / `decode`, 758–781                                                            |

## Saved invoice and quantity semantics

Normal save retains `id`, `invoiceNo`, `date`, `due`, `partyId`, `partyName`,
`items`, `subtotal`, `discount`, `taxPct`, `taxAmt`, `total`, `paid`, `balance`,
`notes`, `paymentType`, `dispatchStatus`, `customFieldValues`, `payments`, and
creation/update timestamps. Existing fields survive edits through object spread.
An initial receipt is embedded with the invoice date and payment type. New numbers
are settings `prefix` plus `invNo`, followed by incrementing `invNo`; this legacy
save does not establish a cross-record uniqueness guarantee.

Saved line `qty` is final quantity, including on older rows that carry packing
labels. For `quantityMode: "packs"`, final quantity is `qtyPerPack` times positive
whole `packCount`, with empty Packs meaning factor one. `quantityMode: "direct"`
uses final `qty`. Rows with no quantity mode retain saved total quantity; packing
does not multiply them. Amount uses saved final quantity times rate. Final save
validates positive quantity, nonnegative rate and finite amount. It must not cause
Desktop to multiply historical final quantity again.

`calcSaleTotal`, 1232–1247, sums line `amt`, subtracts a fixed currency discount,
then applies percentage tax to the discounted subtotal. JavaScript stores numeric
results before display formatting. Displaying two decimals is not evidence that
stored amounts have exact paise precision. Validate representation noise and saved
line/subtotal/discount/tax/total relationships before conversion; preserve verified
saved amounts instead of recalculating them under Desktop billing rules.

Previous/manual bills, 2484–2508, legitimately have `items: []`, `isManual: true`,
subtotal equal to total, and embedded initial paid evidence. They are not missing
line records that the importer should fabricate.

Legacy print uses saved invoice/line amounts and names but reads **current**
settings and current Party contact information (1459–1500). It does not provide an
immutable issue-time business/address snapshot. A Desktop import can preserve the
export-time settings/Party projection with explicit provenance; it cannot assert
that an address was the one originally printed. Missing Item masters do not remove
saved line names, quantities, rates, units, brand/colour or packing labels.

## Payments and reconciliation

The authoritative source evidence is each invoice's embedded `payments[]`.
`getAllPayments` only flattens those entries and adds an invoice ID and payment
array index. There is no durable standalone cash-receipt collection in this flow.
The standalone dialog still selects an invoice and appends to its array. The
Payment Ledger filters first by payment date/Party name, paginates 20 entries, and
keeps filtered cash and discount totals separate.

Legacy `paid` means **settled amount**, including cash receipts and settlement
discounts. `mode: "Discount"` entries reduce debt but are not money received.
Invoice discount is different: it reduces invoice total before settlement. Source
`paid` and balance must reconcile with embedded cash plus non-cash adjustments;
do not post both `paid` and its embedded payments as receipts.

Settlement appends individual invoice payment entries sharing date/mode and the
note `Settlement`. It retains no durable group receipt identifier. Similar
dates/modes/amounts/notes alone cannot prove that entries belong to one original
receipt. Preserve each source invoice/index as transaction identity; do not invent
a cross-invoice receipt grouping. Desktop's new receipts can use its existing
multi-allocation receipt model.

The final invoice Payment-In and standalone save reject overpayment and cancelled
invoices. However, settlement uses cached selections and lacks equivalent final
capacity validation. Several paths clamp `balance` to zero; a zero saved balance
therefore does not prove payment capacity was respected. Source payment edits and
deletes mutate the embedded arrays and recompute totals. Missing earlier receipts
cannot be reconstructed from their former array position or from audit text.

The V15 startup migration, 9374–9392, can create an empty payment array for old
records even when a saved positive `paid` aggregate already exists. A verified
aggregate may explain debt, but absent dated transaction evidence cannot justify
inventing historical cash receipt dates or modes. Treat unsupported or conflicting
aggregate-only history as a remediation case under an explicit import policy.

Audit wrappers add a supporting record after successful invoice/payment mutation;
they do not supply an additional receipt. A settlement audit can summarize many
embedded entries. Never materialize duplicate cash from those descriptions.

## Cancellation, deletion, identity and reports

Cancellation sets both `status` and `dispatchStatus` to `cancelled`, retaining the
invoice, its balance and payments. Final Sales displays it in All/Cancelled but
excludes it from active totals; Sales and outstanding reports also exclude it.
The legacy Payment Ledger itself still includes embedded payments from cancelled
invoices. Preserve historical cash/provenance, while preventing cancelled debt
from entering active receivables.

Deletion moves the full invoice and payments into `shop4_invoice_recycle` entries
shaped `{ id, deletedAt, invoice }`. Destination readback, source removal and audit
are verified with rollback attempts. Restore checks source equality and invoice
number conflicts. Recycled rows are absent from `getInvoices`, reports and active
outstanding. Import them as deleted/recoverable historical evidence only; never
silently activate them. Active/recycled duplicate IDs require conflict analysis,
not duplicate posting.

Source Party association is inconsistent: normal detail and ledger primarily use
exact Party ID; settlement and transaction log also accept matching names; the
outstanding report groups by name. Deleting a master deliberately leaves its
invoice link orphaned (8641–8648). These are reasons to require explicit mapping
for receivables, not permission to merge customers by equal name. Saved Party
display names remain historical text, separate from the owner-verified target.

Final Sales filtering uses original invoice dates, Party/number/notes search,
status/dispatch/payment-type filters, reverse persisted order and 20-record pages.
Sales reports bucket by original `date.slice(0, 7)`, not created/import timestamp.
Party active debt is the sum of active invoice balances. `openingBal` exists on
Party masters but is not included in those final invoice-balance report sums;
its presence does not prove that it is independent of historical invoices.

## Export envelope and safe integration constraints

Private-v1 exports store raw strings in `payload.records` entries `{key,value}`.
The encoder sorts storage keys and hashes UTF-8 serialization of the ordered
`format`, `version`, `createdAt`, `payload` envelope before adding SHA-256 metadata.
Validation checks known collections only when present and requires at least one
recognized business kind. Legitimately absent purchases/retail are not malformed
source exports. Do not insert empty collections into the signed source bytes.

The encoder accepts `shop4_*` keys, including settings, masters, invoices,
purchases, retail, audit and invoice recycle, plus limited UI preferences. Unknown
keys can contain sensitive configuration. Decode/checksum first, project a narrow
allowlist, and exclude API keys, remote credentials and deletion PINs. Do not copy
opaque configuration merely because the exporter backed it up.

Unified posting should retain source revision/version, import batch, source
invoice ID, source payment index/ID and immutable safe snapshots. Use one
authoritative allocation/balance computation for imported and new invoices.
Historical discounts need a non-cash adjustment path. Imported invoices need
source-aware validation that protects saved final amounts and restricts unsafe
edit/cancel operations. Import idempotency must identify source documents and
payments without relying on invoice numbers alone.

Never duplicate invoice debt into Party opening receivables. A nonzero Party
opening is only a candidate independent balance until source reconciliation and
owner approval establish that it is separate from the invoices. Previously
posted Desktop openings require compatibility handling; this analysis authorizes
neither deleting nor silently converting them. Historical numbers remain source
identifiers; numbering continuation must preserve Desktop uniqueness and avoid
silently choosing a conflicting new series.
