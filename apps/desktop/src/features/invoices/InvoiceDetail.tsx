import { useEffect, useRef, useState } from 'react';
import type {
  BillingApi,
  Invoice,
  InvoiceRevision,
  Item,
} from '../../../../../packages/contracts';
import { ErrorBanner, Field, Modal } from '../../components/ui';
import { errorMessage, money } from '../../lib/money';
import { InvoiceAmendment } from './InvoiceAmendment';
import { InvoiceDocument, type PaperSize } from './InvoiceDocument';

export function InvoiceDetail({
  api,
  invoice,
  items,
  onChanged,
  onBusy,
  autoPrint,
  onNew,
  onSales,
  onPrintDone,
}: {
  api: BillingApi;
  invoice: Invoice;
  items: Item[];
  onChanged: (invoice: Invoice) => void;
  onBusy?: (busy: boolean) => void;
  autoPrint: boolean;
  onNew: () => void;
  onSales: () => void;
  onPrintDone: () => void;
}) {
  const [amending, setAmending] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState<InvoiceRevision[]>([]);
  const [historicInvoice, setHistoricInvoice] = useState<Invoice | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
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
  const [paper, setPaper] = useState<PaperSize>('A5');
  const selectedRevision =
    historicInvoice?.id === invoice.id ? historicInvoice : null;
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
            {invoice.status} · Revision {invoice.revision} · Historical details
            and totals are preserved.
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
              <option>A5</option>
              <option>A4</option>
            </select>
          </label>
          <button className="button" onClick={() => window.print()}>
            {selectedRevision
              ? `Print revision ${selectedRevision.revision}`
              : 'Print invoice'}
          </button>
        </div>
      </div>
      {selectedRevision && (
        <div className="scope-callout no-print" role="status">
          Viewing saved revision {selectedRevision.revision}. The current
          invoice is revision {invoice.revision}. Printing uses this saved
          revision.
          <button className="button" onClick={() => setHistoricInvoice(null)}>
            Return to latest revision
          </button>
        </div>
      )}
      {invoice.imported && (
        <aside className="scope-callout no-print">
          Imported from source {invoice.imported.sourceId} · batch{' '}
          {invoice.imported.batchId} · version {invoice.imported.sourceVersion}{' '}
          · {invoice.imported.sourceState}. Business and Party contacts reflect
          the export-time source. Saved amounts and line descriptions are
          preserved.
        </aside>
      )}
      <section className="card settings-card no-print workflow-section">
        <ErrorBanner message={error} />
        <div className="action-buttons">
          <button
            className="button"
            disabled={!mutable || busy}
            onClick={() => setAmending(true)}
          >
            Amend invoice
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
            Revision history
          </button>
        </div>
        {!mutable && (
          <p className="muted workflow-section">
            {invoice.imported
              ? 'Imported invoice history is preserved. Amendment and cancellation are restricted; use Payment-In for unpaid active invoices. Source corrections require reconciliation before a new import.'
              : invoice.status === 'CANCELLED'
                ? 'Cancelled invoices retain their number and history.'
                : 'Paid invoices cannot be amended or cancelled. Reverse eligible receipts first.'}
          </p>
        )}
      </section>
      <Modal
        open={amending}
        onOpenChange={(open) => {
          if (!busy) setAmending(open);
        }}
        title="Amend invoice"
        description="Save an audited revision of an unpaid invoice."
        wide
      >
        <InvoiceAmendment
          api={api}
          invoice={invoice}
          items={items}
          onSaved={(record) => {
            setHistoricInvoice(null);
            onChanged(record);
            setAmending(false);
          }}
          onBusy={setBusy}
          onCancel={() => setAmending(false)}
        />
      </Modal>
      <Modal
        open={cancelling}
        onOpenChange={(open) => {
          if (!busy) setCancelling(open);
        }}
        title="Cancel this invoice?"
        description="Cancellation is audited. The invoice number remains reserved and the invoice is excluded from receivables."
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
      <Modal
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        title="Invoice revision history"
        description="Each revision retains its saved business, Party, line, and financial snapshots."
        wide
      >
        <div className="register-scroll">
          <table>
            <thead>
              <tr>
                <th>Revision</th>
                <th>Action</th>
                <th>Reason / timestamp</th>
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
                      View revision {entry.revision}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {historicInvoice && (
          <InvoiceDocument invoice={historicInvoice} paper={paper} />
        )}
      </Modal>
      <style>{`@media print { @page { size: ${paper} portrait; margin: 10mm; } }`}</style>
      <InvoiceDocument invoice={selectedRevision ?? invoice} paper={paper} />
      <p className="muted no-print print-note">
        Use your system print dialog to print or save a PDF. Windows printer and
        PDF output require verification before live use.
      </p>
    </div>
  );
}
