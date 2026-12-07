import { useState } from 'react';
import type { BillingApi, Payment } from '../../../../../packages/contracts';
import { useCoordinatedPrint } from '../../services/update-activity';
import { ErrorBanner, Modal } from '../../components/ui';
import { money } from '../../lib/money';
import {
  PdfExportActions,
  pdfFileName,
} from '../../components/PdfExportActions';

export function ReceiptPrintPreview({
  api,
  receipt,
  onClose,
}: {
  api: BillingApi;
  receipt: Payment | null;
  onClose: () => void;
}) {
  const [printError, setPrintError] = useState<string | null>(null);
  const print = useCoordinatedPrint(setPrintError);
  const [pdfBusy, setPdfBusy] = useState(false);
  return (
    <Modal
      open={receipt !== null}
      onOpenChange={(open) => {
        if (!open && !pdfBusy) onClose();
      }}
      title="Receipt / PDF preview"
      description="Review the saved receipt before printing or saving as PDF."
      wide
    >
      {receipt && (
        <>
          <ErrorBanner message={printError} />
          <div className="statement-print-controls">
            <button
              type="button"
              className="button primary"
              disabled={pdfBusy}
              onClick={print}
            >
              Print / Save PDF…
            </button>
            <PdfExportActions
              api={api}
              kind="RECEIPT"
              fileName={pdfFileName(
                'RECEIPT',
                receipt.paymentDate + '-' + receipt.id,
              )}
              disabled={pdfBusy}
              onBusyChange={setPdfBusy}
            />
            <button
              type="button"
              className="button"
              disabled={pdfBusy}
              onClick={onClose}
            >
              Close
            </button>
          </div>
          <article
            className="statement-print-sheet"
            aria-label="Saved payment receipt"
          >
            <header>
              <strong>XL Billing</strong>
              <h2>Payment receipt</h2>
              <p>
                <b>Receipt ID:</b> {receipt.id}
              </p>
              <p>
                <b>Receipt date:</b> {receipt.paymentDate}
              </p>
              <p>
                <b>Party:</b> {receipt.partyName}
              </p>
              <p>
                <b>Status:</b>{' '}
                {receipt.status === 'ACTIVE' ? 'Active' : 'Reversed'}
              </p>
            </header>
            <div className="receipt-print-highlight">
              <span>Recorded amount</span>
              <strong>{money(receipt.amountPaise)}</strong>
            </div>
            <p>
              <b>Method:</b> {receipt.method}
            </p>
            {receipt.reference && (
              <p>
                <b>Reference:</b> {receipt.reference}
              </p>
            )}
            {receipt.notes && (
              <p>
                <b>Notes:</b> {receipt.notes}
              </p>
            )}
            {receipt.reversalReason && (
              <p>
                <b>Reversal reason:</b> {receipt.reversalReason}
              </p>
            )}
            <h3>Invoice allocations</h3>
            <table>
              <thead>
                <tr>
                  <th>Invoice reference ID</th>
                  <th>Applied amount</th>
                </tr>
              </thead>
              <tbody>
                {receipt.allocations.map((entry) => (
                  <tr key={entry.invoiceId}>
                    <td>{entry.invoiceId}</td>
                    <td>{money(entry.amountPaise)}</td>
                  </tr>
                ))}
                {(receipt.openingAllocations ?? []).map((entry) => (
                  <tr key={entry.openingReceivableId}>
                    <td>Opening: {entry.openingReceivableId}</td>
                    <td>{money(entry.amountPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>Based on saved receipt history. This is not a tax invoice.</p>
          </article>
        </>
      )}
    </Modal>
  );
}
