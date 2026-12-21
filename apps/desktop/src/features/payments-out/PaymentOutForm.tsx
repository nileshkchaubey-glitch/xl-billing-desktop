import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  BillingApi,
  Party,
  PaymentOutMethod,
  SupplierDue,
  SupplierToPay,
} from '../../../../../packages/contracts';
import { Autocomplete } from '../../components/Autocomplete';
import { ErrorBanner, Field } from '../../components/ui';
import {
  displayDate,
  errorMessage,
  money,
  parseRupees,
  rupees,
  todayInIndia,
} from '../../lib/money';
import { partyTypeOf } from '../../lib/partyType';
import {
  allocateOldestFirst,
  allocationSummary,
  buildPaymentOut,
  dueKey,
  keepUnchangedAllocations,
  PAYMENT_OUT_METHODS,
} from './paymentOutModel';

interface Props {
  api: BillingApi;
  parties: Party[];
  supplierId: string;
  onSupplier: (supplierId: string) => void;
  /** Quick Pay: this purchase bill is prefilled once its due is read. */
  initialPurchaseId?: string;
  /** Bumped after a change elsewhere on the page (a reversal). */
  refresh: number;
  /** False while a dialog of the page is open. */
  keysEnabled: boolean;
  onSaved: (message: string) => Promise<void>;
  onBusy: (busy: boolean) => void;
}

/**
 * Payment-Out entry (#101, spec section 6). The amount must be allocated
 * exactly to open bills and the opening To pay (no advance). "Allocate oldest
 * first" (Alt+A) fills them only on request. Rust re-checks everything.
 */
