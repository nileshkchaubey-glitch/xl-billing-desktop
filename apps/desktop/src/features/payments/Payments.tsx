import { usePageMemory } from '../../components/pageMemory';
import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  BillingApi,
  InvoiceInput,
  InvoiceSummary,
  Party,
  Payment,
  ReportRow,
} from '../../../../../packages/contracts';
import { Autocomplete } from '../../components/Autocomplete';
import { Button, Input, Select } from '../../components/FormControls';
import { LastSaved, useToast } from '../../components/SaveMessages';
import { StatusBadge } from '../../components/StatusBadge';
import { ErrorBanner, Field, Modal } from '../../components/ui';
import { MoveToBinDialog } from '../../components/MoveToBinDialog';
import { ReceiptPrintPreview } from './ReceiptPrintPreview';
import {
  displayDate,
  errorMessage,
  money,
  rupees,
  todayInIndia,
} from '../../lib/money';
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
  ColumnResizeHandle,
  useSessionColumnWidths,
  type ColumnSpec,
} from '../../components/register/columnResize';
import {
  loadPaymentRegister,
  paymentMethodLabel,
  paymentRegisterRows,
  paymentStatusLabel,
  sortPayments,
  type PaymentRegisterData,
  type PaymentSortField,
} from './paymentRegister';
import {
  checkReceipt,
  fillOldestFirst,
  matchBills,
  receivableKey,
  typedPaise,
  type ReceiptProblems,
} from './receiptForm';

const PAGE_SIZE = 25;
const receiptColumns = {
  date: { label: 'Receipt date', min: 96, max: 220 },
  party: { label: 'Party / receipt', min: 140, max: 560 },
  amount: { label: 'Amount', min: 120, max: 320 },
  method: { label: 'Method / reference', min: 120, max: 400 },
  status: { label: 'Status', min: 100, max: 300 },
  allocations: { label: 'Bills', min: 110, max: 400 },
  action: { label: 'Action', min: 120, max: 320 },
} satisfies Record<string, ColumnSpec>;
type ReceiptColumn = keyof typeof receiptColumns;

