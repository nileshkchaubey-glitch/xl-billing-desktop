import type {
  Invoice,
  InvoicePrintOptions,
} from '../../../../../packages/contracts';
import { defaultPrintOptions } from './printOptions';
import { displayDate, money } from '../../lib/money';
import { invoicePaymentStatus } from './invoicePaymentStatus';

/** Render only persisted invoice snapshots; A5 is the single print format. */
export function InvoiceDocument({
  invoice,
  options = defaultPrintOptions,
}: {
  invoice: Invoice;
  options?: InvoicePrintOptions;
}) {
  return (
    <article
      className="print-document paper-a5"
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
                {invoice.imported?.unresolvedItemLines.includes(index + 1) && (
                  <small>Unresolved Item · saved description</small>
                )}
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
      {options.packingSummary && (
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
      {(options.footer || options.signature) && (
        <footer className="print-footer">
          {options.footer && <p>Thank you for your business.</p>}
          {options.signature && <p>Authorised signature</p>}
        </footer>
      )}
    </article>
  );
}
