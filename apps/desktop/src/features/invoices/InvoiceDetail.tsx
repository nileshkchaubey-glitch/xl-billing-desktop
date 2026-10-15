import { useEffect, useState } from 'react';
import type { Invoice } from '../../../../../packages/contracts';
import { displayDate, money } from '../../lib/money';

export function InvoiceDetail({
  invoice,
  autoPrint,
  onNew,
  onSales,
  onPrintDone,
}: {
  invoice: Invoice;
  autoPrint: boolean;
  onNew: () => void;
  onSales: () => void;
  onPrintDone: () => void;
}) {
  const [paper, setPaper] = useState<'A4' | 'A5'>('A4');
  useEffect(() => {
    if (autoPrint) {
      const timer = setTimeout(() => {
        window.print();
        onPrintDone();
      }, 200);
      return () => clearTimeout(timer);
    }
  }, [autoPrint, onPrintDone]);
  return (
    <div className="invoice-detail">
      <div className="page-heading no-print">
        <div>
          <p className="eyebrow">SALES / INVOICE</p>
          <h1>{invoice.invoiceNumber}</h1>
          <p className="muted">
            Saved invoice · Historical details and totals are preserved.
          </p>
        </div>
        <div className="action-buttons">
          <button className="button" onClick={onSales}>
            Back to Sales
          </button>
          <button className="button primary" onClick={onNew}>
            + New Sale
          </button>
        </div>
      </div>
      <div className="print-toolbar card no-print">
        <span className="success-label">✓ Saved on this device</span>
        <div className="action-buttons">
          <label className="paper-label">
            Paper size{' '}
            <select
              value={paper}
              onChange={(event) => setPaper(event.target.value as 'A4' | 'A5')}
            >
              <option>A4</option>
              <option>A5</option>
            </select>
          </label>
          <button className="button" onClick={() => window.print()}>
            Print invoice
          </button>
        </div>
      </div>
      <style>{`@media print { @page { size: ${paper} portrait; margin: 10mm; } }`}</style>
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
            <h2>SALE INVOICE</h2>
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
              <dt>Balance due</dt>
              <dd>{money(invoice.balancePaise)}</dd>
            </div>
          </dl>
        </div>
        <footer className="print-footer">
          <p>Thank you for your business.</p>
          <p>Authorised signature</p>
        </footer>
      </article>
      <p className="muted no-print print-note">
        Use your system print dialog to print or save a PDF. Windows printer and
        PDF output require verification before live use.
      </p>
    </div>
  );
}
