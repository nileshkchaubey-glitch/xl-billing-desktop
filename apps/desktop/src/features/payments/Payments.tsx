import { useEffect, useRef, useState } from 'react';
import type {
  BillingApi,
  InvoiceInput,
  InvoiceSummary,
  Party,
  Payment,
  PaymentPage,
  ReportRow,
} from '../../../../../packages/contracts';
import { ErrorBanner, Field, Modal } from '../../components/ui';
import { PageHeader } from '../../components/PageHeader';
import { MoveToBinDialog } from '../../components/MoveToBinDialog';
import { receiptHistoryCsv } from './receiptExport';
import { ReceiptPrintPreview } from './ReceiptPrintPreview';
import {
  errorMessage,
  money,
  parseRupees,
  rupees,
  todayInIndia,
} from '../../lib/money';

export function Payments({
  api,
  parties,
  invoiceSummaries = [],
  initialPartyId,
  initialInvoiceId,
  onChanged,
  onBusy,
}: {
  api: BillingApi;
  parties: Party[];
  invoiceSummaries?: InvoiceSummary[];
  initialPartyId?: string;
  initialInvoiceId?: string;
  onChanged: () => Promise<void>;
  onBusy?: (busy: boolean) => void;
}) {
  const [partyId, setPartyId] = useState(initialPartyId ?? '');
  const [date, setDate] = useState(todayInIndia());
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<InvoiceInput['paymentMethod']>('Cash');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [allocations, setAllocations] = useState<Record<string, string>>({});
  const [invoices, setInvoices] = useState<ReportRow[]>([]);
  const [receivablesPartyId, setReceivablesPartyId] = useState('');
  const quickPayApplied = useRef(false);
  const [page, setPage] = useState<PaymentPage | null>(null);
  const [offset, setOffset] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    onBusy?.(busy);
    return () => onBusy?.(false);
  }, [busy, onBusy]);
  const [loading, setLoading] = useState(false);
  const [exportingReceipts, setExportingReceipts] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [reversing, setReversing] = useState<Payment | null>(null);
  const [moving, setMoving] = useState<Payment | null>(null);
  const [printingReceipt, setPrintingReceipt] = useState<Payment | null>(null);
  const [reason, setReason] = useState('');
  const requestKey = useRef(crypto.randomUUID());
  const requestIdentity = useRef('');
  const reversalKey = useRef(crypto.randomUUID());
  const reversalIdentity = useRef('');
  const lock = useRef(false);
  const preview = allocationPreview(amount, allocations);
  const selectedParty = parties.find((party) => party.id === partyId);
  const quickPayTarget = initialInvoiceId
    ? invoices.find(
        (row) => row.id === initialInvoiceId && row.kind !== 'OPENING',
      )
    : null;
  useEffect(() => {
    let active = true;
    setLoading(true);
    setPage(null);
    api
      .listPayments({
        partyId: partyId || null,
        fromDate: null,
        toDate: null,
        offset,
        limit: 25,
      })
      .then((result) => {
        if (active) setPage(result);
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
  }, [api, partyId, offset, refresh]);
  useEffect(() => {
    let active = true;
    setInvoices([]);
    setReceivablesPartyId('');
    setAllocations({});
    if (partyId) {
      // Fetch every page so allocation selection includes older opening debt.
      void (async () => {
        const rows: ReportRow[] = [];
        let next = 0;
        while (active) {
          const result = await api.financialReport({
            kind: 'RECEIVABLES',
            partyId,
            fromDate: null,
            toDate: null,
            asOfDate: todayInIndia(),
            offset: next,
            limit: 200,
          });
          rows.push(
            ...result.rows.filter((row) => BigInt(row.balancePaise) > 0n),
          );
          next += result.rows.length;
          if (next >= result.totalRows || !result.rows.length) break;
        }
        if (active) {
          setInvoices(rows);
          setReceivablesPartyId(partyId);
        }
      })().catch((cause) => {
        if (active) setError(errorMessage(cause));
      });
    }
    return () => {
      active = false;
    };
  }, [api, partyId, refresh]);
  useEffect(() => {
    if (
      !initialInvoiceId ||
      !partyId ||
      receivablesPartyId !== partyId ||
      quickPayApplied.current
    )
      return;
    quickPayApplied.current = true;
    // Prefill only from freshly fetched Rust receivables, never stale Sales totals.
    const target = invoices.find(
      (row) =>
        row.kind !== 'OPENING' &&
        row.id === initialInvoiceId &&
        BigInt(row.balancePaise) > 0n,
    );
    if (!target) {
      setError('This invoice has no outstanding balance. Review receivables.');
      return;
    }
    // Preserve user edits made while the receivables report was loading.
    if (amount.trim() || Object.keys(allocations).length) return;
    const outstanding = rupees(target.balancePaise);
    setAmount(outstanding);
    setAllocations({ [receivableKey(target)]: outstanding });
  }, [
    initialInvoiceId,
    partyId,
    receivablesPartyId,
    invoices,
    amount,
    allocations,
  ]);
  async function refreshRecords(savedMessage = 'Payment saved') {
    setRefresh((current) => current + 1);
    try {
      await onChanged();
    } catch (cause) {
      setError(`${savedMessage}; list refresh failed: ${errorMessage(cause)}`);
    }
  }
  async function savePayment(event: React.FormEvent) {
    event.preventDefault();
    if (lock.current) return;
    setError(null);
    setMessage(null);
    try {
      if (!partyId) throw new Error('Select a Party');
      const amountPaise = parseRupees(amount);
      const selected = Object.entries(allocations)
        .filter(
          ([, value]) => value !== '' && value !== '0' && value !== '0.00',
        )
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, value]) => {
          const row = invoices.find(
            (candidate) => receivableKey(candidate) === key,
          );
          if (!row)
            throw new Error(
              'Receivables changed. Review allocations before saving.',
            );
          return { row, amountPaise: parseRupees(value) };
        });
      if (BigInt(amountPaise) <= 0n)
        throw new Error('Enter a receipt amount greater than zero');
      if (
        !selected.length ||
        selected.reduce((sum, row) => sum + BigInt(row.amountPaise), 0n) !==
          BigInt(amountPaise)
      )
        throw new Error('Allocations must exactly match the receipt amount');
      lock.current = true;
      setBusy(true);
      const input = {
        partyId,
        paymentDate: date,
        amountPaise,
        method,
        reference,
        notes,
        allocations: selected
          .filter(({ row }) => row.kind !== 'OPENING')
          .map(({ row, amountPaise: allocated }) => ({
            invoiceId: row.id,
            amountPaise: allocated,
          })),
        openingAllocations: selected
          .filter(({ row }) => row.kind === 'OPENING')
          .map(({ row, amountPaise: allocated }) => ({
            openingReceivableId: row.id,
            amountPaise: allocated,
          })),
      };
      const identity = JSON.stringify(input);
      if (requestIdentity.current && requestIdentity.current !== identity)
        requestKey.current = crypto.randomUUID();
      requestIdentity.current = identity;
      const receipt = await api.createPayment({
        idempotencyKey: requestKey.current,
        ...input,
      });
      requestKey.current = crypto.randomUUID();
      requestIdentity.current = '';
      setAmount('');
      setReference('');
      setNotes('');
      setAllocations({});
      setMessage(`Receipt ${receipt.id} saved: ${money(receipt.amountPaise)}.`);
      await refreshRecords();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <>
      <PageHeader
        eyebrow="PAYMENTS & RECEIPTS"
        title="Payment-In"
        description="Record a payment or find a saved receipt"
      />
      <ErrorBanner message={error} />
      {quickPayTarget && receivablesPartyId === partyId && (
        <p className="scope-callout">
          Quick Pay: {quickPayTarget.reference} · Due{' '}
          {money(quickPayTarget.balancePaise)}
        </p>
      )}
      {message && (
        <p className="scope-callout" role="status">
          {message}
        </p>
      )}
      <div className="payments-workspace">
        <section className="card payment-entry-card">
          <h2 className="sr-only">Record a receipt</h2>
          <form
            id="payment-entry-form"
            onSubmit={(event) => {
              void savePayment(event);
            }}
            className="form-stack payment-entry-form"
          >
            <fieldset disabled={busy} className="workflow-fieldset">
              <div className="workflow-fields payment-fields">
                <Field label="Party">
                  <select
                    autoFocus
                    value={partyId}
                    required
                    onChange={(event) => {
                      if (initialInvoiceId) {
                        // Never carry a Quick Pay amount to another Party.
                        quickPayApplied.current = true;
                        setAmount('');
                      }
                      setPartyId(event.target.value);
                      setOffset(0);
                      setError(null);
                    }}
                  >
                    <option value="">Select Party</option>
                    {parties.map((party) => (
                      <option key={party.id} value={party.id}>
                        {party.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Receipt amount (₹)">
                  <input
                    className="payment-receipt-amount"
                    inputMode="decimal"
                    required
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                  />
                </Field>
                <Field label="Payment method">
                  <select
                    value={method}
                    onChange={(event) =>
                      setMethod(
                        event.target.value as InvoiceInput['paymentMethod'],
                      )
                    }
                  >
                    {['Cash', 'Bank', 'UPI', 'Other'].map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Payment date">
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(event) => setDate(event.target.value)}
                  />
                </Field>
                <Field label="Reference">
                  <input
                    value={reference}
                    maxLength={200}
                    onChange={(event) => setReference(event.target.value)}
                  />
                </Field>
                <Field label="Notes">
                  <input
                    value={notes}
                    maxLength={1000}
                    onChange={(event) => setNotes(event.target.value)}
                  />
                </Field>
              </div>
              {partyId && (
                <section
                  className="payment-allocations"
                  aria-label="Receipt allocations"
                >
                  <div className="card-heading">
                    <h2>Apply payment</h2>
                    <span className="muted">
                      Enter an amount for each bill you want to pay
                    </span>
                  </div>
                  <div
                    className="register-scroll"
                    tabIndex={0}
                    role="region"
                    aria-label="Outstanding receivables"
                  >
                    <table>
                      <thead>
                        <tr>
                          <th>Bill or opening balance</th>
                          <th className="text-right">Due now</th>
                          <th className="text-right">This payment (₹)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {invoices.map((row) => (
                          <tr key={receivableKey(row)}>
                            <td>
                              {row.reference}
                              {row.kind === 'OPENING' && (
                                <small className="record-subtitle">
                                  Opening receivable
                                </small>
                              )}
                            </td>
                            <td className="text-right payment-money">
                              {money(row.balancePaise)}
                            </td>
                            <td className="text-right">
                              <input
                                aria-label={`Allocate to ${row.reference}`}
                                inputMode="decimal"
                                value={allocations[receivableKey(row)] ?? ''}
                                onChange={(event) =>
                                  setAllocations((current) => ({
                                    ...current,
                                    [receivableKey(row)]: event.target.value,
                                  }))
                                }
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!invoices.length && (
                      <p className="muted">No unpaid bills</p>
                    )}
                  </div>
                  <p className="payment-allocation-note muted">
                    The amounts entered must add up to the receipt total.
                    Cancelled invoices cannot receive a payment.
                  </p>
                </section>
              )}
            </fieldset>
          </form>
        </section>
        <aside className="payment-summary" aria-label="Receipt summary">
          <div className="card">
            <h2>Payment summary</h2>
            <dl>
              <div className="payment-summary-received">
                <dt>Amount received</dt>
                <dd>{preview ? money(preview.amount) : '—'}</dd>
              </div>
              <div className="payment-summary-applied">
                <dt>Total applied</dt>
                <dd>{preview ? money(preview.applied) : '—'}</dd>
              </div>
              <div>
                <dt>
                  {preview && preview.unapplied < 0n
                    ? 'Over-applied'
                    : 'Not applied'}
                </dt>
                <dd>
                  {preview
                    ? money(
                        preview.unapplied < 0n
                          ? -preview.unapplied
                          : preview.unapplied,
                      )
                    : '—'}
                </dd>
              </div>
              <div className="payment-due">
                <dt>Party due now</dt>
                <dd>
                  {selectedParty ? money(selectedParty.outstandingPaise) : '—'}
                </dd>
              </div>
            </dl>
          </div>

          <div className="payment-save-bar">
            <span className="payment-save-hint">Review · Save</span>
            <button
              className="button primary payment-save"
              type="submit"
              form="payment-entry-form"
              disabled={busy || !partyId || !invoices.length}
            >
              {busy ? 'Saving receipt…' : 'Save receipt'}
            </button>
          </div>
        </aside>
        <section className="card register workflow-section receipt-history">
          <div className="register-toolbar">
            <h2>Receipt history</h2>
            <span>
              {page?.totalRows ?? 0} receipts · Active total{' '}
              {money(page?.activeTotalPaise ?? '0')}
            </span>
            <button
              type="button"
              className="button"
              disabled={loading || exportingReceipts || !page}
              onClick={async () => {
                setExportingReceipts(true);
                setError(null);
                try {
                  const csv = await receiptHistoryCsv(api, partyId || null);
                  const url = URL.createObjectURL(
                    new Blob([csv], { type: 'text/csv;charset=utf-8' }),
                  );
                  const anchor = document.createElement('a');
                  anchor.href = url;
                  anchor.download = `xl-billing-receipts-${partyId ? 'party' : 'all'}-${todayInIndia()}.csv`;
                  anchor.click();
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                } catch (cause) {
                  setError(errorMessage(cause));
                } finally {
                  setExportingReceipts(false);
                }
              }}
            >
              {exportingReceipts ? 'Exporting…' : 'Export receipts (CSV)'}
            </button>
          </div>
          {loading && <p role="status">Loading receipts…</p>}
          <div
            className="register-scroll"
            role="region"
            aria-label="Receipt history records"
            tabIndex={0}
          >
            <table>
              <thead>
                <tr>
                  <th scope="col">Receipt date</th>
                  <th scope="col">Party / receipt</th>
                  <th scope="col" className="text-right">
                    Amount
                  </th>
                  <th scope="col">Method / reference</th>
                  <th scope="col">Status</th>
                  <th scope="col">Allocations</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {page?.rows.map((payment) => (
                  <tr key={payment.id}>
                    <td>{payment.paymentDate}</td>
                    <td>
                      {payment.partyName}
                      {payment.imported && (
                        <small className="record-subtitle">Imported</small>
                      )}
                      <small
                        className="receipt-id-tag"
                        title={`Receipt ID: ${payment.id}`}
                        aria-label={`Receipt ID ${payment.id}`}
                      >
                        Receipt #{payment.id.slice(0, 6)}
                      </small>
                    </td>
                    <td className="text-right payment-money">
                      {money(payment.amountPaise)}
                    </td>
                    <td>
                      <span
                        className={`payment-method-pill payment-method-pill--${payment.method.toLowerCase()}`}
                      >
                        {payment.sourceMode || payment.method}
                      </span>
                      {payment.notes && (
                        <small className="record-subtitle">
                          {payment.notes}
                        </small>
                      )}
                      <small className="record-subtitle">
                        {payment.reference}
                      </small>
                    </td>
                    <td>
                      <span
                        className={`receipt-status-pill ${payment.status === 'ACTIVE' ? 'receipt-status-pill--active' : 'receipt-status-pill--reversed'}`}
                      >
                        {payment.status === 'ACTIVE'
                          ? 'Active'
                          : payment.status === 'REVERSED'
                            ? 'Reversed'
                            : payment.status}
                      </span>
                      {payment.reversalReason && (
                        <small className="record-subtitle">
                          {payment.reversalReason}
                        </small>
                      )}
                    </td>
                    <td>
                      <details>
                        <summary>
                          {payment.allocations.length +
                            (payment.openingAllocations?.length ?? 0)}{' '}
                          receivables
                        </summary>
                        {payment.allocations.map((row) => (
                          <p key={row.invoiceId}>
                            {invoices.find(
                              (invoice) =>
                                invoice.kind !== 'OPENING' &&
                                invoice.id === row.invoiceId,
                            )?.reference ??
                              invoiceSummaries.find(
                                (invoice) => invoice.id === row.invoiceId,
                              )?.invoiceNumber ??
                              row.invoiceId}
                            : {money(row.amountPaise)}
                          </p>
                        ))}
                        {payment.openingAllocations?.map((row) => (
                          <p key={row.openingReceivableId}>
                            Opening receivable {row.openingReceivableId}:{' '}
                            {money(row.amountPaise)}
                          </p>
                        ))}
                      </details>
                    </td>
                    <td>
                      <button
                        className="text-button"
                        type="button"
                        onClick={() => setPrintingReceipt(payment)}
                      >
                        Print / PDF…
                      </button>
                      {payment.imported && (
                        <small className="record-subtitle">
                          Source history preserved; reversal restricted.
                        </small>
                      )}
                      {payment.status === 'ACTIVE' && (
                        <button
                          className="text-button"
                          disabled={
                            busy ||
                            payment.imported ||
                            payment.idempotencyKey.startsWith('invoice:')
                          }
                          title={
                            payment.imported
                              ? 'Imported receipts preserve source history and cannot be reversed here.'
                              : payment.idempotencyKey.startsWith('invoice:')
                                ? 'Initial invoice receipts cannot be reversed in this beta.'
                                : undefined
                          }
                          onClick={() => {
                            setError(null);
                            setReversing(payment);
                            setReason('');
                            reversalKey.current = crypto.randomUUID();
                            reversalIdentity.current = '';
                          }}
                        >
                          Reverse
                        </button>
                      )}
                      <button
                        type="button"
                        className="text-button"
                        disabled={busy || !!paymentBinRestriction(payment)}
                        title={paymentBinRestriction(payment)}
                        onClick={() => {
                          if (lock.current || paymentBinRestriction(payment))
                            return;
                          setError(null);
                          setMessage(null);
                          setMoving(payment);
                        }}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {page && !page.rows.length && (
            <p className="settings-card muted">No receipts found.</p>
          )}
          <div className="register-toolbar">
            <button
              className="button"
              disabled={loading || offset === 0}
              onClick={() => setOffset((value) => Math.max(0, value - 25))}
            >
              Previous
            </button>
            <span>Page {Math.floor(offset / 25) + 1}</span>
            <button
              className="button"
              disabled={
                loading || !page || offset + page.rows.length >= page.totalRows
              }
              onClick={() => setOffset((value) => value + 25)}
            >
              Next
            </button>
          </div>
        </section>
      </div>
      <ReceiptPrintPreview
        api={api}
        receipt={printingReceipt}
        onClose={() => setPrintingReceipt(null)}
      />
      {moving && (
        <MoveToBinDialog
          description={`Payment-In ${moving.reference || moving.id} for ${moving.partyName}, ${money(moving.amountPaise)}, will be reversed. All allocations to linked invoices and openings will be reversed. Party outstanding, ledgers and reports will be recalculated. The original record is retained in Recycle Bin. Restore is not yet supported.`}
          onClose={() => setMoving(null)}
          onBusy={setBusy}
          onConfirm={async (moveReason, idempotencyKey) => {
            await api.movePaymentToBin({
              paymentId: moving.id,
              idempotencyKey,
              reason: moveReason,
            });
            setMoving(null);
            setMessage(
              'Deleted. Saved in Recycle Bin. Payment allocations were reversed and receivable balances have been restored.',
            );
            await refreshRecords(
              'Deleted. Saved in Recycle Bin. Payment allocations were reversed and receivable balances have been restored',
            );
          }}
        />
      )}
      <Modal
        open={reversing !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setReversing(null);
        }}
        title="Reverse receipt?"
        description={
          reversing
            ? `Reverse receipt ${reversing.reference || reversing.id} for ${reversing.partyName} (${money(reversing.amountPaise)})? The amounts paid on linked invoices and opening balances will be due again. The original receipt stays in history.`
            : undefined
        }
      >
        <ErrorBanner message={error} />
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
            className="button"
            disabled={busy}
            onClick={() => setReversing(null)}
          >
            Keep receipt
          </button>
          <button
            className="button danger-button"
            disabled={busy || !reason.trim()}
            onClick={async () => {
              if (!reversing || lock.current) return;
              lock.current = true;
              setBusy(true);
              setError(null);
              try {
                const identity = JSON.stringify({
                  paymentId: reversing.id,
                  reason,
                });
                if (
                  reversalIdentity.current &&
                  reversalIdentity.current !== identity
                )
                  reversalKey.current = crypto.randomUUID();
                reversalIdentity.current = identity;
                await api.reversePayment({
                  paymentId: reversing.id,
                  idempotencyKey: reversalKey.current,
                  reason,
                });
                setReversing(null);
                setMessage(
                  'Receipt reversed. Receivable balances have been restored.',
                );
                await refreshRecords();
              } catch (cause) {
                setError(errorMessage(cause));
              } finally {
                lock.current = false;
                setBusy(false);
              }
            }}
          >
            {busy ? 'Reversing…' : 'Reverse receipt'}
          </button>
        </div>
      </Modal>
    </>
  );
}

function paymentBinRestriction(payment: Payment): string | undefined {
  if (payment.imported)
    return 'Imported receipts preserve source history and cannot be deleted.';
  if (payment.idempotencyKey.startsWith('legacy:'))
    return 'Legacy source receipts cannot be deleted.';
  if (payment.idempotencyKey.startsWith('invoice:'))
    return 'Initial invoice receipts cannot be deleted.';
  if (payment.status !== 'ACTIVE')
    return 'Only active independent receipts can be deleted.';
  return undefined;
}

function receivableKey(row: ReportRow) {
  return `${row.kind === 'OPENING' ? 'OPENING' : 'INVOICE'}:${row.id}`;
}

function allocationPreview(
  amount: string,
  allocations: Record<string, string>,
) {
  try {
    const received = amount.trim() ? BigInt(parseRupees(amount)) : 0n;
    const applied = Object.values(allocations).reduce(
      (sum, value) => sum + (value.trim() ? BigInt(parseRupees(value)) : 0n),
      0n,
    );
    return { amount: received, applied, unapplied: received - applied };
  } catch {
    return null;
  }
}
