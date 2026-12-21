import { useEffect, useRef, useState } from 'react';
import type {
  BillingApi,
  PurchaseBill,
  PurchaseDetail,
} from '../../../../../packages/contracts';
import { MoveToBinDialog } from '../../components/MoveToBinDialog';
import { StatusBadge } from '../../components/StatusBadge';
import { ErrorBanner, Field, Modal } from '../../components/ui';
import { displayDate, errorMessage, money } from '../../lib/money';
import { signedMoney } from '../purchase-entry/purchaseModel';
import {
  indiaDateOf,
  purchaseState,
  purchaseStateTone,
} from './purchaseRegisterModel';

function discountText(bill: PurchaseBill) {
  return bill.discount.kind === 'PERCENT'
    ? `Discount (${bill.discount.value}%)`
    : 'Discount';
}

function revisionAction(action: string) {
  return action === 'SAVED'
    ? 'Saved'
    : action === 'AMENDED'
      ? 'Edited'
      : action === 'CANCELLED'
        ? 'Cancelled'
        : action;
}

/**
 * One purchase bill (#99): header, lines, totals and every saved version.
 * Edit, Cancel and Move to Recycle Bin each need a reason; Rust checks the
 * revision and any Payment-Out and shows its own message when it refuses.
 */
export function PurchaseDetailPage({
  api,
  detail,
  backLabel = 'Back to Purchases',
  onBack,
  onEdit,
  onNew,
  onChanged,
  onBusy,
  onQuickPay,
}: {
  api: BillingApi;
  detail: PurchaseDetail;
  backLabel?: string;
  onBack: () => void;
  onEdit: () => void;
  onNew: () => void;
  onChanged: (detail: PurchaseDetail) => void;
  onBusy?: (busy: boolean) => void;
  /** Quick Pay (#101): Payment-Out with this bill; its due is read again there. */
  onQuickPay?: () => void;
}) {
  const bill = detail.purchase;
  const state = purchaseState({
    status: bill.status,
    inBin: detail.binEntry !== null,
  });
  const active = bill.status === 'ACTIVE';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [moving, setMoving] = useState(false);
  const [reason, setReason] = useState('');
  const cancelRequest = useRef({ key: crypto.randomUUID(), reason: '' });
  const lock = useRef(false);
  useEffect(() => {
    onBusy?.(busy);
    return () => onBusy?.(false);
  }, [busy, onBusy]);

  async function reload(id: string, failure: string) {
    try {
      onChanged(await api.getPurchase(id));
    } catch (cause) {
      throw new Error(`${failure} ${errorMessage(cause)}`, { cause });
    }
  }

  // With nothing open, Esc works like the Back button (same as an invoice).
  useEffect(() => {
    function backShortcut(event: KeyboardEvent) {
      if (
        event.key !== 'Escape' ||
        event.defaultPrevented ||
        event.isComposing ||
        event.repeat ||
        busy ||
        document.querySelector(
          '[role=dialog]:not([aria-modal="false"]), [role=alertdialog], [role=menu], [data-escape-layer]',
        ) ||
        (event.target instanceof Element &&
          event.target !== document.body &&
          (!event.target.closest('.purchase-detail') ||
            event.target.matches('input, textarea, select, [contenteditable]')))
      )
        return;
      event.preventDefault();
      onBack();
    }
    window.addEventListener('keydown', backShortcut);
    return () => window.removeEventListener('keydown', backShortcut);
  }, [busy, onBack]);

  return (
    <div className="purchase-detail">
      <div className="page-heading purchase-detail-heading no-print">
        <div>
          <p className="eyebrow">
            <span className="work-chip">Purchase</span> PURCHASE BILL
          </p>
          <h1>{bill.purchaseNumber}</h1>
          <p className="invoice-status-line">
            <span>Bill date: {displayDate(bill.billDate)}</span>
            {bill.dueDate && <span>Due date: {displayDate(bill.dueDate)}</span>}
            <span>Version {bill.revision}</span>
            <StatusBadge tone={purchaseStateTone(state)}>{state}</StatusBadge>
          </p>
        </div>
        <div className="action-buttons">
          <button
            type="button"
            className="button"
            aria-keyshortcuts="Escape"
            onClick={onBack}
          >
            {backLabel}
          </button>
          <button
            type="button"
            className="button primary purchase-save"
            onClick={onNew}
          >
            + New Purchase
          </button>
        </div>
      </div>
      <section className="card settings-card workflow-section purchase-detail-actions">
        <ErrorBanner message={cancelling || moving ? null : error} />
        <div className="action-buttons">
          {onQuickPay && active && BigInt(bill.toPayPaise) > 0n && (
            <button
              type="button"
              className="button payment-out-quick-pay"
              disabled={busy}
              onClick={onQuickPay}
            >
              Quick Pay
            </button>
          )}
          <button
            type="button"
            className="button"
            disabled={!active || busy}
            onClick={() => {
              setError(null);
              onEdit();
            }}
          >
            Edit purchase
          </button>
          <button
            type="button"
            className="button danger-button"
            disabled={!active || busy}
            onClick={() => {
              setError(null);
              setReason('');
              setCancelling(true);
            }}
          >
            Cancel purchase
          </button>
          <button
            type="button"
            className="button danger-button"
            disabled={!active || busy}
            onClick={() => {
              setError(null);
              setMoving(true);
            }}
          >
            Move to Recycle Bin
          </button>
        </div>
        {!active && (
          <p className="muted workflow-section">
            {detail.binEntry
              ? `In the Recycle Bin since ${displayDate(indiaDateOf(detail.binEntry.deletedAt))}. Reason: ${detail.binEntry.reason}`
              : 'This purchase is cancelled. Its number and earlier versions are saved.'}
            {detail.stockPosted && ' Its stock has been taken out.'}
          </p>
        )}
        {!detail.stockPosted && active && (
          <p className="muted workflow-section">
            This bill is before the stock start date, so it does not change
            stock.
          </p>
        )}
      </section>
      <section className="card purchase-detail-facts" aria-label="Bill details">
        <dl className="purchase-saved-facts">
          <div>
            <dt>Supplier</dt>
            <dd>{bill.supplierName}</dd>
          </div>
          <div>
            <dt>Supplier bill no.</dt>
            <dd>{bill.supplierBillNo || '—'}</dd>
          </div>
          <div>
            <dt>Bill date</dt>
            <dd>{displayDate(bill.billDate)}</dd>
          </div>
          <div>
            <dt>Due date</dt>
            <dd>{bill.dueDate ? displayDate(bill.dueDate) : '—'}</dd>
          </div>
          {bill.notes && (
            <div>
              <dt>Notes</dt>
              <dd>{bill.notes}</dd>
            </div>
          )}
        </dl>
      </section>
      <section className="card" aria-label="Purchase lines">
        <div
          className="register-scroll"
          role="region"
          aria-label="Purchase lines table"
          tabIndex={0}
        >
          <table className="history-table purchase-saved-lines">
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Item</th>
                <th scope="col">Packs</th>
                <th scope="col">Qty</th>
                <th scope="col">Final Qty</th>
                <th scope="col" className="amount-column">
                  Rate
                </th>
                <th scope="col" className="amount-column">
                  Amount
                </th>
              </tr>
            </thead>
            <tbody>
              {bill.lines.map((line, index) => (
                <tr key={index}>
                  <td>{index + 1}</td>
                  <td>{line.itemName}</td>
                  <td>{line.packs || 'Open Box'}</td>
                  <td>{line.qty}</td>
                  <td>
                    {line.finalQty} {line.unit}
                  </td>
                  <td className="amount-column">
                    {money(line.ratePaise)}{' '}
                    {line.rateKind === 'PACK' ? 'per pack' : 'per unit'}
                    {line.rateKind === 'PACK' && (
                      <small className="record-subtitle">
                        {money(line.unitRatePaise)} per unit
                      </small>
                    )}
                  </td>
                  <td className="amount-column">{money(line.amountPaise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <dl className="purchase-saved-totals" aria-label="Purchase totals">
          <div>
            <dt>Subtotal</dt>
            <dd>{money(bill.subtotalPaise)}</dd>
          </div>
          <div>
            <dt>{discountText(bill)}</dt>
            <dd>−{money(bill.discountPaise)}</dd>
          </div>
          <div>
            <dt>{bill.otherChargesLabel || 'Other charges'}</dt>
            <dd>{money(bill.otherChargesPaise)}</dd>
          </div>
          <div>
            <dt>Round-off</dt>
            <dd>{signedMoney(bill.roundOffPaise)}</dd>
          </div>
          <div className="grand-total">
            <dt>Total</dt>
            <dd data-testid="purchase-detail-total">
              {money(bill.totalPaise)}
            </dd>
          </div>
          <div>
            <dt>Paid</dt>
            <dd>{money(bill.paidPaise)}</dd>
          </div>
          <div>
            <dt>To pay</dt>
            <dd>{money(bill.toPayPaise)}</dd>
          </div>
        </dl>
      </section>
      <section className="card" aria-labelledby="purchase-versions-title">
        <h2 id="purchase-versions-title">Versions</h2>
        <div className="register-scroll">
          <table className="history-table">
            <thead>
              <tr>
                <th scope="col">Version</th>
                <th scope="col">Action</th>
                <th scope="col">Reason</th>
                <th scope="col">Saved at</th>
                <th scope="col" className="amount-column">
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {detail.revisions.map((revision) => (
                <tr key={`${revision.revision}-${revision.action}`}>
                  <td>{revision.revision}</td>
                  <td>{revisionAction(revision.action)}</td>
                  <td>{revision.reason || '—'}</td>
                  <td>{revision.createdAt}</td>
                  <td className="amount-column">
                    {money(revision.purchase.totalPaise)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <Modal
        open={cancelling}
        onOpenChange={(open) => {
          if (!lock.current) setCancelling(open);
        }}
        title="Cancel this purchase?"
        description={`${bill.purchaseNumber} will be marked Cancelled, not deleted. Its stock is taken out, ${money(bill.totalPaise)} is no longer to pay, and its number and versions stay saved.`}
      >
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            const trimmed = reason.trim();
            if (lock.current || !trimmed) return;
            lock.current = true;
            setBusy(true);
            setError(null);
            // A retry of the same cancel keeps its key; a new reason gets a new one.
            if (
              cancelRequest.current.reason &&
              cancelRequest.current.reason !== trimmed
            )
              cancelRequest.current.key = crypto.randomUUID();
            cancelRequest.current.reason = trimmed;
            try {
              await api.cancelPurchase({
                purchaseId: bill.id,
                expectedRevision: bill.revision,
                idempotencyKey: cancelRequest.current.key,
                reason: trimmed,
              });
              await reload(
                bill.id,
                'Cancelled. Refresh of the purchase failed:',
              );
              setCancelling(false);
            } catch (cause) {
              setError(errorMessage(cause));
            } finally {
              lock.current = false;
              setBusy(false);
            }
          }}
        >
          <ErrorBanner message={error} />
          <Field label="Reason for cancellation">
            <textarea
              required
              value={reason}
              disabled={busy}
              maxLength={1000}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
          <div className="dialog-actions">
            <button
              type="button"
              className="button"
              disabled={busy}
              onClick={() => setCancelling(false)}
            >
              Keep purchase
            </button>
            <button
              type="submit"
              className="button danger-button"
              disabled={busy || !reason.trim()}
            >
              {busy ? 'Cancelling…' : 'Confirm cancellation'}
            </button>
          </div>
        </form>
      </Modal>
      {moving && (
        <MoveToBinDialog
          key={bill.id}
          description={`The purchase ${bill.purchaseNumber} from ${bill.supplierName} will be cancelled and kept in the Recycle Bin. Its stock is taken out and ${money(bill.totalPaise)} is no longer to pay. Its number and versions stay saved. Restore is not yet supported.`}
          onClose={() => setMoving(false)}
          onBusy={setBusy}
          onConfirm={async (moveReason, idempotencyKey) => {
            await api.movePurchaseToBin({
              purchaseId: bill.id,
              expectedRevision: bill.revision,
              idempotencyKey,
              reason: moveReason,
            });
            await reload(
              bill.id,
              'Deleted. Saved in Recycle Bin. Refresh of the purchase failed:',
            );
            setMoving(false);
          }}
        />
      )}
    </div>
  );
}
