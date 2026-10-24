import type {
  Invoice,
  InvoicePrintOptions,
} from '../../../../../packages/contracts';
import { defaultPrintOptions, type PrintTemplate } from './printOptions';
import { displayDate, money } from '../../lib/money';
import { invoicePaymentStatus } from './invoicePaymentStatus';

/** Render only persisted invoice snapshots; A5 is the single print format. */
export function InvoiceDocument({
  invoice,
  options = defaultPrintOptions,
  template = 'classic',
}: {
  invoice: Invoice;
  options?: InvoicePrintOptions;
  template?: PrintTemplate;
}) {
  const compact = template === 'compact-wholesale-a5';
  const packedLines = compact
    ? invoice.lines
        .map((line, index) => ({ line, number: index + 1 }))
        .filter(({ line }) => line.packs.trim() !== '')
    : [];
  // Display-only packing tally; never infer quantities or alter saved snapshots.
  const totalPackedUnits = packedLines.every(
    ({ line }) => /^\d+$/.test(line.packs) && BigInt(line.packs) > 0n,
  )
    ? packedLines.reduce((total, { line }) => total + BigInt(line.packs), 0n)
    : null;
  return (
    <article
      className={`print-document paper-a5${compact ? ' print-compact-wholesale' : ''}`}
      data-testid="invoice-print"
      aria-label="Invoice print preview"
    >
      <header className="print-header">
        <div>
          <h2>{invoice.business.name}</h2>
          {options.businessContact && (
            <>
              <p className="preserve-lines">{invoice.business.address}</p>
              {invoice.business.phone && <p>Phone: {invoice.business.phone}</p>}
            </>
          )}
        </div>
        <div className="print-invoice-title">
          <h2>
            {invoice.status === 'CANCELLED'
              ? 'CANCELLED INVOICE'
              : 'SALE INVOICE'}
          </h2>
          {invoice.status === 'CANCELLED' && (
            <p className="cancelled-document">CANCELLED — no amount is due</p>
          )}
          {invoice.imported && <p>Imported · {invoice.imported.sourceState}</p>}
          {invoice.revision > 1 && <p>Revision {invoice.revision}</p>}
          <strong>{invoice.invoiceNumber}</strong>
          <p>Invoice date: {displayDate(invoice.invoiceDate)}</p>
          <p
            className={`print-payment-state print-payment-state--${invoicePaymentStatus(invoice).toLowerCase().replace(/\s+/g, '-')}`}
          >
            Payment status:{' '}
            {invoicePaymentStatus(invoice) === 'Partially paid'
              ? 'Part paid'
              : invoicePaymentStatus(invoice)}
          </p>
          {options.dueDate && invoice.dueDate && (
            <p>Due: {displayDate(invoice.dueDate)}</p>
          )}
        </div>
      </header>
      <div className="print-customer">
        <span className="eyebrow">BILL TO</span>
        <h3>{invoice.partyName}</h3>
        {options.partyContact && (
          <>
            {invoice.partyAddress && (
              <p className="preserve-lines">{invoice.partyAddress}</p>
            )}
            {invoice.partyPhone && <p>{invoice.partyPhone}</p>}
          </>
        )}
      </div>
      {compact ? (
        <table className="print-table">
          <colgroup>
            <col className="compact-line-number" />
            <col />
            {options.packs && <col className="compact-packing" />}
            <col className="compact-quantity" />
            {options.rate && <col className="compact-money" />}
            <col className="compact-money" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">Item / Description</th>
              {options.packs && <th scope="col">Packing</th>}
              <th scope="col">Qty</th>
              {options.rate && <th scope="col">Rate</th>}
              <th scope="col">Amount</th>
            </tr>
          </thead>
          <tbody>
            {invoice.lines.map((line, index) => (
              <tr key={index}>
                <td>{index + 1}</td>
                <td>
                  <strong>{line.itemName}</strong>
                  {options.unit && <> · {line.unit}</>}
                  {invoice.imported?.unresolvedItemLines.includes(
                    index + 1,
                  ) && <small>Unresolved Item · saved description</small>}
                  {options.brandPacking && (line.brand || line.packing) && (
                    <small>
                      {[line.brand, line.packing].filter(Boolean).join(' · ')}
                    </small>
                  )}
                </td>
                {options.packs && (
                  <td>
                    {line.packs.trim() && (
                      <span className="compact-packing-tag">
                        {line.packs} Packs
                      </span>
                    )}
                  </td>
                )}
                <td>{line.finalQty}</td>
                {options.rate && <td>{money(line.ratePaise)}</td>}
                <td>{money(line.amountPaise)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <table className="print-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Item / Description</th>
              {options.packs && <th>Packs</th>}
              {options.qty && <th>Qty</th>}
              {options.finalQty && <th>Final Qty</th>}
              {options.unit && <th>Unit</th>}
              {options.rate && <th>Rate</th>}
              <th>Amount</th>
            </tr>
          </thead>
          <tbody>
            {invoice.lines.map((line, index) => (
              <tr key={index}>
                <td>{index + 1}</td>
                <td>
                  <strong>{line.itemName}</strong>
                  {invoice.imported?.unresolvedItemLines.includes(
                    index + 1,
                  ) && <small>Unresolved Item · saved description</small>}
                  {options.brandPacking && (line.brand || line.packing) && (
                    <small>
                      {[line.brand, line.packing].filter(Boolean).join(' · ')}
                    </small>
                  )}
                </td>
                {options.packs && <td>{line.packs || '—'}</td>}
                {options.qty && <td>{line.qty}</td>}
                {options.finalQty && <td>{line.finalQty}</td>}
                {options.unit && <td>{line.unit}</td>}
                {options.rate && <td>{money(line.ratePaise)}</td>}
                <td>{money(line.amountPaise)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!compact && options.packingSummary && (
        <section className="print-packing-summary" aria-label="Packing Summary">
          <h3>Packing Summary</h3>
          {invoice.lines.map((line, index) => (
            <p key={index}>
              {line.itemName}:{' '}
              {line.packs
                ? `${line.packs} Packs × ${line.qty} ${line.unit}`
                : `Open box · ${line.qty} ${line.unit}`}
            </p>
          ))}
        </section>
      )}
      <div className="print-bottom">
        <div className="print-notes">
          {options.notes && invoice.notes && (
            <>
              <strong>Notes</strong>
              <p className="preserve-lines">{invoice.notes}</p>
            </>
          )}
          {options.notes && invoice.imported?.paymentTerms && (
            <p>Payment terms: {invoice.imported.paymentTerms}</p>
          )}
          {options.notes && invoice.imported?.dispatchStatus && (
            <p>Dispatch: {invoice.imported.dispatchStatus}</p>
          )}
          {invoice.imported && (
            <p className="print-scope">
              Historical amounts are preserved from the source. This document is
              not represented as a GST tax invoice.
            </p>
          )}
        </div>
        <dl className="print-totals">
          {options.subtotalDiscount && (
            <>
              <div>
                <dt>Subtotal</dt>
                <dd>{money(invoice.subtotalPaise)}</dd>
              </div>
              <div>
                <dt>Discount</dt>
                <dd>{money(invoice.discountPaise)}</dd>
              </div>
            </>
          )}
          {invoice.imported && BigInt(invoice.imported.taxPaise) !== 0n && (
            <div>
              <dt>Source tax</dt>
              <dd>{money(invoice.imported.taxPaise)}</dd>
            </div>
          )}
          <div className="print-total">
            <dt>Grand total</dt>
            <dd>{money(invoice.totalPaise)}</dd>
          </div>
          {invoice.imported?.sourcePaidPaise !== undefined && (
            <div>
              <dt>Source paid at export (cash + adjustments)</dt>
              <dd>{money(invoice.imported.sourcePaidPaise)}</dd>
            </div>
          )}
          {invoice.imported?.sourceBalancePaise !== undefined && (
            <div>
              <dt>Source balance at export</dt>
              <dd>{money(invoice.imported.sourceBalancePaise)}</dd>
            </div>
          )}
          {options.received && (
            <div>
              <dt>{invoice.imported ? 'Cash received' : 'Received'}</dt>
              <dd>{money(invoice.receivedPaise)}</dd>
            </div>
          )}
          {invoice.imported &&
            BigInt(invoice.imported.settlementDiscountPaise) !== 0n && (
              <div>
                <dt>Settlement discount (non-cash)</dt>
                <dd>{money(invoice.imported.settlementDiscountPaise)}</dd>
              </div>
            )}
          <div>
            <dt>
              {invoice.status === 'CANCELLED'
                ? invoice.imported
                  ? 'Active amount due'
                  : 'Original balance'
                : 'Balance due'}
            </dt>
            <dd>{money(invoice.balancePaise)}</dd>
          </div>
        </dl>
      </div>
      {compact && options.packingSummary && packedLines.length > 0 && (
        <section className="print-packing-summary" aria-label="Packing Summary">
          <h3>Packing Summary</h3>
          {packedLines.map(({ line, number }) => (
            <p key={number}>
              <strong>{line.packs} Parcel(s)</strong> · {line.itemName}
            </p>
          ))}
          <div className="compact-packed-total">
            <span>Total Packed Units</span>
            <strong>
              {totalPackedUnits === null
                ? 'Unavailable for saved pack format'
                : totalPackedUnits.toString()}
            </strong>
          </div>
        </section>
      )}
      {(options.footer || options.signature) && (
        <footer className="print-footer">
          {options.footer && <p>Thank you for your business.</p>}
          {options.signature && <p>Authorised signature</p>}
        </footer>
      )}
    </article>
  );
}
