import { useCoordinatedPrint } from '../../services/update-activity';
import { useEffect, useRef, useState } from 'react';
import type {
  BillingApi,
  Invoice,
  InvoicePrintOptions,
  InvoiceRevision,
  Item,
} from '../../../../../packages/contracts';
import { Button, Select, TextArea } from '../../components/FormControls';
import { useToast } from '../../components/SaveMessages';
import { ErrorBanner, Field, Modal } from '../../components/ui';
import { MoveToBinDialog } from '../../components/MoveToBinDialog';
import { revisionAction, savedAt } from '../../lib/billVersions';
import { displayDate, errorMessage, money } from '../../lib/money';
import { InvoiceDocument } from './InvoiceDocument';
import type { PrintTemplate } from './printOptions';
import {
  PdfExportActions,
  pdfFileName,
} from '../../components/PdfExportActions';
import { StatusBadge } from '../../components/StatusBadge';
import { ProfitEye } from '../profit/ProfitEye';
import { ProfitPanel } from '../profit/ProfitPanel';
import {
  invoicePaymentStatus,
  invoiceStatusTone,
} from './invoicePaymentStatus';

/** What a register row menu asks the invoice page to start. */
export type InvoiceOpenAction = 'edit' | 'cancel' | 'delete' | 'history';

