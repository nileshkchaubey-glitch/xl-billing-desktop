import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  BillingApi,
  Party,
  PaymentOutMethod,
  SupplierDue,
  SupplierToPay,
} from '../../../../../packages/contracts';
import { Autocomplete } from '../../components/Autocomplete';
import { enterNext } from '../../components/enterNext';
import { goToField } from '../../components/entryKeys';
import { Button, Input, Select } from '../../components/FormControls';
import { LastSaved, useToast } from '../../components/SaveMessages';
import { ErrorBanner, Field } from '../../components/ui';
import {
  displayDate,
  errorMessage,
  money,
  rupees,
  todayInIndia,
} from '../../lib/money';
import { futureDateWarning } from '../../lib/futureDate';
import { partyTypeOf } from '../../lib/partyType';
import { matchBills, typedPaise, typedText } from '../../lib/paymentAmounts';
import {
  checkPaymentOut,
  dueKey,
  fillOldestFirst,
  keepUnchangedAllocations,
  PAYMENT_OUT_METHODS,
  type PaymentOutProblems,
} from './paymentOutModel';

interface Props {
  api: BillingApi;
  parties: Party[];
  supplierId: string;
  onSupplier: (supplierId: string) => void;
  /** Quick Pay: this purchase bill is prefilled once its due is read. */
  initialPurchaseId?: string;
  /** Bumped after a save or a reversal: the bills are read again. */
  refresh: number;
  /** Payments reversed below: "Last saved" may be one of them. */
  reversals: number;
  onSaved: () => Promise<void>;
  onBusy: (busy: boolean) => void;
  /** True while something typed in the form is not saved. */
  onDirty?: (dirty: boolean) => void;
  /** Cancel and Esc. The app asks "Discard changes?" when something is typed. */
  onBack?: () => void;
}

const NO_DUES: SupplierDue[] = [];

/**
 * Payment-Out entry (#101), with the same form, keys and messages as
 * Payment-In (#134). The full amount must match open bills and the opening To
 * pay (no advance). Rust checks everything again.
 */
