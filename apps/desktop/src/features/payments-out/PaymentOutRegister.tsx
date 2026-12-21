import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  BillingApi,
  SupplierPayment,
  SupplierPaymentDetail,
} from '../../../../../packages/contracts';
import { usePageMemory } from '../../components/pageMemory';
import { ErrorBanner, Field, Modal } from '../../components/ui';
import { displayDate, errorMessage, money } from '../../lib/money';
import {
  CUSTOM_DATES,
  useRegisterDateRange,
} from '../../components/register/dateRange';
import {
  nextSort,
  SortHeader,
  type RegisterSort,
} from '../../components/register/SortHeader';
import {
  registerRowKeys,
  ROW_FOCUS,
} from '../../components/register/rowKeyboard';
import {
  RegisterExport,
  useRegisterPrint,
} from '../../components/register/RegisterExport';
import { RegisterTotalRow } from '../../components/register/RegisterTotalRow';
import {
  loadPaymentsOut,
  methodLabel,
  paymentOutRows,
  sortPaymentsOut,
  sourceLabel,
  statusLabel,
  type PaymentOutRegisterData,
  type PaymentOutSortField,
} from './paymentOutModel';

const PAGE_SIZE = 25;
type StatusFilter = 'ALL' | 'ACTIVE' | 'REVERSED';

/**
 * Payment-Out register (#101): every saved payment from list_payments_out,
 * with the shared register parts (dates, sort, export, total row, row keys).
 * View shows get_payment_out; Reverse asks for a reason (audited, Rust moves
 * the payment to its Recycle Bin and the bills are due again).
 */
