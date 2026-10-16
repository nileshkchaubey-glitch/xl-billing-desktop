import type { Invoice } from '../../../../../packages/contracts';
import { displayDate, money } from '../../lib/money';

export type PaperSize = 'A4' | 'A5';

/** Render only persisted invoice snapshots; no mutable master lookups. */
export function InvoiceDocument({
  invoice,
  paper,
}: {
  invoice: Invoice;
  paper: PaperSize;
}) {
  return (
    <article
      className={`print-document paper-${paper.toLowerCase()}`}
      data-testid="invoice-print"
      aria-label="Invoice print preview"
    >
      <header className="print-header">
        <div>
          <h2>{invoice.business.name}</h2>
          <p className="preserve-lines">{invoice.business.address}</p>
          {invoice.business.phone && <p>Phone: {invoice.business.phone}</p>}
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
          {invoice.revision > 1 && <p>Revision {invoice.revision}</p>}
          <strong>{invoice.invoiceNumber}</strong>
          <p>Date: {displayDate(invoice.invoiceDate)}</p>
          {invoice.dueDate && <p>Due: {displayDate(invoice.dueDate)}</p>}
        </div>
      </header>
      <div className="print-customer">
        <span className="eyebrow">BILL TO</span>
        <h3>{invoice.partyName}</h3>
        {invoice.partyAddress && (
          <p className="preserve-lines">{invoice.partyAddress}</p>
        )}
        {invoice.partyPhone && <p>{invoice.partyPhone}</p>}
      </div>
      <table className="print-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Item / Description</th>
            <th>Packs</th>
            <th>Qty</th>
            <th>Final Qty</th>
            <th>Unit</th>
            <th>Rate</th>
            <th>Amount</th>
          </tr>
        </thead>
        <tbody>
          {invoice.lines.map((line, index) => (
            <tr key={index}>
              <td>{index + 1}</td>
              <td>
                <strong>{line.itemName}</strong>
                {(line.brand || line.packing) && (
                  <small>
                    {[line.brand, line.packing].filter(Boolean).join(' · ')}
                  </small>
                )}
              </td>
              <td>{line.packs || '—'}</td>
              <td>{line.qty}</td>
              <td>{line.finalQty}</td>
              <td>{line.unit}</td>
              <td>{money(line.ratePaise)}</td>
              <td>{money(line.amountPaise)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="print-bottom">
        <div className="print-notes">
          {invoice.notes && (
            <>
              <strong>Notes</strong>
              <p className="preserve-lines">{invoice.notes}</p>
            </>
          )}
          <p className="print-scope">
            No GST calculated. This document is not represented as a GST tax
            invoice.
          </p>
        </div>
        <dl className="print-totals">
          <div>
            <dt>Subtotal</dt>
            <dd>{money(invoice.subtotalPaise)}</dd>
          </div>
          <div>
            <dt>Discount</dt>
            <dd>{money(invoice.discountPaise)}</dd>
          </div>
          <div className="print-total">
            <dt>Grand total</dt>
            <dd>{money(invoice.totalPaise)}</dd>
          </div>
          <div>
            <dt>Received</dt>
            <dd>{money(invoice.receivedPaise)}</dd>
          </div>
          <div>
            <dt>
              {invoice.status === 'CANCELLED'
                ? 'Original balance'
                : 'Balance due'}
            </dt>
            <dd>{money(invoice.balancePaise)}</dd>
          </div>
        </dl>
      </div>
      <footer className="print-footer">
        <p>Thank you for your business.</p>
        <p>Authorised signature</p>
      </footer>
    </article>
  );
}
