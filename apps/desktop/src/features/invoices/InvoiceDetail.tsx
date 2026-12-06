import { useCoordinatedPrint } from '../../services/update-activity';
import { useEffect, useRef, useState } from 'react';
import type {
  BillingApi,
  Invoice,
  InvoicePrintOptions,
  InvoiceRevision,
  Item,
} from '../../../../../packages/contracts';
import { ErrorBanner, Field, Modal } from '../../components/ui';
import { MoveToBinDialog } from '../../components/MoveToBinDialog';
import { displayDate, errorMessage, money } from '../../lib/money';
import { InvoiceDocument } from './InvoiceDocument';
import type { PrintTemplate } from './printOptions';
import {
  PdfExportActions,
  pdfFileName,
} from '../../components/PdfExportActions';
import { StatusBadge } from '../../components/StatusBadge';
import {
  invoicePaymentStatus,
  invoicePaymentTone,
} from './invoicePaymentStatus';

export function InvoiceDetail({
  api,
  invoice,
  printOptions,
  onChanged,
  onBusy,
  autoPrint,
  onNew,
  onSales,
  onPrintDone,
  onEdit,
}: {
  api: BillingApi;
  invoice: Invoice;
  items: Item[];
  printOptions?: InvoicePrintOptions;
  onChanged: (invoice: Invoice) => void;
  onBusy?: (busy: boolean) => void;
  autoPrint: boolean;
  onNew: () => void;
  onSales: () => void;
  onPrintDone: () => void;
  onItem?: (item: Item) => void;
  onEdit?: (invoice: Invoice) => void;
}) {
  const [cancelling, setCancelling] = useState(false);
  const [moving, setMoving] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState<InvoiceRevision[]>([]);
  const [historicInvoice, setHistoricInvoice] = useState<Invoice | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const print = useCoordinatedPrint(setError);
  const [busy, setBusy] = useState(false);
  const [templateSelection, setTemplateSelection] = useState<{
    invoiceId: string;
    template: PrintTemplate | null;
  }>({ invoiceId: invoice.id, template: null });
  // Discard the one-off override on navigation, including a return to this invoice.
  if (templateSelection.invoiceId !== invoice.id) {
    setTemplateSelection({ invoiceId: invoice.id, template: null });
  }
  const defaultTemplate = printOptions?.defaultTemplate ?? 'classic';
  const template =
    templateSelection.invoiceId === invoice.id && !autoPrint
      ? (templateSelection.template ?? defaultTemplate)
      : defaultTemplate;
  useEffect(() => {
    onBusy?.(busy);
    return () => onBusy?.(false);
  }, [busy, onBusy]);
  const cancelKey = useRef(crypto.randomUUID());
  const cancelLock = useRef(false);
  const mutable =
    !invoice.imported &&
    invoice.status === 'ISSUED' &&
    BigInt(invoice.receivedPaise) === 0n;
  const binRestriction = invoice.imported
    ? 'Imported Sales preserve source history and cannot be deleted.'
    : invoice.status !== 'ISSUED'
      ? 'Only issued Sales can be deleted.'
      : BigInt(invoice.receivedPaise) !== 0n
        ? 'Paid Sales cannot be deleted. No payments will be reversed automatically.'
        : BigInt(invoice.totalPaise) <= 0n
          ? 'Deleting zero-total Sales is not yet supported'
          : undefined;
  const selectedRevision =
    historicInvoice?.id === invoice.id ? historicInvoice : null;
  const shownInvoice = selectedRevision ?? invoice;
  const paymentState = invoicePaymentStatus(shownInvoice);
  useEffect(() => {
    if (autoPrint) {
      const timer = setTimeout(() => {
        print();
        onPrintDone();
      }, 200);
      return () => clearTimeout(timer);
    }
  }, [autoPrint, invoice.id, template, onPrintDone, print]);
  useEffect(() => {
    function printShortcut(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        !event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        event.shiftKey ||
        event.key.toLowerCase() !== 'p'
      )
        return;
      event.preventDefault();
      if (
        busy ||
        autoPrint ||
        event.repeat ||
        document.querySelector('[role=dialog]:not([aria-modal="false"])') ||
        (event.target instanceof Element &&
          event.target !== document.body &&
          !event.target.closest('.invoice-detail'))
      )
        return;
      print();
    }
    window.addEventListener('keydown', printShortcut);
    return () => window.removeEventListener('keydown', printShortcut);
  }, [autoPrint, busy, print]);
  return (
    <div className="invoice-detail">
      <div className="page-heading no-print">
        <div>
          <p className="eyebrow">SALES / INVOICE</p>
          <h1>{invoice.invoiceNumber}</h1>
          <p className="invoice-status-line">
            <span>Invoice date: {displayDate(shownInvoice.invoiceDate)}</span>
            {shownInvoice.dueDate && (
              <span>Due date: {displayDate(shownInvoice.dueDate)}</span>
            )}
            <StatusBadge tone={invoicePaymentTone(paymentState)}>
              {paymentState === 'Partially paid' ? 'Part paid' : paymentState}
            </StatusBadge>
          </p>
          <p className="muted">
            {invoice.status === 'ISSUED' ? 'Issued' : 'Cancelled'} · Version{' '}
            {invoice.revision} · Earlier versions are saved.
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
      <section className="card settings-card no-print workflow-section invoice-quick-actions">
        <ErrorBanner message={error} />
        <div className="action-buttons">
          <button
            className="button"
            disabled={!mutable || busy || !onEdit}
            onClick={() => onEdit?.(invoice)}
          >
            Edit Invoice
          </button>
          <button
            className="button danger-button"
            disabled={!mutable || busy}
            onClick={() => {
              setReason('');
              cancelKey.current = crypto.randomUUID();
              setError(null);
              setCancelling(true);
            }}
          >
            Cancel invoice
          </button>
          <button
            className="button danger-button"
            disabled={busy || !!binRestriction}
            title={binRestriction}
            onClick={() => {
              if (cancelLock.current || binRestriction) return;
              setError(null);
              setMoving(true);
            }}
          >
            Delete
          </button>
          <button
            className="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              setHistoricInvoice(null);
              try {
                setHistory(await api.invoiceHistory(invoice.id));
                setHistoryOpen(true);
              } catch (cause) {
                setError(errorMessage(cause));
              } finally {
                setBusy(false);
              }
            }}
          >
            Invoice History
          </button>
        </div>
        {!mutable && (
          <p className="muted workflow-section">
            {invoice.imported
              ? 'Imported invoices cannot be edited or cancelled here. Use Payment-In for any remaining payment. To correct imported data, check the old records and import again safely.'
              : invoice.status === 'CANCELLED'
                ? 'This invoice is cancelled. Its number and earlier versions are saved.'
                : 'This invoice has a payment, so editing and cancellation are locked. Reverse an eligible receipt in Payment-In first.'}
          </p>
        )}
      </section>
      <div className="print-toolbar card no-print">
        <span className="success-label">✓ Saved on this device</span>
        <div className="action-buttons">
          <span className="paper-label">A5 Portrait · 148 × 210 mm</span>
          <Field label="Print template">
            <select
              value={template}
              disabled={busy || autoPrint}
              onChange={(event) => {
                const value = event.target.value;
                if (value === 'classic' || value === 'compact-wholesale-a5') {
                  setTemplateSelection({
                    invoiceId: invoice.id,
                    template: value,
                  });
                }
              }}
            >
              <option value="classic">Classic</option>
              <option value="compact-wholesale-a5">Compact Wholesale A5</option>
            </select>
          </Field>
          <button
            className="button"
            onClick={print}
            aria-keyshortcuts="Control+P"
            disabled={busy || autoPrint}
          >
            {selectedRevision
              ? `Print old version ${selectedRevision.revision}`
              : 'Print invoice'}
          </button>
          <PdfExportActions
            api={api}
            kind="INVOICE"
            fileName={pdfFileName(
              'INVOICE',
              shownInvoice.invoiceNumber + '-R' + shownInvoice.revision,
            )}
            disabled={busy}
            onBusyChange={setBusy}
          />
        </div>
      </div>
      {selectedRevision && (
        <div className="scope-callout no-print" role="status">
          Viewing old version {selectedRevision.revision}. The latest invoice is
          version {invoice.revision}. Printing uses the version shown.
          <button className="button" onClick={() => setHistoricInvoice(null)}>
            Back to Latest Invoice
          </button>
        </div>
      )}
      {invoice.imported && (
        <aside className="scope-callout no-print">
          This invoice was imported from your old billing data. Its saved
          amounts and Item details are protected.
          <details>
            <summary>Original Import Details</summary>
            <p>
              Source ID: {invoice.imported.sourceId} · Import batch:{' '}
              {invoice.imported.batchId} · Source version:{' '}
              {invoice.imported.sourceVersion} · Source status:{' '}
              {invoice.imported.sourceState}.
            </p>
            <p>Business and Party contacts reflect the original backup.</p>
          </details>
        </aside>
      )}
      <Modal
        open={cancelling}
        onOpenChange={(open) => {
          if (!busy) setCancelling(open);
        }}
        title="Cancel this invoice?"
        description="The invoice will be marked Cancelled, not deleted. Its number and history stay saved, and the cancelled amount will no longer be due."
      >
        <ErrorBanner message={error} />
        <Field label="Reason for cancellation">
          <textarea
            value={reason}
            disabled={busy}
            maxLength={1000}
            onChange={(event) => setReason(event.target.value)}
          />
        </Field>
        <div className="dialog-actions">
          <button
            className="button"
            disabled={busy}
            onClick={() => setCancelling(false)}
          >
            Keep invoice
          </button>
          <button
            className="button danger-button"
            disabled={busy || !reason.trim()}
            onClick={async () => {
              if (cancelLock.current) return;
              cancelLock.current = true;
              setBusy(true);
              setError(null);
              try {
                const record = await api.cancelInvoice({
                  invoiceId: invoice.id,
                  expectedRevision: invoice.revision,
                  idempotencyKey: cancelKey.current,
                  reason,
                });
                setHistoricInvoice(null);
                onChanged(record);
                setCancelling(false);
              } catch (cause) {
                setError(errorMessage(cause));
              } finally {
                cancelLock.current = false;
                setBusy(false);
              }
            }}
          >
            {busy ? 'Cancelling…' : 'Confirm cancellation'}
          </button>
        </div>
      </Modal>
      {moving && (
        <MoveToBinDialog
          key={invoice.id}
          description={`The unpaid Sale ${invoice.invoiceNumber} will be cancelled. Paid amount: ${money(invoice.receivedPaise)}. ${money(invoice.totalPaise)} will no longer be due. Party outstanding, ledgers and reports will be recalculated. No payments will be reversed. The original record, ID, number and earlier versions are retained in Recycle Bin. Restore is not yet supported.`}
          onClose={() => setMoving(false)}
          onBusy={setBusy}
          onConfirm={async (moveReason, idempotencyKey) => {
            await api.moveInvoiceToBin({
              invoiceId: invoice.id,
              expectedRevision: invoice.revision,
              idempotencyKey,
              reason: moveReason,
            });
            let record: Invoice;
            try {
              record = await api.getInvoice(invoice.id);
            } catch (cause) {
              throw new Error(
                `Deleted. Saved in Recycle Bin. The invoice was cancelled and ${money(invoice.totalPaise)} is no longer due. Invoice refresh failed. Retry to reload the saved result: ${errorMessage(cause)}`,
                { cause },
              );
            }
            setHistoricInvoice(null);
            onChanged(record);
            setMoving(false);
          }}
        />
      )}
      <Modal
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        title="Invoice History"
        description="See what changed and view earlier saved versions. Amounts and details are kept exactly as they were saved."
        wide
      >
        <div className="register-scroll">
          <table>
            <thead>
              <tr>
                <th>Version</th>
                <th>Action</th>
                <th>Reason / Date</th>
                <th>Total</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {history.map((entry) => (
                <tr key={entry.revision}>
                  <td>{entry.revision}</td>
                  <td>{entry.action}</td>
                  <td>
                    {entry.reason}
                    <small className="record-subtitle">{entry.createdAt}</small>
                  </td>
                  <td>{money(entry.invoice.totalPaise)}</td>
                  <td>
                    <button
                      className="text-button"
                      onClick={() => setHistoricInvoice(entry.invoice)}
                    >
                      View Version {entry.revision}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {historicInvoice && (
          <InvoiceDocument
            invoice={historicInvoice}
            options={printOptions}
            template={template}
          />
        )}
      </Modal>
      <InvoiceDocument
        invoice={selectedRevision ?? invoice}
        options={printOptions}
        template={template}
      />
      <p className="muted no-print print-note">
        Print on A5 Portrait (148 × 210 mm) using your Windows printer, or
        choose Microsoft Print to PDF from the system print dialog.
      </p>
    </div>
  );
}
