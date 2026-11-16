# Supported legacy backup mapping

The local analyzer accepts only the checksummed `xl-billing-private` version 1 envelope. It reads an explicitly selected exported file; it does not inspect a browser profile or either legacy application's storage. Local development and regressions use synthetic records only. No owner export was opened to implement this reader.

## Source evidence

The unified posting implementation additionally inspected the final effective `index.html` overrides at Xl-billing commit `780db1658c45d1b4fd20015f74f0d9aa0feb22db`; see [effective source analysis](LEGACY_EFFECTIVE_SOURCE.md). The paragraph below records the earlier private-v1 envelope inspection, not a claim that those local split files establish current application behavior.

Read-only source inspection used `C:\devolopement\xl-billing-pro\src\core\backup-core.js`, `record-validation.js`, and legacy source layers `01-data-layer.js`, `06-party-area-description.js`, `14-v15-patch.js`, and `16-invoice-fast-entry.js`. Its encoder and reconciliation rules were visible. This local source's Git metadata could not be read; no source commit identity or equivalence with the separately pinned historical `billing-2` commit is claimed.

The verified source checksum input is UTF-8 encoding of JavaScript:

```js
JSON.stringify({
  format: backup.format,
  version: backup.version,
  createdAt: backup.createdAt,
  payload: backup.payload,
});
```

The encoder constructs `payload: { records: [{ key, value }, ...] }`; `value` is the original raw storage string. Storage keys are sorted by the source encoder. Each entry is ordered `key`, then `value`. Rust serializes that same ordered shape and checks SHA-256 before decoding or sanitizing raw record contents. A synthetic independent JavaScript checksum vector covers escaped raw storage text and Unicode decoding. Files with restructured payload entry fields whose checksum depends on a different property order are rejected conservatively. Unknown envelope fields and duplicate keys are rejected.

Unverified version 4/5 files, unsupported versions, missing settings/Party/Item/invoice collections, duplicate IDs, ambiguous bill references and material reconciliation discrepancies do not qualify for import. The format-v1 exporter validates only collections that are present: absent optional `purchases` and `retail` are counted as zero with visible warnings, without changing the signed bytes or inventing records. Present collections must still have the correct shape. A dry-run plan can report reconciliation errors, but application must reject any plan containing errors.

Historical Item references may be absent or removed. Saved descriptions, final quantities, rates and amounts must reconcile; verified snapshots join regular Sales with explicit unresolved Item status, without fabricating masters. An orphan line also missing its description blocks integration. Legitimate manual/previous bills can have no lines.

Unresolved Party IDs require explicit GUI mapping for integrated invoices, including paid/cancelled records needed by Party history. Names never choose an identity. Original fields remain in source evidence; the batch records the verified mapping. Unknown/stale mapping keys and conflicting retry decisions are rejected. Purchases/retail remain source evidence and do not become receivables.

## Financial mapping

- Validated source invoices join normal Sales under original dates/numbers. Cancelled/recycled states remain inactive. Supporting source evidence stays read-only. Matching Desktop XL numbers reserve continuation without rewriting original identifiers.
- Only independently reconciled, explicitly approved nonnegative `openingBal` becomes an opening. Invoice debt is never added to it. Negative opening credits require a reviewed policy and remain blocked.
- Integrated source paid must equal embedded payment evidence. Aggregate-only paid and unsupported `openingPaid` residues cannot justify dated receipts and block integration. `mode: "Discount"` is a non-cash adjustment, not cash. Saved balances, dates, totals and settlement sums must reconcile. No audit description creates a receipt.
- Purchase settlement discounts follow the source's separate discount history. Purchase payables are archived separately and never netted against customer receivables.
- Canonical line `amt`, including explicit zero, is checked against `amount` when both exist. A disagreement blocks application. Line amounts must reconcile to saved final quantity/rate, subtotal, sales discount, tax and total.
- Legacy saved `qty` is already final quantity. `quantityMode: "packs"` verifies `qtyPerPack × packCount` against that saved value; it does not multiply `qty` again. Rows with no quantity mode retain saved total quantity regardless of informational packing fields.
- Decimal conversion uses checked integer arithmetic. Deviations at most one millionth of a paise are treated as representation noise; meaningful fractional paise block application. Legacy JSON numbers beyond JavaScript's exact scaled integer range are rejected. Decimal strings can use the checked signed 64-bit paise range.

Business dates and all known record/settlement metadata must be on or before the cutoff. RFC3339 timestamps are compared using India business dates. This is a snapshot cutoff: the reader does not fabricate historical state by discarding later transactions.

## Masters, archive and limits

Business `shopName/address/phone`, Party stable IDs/name/contact/address/explicit City, and Item stable IDs/name/unit/sale rate/brand/packing are mapped. Explicit `qtyPrecision` must be zero through three. Recognized count units default to whole quantities; recognized measured units use three decimals. Unknown units require reviewed explicit precision. Legacy Party `area` is retained in the archive; it is not silently relabeled as City.

Known source collections are counted. Settings, masters, invoices, recycled invoices, purchases, retail and audit receive safe provenance projections. Invoices and embedded cash additionally post through the unified services described in [migration guidance](archive/historical/LEGACY_MIGRATION.md). Only a small field allowlist survives: PINs/hashes/salts, cloud keys/endpoints, arbitrary extensions, settings configuration and arbitrary audit details do not. Supported invoice/receipt notes are preserved; source due/colour/packType aliases retain their effective legacy meaning. Nonsecret invoice-entry boolean preferences can be proposed. Unsupported storage collections get counts, warnings and omission markers; their opaque values are never copied to the destination.

The reader bounds a file to 20 MiB, storage entries to 10,000, known collection rows to 50,000, decoded nodes to 300,000, nested depth to 24, object fields to 1,000, generic strings to 16,000 bytes and bill lines to 500. Contract-specific master text limits are narrower. These are supported compatibility limits, not evidence that any real export has been validated.
