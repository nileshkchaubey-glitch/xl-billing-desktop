import { useEffect, useState } from 'react';
import type { Invoice } from '../../../../../packages/contracts';
import { InvoiceDocument, type PaperSize } from './InvoiceDocument';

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
  const [paper, setPaper] = useState<PaperSize>('A4');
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
              onChange={(event) => setPaper(event.target.value as PaperSize)}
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
      <InvoiceDocument invoice={invoice} paper={paper} />
      <p className="muted no-print print-note">
        Use your system print dialog to print or save a PDF. Windows printer and
        PDF output require verification before live use.
      </p>
    </div>
  );
}