export function PaymentOutForm({
  api,
  parties,
  supplierId,
  onSupplier,
  initialPurchaseId,
  refresh,
  keysEnabled,
  onSaved,
  onBusy,
}: Props) {
  const [date, setDate] = useState(todayInIndia());
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentOutMethod>('CASH');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [allocations, setAllocations] = useState<Record<string, string>>({});
  const [dues, setDues] = useState<SupplierDue[]>([]);
  const [duesFor, setDuesFor] = useState('');
  const [toPay, setToPay] = useState<SupplierToPay | null>(null);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const supplierInput = useRef<HTMLInputElement | null>(null);
  const quickPayDone = useRef(!initialPurchaseId);
  const keepTyped = useRef(false);
  const duesRef = useRef<SupplierDue[]>([]);
  const lock = useRef(false);
  const requestKey = useRef(crypto.randomUUID());
  const requestIdentity = useRef('');
  useEffect(() => onBusy(busy), [busy, onBusy]);
  useEffect(() => () => onBusy(false), [onBusy]);
  const amountInput = useRef<HTMLInputElement | null>(null);
  // A supplier given from outside (Quick Pay, Pay supplier) starts on Amount,
  // so the supplier list does not open over the form.
  useEffect(() => {
    (supplierId ? amountInput.current : supplierInput.current)?.focus();
    // Only on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const supplierOptions = useMemo(
    () =>
      parties
        .filter((party) => partyTypeOf(party) !== 'CUSTOMER')
        .map((party) => ({
          id: party.id,
          name: party.name,
          searchText: `${party.name} ${party.city}`,
          detail: [
            party.city ? `City: ${party.city}` : 'City not provided',
            party.partyType === 'BOTH' ? 'Customer and Supplier' : null,
          ]
            .filter(Boolean)
            .join(' · '),
        })),
    [parties],
  );

  // Open bills (oldest first) and To pay are always read fresh from Rust.
  useEffect(() => {
    let active = true;
    if (!supplierId) {
      duesRef.current = [];
      setDues([]);
      setDuesFor('');
      setToPay(null);
      return;
    }
    void Promise.all([
      Promise.resolve().then(() => api.supplierOpenBills(supplierId)),
      Promise.resolve().then(() => api.supplierToPay(supplierId)),
    ])
      .then(([open, balance]) => {
        if (!active) return;
        const rows = (open ?? []).filter((row) => BigInt(row.duePaise) > 0n);
        const before = duesRef.current;
        const keep = keepTyped.current;
        keepTyped.current = false;
        setAllocations((typed) =>
          keep ? keepUnchangedAllocations(typed, before, rows) : {},
        );
        duesRef.current = rows;
        setDues(rows);
        setDuesFor(supplierId);
        setToPay(balance ?? null);
      })
      .catch((cause) => {
        if (active) setError(errorMessage(cause));
      });
    return () => {
      active = false;
    };
  }, [api, supplierId, reload, refresh]);

  // Quick Pay: prefill the bill's due once, from the fresh Rust read.
  useEffect(() => {
    if (quickPayDone.current || !supplierId || duesFor !== supplierId) return;
    quickPayDone.current = true;
    const target = dues.find(
      (row) => row.kind === 'PURCHASE' && row.id === initialPurchaseId,
    );
    if (!target) {
      setError('This purchase bill has nothing to pay. Review open bills.');
      return;
    }
    const due = rupees(target.duePaise);
    setAmount(due);
    setAllocations({ [dueKey(target)]: due });
  }, [dues, duesFor, supplierId, initialPurchaseId]);

  const summary = allocationSummary(amount, allocations);
  const ready =
    !!supplierId && duesFor === supplierId && !!summary?.equal && !busy;
  const quickPayTarget = initialPurchaseId
    ? dues.find(
        (row) => row.kind === 'PURCHASE' && row.id === initialPurchaseId,
      )
    : undefined;

  const allocateOldest = useCallback(() => {
    setError(null);
    let paise: bigint;
    try {
      paise = BigInt(parseRupees(amount.trim()));
    } catch {
      setError('Enter the amount first, then allocate oldest first');
      return;
    }
    if (paise <= 0n) {
      setError('Enter the amount first, then allocate oldest first');
      return;
    }
    setAllocations(allocateOldestFirst(dues, paise));
  }, [amount, dues]);

  const save = useCallback(async () => {
    if (lock.current) return;
    setError(null);
    setMessage(null);
    let input;
    try {
      if (duesFor !== supplierId) throw new Error('Open bills are loading');
      input = buildPaymentOut(
        {
          supplierId,
          paymentDate: date,
          amount,
          method,
          reference,
          notes,
          allocations,
        },
        dues,
      );
    } catch (cause) {
      setError(errorMessage(cause));
      return;
    }
    const identity = JSON.stringify(input);
    // A retry of the same payment reuses its key; any change gets a new one.
    if (requestIdentity.current && requestIdentity.current !== identity)
      requestKey.current = crypto.randomUUID();
    requestIdentity.current = identity;
    lock.current = true;
    setBusy(true);
    try {
      const saved = await api.createPaymentOut({
        idempotencyKey: requestKey.current,
        ...input,
      });
      requestKey.current = crypto.randomUUID();
      requestIdentity.current = '';
      setAmount('');
      setReference('');
      setNotes('');
      setAllocations({});
      const text = `Payment-Out saved: ${money(saved.amountPaise)} to ${saved.supplierName}.`;
      setMessage(text);
      setReload((value) => value + 1);
      await onSaved(text);
    } catch (cause) {
      // Rust's message as it is (for example a stale due); bills are read
      // again and only unchanged amounts stay typed.
      setError(errorMessage(cause));
      keepTyped.current = true;
      setReload((value) => value + 1);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }, [
    api,
    amount,
    allocations,
    date,
    dues,
    duesFor,
    method,
    notes,
    onSaved,
    reference,
    supplierId,
  ]);

  useEffect(() => {
    if (!keysEnabled) return;
    function keyboard(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing) return;
      if (document.querySelector('[role=dialog], [role=alertdialog]')) return;
      const key = event.key.toLowerCase();
      if (event.altKey && !event.ctrlKey && !event.metaKey && key === 'a') {
        event.preventDefault();
        if (!busy && supplierId) allocateOldest();
      } else if (
        event.key === 'F8' ||
        (event.ctrlKey && !event.altKey && !event.metaKey && key === 's')
      ) {
        event.preventDefault();
        if (event.repeat || busy) return;
        if (event.target instanceof Element) {
          if (event.target.closest('[role=combobox][aria-expanded=true]'))
            return;
        }
        void save();
      }
    }
    window.addEventListener('keydown', keyboard);
    return () => window.removeEventListener('keydown', keyboard);
  }, [keysEnabled, busy, supplierId, allocateOldest, save]);

  return (
    <section
      className="card payment-out-entry"
      aria-label="Record a Payment-Out"
    >
      <ErrorBanner message={error} />
      {message && (
        <p className="payment-out-notice" role="status">
          {message}
        </p>
      )}
      {quickPayTarget && (
        <p className="payment-out-notice">
          Quick Pay: {quickPayTarget.reference} · To pay{' '}
          {money(quickPayTarget.duePaise)}
        </p>
      )}
      <form
        id="payment-out-form"
        className="form-stack"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <fieldset disabled={busy} className="workflow-fieldset">
          <div className="payment-out-fields">
            <div className="party-field payment-out-supplier">
              <span className="field-label">Supplier</span>
              <Autocomplete
                label="Supplier"
                recordType="Supplier"
                value={supplierId}
                options={supplierOptions}
                onChange={(id) => {
                  // Never carry a Quick Pay amount to another supplier.
                  quickPayDone.current = true;
                  setAmount('');
                  setAllocations({});
                  setError(null);
                  setMessage(null);
                  onSupplier(id);
                }}
                inputRef={(element) => {
                  supplierInput.current = element;
                }}
                placeholder="Search Supplier name or City"
                disabled={busy}
              />
              <div className="payment-out-to-pay" role="status">
                {supplierId && toPay ? (
                  <>
                    To pay <strong>{money(toPay.toPayPaise)}</strong>
                  </>
                ) : supplierId ? (
                  'Reading To pay…'
                ) : (
                  'Supplier and Both parties only'
                )}
              </div>
            </div>
            <Field label="Payment date">
              <input
                type="date"
                required
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
            </Field>
            <Field label="Amount (₹)">
              <input
                ref={amountInput}
                className="payment-out-amount"
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
            </Field>
            <Field label="Method">
              <select
                value={method}
                onChange={(event) =>
                  setMethod(event.target.value as PaymentOutMethod)
                }
              >
                {PAYMENT_OUT_METHODS.map((choice) => (
                  <option key={choice.value} value={choice.value}>
                    {choice.label}
                  </option>
                ))}
              </select>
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
          {supplierId && (
            <section
              className="payment-out-allocations"
              aria-label="Payment-Out allocations"
            >
              <div className="card-heading">
                <h2>Pay bills</h2>
                <button
                  type="button"
                  className="button"
                  aria-keyshortcuts="Alt+A"
                  onClick={allocateOldest}
                  disabled={busy || !dues.length}
                >
                  Allocate oldest first <kbd>Alt+A</kbd>
                </button>
              </div>
              <div
                className="register-scroll"
                tabIndex={0}
                role="region"
                aria-label="Open bills, oldest first"
              >
                <table className="payment-out-bills">
                  <thead>
                    <tr>
                      <th scope="col">Date</th>
                      <th scope="col">Our no.</th>
                      <th scope="col">Supplier bill no.</th>
                      <th scope="col" className="text-right">
                        Total
                      </th>
                      <th scope="col" className="text-right">
                        Due
                      </th>
                      <th scope="col" className="text-right">
                        Pay now (₹)
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {dues.map((due) => (
                      <tr key={dueKey(due)}>
                        <td>{displayDate(due.date)}</td>
                        <td>{due.reference}</td>
                        <td>{due.supplierBillNo || '—'}</td>
                        <td className="text-right payment-money">
                          {money(due.totalPaise)}
                        </td>
                        <td className="text-right payment-money">
                          {money(due.duePaise)}
                        </td>
                        <td className="text-right">
                          <input
                            aria-label={`Pay now for ${due.reference}`}
                            inputMode="decimal"
                            value={allocations[dueKey(due)] ?? ''}
                            onChange={(event) =>
                              setAllocations((current) => ({
                                ...current,
                                [dueKey(due)]: event.target.value,
                              }))
                            }
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {duesFor === supplierId && !dues.length && (
                  <p className="muted">Nothing to pay for this supplier.</p>
                )}
              </div>
              <p className="muted payment-out-rule">
                The amounts must add up to the payment amount exactly. No
                advance: a bill never gets more than its due.
              </p>
            </section>
          )}
        </fieldset>
      </form>
      <footer className="payment-out-save-bar">
        <span
          className={`payment-out-allocated ${summary?.equal ? 'payment-out-allocated--ok' : ''}`}
          role="status"
          aria-label="Allocation status"
        >
          {summary
            ? `Allocated ${money(summary.allocated)} of ${money(summary.amount)}${
                summary.equal
                  ? ' ✓'
                  : summary.left > 0n
                    ? ` · ${money(summary.left)} left`
                    : summary.left < 0n
                      ? ` · ${money(-summary.left)} over`
                      : ''
              }`
            : 'Check the amounts: use up to 2 decimals'}
        </span>
        <ul className="key-hint-bar" aria-label="Payment-Out keys">
          <li>
            <kbd>Alt+A</kbd> Allocate oldest first
          </li>
          <li>
            <kbd>F8</kbd> Save
          </li>
        </ul>
        <button
          type="submit"
          form="payment-out-form"
          className="button primary payment-out-save"
          aria-keyshortcuts="F8 Control+S"
          disabled={!ready}
        >
          {busy ? 'Saving…' : 'Save Payment-Out'} <kbd>F8</kbd>
        </button>
      </footer>
    </section>
  );
}