export function Payments({
  api,
  parties,
  invoiceSummaries = [],
  initialPartyId,
  initialInvoiceId,
  onChanged,
  onBusy,
  onDirty,
  onBack,
}: {
  api: BillingApi;
  parties: Party[];
  invoiceSummaries?: InvoiceSummary[];
  initialPartyId?: string;
  initialInvoiceId?: string;
  onChanged: () => Promise<void>;
  onBusy?: (busy: boolean) => void;
  /** True while something typed in the form is not saved. */
  onDirty?: (dirty: boolean) => void;
  /** Cancel and Esc. The app asks "Discard changes?" when something is typed. */
  onBack?: () => void;
}) {
  const toast = useToast();
  const [partyId, setPartyId] = useState(initialPartyId ?? '');
  const [date, setDate] = useState(() => displayDate(todayInIndia()));
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<InvoiceInput['paymentMethod']>('Cash');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [allocations, setAllocations] = useState<Record<string, string>>({});
  const [invoices, setInvoices] = useState<ReportRow[]>([]);
  const [receivablesPartyId, setReceivablesPartyId] = useState('');
  const [billsFailed, setBillsFailed] = useState(false);
  const quickPayApplied = useRef(false);
  const [quickPay, setQuickPay] = useState(!!initialInvoiceId);
  const [problems, setProblems] = useState<ReceiptProblems>({});
  const [problemsShown, setProblemsShown] = useState(0);
  const [lastSaved, setLastSaved] = useState<string | null>(null);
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
  const form = useRef<HTMLFormElement>(null);
  const partyInput = useRef<HTMLInputElement | null>(null);
  const amountInput = useRef<HTMLInputElement>(null);
  // Focus waits until the form is unlocked again after a save.
  const focusNext = useRef<HTMLElement | null>(null);
  const [records, setRecords] = useState<PaymentRegisterData | null>(null);
  // Receipt history page, dates and sort stay while the app is open (#77).
  // The receipt form itself starts fresh, so no old amount is reused.
  const [page, setPage] = usePageMemory('payments', 'page', 0);
  const dates = useRegisterDateRange(() => setPage(0), 'payments');
  const [sort, setSort] = usePageMemory<RegisterSort<PaymentSortField>>(
    'payments',
    'sort',
    { field: 'DATE', descending: true },
  );
  const tableRef = useRef<HTMLTableElement>(null);
  const columnWidths = useSessionColumnWidths(
    'payment-in',
    receiptColumns,
    tableRef,
  );
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    onBusy?.(busy);
    return () => onBusy?.(false);
  }, [busy, onBusy]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reversing, setReversing] = useState<Payment | null>(null);
  const [moving, setMoving] = useState<Payment | null>(null);
  const [printingReceipt, setPrintingReceipt] = useState<Payment | null>(null);
  const { printing, startPrint } = useRegisterPrint(setError);
  const [reason, setReason] = useState('');
  const requestKey = useRef(crypto.randomUUID());
  const requestIdentity = useRef('');
  const reversalKey = useRef(crypto.randomUUID());
  const reversalIdentity = useRef('');
  const lock = useRef(false);
  const match = matchBills(amount, allocations);
  const selectedParty = parties.find((party) => party.id === partyId);
  const quickPayTarget = quickPay
    ? invoices.find(
        (row) => row.id === initialInvoiceId && row.kind !== 'OPENING',
      )
    : null;
  const partyOptions = useMemo(
    () =>
      parties.map((party) => ({
        id: party.id,
        name: party.name,
        searchText: `${party.name} ${party.city} ${party.phone}`,
        detail: partyDetail(party),
      })),
    [parties],
  );
  useEffect(() => {
    // A Party given from outside (Quick Pay, Receive Payment) starts on Amount.
    (initialPartyId ? amountInput : partyInput).current?.focus();
  }, [initialPartyId]);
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
  const invalidDates = dates.invalid;
  useEffect(() => {
    let active = true;
    setRecords(null);
    if (invalidDates) {
      setLoading(false);
      return;
    }
    setLoading(true);
    loadPaymentRegister(api, {
      partyId: partyId || null,
      fromDate: dates.from || null,
      toDate: dates.to || null,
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
  }, [api, partyId, dates.from, dates.to, invalidDates, refresh]);
  const sorted = useMemo(
    () => (records ? sortPayments(records.rows, sort) : []),
    [records, sort],
  );
  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const shownRows = printing
    ? sorted
    : sorted.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const activeCount = sorted.filter(
    (payment) => payment.status === 'ACTIVE',
  ).length;
  function invoiceLabel(invoiceId: string) {
    return (
      invoices.find(
        (invoice) => invoice.kind !== 'OPENING' && invoice.id === invoiceId,
      )?.reference ??
      invoiceSummaries.find((invoice) => invoice.id === invoiceId)
        ?.invoiceNumber ??
      invoiceId
    );
  }
  function changeSort(field: PaymentSortField) {
    setSort(nextSort(sort, field));
    setPage(0);
  }
  function resizeHandle(key: ReceiptColumn) {
    const spec = receiptColumns[key];
    return (
      <ColumnResizeHandle
        label={spec.label}
        min={spec.min}
        max={spec.max}
        value={() => columnWidths.width(key)}
        tableId="receipt-history-table"
        onResize={(width) => columnWidths.resize(key, width)}
      />
    );
  }
  function header(
    key: ReceiptColumn,
    field: PaymentSortField,
    numeric = false,
  ) {
    return (
      <SortHeader
        label={receiptColumns[key].label}
        field={field}
        sort={sort}
        onSort={changeSort}
        numeric={numeric}
      >
        {resizeHandle(key)}
      </SortHeader>
    );
  }
  useEffect(() => {
    let active = true;
    setInvoices([]);
    setReceivablesPartyId('');
    setBillsFailed(false);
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
        if (!active) return;
        setBillsFailed(true);
        setError(errorMessage(cause));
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
      setError('This bill is already paid. Choose another bill.');
      return;
    }
    // Preserve user edits made while the receivables report was loading.
    if (amount.trim() || Object.keys(allocations).length) return;
    const outstanding = rupees(target.balancePaise);
    const prefilled = { [receivableKey(target)]: outstanding };
    setAmount(outstanding);
    setAllocations(prefilled);
    setUntouched(typedText(outstanding, prefilled));
  }, [
    initialInvoiceId,
    partyId,
    receivablesPartyId,
    invoices,
    amount,
    allocations,
  ]);
  async function refreshRecords(savedMessage: string) {
    setRefresh((current) => current + 1);
    try {
      await onChanged();
    } catch (cause) {
      setError(`${savedMessage}; list refresh failed: ${errorMessage(cause)}`);
    }
  }
  /** Any change removes the old message of that field and "Last saved". */
  function changed(...fields: (keyof ReceiptProblems)[]) {
    setLastSaved(null);
    setProblems((current) => {
      const next = { ...current };
      for (const field of [...fields, 'match' as const]) delete next[field];
      return next;
    });
  }
  function chooseParty(id: string) {
    if (id === partyId) return;
    setAllocations({});
    changed('party', 'amount', 'bills');
    if (quickPay) {
      // Never carry a Quick Pay amount to another Party.
      quickPayApplied.current = true;
      setQuickPay(false);
      setAmount('');
    }
    setUntouched(typedText('', {}));
    setPartyId(id);
    setPage(0);
    setError(null);
  }
  function showProblems(found: ReceiptProblems) {
    setProblems(found);
    setProblemsShown((count) => count + 1);
  }
  function fillOldest() {
    const paise = typedPaise(amount);
    if (!paise) return showProblems({ amount: 'Enter the amount first.' });
    changed('amount', 'bills');
    setAllocations(fillOldestFirst(invoices, paise));
  }
  async function savePayment() {
    // Nothing is typed since the last save: keep its message on the screen.
    if (lock.current || lastSaved) return;
    toast.clear();
    setError(null);
    const checked = checkReceipt({
      partyId,
      amount,
      date,
      allocations,
      bills: invoices,
      billsReady: receivablesPartyId === partyId,
    });
    if (checked.problems) return showProblems(checked.problems);
    setProblems({});
    focusNext.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    lock.current = true;
    setBusy(true);
    try {
      const input = { partyId, method, reference, notes, ...checked.receipt };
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
      setUntouched(typedText('', {}));
      setUntouchedDate(date);
      setQuickPay(false);
      setPartyId('');
      setPage(0);
      const saved = `${money(receipt.amountPaise)} · ${receipt.partyName}`;
      setLastSaved(saved);
      toast.saved(`Receipt saved · ${saved}`);
      focusNext.current = partyInput.current;
      await refreshRecords('Receipt saved');
    } catch (cause) {
      toast.notSaved(errorMessage(cause));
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
      if (ctrlS || key === 'f8') void savePayment();
      else if (key === 'f2') partyInput.current?.focus();
      else if (plainAlt && key === 'a' && invoices.length) fillOldest();
      else if (key === 'escape') onBack?.();
      else return;
      event.preventDefault();
    }
    window.addEventListener('keydown', keyboard);
    return () => window.removeEventListener('keydown', keyboard);
  });
  /** Enter goes to the next field. Only F8, Ctrl+S and the button save. */
  function enterNext(event: React.KeyboardEvent<HTMLFormElement>) {
    if (
      event.key !== 'Enter' ||
      event.defaultPrevented ||
      !(event.target instanceof HTMLElement) ||
      !event.target.matches('input, select')
    )
      return;
    event.preventDefault();
    const fields = [
      ...event.currentTarget.querySelectorAll<HTMLElement>(
        'input, select, button[type="submit"]',
      ),
    ];
    const next = fields[fields.indexOf(event.target) + 1];
    next?.focus();
    if (next instanceof HTMLInputElement) next.select();
  }
  return (
    <>
      <div className="page-heading receipt-heading">
        <h1>Payment-In</h1>
        <span className="receipt-chip no-print">Payment-In</span>
      </div>
      <ErrorBanner message={error} />
      <div className="payments-workspace">
        <form
          id="payment-entry-form"
          ref={form}
          className="receipt-form no-print"
          aria-label="New receipt"
          noValidate
          onKeyDown={enterNext}
          onSubmit={(event) => {
            event.preventDefault();
            void savePayment();
          }}
        >
          <fieldset disabled={busy} className="workflow-fieldset">
            <div className="receipt-panel receipt-fields">
              <Field
                label="Party"
                required
                error={problems.party}
                hint={
                  selectedParty ? partyDetail(selectedParty) : 'No party chosen'
                }
              >
                <Autocomplete
                  label="Party"
                  value={partyId}
                  options={partyOptions}
                  onChange={chooseParty}
                  onChosen={() => amountInput.current?.focus()}
                  inputRef={(element) => {
                    partyInput.current = element;
                  }}
                  placeholder="Search name, city or phone · F2"
                  openOnFocus={false}
                />
              </Field>
              <Field
                label="Receipt amount (₹)"
                required
                error={problems.amount}
              >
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
              <Field label="Payment method">
                <Select
                  value={method}
                  onChange={(event) => {
                    changed();
                    setMethod(
                      event.target.value as InvoiceInput['paymentMethod'],
                    );
                  }}
                >
                  {['Cash', 'Bank', 'UPI', 'Other'].map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Payment date" required error={problems.date}>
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
                {quickPayTarget && receivablesPartyId === partyId && (
                  <span>
                    Quick Pay: {quickPayTarget.reference} · Due{' '}
                    {money(quickPayTarget.balancePaise)}
                  </span>
                )}
                <Button
                  shortcut="Alt+A"
                  disabled={!invoices.length}
                  onClick={fillOldest}
                >
                  Fill oldest first
                </Button>
              </div>
              <div
                className="receipt-bills-scroll"
                tabIndex={0}
                role="region"
                aria-label="Outstanding receivables"
              >
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Date</th>
                      <th scope="col">Bill</th>
                      <th scope="col" className="text-right">
                        Due
                      </th>
                      <th scope="col" className="text-right">
                        Pay now (₹)
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoices.map((row) => {
                      const key = receivableKey(row);
                      const problem = problems.bills?.[key];
                      return (
                        <tr key={key}>
                          <td>{displayDate(row.date)}</td>
                          <td>
                            {row.reference}
                            {row.kind === 'OPENING' && (
                              <small>Opening balance</small>
                            )}
                          </td>
                          <td className="text-right payment-money">
                            {money(row.balancePaise)}
                          </td>
                          <td className="text-right">
                            <Input
                              money
                              aria-label={`Allocate to ${row.reference}`}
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
                {!invoices.length && (
                  <p>
                    {!partyId
                      ? 'Choose a party to see unpaid bills.'
                      : receivablesPartyId === partyId
                        ? 'No unpaid bills.'
                        : billsFailed
                          ? 'Unpaid bills could not be loaded.'
                          : 'Loading unpaid bills…'}
                  </p>
                )}
                {billsFailed && (
                  <Button onClick={() => setRefresh((value) => value + 1)}>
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
              aria-label="Receipt total"
              className={
                match?.matched ? 'receipt-match' : 'receipt-match--open'
              }
            >
              <LastSaved record={lastSaved} />
              {partyId &&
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
              Save receipt
            </Button>
          </footer>
        </form>
        <section className="card register workflow-section receipt-history">
          <div className="register-toolbar receipt-history-toolbar">
            <h2>Receipt history</h2>
            <span>
              {records?.totalRows ?? 0} receipts · Active total{' '}
              {money(records?.activeTotalPaise ?? '0')}
            </span>
            {(dates.from || dates.to) && (
              <span className="receipt-date-range">
                {dates.from ? displayDate(dates.from) : 'Through'}
                {dates.to
                  ? `${dates.from ? ' – ' : ' '}${displayDate(dates.to)}`
                  : ' onwards'}
              </span>
            )}
            <label className="sales-date-control no-print">
              <span className="sr-only">Receipt date range</span>
              <select
                aria-label="Receipt date range"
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
                    aria-label="Receipt from date"
                    type="date"
                    value={dates.from}
                    aria-invalid={invalidDates || undefined}
                    onChange={(event) => dates.setFrom(event.target.value)}
                  />
                </label>
                <label className="no-print">
                  To
                  <input
                    aria-label="Receipt to date"
                    type="date"
                    value={dates.to}
                    aria-invalid={invalidDates || undefined}
                    onChange={(event) => dates.setTo(event.target.value)}
                  />
                </label>
              </>
            )}
            <RegisterExport
              name="Payment-In"
              rows={() =>
                paymentRegisterRows(
                  sorted,
                  records?.activeTotalPaise ?? '0',
                  invoiceLabel,
                )
              }
              onPrint={startPrint}
              disabled={loading || !sorted.length}
            />
          </div>
          {invalidDates && (
            <p className="field-error no-print" role="alert">
              Choose a From date on or before the To date.
            </p>
          )}
          {loading && <p role="status">Loading receipts…</p>}
          <div
            className="register-scroll"
            role="region"
            aria-label="Receipt history records"
            tabIndex={0}
          >
            <table
              id="receipt-history-table"
              ref={tableRef}
              onKeyDown={registerRowKeys(tableRef)}
              className={
                columnWidths.sized
                  ? 'receipt-history-table register-table--sized'
                  : 'receipt-history-table'
              }
              style={
                columnWidths.tableWidth
                  ? { width: columnWidths.tableWidth }
                  : undefined
              }
            >
              <caption className="sr-only">
                Receipts. Activate a sortable column heading to sort. Use Up and
                Down arrows to move between receipts.
              </caption>
              {columnWidths.sized && (
                <colgroup>
                  {(Object.keys(receiptColumns) as ReceiptColumn[]).map(
                    (key) => (
                      <col
                        key={key}
                        style={{ width: columnWidths.width(key) }}
                      />
                    ),
                  )}
                </colgroup>
              )}
              <thead>
                <tr>
                  {header('date', 'DATE')}
                  {header('party', 'PARTY')}
                  {header('amount', 'AMOUNT', true)}
                  {header('method', 'METHOD')}
                  {header('status', 'STATUS')}
                  <th scope="col" aria-label="Allocations">
                    Allocations
                    {resizeHandle('allocations')}
                  </th>
                  <th
                    scope="col"
                    className="receipt-action-cell"
                    aria-label="Action"
                  >
                    Action
                    {resizeHandle('action')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {shownRows.map((payment) => (
                  <tr key={payment.id}>
                    <td>{displayDate(payment.paymentDate)}</td>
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
                      {paymentMethodLabel(payment)}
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
                      <StatusBadge
                        tone={payment.status === 'ACTIVE' ? 'paid' : 'off'}
                      >
                        {paymentStatusLabel(payment)}
                      </StatusBadge>
                      {payment.reversalReason && (
                        <small className="record-subtitle">
                          {payment.reversalReason}
                        </small>
                      )}
                    </td>
                    <td>
                      <PaidBills
                        payment={payment}
                        invoiceLabel={invoiceLabel}
                      />
                    </td>
                    <td className="receipt-action-cell">
                      <button
                        className="text-button"
                        type="button"
                        {...{ [ROW_FOCUS]: '' }}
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
                          setMoving(payment);
                        }}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              {sorted.length > 0 && (
                <RegisterTotalRow
                  label={`Total (${activeCount} active)`}
                  cells={[
                    { key: 'party' },
                    {
                      key: 'amount',
                      numeric: true,
                      content: money(records?.activeTotalPaise ?? '0'),
                    },
                    { key: 'method' },
                    { key: 'status' },
                    { key: 'allocations' },
                    { key: 'action' },
                  ]}
                />
              )}
            </table>
          </div>
          {records && !records.rows.length && (
            <p className="settings-card muted">No receipts found.</p>
          )}
          <div className="register-toolbar no-print">
            <button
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
              className="button"
              disabled={loading || currentPage + 1 >= pageCount}
              onClick={() => setPage(currentPage + 1)}
            >
              Next
            </button>
            {columnWidths.sized && (
              <button
                type="button"
                className="text-button"
                onClick={columnWidths.reset}
              >
                Reset column widths
              </button>
            )}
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
            const done =
              'Receipt deleted. It is in the Recycle Bin. The bills are due again';
            toast.saved(`${done}.`);
            await refreshRecords(done);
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
          <Button disabled={busy} onClick={() => setReversing(null)}>
            Keep receipt
          </Button>
          <Button
            kind="danger"
            disabled={!reason.trim()}
            busyText={busy ? 'Reversing…' : undefined}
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
                toast.saved('Receipt reversed. The bills are due again.');
                await refreshRecords('Receipt reversed');
              } catch (cause) {
                setError(errorMessage(cause));
              } finally {
                lock.current = false;
                setBusy(false);
              }
            }}
          >
            Reverse receipt
          </Button>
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

/** Bill numbers of a receipt; more than one opens to show each amount. */
function PaidBills({
  payment,
  invoiceLabel,
}: {
  payment: Payment;
  invoiceLabel: (invoiceId: string) => string;
}) {
  const bills = [
    // Rust gives them by internal id, which looks like a random order.
    ...payment.allocations
      .map((row) => ({
        id: row.invoiceId,
        name: invoiceLabel(row.invoiceId),
        amountPaise: row.amountPaise,
      }))
      .sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true }),
      ),
    ...(payment.openingAllocations ?? []).map((row) => ({
      id: row.openingReceivableId,
      name: 'Opening balance',
      amountPaise: row.amountPaise,
    })),
  ];
  if (bills.length < 2) return <>{bills[0]?.name ?? '—'}</>;
  return (
    <details>
      <summary>
        {bills
          .slice(0, 2)
          .map((bill) => bill.name)
          .join(', ')}
        {bills.length > 2 && ` +${bills.length - 2} more`}
      </summary>
      {bills.map((bill) => (
        <p key={bill.id}>
          {bill.name}: {money(bill.amountPaise)}
        </p>
      ))}
    </details>
  );
}

function partyDetail(party: Party) {
  const due = `To receive ${money(party.outstandingPaise)}`;
  return party.city ? `${party.city} · ${due}` : due;
}

/** The typed amounts as one text, to see if the user changed them. */
function typedText(amount: string, allocations: Record<string, string>) {
  return JSON.stringify([
    amount.trim(),
    Object.entries(allocations)
      .filter(([, text]) => text.trim())
      .sort(([left], [right]) => left.localeCompare(right)),
  ]);
}
