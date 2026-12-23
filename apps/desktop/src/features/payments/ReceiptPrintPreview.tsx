import { useState } from 'react';
import type { BillingApi, Payment } from '../../../../../packages/contracts';
import { useCoordinatedPrint } from '../../services/update-activity';
import { ErrorBanner, Modal } from '../../components/ui';
import { ShopHeading } from '../../components/shop';
import { displayDate, money } from '../../lib/money';
import {
  PdfExportActions,
  pdfFileName,
} from '../../components/PdfExportActions';
import { paidBills, paymentMethodLabel } from '../../lib/receipts';

export function ReceiptPrintPreview({
  api,
  receipt,
  billNumber,
  onClose,
}: {
  api: BillingApi;
  receipt: Payment | null;
  /** The number of a saved bill, for the list of paid bills. */
  billNumber: (invoiceId: string) => string | undefined;
  onClose: () => void;
}) {
  const [printError, setPrintError] = useState<string | null>(null);
  const print = useCoordinatedPrint(setPrintError);
  const [pdfBusy, setPdfBusy] = useState(false);
  const bills = receipt ? paidBills(receipt, billNumber) : [];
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
              <ShopHeading />
              <h2>Payment receipt</h2>
              <p>
                <b>Receipt:</b> #{receipt.id.slice(0, 6)}
              </p>
              <p>
                <b>Date:</b> {displayDate(receipt.paymentDate)}
              </p>
              <p>
                <b>Party:</b> {receipt.partyName}
              </p>
              {receipt.status !== 'ACTIVE' && (
                <p>
                  <b>Status:</b> Reversed
                </p>
              )}
            </header>
            <div className="receipt-print-highlight">
              <span>Amount received</span>
              <strong>{money(receipt.amountPaise)}</strong>
            </div>
            <p>
              <b>Method:</b> {paymentMethodLabel(receipt)}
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
            {bills.length > 0 && (
              <>
                <h3>Bills paid</h3>
                <table>
                  <thead>
                    <tr>
                      <th>Bill no.</th>
                      <th>Amount paid</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bills.map((bill) => (
                      <tr key={bill.id}>
                        <td>{bill.name}</td>
                        <td>{money(bill.amountPaise)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
            <p>This is not a tax invoice.</p>
          </article>
        </>
      )}
    </Modal>
  );
}