export function PaymentOutForm({
  api,
  parties,
  supplierId,
  onSupplier,
  initialPurchaseId,
  refresh,
  reversals,
  onSaved,
  onBusy,
  onDirty,
  onBack,
}: Props) {
  const toast = useToast();
  const [date, setDate] = useState(() => displayDate(todayInIndia()));
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentOutMethod>('CASH');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [allocations, setAllocations] = useState<Record<string, string>>({});
  // What Rust gave last, and for which supplier.
  const [read, setRead] = useState<{
    supplierId: string;
    dues: SupplierDue[];
    toPay: SupplierToPay | null;
  }>({ supplierId: '', dues: NO_DUES, toPay: null });
  const lastRead = useRef(read);
  const ready = !!supplierId && read.supplierId === supplierId;
  const dues = ready ? read.dues : NO_DUES;
  const [readError, setReadError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [problems, setProblems] = useState<PaymentOutProblems>({});
  const [problemsShown, setProblemsShown] = useState(0);
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const [quickPay, setQuickPay] = useState(!!initialPurchaseId);
  const quickPayDone = useRef(!initialPurchaseId);
  // What the form held before the user typed: empty, or the Quick Pay amount.
  const [untouched, setUntouched] = useState(() => typedText('', {}));
  const [untouchedDate, setUntouchedDate] = useState(date);
  const dirty =
    date !== untouchedDate ||
    !!reference.trim() ||
    !!notes.trim() ||
    typedText(amount, allocations) !== untouched;
  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);
  useEffect(() => {
    onBusy(busy);
    return () => onBusy(false);
  }, [busy, onBusy]);
  useEffect(() => setLastSaved(null), [reversals]);
  const form = useRef<HTMLFormElement>(null);
  const supplierInput = useRef<HTMLInputElement | null>(null);
  const amountInput = useRef<HTMLInputElement>(null);
  // Focus waits until the form is unlocked again after a save.
  const focusNext = useRef<HTMLElement | null>(null);
  const lock = useRef(false);
  const requestKey = useRef(crypto.randomUUID());
  const requestIdentity = useRef('');
  useEffect(() => {
    // A supplier given from outside (Quick Pay, Pay supplier) starts on Amount.
    (supplierId ? amountInput : supplierInput).current?.focus();
    // Only on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (busy || !focusNext.current) return;
    focusNext.current.focus();
    focusNext.current = null;
  }, [busy]);
  useEffect(() => {
    // After a bad save: the first field in red, or the first bill to match.
    form.current
      ?.querySelector<HTMLElement>(
        problems.match ? '.receipt-bills input' : '[aria-invalid="true"]',
      )
      ?.focus();
    // Only when Save or Fill found a problem, not when one is fixed.
  }, [problemsShown, problems.match]);

  const supplier = parties.find((party) => party.id === supplierId);
  const supplierOptions = useMemo(
    () =>
      parties
        .filter((party) => partyTypeOf(party) !== 'CUSTOMER')
        .map((party) => ({
          id: party.id,
          name: party.name,
          searchText: `${party.name} ${party.city} ${party.phone}`,
          detail: [
            party.city || 'No city',
            party.partyType === 'BOTH' && 'Customer and Supplier',
          ]
            .filter(Boolean)
            .join(' · '),
        })),
    [parties],
  );

  // Open bills (oldest first) and To pay are always read fresh from Rust.
  useEffect(() => {
    setReadError(null);
    if (!supplierId) return;
    let active = true;
    void Promise.all([
      Promise.resolve().then(() => api.supplierOpenBills(supplierId)),
      Promise.resolve().then(() => api.supplierToPay(supplierId)),
    ])
      .then(([open, toPay]) => {
        if (!active) return;
        const before = lastRead.current;
        const next = {
          supplierId,
          dues: (open ?? []).filter((row) => BigInt(row.duePaise) > 0n),
          toPay: toPay ?? null,
        };
        lastRead.current = next;
        // Read again for the same supplier: an amount stays only on a bill
        // whose due did not change.
        if (before.supplierId === supplierId)
          setAllocations((typed) =>
            keepUnchangedAllocations(typed, before.dues, next.dues),
          );
        setRead(next);
      })
      .catch((cause) => {
        if (!active) return;
        // Never keep old amounts under an error. What is typed stays.
        setRead({ supplierId: '', dues: NO_DUES, toPay: null });
        setReadError(errorMessage(cause));
      });
    return () => {
      active = false;
    };
  }, [api, supplierId, reload, refresh]);

  const quickPayTarget = quickPay
    ? dues.find(
        (row) => row.kind === 'PURCHASE' && row.id === initialPurchaseId,
      )
    : undefined;
  // Quick Pay: prefill the bill's due once, from the fresh Rust read.
  useEffect(() => {
    if (quickPayDone.current || !ready) return;
    quickPayDone.current = true;
    if (!quickPayTarget) {
      setError('This purchase bill has nothing to pay. Choose another bill.');
      return;
    }
    // Keep what the user typed while the bills were loading.
    if (amount.trim() || Object.keys(allocations).length) return;
    const due = rupees(quickPayTarget.duePaise);
    const prefilled = { [dueKey(quickPayTarget)]: due };
    setAmount(due);
    setAllocations(prefilled);
    setUntouched(typedText(due, prefilled));
  }, [ready, quickPayTarget, amount, allocations]);

  /** Any change removes the old message of that field and "Last saved". */
  function changed(...fields: (keyof PaymentOutProblems)[]) {
    setLastSaved(null);
    setProblems((current) => {
      const next = { ...current };
      for (const field of [...fields, 'match' as const]) delete next[field];
      return next;
    });
  }
  function chooseSupplier(id: string) {
    if (id === supplierId) return;
    setAllocations({});
    if (quickPay) {
      // Never carry a Quick Pay amount to another supplier.
      quickPayDone.current = true;
      setQuickPay(false);
      setAmount('');
    }
    setUntouched(typedText('', {}));
    changed('supplier', 'amount', 'bills');
    setError(null);
    onSupplier(id);
  }
  function showProblems(found: PaymentOutProblems) {
    setProblems(found);
    setProblemsShown((count) => count + 1);
  }
  function fillOldest() {
    const paise = typedPaise(amount);
    if (!paise) return showProblems({ amount: 'Enter the amount first.' });
    changed('amount', 'bills');
    setAllocations(fillOldestFirst(dues, paise));
  }

  async function save() {
    // Nothing is typed since the last save: keep its message on the screen.
    if (lock.current || lastSaved) return;
    toast.clear();
    setError(null);
    const checked = checkPaymentOut(
      { supplierId, date, amount, method, reference, notes, allocations },
      dues,
      ready,
    );
    if (checked.problems) return showProblems(checked.problems);
    setProblems({});
    focusNext.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    // A retry of the same payment reuses its key; any change gets a new one.
    const identity = JSON.stringify(checked.payment);
    if (requestIdentity.current && requestIdentity.current !== identity)
      requestKey.current = crypto.randomUUID();
    requestIdentity.current = identity;
    lock.current = true;
    setBusy(true);
    try {
      const payment = await api.createPaymentOut({
        idempotencyKey: requestKey.current,
        ...checked.payment,
      });
      requestKey.current = crypto.randomUUID();
      requestIdentity.current = '';
      setAmount('');
      setReference('');
      setNotes('');
      setAllocations({});
      setUntouched(typedText('', {}));
      setUntouchedDate(date);
      setQuickPay(false);
      // The supplier stays, so the new To pay shows.
      const saved = `${money(payment.amountPaise)} · ${payment.supplierName}`;
      setLastSaved(saved);
      toast.saved(`Payment-Out saved · ${saved}`);
      focusNext.current = supplierInput.current;
      await onSaved();
    } catch (cause) {
      // Rust's message as it is (for example a changed due). The bills are
      // read again, so the next try uses what is due now.
      toast.notSaved(errorMessage(cause));
      setReload((value) => value + 1);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  // No dependency list: the keys always use what is typed now.
  useEffect(() => {
    function keyboard(event: KeyboardEvent) {
      if (event.isComposing) return;
      const key = event.key.toLowerCase();
      const plainAlt = event.altKey && !event.ctrlKey && !event.metaKey;
      const ctrlS =
        event.ctrlKey && !event.altKey && !event.metaKey && key === 's';
      if (ctrlS) event.preventDefault();
      else if (event.defaultPrevented) return;
      if (
        busy ||
        event.repeat ||
        document.querySelector('[role=dialog], [role=alertdialog]') ||
        (event.target instanceof Element &&
          event.target.closest(
            '.sidebar, .topbar, [role=combobox][aria-expanded=true]',
          ))
      )
        return;
      if (ctrlS || key === 'f8') void save();
      else if (key === 'f2') supplierInput.current?.focus();
      else if (plainAlt && key === 'a' && dues.length) fillOldest();
      else if (key === 'escape') onBack?.();
      else return;
      event.preventDefault();
    }
    window.addEventListener('keydown', keyboard);
    return () => window.removeEventListener('keydown', keyboard);
  });

  const match = matchBills(amount, allocations);
  return (
    <>
      <ErrorBanner message={readError ?? error} />
      <form
        id="payment-out-form"
        ref={form}
        className="receipt-form no-print"
        aria-label="New Payment-Out"
        noValidate
        onKeyDown={enterNext}
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <fieldset disabled={busy} className="workflow-fieldset">
          <div className="receipt-panel receipt-fields">
            <Field
              label="Supplier"
              required
              error={problems.supplier}
              hint={
                !supplierId
                  ? 'No supplier chosen'
                  : [
                      supplier?.city,
                      ready && read.toPay
                        ? `To pay ${money(read.toPay.toPayPaise)}`
                        : readError
                          ? 'To pay could not be loaded'
                          : 'Loading To pay…',
                    ]
                      .filter(Boolean)
                      .join(' · ')
              }
            >
              <Autocomplete
                label="Supplier"
                recordType="Supplier"
                value={supplierId}
                options={supplierOptions}
                onChange={chooseSupplier}
                onChosen={() => goToField(amountInput.current)}
                inputRef={(element) => {
                  supplierInput.current = element;
                }}
                placeholder="Search name, city or phone · F2"
                openOnFocus={false}
              />
            </Field>
            <Field label="Amount (₹)" required error={problems.amount}>
              <Input
                ref={amountInput}
                money
                value={amount}
                onChange={(event) => {
                  changed('amount');
                  setAmount(event.target.value);
                }}
              />
            </Field>
            <Field label="Method">
              <Select
                value={method}
                onChange={(event) => {
                  changed();
                  setMethod(event.target.value as PaymentOutMethod);
                }}
              >
                {PAYMENT_OUT_METHODS.map((choice) => (
                  <option key={choice.value} value={choice.value}>
                    {choice.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label="Payment date"
              required
              warning={futureDateWarning(date)}
              error={problems.date}
            >
              <Input
                inputMode="numeric"
                placeholder="DD/MM/YYYY"
                maxLength={10}
                value={date}
                onChange={(event) => {
                  changed('date');
                  setDate(event.target.value);
                }}
              />
            </Field>
            <Field label="Reference">
              <Input
                value={reference}
                maxLength={200}
                onChange={(event) => {
                  changed();
                  setReference(event.target.value);
                }}
              />
            </Field>
            <Field label="Notes">
              <Input
                value={notes}
                maxLength={1000}
                onChange={(event) => {
                  changed();
                  setNotes(event.target.value);
                }}
              />
            </Field>
          </div>
          <section
            className="receipt-panel receipt-bills"
            aria-label="Unpaid bills"
          >
            <div className="receipt-bills-heading">
              <h2>Unpaid bills, oldest first</h2>
              {quickPayTarget && (
                <span>
                  Quick Pay: {quickPayTarget.reference} · To pay{' '}
                  {money(quickPayTarget.duePaise)}
                </span>
              )}
              <Button
                shortcut="Alt+A"
                disabled={!dues.length}
                onClick={fillOldest}
              >
                Fill oldest first
              </Button>
            </div>
            <div
              className="receipt-bills-scroll"
              tabIndex={0}
              role="region"
              aria-label="Unpaid bills, oldest first"
            >
              <table>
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
                  {dues.map((due) => {
                    const key = dueKey(due);
                    const problem = problems.bills?.[key];
                    return (
                      <tr key={key}>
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
                          <Input
                            money
                            aria-label={`Pay now for ${due.reference}`}
                            aria-invalid={problem ? true : undefined}
                            aria-describedby={
                              problem ? `${key}-problem` : undefined
                            }
                            value={allocations[key] ?? ''}
                            onChange={(event) => {
                              changed('bills');
                              setAllocations((current) => ({
                                ...current,
                                [key]: event.target.value,
                              }));
                            }}
                          />
                          {problem && (
                            <small
                              id={`${key}-problem`}
                              className="receipt-bill-problem"
                            >
                              {problem}
                            </small>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!dues.length && (
                <p>
                  {!supplierId
                    ? 'Choose a supplier to see unpaid bills.'
                    : ready
                      ? 'Nothing to pay for this supplier.'
                      : readError
                        ? 'Unpaid bills could not be loaded.'
                        : 'Loading unpaid bills…'}
                </p>
              )}
              {readError && (
                <Button onClick={() => setReload((value) => value + 1)}>
                  Try again
                </Button>
              )}
            </div>
          </section>
        </fieldset>
        <footer className="receipt-save-bar">
          {Object.keys(problems).length > 0 && (
            <p role="alert">
              {problems.match ?? 'Not saved. Check the fields in red.'}
            </p>
          )}
          <div
            role="status"
            aria-label="Payment total"
            className={match?.matched ? 'receipt-match' : 'receipt-match--open'}
          >
            <LastSaved record={lastSaved} />
            {supplierId &&
              (amount.trim() || Object.keys(allocations).length > 0) &&
              (match?.text ?? 'Check the amounts')}
          </div>
          <Button shortcut="Esc" disabled={busy} onClick={() => onBack?.()}>
            Cancel
          </Button>
          <Button
            kind="main"
            type="submit"
            shortcut="F8"
            aria-keyshortcuts="F8 Control+S"
            busyText={busy ? 'Saving…' : undefined}
          >
            Save Payment-Out
          </Button>
        </footer>
      </form>
    </>
  );
}
