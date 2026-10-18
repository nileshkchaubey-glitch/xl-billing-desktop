# Supported legacy backup mapping

The local analyzer accepts only the checksummed `xl-billing-private` version 1 envelope. It reads an explicitly selected exported file; it does not inspect a browser profile or either legacy application's storage. Local development and regressions use synthetic records only. No owner export was opened to implement this reader.

## Source evidence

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

Historical Item references may be absent or point to removed masters. After the existing quantity, rate, line amount and bill reconciliation checks pass, their original safe snapshots remain in the read-only archive with `importReferenceResolution.items` entries marked `unresolved`; no active Item is fabricated. Unresolved Parties in fully paid, cancelled/deleted sales or archive-only purchases/retail remain warnings, with explicit unresolved archive status.

An active unpaid sales invoice whose Party ID is absent or unknown is a financial blocker. The wizard lists its source invoice ID/reference, Party ID/name and unpaid amount, with an initially blank choice among exported Parties. The owner must verify identity, select a Party and validate again; equal names never select a Party automatically. If no exported Party is correct, resolve the identity in the legacy application and export again. The source is never rewritten. Original Party fields stay in the archive; separate import metadata records the explicit target. Per-invoice mappings and reconciliation results are saved in the import batch summary/audit. Import recomputes them, rejects unknown/stale mapping keys and invalid targets, and refuses to reuse an existing profile with different mapping decisions. Older summaries with no mappings retain empty-map retry behavior.

## Financial mapping

- Active sales totals and paid aggregates are reported separately from purchases, cancelled/deleted sales and retail. Historical documents remain archive records and never consume invoice numbers or become active Sales.
- Each imported Party opening receivable equals its original nonnegative `openingBal` plus its reconciled active sales due. Original opening is added once. Negative opening credits require a reviewed policy; this initial reader blocks them.
- Source paid must equal explicit `openingPaid` plus payment history. When both opening and payment history are absent, source paid is the undated original aggregate. Saved balances must agree. Overpayments and conflicting discounts block application.
- Purchase settlement discounts follow the source's separate discount history. Purchase payables are archived separately and never netted against customer receivables.
- Canonical line `amt`, including explicit zero, is checked against `amount` when both exist. A disagreement blocks application. Line amounts must reconcile to saved final quantity/rate, subtotal, sales discount, tax and total.
- Legacy saved `qty` is already final quantity. `quantityMode: "packs"` verifies `qtyPerPack × packCount` against that saved value; it does not multiply `qty` again. Rows with no quantity mode retain saved total quantity regardless of informational packing fields.
- Decimal conversion uses checked integer arithmetic. Deviations at most one millionth of a paise are treated as representation noise; meaningful fractional paise block application. Legacy JSON numbers beyond JavaScript's exact scaled integer range are rejected. Decimal strings can use the checked signed 64-bit paise range.

Business dates and all known record/settlement metadata must be on or before the cutoff. RFC3339 timestamps are compared using India business dates. This is a snapshot cutoff: the reader does not fabricate historical state by discarding later transactions.

## Masters, archive and limits

Business `shopName/address/phone`, Party stable IDs/name/contact/address/explicit City, and Item stable IDs/name/unit/sale rate/brand/packing are mapped. Explicit `qtyPrecision` must be zero through three. Recognized count units default to whole quantities; recognized measured units use three decimals. Unknown units require reviewed explicit precision. Legacy Party `area` is retained in the archive; it is not silently relabeled as City.

Known source collections are counted. Settings, masters, invoices, purchases, retail and audit receive safe archive projections. Only a small field allowlist survives: PINs/hashes/salts, cloud keys/endpoints, arbitrary extensions, settings configuration and free-text notes/details do not. Nonsecret invoice-entry boolean preferences can be proposed. Unsupported storage collections get counts, warnings and omission markers; their opaque values are never copied to the destination.

The reader bounds a file to 20 MiB, storage entries to 10,000, known collection rows to 50,000, decoded nodes to 300,000, nested depth to 24, object fields to 1,000, generic strings to 16,000 bytes and bill lines to 500. Contract-specific master text limits are narrower. These are supported compatibility limits, not evidence that any real export has been validated.