export function InvoiceDetail({
  api,
  invoice,
  items,
  printOptions,
  onChanged,
  onBusy,
  autoPrint,
  onNew,
  onSales,
  backLabel = 'Back to Sales',
  onPrintDone,
  onEdit,
  initialAction,
  onInitialActionDone,
  onSetCost,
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
  /** The page Back returns to, for example "Back to Parties" (#77). */
  backLabel?: string;
  onPrintDone: () => void;
  onItem?: (item: Item) => void;
  onEdit?: (invoice: Invoice) => void;
  /** A row-menu choice from a register, run once when the invoice opens. */
  initialAction?: InvoiceOpenAction | null;
  onInitialActionDone?: () => void;
  /** Item costs, with this item of the bill in view (#104). */
  onSetCost?: (itemName: string) => void;
}) {
  const toast = useToast();
  const [cancelling, setCancelling] = useState(false);
  const [moving, setMoving] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState<InvoiceRevision[]>([]);
  const [historicInvoice, setHistoricInvoice] = useState<Invoice | null>(null);
  const [reason, setReason] = useState('');
  const [profitShown, setProfitShown] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const print = useCoordinatedPrint(setError);
  const [busy, setBusy] = useState(false);
  const [templateSelection, setTemplateSelection] = useState<{
    invoiceId: string;
    template: PrintTemplate | null;
  }>({ invoiceId: invoice.id, template: null });
  // Discard the one-off override on navigation, including a return to this invoice.
  // Another bill also starts with its profit hidden (#104).
  if (templateSelection.invoiceId !== invoice.id) {
    setTemplateSelection({ invoiceId: invoice.id, template: null });
    setProfitShown(false);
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
  function startCancel() {
    setReason('');
    cancelKey.current = crypto.randomUUID();
    setError(null);
    setCancelling(true);
  }
  function startDelete() {
    if (cancelLock.current || binRestriction) return;
    setError(null);
    setMoving(true);
  }
  async function openHistory() {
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
  }
  // A register's row menu opens the invoice with one action; the same checks
  // as the buttons below apply, and every change still needs confirming.
  const pendingAction = useRef<string | null>(null);
  useEffect(() => {
    if (!initialAction) return;
    const key = `${invoice.id}:${initialAction}`;
    if (pendingAction.current === key) return;
    pendingAction.current = key;
    onInitialActionDone?.();
    if (initialAction === 'history') void openHistory();
    else if (initialAction === 'edit') {
      if (mutable && onEdit) onEdit(invoice);
      else setError('This invoice can no longer be edited.');
    } else if (initialAction === 'cancel') {
      if (mutable) startCancel();
      else setError('This invoice can no longer be cancelled.');
    } else if (initialAction === 'delete') {
      if (binRestriction) setError(binRestriction);
      else startDelete();
    }
    // Run once per invoice and action; handlers read current state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialAction, invoice.id]);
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
    // #75: with nothing open, Esc works like the Back button. Dialogs, menus
    // and typing fields keep their own Esc.
    function backShortcut(event: KeyboardEvent) {
      if (
        event.key !== 'Escape' ||
        event.defaultPrevented ||
        event.isComposing ||
        event.repeat ||
        busy ||
        autoPrint ||
        document.querySelector(
          '[role=dialog]:not([aria-modal="false"]), [role=alertdialog], [role=menu], [data-escape-layer]',
        ) ||
        (event.target instanceof Element &&
          event.target !== document.body &&
          (!event.target.closest('.invoice-detail') ||
            event.target.matches('input, textarea, select, [contenteditable]')))
      )
        return;
      event.preventDefault();
      onSales();
    }
    window.addEventListener('keydown', printShortcut);
    window.addEventListener('keydown', backShortcut);
    return () => {
      window.removeEventListener('keydown', printShortcut);
      window.removeEventListener('keydown', backShortcut);
    };
  }, [autoPrint, busy, print, onSales]);
  return (
    <div className="invoice-detail">
      <div className="page-heading list-heading no-print">
        <h1>{invoice.invoiceNumber}</h1>
        <span className="list-chip">Sale</span>
        <StatusBadge tone={invoiceStatusTone(paymentState)}>
          {paymentState === 'Partially paid' ? 'Part paid' : paymentState}
        </StatusBadge>
        <div className="list-actions">
          <ProfitEye shown={profitShown} onChange={setProfitShown} />
          <Button shortcut="Esc" onClick={onSales}>
            {backLabel}
          </Button>
          <Button kind="main" onClick={onNew}>
            + New Sale
          </Button>
        </div>
        <p className="invoice-page-facts">
          <span>Invoice date: {displayDate(shownInvoice.invoiceDate)}</span>
          {shownInvoice.dueDate && (
            <span>Due date: {displayDate(shownInvoice.dueDate)}</span>
          )}
          <span>
            {invoice.status === 'ISSUED' ? 'Issued' : 'Cancelled'} · Version{' '}
            {invoice.revision}
          </span>
        </p>
      </div>
      {/* Never on the customer's paper or PDF. */}
      <div className="no-print">
        <ErrorBanner message={cancelling || moving ? null : error} />
      </div>
      <section className="invoice-page-actions no-print" aria-label="Actions">
        <Button
          disabled={!mutable || busy || !onEdit}
          onClick={() => onEdit?.(invoice)}
        >
          Edit Invoice
        </Button>
        <Button disabled={busy} onClick={() => void openHistory()}>
          Invoice History
        </Button>
        <Button
          className="invoice-danger"
          disabled={!mutable || busy}
          onClick={startCancel}
        >
          Cancel invoice
        </Button>
        <Button
          className="invoice-danger"
          disabled={busy || !!binRestriction}
          title={binRestriction}
          onClick={startDelete}
        >
          Delete
        </Button>
        {!mutable && (
          <p>
            {invoice.imported
              ? 'Imported invoices are locked. Use Payment-In to record a payment or Old Import Records to check the original details.'
              : invoice.status === 'CANCELLED'
                ? 'This invoice is cancelled. Its number and earlier versions are saved.'
                : 'This invoice has a payment, so it cannot be edited or cancelled. Reverse the receipt in Payment-In first.'}
          </p>
        )}
      </section>
      {profitShown && (
        <ProfitPanel
          key={`${invoice.id}:${invoice.revision}`}
          api={api}
          invoice={invoice}
          items={items}
          oldVersion={selectedRevision !== null}
          onSetCost={onSetCost}
        />
      )}
      <section className="invoice-print-bar no-print" aria-label="Print">
        <Field label="Print template">
          <Select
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
          </Select>
        </Field>
        <Button
          kind="main"
          onClick={print}
          aria-keyshortcuts="Control+P"
          disabled={busy || autoPrint}
        >
          {selectedRevision
            ? `Print old version ${selectedRevision.revision}`
            : 'Print invoice'}
        </Button>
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
        <span className="paper-label">A5 Portrait · 148 × 210 mm</span>
      </section>
      {selectedRevision && (
        <div className="scope-callout no-print" role="status">
          Viewing old version {selectedRevision.revision}. The latest invoice is
          version {invoice.revision}. Printing uses the version shown.
          <Button onClick={() => setHistoricInvoice(null)}>
            Back to Latest Invoice
          </Button>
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
      {/* Mounted on open, so the focus goes back to Cancel invoice. */}
      {cancelling && (
        <Modal
          open
          onOpenChange={(open) => {
            if (!busy) setCancelling(open);
          }}
          title="Cancel this invoice?"
          description={`${invoice.invoiceNumber} will be marked Cancelled, not deleted. ${money(invoice.totalPaise)} is no longer due, and its number and versions stay saved.`}
        >
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              if (cancelLock.current || !reason.trim()) return;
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
                toast.saved(`Bill cancelled · ${invoice.invoiceNumber}`);
              } catch (cause) {
                setError(errorMessage(cause));
              } finally {
                cancelLock.current = false;
                setBusy(false);
              }
            }}
          >
            <ErrorBanner message={error} />
            <Field label="Reason for cancellation" required>
              <TextArea
                required
                autoFocus
                value={reason}
                disabled={busy}
                maxLength={1000}
                onChange={(event) => setReason(event.target.value)}
              />
            </Field>
            <div className="dialog-actions">
              <Button disabled={busy} onClick={() => setCancelling(false)}>
                Keep invoice
              </Button>
              <Button
                type="submit"
                kind="danger"
                disabled={!reason.trim()}
                busyText={busy ? 'Cancelling…' : undefined}
              >
                Confirm cancellation
              </Button>
            </div>
          </form>
        </Modal>
      )}
      {moving && (
        <MoveToBinDialog
          key={invoice.id}
          description={`The bill ${invoice.invoiceNumber} for ${invoice.partyName} will be cancelled and kept in the Recycle Bin. Paid amount: ${money(invoice.receivedPaise)}. ${money(invoice.totalPaise)} will no longer be due. No payments will be reversed. Its number and versions stay saved. Restore is not yet supported.`}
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
                `Deleted. Saved in Recycle Bin. The bill was cancelled and ${money(invoice.totalPaise)} is no longer due. This page could not be read again. Press Delete again to read it: ${errorMessage(cause)}`,
                { cause },
              );
            }
            setHistoricInvoice(null);
            onChanged(record);
            setMoving(false);
            toast.saved(
              `Bill moved to the Recycle Bin · ${invoice.invoiceNumber}`,
            );
          }}
        />
      )}
      <Modal
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        title="Invoice History"
        description="Every saved version of this bill, exactly as it was saved."
        wide
      >
        <div className="register-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Version</th>
                <th scope="col">Action</th>
                <th scope="col">Reason</th>
                <th scope="col">Saved at</th>
                <th scope="col" className="text-right">
                  Total
                </th>
                <td />
              </tr>
            </thead>
            <tbody>
              {history.map((entry) => (
                <tr key={entry.revision}>
                  <td>{entry.revision}</td>
                  <td>{revisionAction(entry.action)}</td>
                  <td>{entry.reason || '—'}</td>
                  <td>{savedAt(entry.createdAt)}</td>
                  <td className="text-right">
                    {money(entry.invoice.totalPaise)}
                  </td>
                  <td>
                    <Button onClick={() => setHistoricInvoice(entry.invoice)}>
                      View Version {entry.revision}
                    </Button>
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
        Choose your printer or Microsoft Print to PDF in the Windows print
        dialog.
      </p>
    </div>
  );
}