export function PaymentOutRegister({
  api,
  supplierId,
  refresh,
  onDialog,
  onChanged,
}: {
  api: BillingApi;
  /** The supplier chosen in the form; blank lists every supplier. */
  supplierId: string;
  refresh: number;
  onDialog: (open: boolean) => void;
  onChanged: (message: string) => Promise<void>;
}) {
  const [records, setRecords] = useState<PaymentOutRegisterData | null>(null);
  const [page, setPage] = usePageMemory('payments-out', 'page', 0);
  const [status, setStatus] = usePageMemory<StatusFilter>(
    'payments-out',
    'status',
    'ALL',
  );
  const dates = useRegisterDateRange(() => setPage(0), 'payments-out');
  const [sort, setSort] = usePageMemory<RegisterSort<PaymentOutSortField>>(
    'payments-out',
    'sort',
    { field: 'DATE', descending: true },
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [detail, setDetail] = useState<SupplierPaymentDetail | null>(null);
  const [reversing, setReversing] = useState<SupplierPayment | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [own, setOwn] = useState(0);
  const lock = useRef(false);
  const reversalKey = useRef(crypto.randomUUID());
  const reversalIdentity = useRef('');
  const tableRef = useRef<HTMLTableElement>(null);
  const { printing, startPrint } = useRegisterPrint(setError);
  const invalid = dates.invalid;
  useEffect(() => {
    onDialog(detail !== null || reversing !== null);
  }, [detail, reversing, onDialog]);
  useEffect(() => {
    let active = true;
    setRecords(null);
    if (invalid) return;
    setLoading(true);
    loadPaymentsOut(api, {
      supplierId: supplierId || null,
      fromDate: dates.from || null,
      toDate: dates.to || null,
      status: status === 'ALL' ? null : status,
    })
      .then((result) => {
        if (active) setRecords(result);
      })
      .catch((cause) => {
        if (active) setError(errorMessage(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, supplierId, dates.from, dates.to, invalid, status, refresh, own]);
  const sorted = useMemo(
    () => (records ? sortPaymentsOut(records.rows, sort) : []),
    [records, sort],
  );
  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const shown = printing
    ? sorted
    : sorted.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const activeCount = sorted.filter((row) => row.status === 'ACTIVE').length;

  function header(label: string, field: PaymentOutSortField, numeric = false) {
    return (
      <SortHeader
        label={label}
        field={field}
        sort={sort}
        onSort={(next) => {
          setSort(nextSort(sort, next));
          setPage(0);
        }}
        numeric={numeric}
      />
    );
  }
  async function view(payment: SupplierPayment) {
    setError(null);
    try {
      setDetail(await api.getPaymentOut(payment.id));
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }
  function startReverse(payment: SupplierPayment) {
    setDialogError(null);
    setReason('');
    reversalKey.current = crypto.randomUUID();
    reversalIdentity.current = '';
    setDetail(null);
    setReversing(payment);
  }
  async function reverse() {
    if (!reversing || lock.current) return;
    const identity = JSON.stringify({ id: reversing.id, reason });
    if (reversalIdentity.current && reversalIdentity.current !== identity)
      reversalKey.current = crypto.randomUUID();
    reversalIdentity.current = identity;
    lock.current = true;
    setBusy(true);
    setDialogError(null);
    try {
      await api.reversePaymentOut({
        paymentId: reversing.id,
        idempotencyKey: reversalKey.current,
        reason,
      });
      setReversing(null);
      const text =
        'Payment-Out reversed and moved to the Recycle Bin. Its bills are due again.';
      setMessage(text);
      setOwn((value) => value + 1);
      await onChanged(text);
    } catch (cause) {
      setDialogError(errorMessage(cause));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="card register workflow-section payment-out-history">
      <div className="register-toolbar">
        <h2>Payment-Out register</h2>
        <span>
          {records?.totalRows ?? 0} payments · Active total{' '}
          {money(records?.activeTotalPaise ?? '0')}
        </span>
        <label className="no-print">
          <span className="sr-only">Payment-Out status</span>
          <select
            aria-label="Payment-Out status"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as StatusFilter);
              setPage(0);
            }}
          >
            <option value="ALL">All</option>
            <option value="ACTIVE">Active</option>
            <option value="REVERSED">Reversed</option>
          </select>
        </label>
        <label className="sales-date-control no-print">
          <span className="sr-only">Payment-Out date range</span>
          <select
            aria-label="Payment-Out date range"
            value={dates.preset}
            onChange={(event) => dates.choose(event.target.value)}
          >
            {dates.presets.map(([label]) => (
              <option key={label}>{label}</option>
            ))}
            <option value={CUSTOM_DATES}>Choose dates</option>
          </select>
        </label>
        {dates.preset === CUSTOM_DATES && (
          <>
            <label className="no-print">
              From
              <input
                aria-label="Payment-Out from date"
                type="date"
                value={dates.from}
                aria-invalid={invalid || undefined}
                onChange={(event) => dates.setFrom(event.target.value)}
              />
            </label>
            <label className="no-print">
              To
              <input
                aria-label="Payment-Out to date"
                type="date"
                value={dates.to}
                aria-invalid={invalid || undefined}
                onChange={(event) => dates.setTo(event.target.value)}
              />
            </label>
          </>
        )}
        <RegisterExport
          name="Payment-Out"
          rows={() => paymentOutRows(sorted, records?.activeTotalPaise ?? '0')}
          onPrint={startPrint}
          disabled={loading || !sorted.length}
        />
      </div>
      <ErrorBanner message={error} />
      {message && (
        <p className="payment-out-notice" role="status">
          {message}
        </p>
      )}
      {invalid && (
        <p className="field-error no-print" role="alert">
          Choose a From date on or before the To date.
        </p>
      )}
      {loading && <p role="status">Loading Payment-Out…</p>}
      <div
        className="register-scroll"
        role="region"
        aria-label="Payment-Out records"
        tabIndex={0}
      >
        <table
          ref={tableRef}
          className="payment-out-table"
          onKeyDown={registerRowKeys(tableRef)}
        >
          <caption className="sr-only">
            Payment-Out. Use Up and Down arrows to move between payments.
          </caption>
          <thead>
            <tr>
              {header('Payment date', 'DATE')}
              {header('Supplier', 'SUPPLIER')}
              {header('Amount', 'AMOUNT', true)}
              {header('Method / reference', 'METHOD')}
              {header('Status', 'STATUS')}
              <th scope="col">Bills paid</th>
              <th scope="col">Action</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((payment) => (
              <tr key={payment.id}>
                <td>{displayDate(payment.paymentDate)}</td>
                <td>
                  {payment.supplierName}
                  <small className="record-subtitle">
                    {sourceLabel(payment)}
                  </small>
                </td>
                <td className="text-right payment-money">
                  {money(payment.amountPaise)}
                </td>
                <td>
                  {methodLabel(payment.method)}
                  {payment.reference && (
                    <small className="record-subtitle">
                      {payment.reference}
                    </small>
                  )}
                </td>
                <td>
                  <span
                    className={`receipt-status-pill ${payment.status === 'ACTIVE' ? 'receipt-status-pill--active' : 'receipt-status-pill--reversed'}`}
                  >
                    {statusLabel(payment)}
                  </span>
                  {payment.reversalReason && (
                    <small className="record-subtitle">
                      {payment.reversalReason}
                    </small>
                  )}
                </td>
                <td>
                  {payment.allocations.map((row) => (
                    <small
                      key={`${row.kind}:${row.targetId}`}
                      className="record-subtitle"
                    >
                      {row.reference}: {money(row.amountPaise)}
                    </small>
                  ))}
                </td>
                <td className="receipt-action-cell">
                  <button
                    type="button"
                    className="text-button"
                    {...{ [ROW_FOCUS]: '' }}
                    aria-label={`View Payment-Out of ${money(payment.amountPaise)} to ${payment.supplierName}`}
                    onClick={() => void view(payment)}
                  >
                    View
                  </button>
                  {payment.status === 'ACTIVE' && (
                    <button
                      type="button"
                      className="text-button"
                      aria-label={`Reverse Payment-Out of ${money(payment.amountPaise)} to ${payment.supplierName}`}
                      disabled={busy}
                      onClick={() => startReverse(payment)}
                    >
                      Reverse
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          {sorted.length > 0 && (
            <RegisterTotalRow
              label={`Total (${activeCount} active)`}
              cells={[
                { key: 'supplier' },
                {
                  key: 'amount',
                  numeric: true,
                  content: money(records?.activeTotalPaise ?? '0'),
                },
                { key: 'method' },
                { key: 'status' },
                { key: 'bills' },
                { key: 'action' },
              ]}
            />
          )}
        </table>
      </div>
      {records && !records.rows.length && (
        <p className="settings-card muted">No Payment-Out found.</p>
      )}
      <div className="register-toolbar no-print">
        <button
          type="button"
          className="button"
          disabled={loading || currentPage === 0}
          onClick={() => setPage(currentPage - 1)}
        >
          Previous
        </button>
        <span>
          Page {currentPage + 1} of {pageCount}
        </span>
        <button
          type="button"
          className="button"
          disabled={loading || currentPage + 1 >= pageCount}
          onClick={() => setPage(currentPage + 1)}
        >
          Next
        </button>
      </div>
      <Modal
        open={detail !== null}
        onOpenChange={(open) => {
          if (!open) setDetail(null);
        }}
        title="Payment-Out details"
        wide
      >
        {detail && (
          <PaymentOutDetailView
            detail={detail}
            onReverse={() => startReverse(detail.payment)}
          />
        )}
      </Modal>
      <Modal
        open={reversing !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setReversing(null);
        }}
        title="Reverse Payment-Out?"
        description={
          reversing
            ? `Reverse ${money(reversing.amountPaise)} paid to ${reversing.supplierName} on ${displayDate(reversing.paymentDate)}? The bills it paid will be due again. The payment moves to the Recycle Bin and stays in the audit history.`
            : undefined
        }
      >
        <ErrorBanner message={dialogError} />
        <Field label="Reason for reversal">
          <textarea
            value={reason}
            maxLength={1000}
            disabled={busy}
            onChange={(event) => setReason(event.target.value)}
          />
        </Field>
        <div className="dialog-actions">
          <button
            type="button"
            className="button"
            disabled={busy}
            onClick={() => setReversing(null)}
          >
            Keep payment
          </button>
          <button
            type="button"
            className="button danger-button"
            disabled={busy || !reason.trim()}
            onClick={() => void reverse()}
          >
            {busy ? 'Reversing…' : 'Reverse Payment-Out'}
          </button>
        </div>
      </Modal>
    </section>
  );
}

function PaymentOutDetailView({
  detail,
  onReverse,
}: {
  detail: SupplierPaymentDetail;
  onReverse: () => void;
}) {
  const { payment, binEntry } = detail;
  return (
    <div className="payment-out-detail">
      <dl className="purchase-saved-facts">
        <div>
          <dt>Supplier</dt>
          <dd>{payment.supplierName}</dd>
        </div>
        <div>
          <dt>Payment date</dt>
          <dd>{displayDate(payment.paymentDate)}</dd>
        </div>
        <div>
          <dt>Amount</dt>
          <dd>{money(payment.amountPaise)}</dd>
        </div>
        <div>
          <dt>Method</dt>
          <dd>{methodLabel(payment.method)}</dd>
        </div>
        <div>
          <dt>Reference</dt>
          <dd>{payment.reference || '—'}</dd>
        </div>
        <div>
          <dt>Source</dt>
          <dd>{sourceLabel(payment)}</dd>
        </div>
        <div>
          <dt>Status</dt>
          <dd>{statusLabel(payment)}</dd>
        </div>
        {payment.notes && (
          <div>
            <dt>Notes</dt>
            <dd>{payment.notes}</dd>
          </div>
        )}
        {payment.reversalReason && (
          <div>
            <dt>Reversal reason</dt>
            <dd>{payment.reversalReason}</dd>
          </div>
        )}
        {binEntry && (
          <div>
            <dt>Recycle Bin</dt>
            <dd>Moved on {binEntry.deletedAt.slice(0, 10)}</dd>
          </div>
        )}
      </dl>
      <table className="history-table" aria-label="Bills paid">
        <thead>
          <tr>
            <th scope="col">Bill</th>
            <th scope="col">Date</th>
            <th scope="col" className="text-right">
              Paid
            </th>
          </tr>
        </thead>
        <tbody>
          {payment.allocations.map((row) => (
            <tr key={`${row.kind}:${row.targetId}`}>
              <td>{row.reference}</td>
              <td>{displayDate(row.date)}</td>
              <td className="text-right">{money(row.amountPaise)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {payment.status === 'ACTIVE' && (
        <div className="dialog-actions">
          <button type="button" className="button" onClick={onReverse}>
            Reverse…
          </button>
        </div>
      )}
    </div>
  );
}
