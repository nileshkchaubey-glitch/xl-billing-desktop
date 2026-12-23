import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  BillingApi,
  SupplierPayment,
  SupplierPaymentDetail,
} from '../../../../../packages/contracts';
import { usePageMemory } from '../../components/pageMemory';
import { ListTable } from '../../components/register/ListTable';
import { Button, Select, TextArea } from '../../components/FormControls';
import { useToast } from '../../components/SaveMessages';
import { StatusBadge } from '../../components/StatusBadge';
import { ErrorBanner, Field, Modal } from '../../components/ui';
import {
  displayDate,
  errorMessage,
  money,
  todayInIndia,
} from '../../lib/money';
import { useRegisterDateRange } from '../../components/register/dateRange';
import {
  ListDates,
  ListMatches,
  ListPages,
} from '../../components/register/ListParts';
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
 * in the one list style of all bill lists (#134). View shows get_payment_out;
 * Reverse asks for a reason (audited, Rust moves the payment to its Recycle
 * Bin and the bills are due again).
 */
export function PaymentOutRegister({
  api,
  supplierId,
  saves,
  refresh,
  onReversed,
  onBusy,
}: {
  api: BillingApi;
  /** The supplier chosen in the form; blank lists every supplier. */
  supplierId: string;
  /** Payments saved in the form since the page opened. */
  saves: number;
  refresh: number;
  onReversed: () => Promise<void>;
  onBusy: (busy: boolean) => void;
}) {
  const toast = useToast();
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
  // The rows with the filters they belong to: other filters never show them.
  const [read, setRead] = useState<{
    filters: string;
    data: PaymentOutRegisterData;
  } | null>(null);
  const filters = JSON.stringify([supplierId, dates.from, dates.to, status]);
  const records =
    !dates.invalid && read?.filters === filters ? read.data : null;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [detail, setDetail] = useState<SupplierPaymentDetail | null>(null);
  const [reversing, setReversing] = useState<SupplierPayment | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const lock = useRef(false);
  const reversalKey = useRef(crypto.randomUUID());
  const reversalIdentity = useRef('');
  const tableRef = useRef<HTMLTableElement>(null);
  /** The payment whose dialog is open: its row gets the focus back. */
  const openedId = useRef('');
  const { printing, startPrint } = useRegisterPrint(setError);
  // Another supplier or a new payment: show the first page.
  const newest = `${supplierId}:${saves}`;
  const lastNewest = useRef(newest);
  useEffect(() => {
    if (lastNewest.current === newest) return;
    lastNewest.current = newest;
    setPage(0);
  }, [newest, setPage]);
  useEffect(() => {
    onBusy(busy);
    return () => onBusy(false);
  }, [busy, onBusy]);
  useEffect(() => {
    if (dates.invalid) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    loadPaymentsOut(api, {
      supplierId: supplierId || null,
      fromDate: dates.from || null,
      toDate: dates.to || null,
      status: status === 'ALL' ? null : status,
    })
      .then((data) => {
        if (active) setRead({ filters, data });
      })
      .catch((cause) => {
        if (!active) return;
        // Never keep old amounts under an error.
        setRead(null);
        setError(errorMessage(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
    // `filters` holds supplier, dates and status.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, filters, dates.invalid, refresh, retry]);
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
  const hasFilters = status !== 'ALL' || !!dates.from || !!dates.to;

  function clearFilters() {
    setStatus('ALL');
    dates.clear();
    setPage(0);
  }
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
    openedId.current = payment.id;
    try {
      setDetail(await api.getPaymentOut(payment.id));
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }
  function startReverse(payment: SupplierPayment) {
    openedId.current = payment.id;
    setDialogError(null);
    setReason('');
    reversalKey.current = crypto.randomUUID();
    reversalIdentity.current = '';
    setDetail(null);
    setReversing(payment);
  }
  function focusOpenedRow(event: Event) {
    event.preventDefault();
    // Reverse can open from the details: then its own dialog has the focus.
    if (document.querySelector('[role=dialog] textarea')) return;
    tableRef.current
      ?.querySelector<HTMLElement>(
        `tr[data-payment-id="${CSS.escape(openedId.current)}"] [${ROW_FOCUS}]`,
      )
      ?.focus();
  }
  async function reverse() {
    if (!reversing || lock.current || !reason.trim()) return;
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
      toast.saved(
        'Payment-Out reversed. It is in the Recycle Bin. The bills are due again.',
      );
      await onReversed();
    } catch (cause) {
      setDialogError(errorMessage(cause));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <section
      className="bill-list payment-out-list"
      aria-labelledby="payment-out-list-title"
    >
      <h2 id="payment-out-list-title">Payment-Out register</h2>
      <div className="list-tools no-print">
        <ListDates
          dates={dates}
          label="Payment-Out date range"
          fromLabel="Payment-Out from date"
          toLabel="Payment-Out to date"
        />
        <Select
          aria-label="Payment-Out status"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as StatusFilter);
            setPage(0);
          }}
        >
          <option value="ALL">All statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="REVERSED">Reversed</option>
        </Select>
        <RegisterExport
          name="Payment-Out"
          rows={() => paymentOutRows(sorted, records?.activeTotalPaise ?? '0')}
          onPrint={startPrint}
          disabled={loading || !sorted.length}
        />
      </div>
      <ErrorBanner message={error} />
      {error && !records && !loading && (
        <Button
          className="no-print"
          onClick={() => setRetry((value) => value + 1)}
        >
          Try again
        </Button>
      )}
      <ListMatches
        text={
          records
            ? `${records.totalRows} payments · Active total ${money(records.activeTotalPaise)}`
            : loading
              ? 'Loading payments…'
              : 'No payments shown'
        }
        dates={dates}
        onClear={hasFilters ? clearFilters : undefined}
      />
      <div className="card register list-table-card">
        <div
          className="register-scroll"
          role="region"
          aria-label="Payment-Out records"
          tabIndex={0}
        >
          <ListTable
            name="Payment-Out"
            ref={tableRef}
            className="bill-table"
            onKeyDown={registerRowKeys(tableRef)}
          >
            <caption className="sr-only">
              Payment-Out. Use Up and Down arrows to move between payments and
              Enter to view one.
            </caption>
            <thead>
              <tr>
                {header('Payment date', 'DATE')}
                {header('Supplier', 'SUPPLIER')}
                {header('Amount', 'AMOUNT', true)}
                {header('Method / reference', 'METHOD')}
                {header('Status', 'STATUS')}
                <th scope="col">Bills paid</th>
                <th scope="col" className="receipt-action-cell">
                  Action
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((payment) => (
                <tr
                  key={payment.id}
                  data-payment-id={payment.id}
                  data-payment-out-state={payment.status}
                >
                  <td>{displayDate(payment.paymentDate)}</td>
                  <td>
                    {payment.supplierName}
                    <small className="record-subtitle">
                      {sourceLabel(payment)}
                    </small>
                  </td>
                  <td className="text-right sales-money">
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
                    <StatusBadge
                      tone={payment.status === 'ACTIVE' ? 'paid' : 'off'}
                    >
                      {statusLabel(payment)}
                    </StatusBadge>
                    {payment.reversalReason && (
                      <small className="record-subtitle">
                        {payment.reversalReason}
                      </small>
                    )}
                  </td>
                  <td className="payment-out-bills">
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
          </ListTable>
        </div>
        {records && !sorted.length && (
          <p className="payment-out-empty">
            {hasFilters
              ? 'No payments match these filters.'
              : supplierId
                ? 'No payments to this supplier yet.'
                : 'No payments yet. Save one above and it shows here.'}
          </p>
        )}
        {sorted.length > 0 && (
          <ListPages
            page={currentPage}
            pageSize={PAGE_SIZE}
            total={sorted.length}
            noun="payments"
            keys="↑ ↓ move · Enter view"
            onPage={setPage}
          />
        )}
      </div>
      {detail && (
        <Modal
          open
          onOpenChange={(open) => {
            if (!open) setDetail(null);
          }}
          title="Payment-Out details"
          wide
          onCloseAutoFocus={focusOpenedRow}
        >
          <PaymentOutDetailView
            detail={detail}
            onReverse={() => startReverse(detail.payment)}
          />
        </Modal>
      )}
      {reversing && (
        <Modal
          open
          onOpenChange={(open) => {
            if (!open && !lock.current) setReversing(null);
          }}
          title="Reverse Payment-Out?"
          description={`${money(reversing.amountPaise)} paid to ${reversing.supplierName} on ${displayDate(reversing.paymentDate)} will be reversed. The bills it paid will be due again. The payment moves to the Recycle Bin and stays in the history.`}
          onCloseAutoFocus={focusOpenedRow}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void reverse();
            }}
          >
            <ErrorBanner message={dialogError} />
            <Field label="Reason for reversal" required>
              <TextArea
                autoFocus
                value={reason}
                maxLength={1000}
                disabled={busy}
                onChange={(event) => setReason(event.target.value)}
              />
            </Field>
            <div className="dialog-actions">
              <Button disabled={busy} onClick={() => setReversing(null)}>
                Keep payment
              </Button>
              <Button
                type="submit"
                kind="danger"
                disabled={!reason.trim()}
                busyText={busy ? 'Reversing…' : undefined}
              >
                Reverse Payment-Out
              </Button>
            </div>
          </form>
        </Modal>
      )}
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
          <dd>
            <StatusBadge tone={payment.status === 'ACTIVE' ? 'paid' : 'off'}>
              {statusLabel(payment)}
            </StatusBadge>
          </dd>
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
            <dd>
              Moved on {displayDate(todayInIndia(new Date(binEntry.deletedAt)))}
            </dd>
          </div>
        )}
      </dl>
      <table aria-label="Bills paid">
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
          <Button onClick={onReverse}>Reverse…</Button>
        </div>
      )}
    </div>
  );
}
