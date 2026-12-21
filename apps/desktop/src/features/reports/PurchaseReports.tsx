import { useState } from 'react';
import type {
  BillingApi,
  Party,
  PayablesReport,
  PayablesRow,
  PaymentOutMethod,
  PaymentOutReport,
  PaymentOutReportFilter,
  PaymentOutReportRow,
  PurchaseReport,
  PurchaseReportFilter,
  PurchaseReportRow,
} from '../../../../../packages/contracts';
import { usePageMemory } from '../../components/pageMemory';
import { ErrorBanner, Field } from '../../components/ui';
import { displayDate, money, rupees, todayInIndia } from '../../lib/money';
import {
  DatePresetButtons,
  ReportHeading,
  ReportTable,
  type ReportColumn,
  useReportResult,
} from './ReportTable';
import { countLabel, METHOD_LABELS } from './stockPurchaseReportModel';

const byPaise = (left: string, right: string) => {
  const a = BigInt(left),
    b = BigInt(right);
  return a < b ? -1 : a > b ? 1 : 0;
};

function moneyColumn<T>(
  key: string,
  label: string,
  value: (row: T) => string,
  sortable = true,
): ReportColumn<T> {
  return {
    key,
    label,
    numeric: true,
    cell: (row) => money(value(row)),
    csv: (row) => rupees(value(row)),
    compare: sortable ? (a, b) => byPaise(value(a), value(b)) : undefined,
  };
}

function totalCell(paise: string) {
  return { content: money(paise), csv: rupees(paise) };
}

function suppliersOf(parties: Party[]) {
  return parties.filter((party) => party.partyType !== 'CUSTOMER');
}

function SupplierSelect({
  parties,
  value,
  onChange,
}: {
  parties: Party[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field label="Supplier">
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">All suppliers</option>
        {suppliersOf(parties).map((party) => (
          <option key={party.id} value={party.id}>
            {party.name}
          </option>
        ))}
      </select>
    </Field>
  );
}

const purchaseColumns: ReportColumn<PurchaseReportRow>[] = [
  {
    key: 'date',
    label: 'Bill date',
    cell: (row) => displayDate(row.billDate),
    csv: (row) => displayDate(row.billDate),
    compare: (a, b) => a.billDate.localeCompare(b.billDate),
  },
  {
    key: 'number',
    label: 'Our no.',
    cell: (row) => row.purchaseNumber,
    csv: (row) => row.purchaseNumber,
    compare: (a, b) =>
      a.purchaseNumber.localeCompare(b.purchaseNumber, undefined, {
        numeric: true,
      }),
  },
  {
    key: 'billNo',
    label: 'Supplier bill no.',
    cell: (row) => row.supplierBillNo ?? '—',
    csv: (row) => row.supplierBillNo ?? '',
  },
  {
    key: 'supplier',
    label: 'Supplier',
    cell: (row) => row.supplierName,
    csv: (row) => row.supplierName,
    compare: (a, b) => a.supplierName.localeCompare(b.supplierName),
  },
  moneyColumn('subtotal', 'Subtotal', (row) => row.subtotalPaise),
  moneyColumn('discount', 'Discount', (row) => row.discountPaise),
  moneyColumn('charges', 'Other charges', (row) => row.otherChargesPaise),
  moneyColumn('roundOff', 'Round-off', (row) => row.roundOffPaise),
  moneyColumn('total', 'Total', (row) => row.totalPaise),
  moneyColumn('paid', 'Paid', (row) => row.paidPaise),
  moneyColumn('toPay', 'To pay', (row) => row.toPayPaise),
];

interface DatedSupplierFilter {
  supplierId: string | null;
  fromDate: string | null;
  toDate: string | null;
}

/** Purchase bills by bill date with discount, charges and round-off (#102). */
export function PurchaseReportView({
  api,
  parties,
  memory,
}: {
  api: BillingApi;
  parties: Party[];
  memory?: string;
}) {
  const [supplierId, setSupplierId] = usePageMemory(
    memory,
    'purchaseReport.supplier',
    '',
  );
  const [from, setFrom] = usePageMemory(memory, 'purchaseReport.from', '');
  const [to, setTo] = usePageMemory(memory, 'purchaseReport.to', '');
  const [formError, setFormError] = useState<string | null>(null);
  const [applied, setApplied] = usePageMemory<DatedSupplierFilter>(
    memory,
    'purchaseReport.applied',
    { supplierId: null, fromDate: null, toDate: null },
  );
  const { result, error, loading } = useReportResult<
    PurchaseReportFilter,
    PurchaseReport
  >((filter) => api.purchaseReport(filter), applied);
  return (
    <section className="stock-purchase-report" aria-label="Purchase report">
      <ReportHeading
        work="purchase"
        chip="PURCHASE"
        title="Purchase Report"
        note="Active purchase bills by bill date. Cancelled and deleted bills are left out."
      />
      <form
        className="card report-filters stock-purchase-filters"
        onSubmit={(event) => {
          event.preventDefault();
          if (from && to && from > to) {
            setFormError('From date must be on or before To date');
            return;
          }
          setFormError(null);
          setApplied({
            supplierId: supplierId || null,
            fromDate: from || null,
            toDate: to || null,
          });
        }}
      >
        <SupplierSelect
          parties={parties}
          value={supplierId}
          onChange={setSupplierId}
        />
        <Field label="From date">
          <input
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
          />
        </Field>
        <Field label="To date">
          <input
            type="date"
            value={to}
            onChange={(event) => setTo(event.target.value)}
          />
        </Field>
        <DatePresetButtons
          onPick={(range) => {
            setFrom(range.fromDate);
            setTo(range.toDate);
          }}
        />
        <button type="submit" className="button primary" disabled={loading}>
          {loading ? 'Loading…' : 'Run report'}
        </button>
      </form>
      <ErrorBanner message={formError ?? error} />
      {loading && <p role="status">Loading purchases…</p>}
      {result && (
        <>
          <section className="report-kpi-grid" aria-label="Purchase totals">
            <div className="report-kpi-card purchase-kpi">
              <span>Purchases ({countLabel(result.billCount, 'bill')})</span>
              <strong data-testid="purchase-report-total">
                {money(result.totalPaise)}
              </strong>
            </div>
            <div className="report-kpi-card">
              <span>Paid</span>
              <strong>{money(result.paidPaise)}</strong>
            </div>
            <div className="report-kpi-card">
              <span>To pay</span>
              <strong>{money(result.toPayPaise)}</strong>
            </div>
          </section>
          <ReportTable
            name="Purchase Report"
            caption="Active purchase bills with totals"
            columns={purchaseColumns}
            rows={result.rows}
            rowKey={(row) => row.id}
            memory={memory}
            memoryKey="purchaseReport"
            empty="No purchase bills in these dates."
            total={{
              label: `Total (${countLabel(result.billCount, 'bill')})`,
              cells: {
                subtotal: totalCell(result.subtotalPaise),
                discount: totalCell(result.discountPaise),
                charges: totalCell(result.otherChargesPaise),
                roundOff: totalCell(result.roundOffPaise),
                total: totalCell(result.totalPaise),
                paid: totalCell(result.paidPaise),
                toPay: totalCell(result.toPayPaise),
              },
            }}
          />
        </>
      )}
    </section>
  );
}

const paymentColumns: ReportColumn<PaymentOutReportRow>[] = [
  {
    key: 'date',
    label: 'Date',
    cell: (row) => displayDate(row.paymentDate),
    csv: (row) => displayDate(row.paymentDate),
    compare: (a, b) => a.paymentDate.localeCompare(b.paymentDate),
  },
  {
    key: 'supplier',
    label: 'Supplier',
    cell: (row) => row.supplierName,
    csv: (row) => row.supplierName,
    compare: (a, b) => a.supplierName.localeCompare(b.supplierName),
  },
  {
    key: 'method',
    label: 'Method',
    cell: (row) => METHOD_LABELS[row.method] ?? row.method,
    csv: (row) => METHOD_LABELS[row.method] ?? row.method,
    compare: (a, b) => a.method.localeCompare(b.method),
  },
  {
    key: 'reference',
    label: 'Reference',
    cell: (row) =>
      row.source === 'PAID_NOW'
        ? `${row.reference ? `${row.reference} · ` : ''}Paid now`
        : row.reference || '—',
    csv: (row) => row.reference,
  },
  {
    key: 'paidFor',
    label: 'Paid for',
    cell: (row) => row.paidFor,
    csv: (row) => row.paidFor,
  },
  moneyColumn('amount', 'Amount', (row) => row.amountPaise),
];

/** Active Payment-Out by date, method and supplier (#102). */
export function PaymentOutReportView({
  api,
  parties,
  memory,
}: {
  api: BillingApi;
  parties: Party[];
  memory?: string;
}) {
  const [supplierId, setSupplierId] = usePageMemory(
    memory,
    'paymentOutReport.supplier',
    '',
  );
  const [method, setMethod] = usePageMemory(
    memory,
    'paymentOutReport.method',
    '',
  );
  const [from, setFrom] = usePageMemory(memory, 'paymentOutReport.from', '');
  const [to, setTo] = usePageMemory(memory, 'paymentOutReport.to', '');
  const [formError, setFormError] = useState<string | null>(null);
  const [applied, setApplied] = usePageMemory<PaymentOutReportFilter>(
    memory,
    'paymentOutReport.applied',
    { supplierId: null, fromDate: null, toDate: null, method: null },
  );
  const { result, error, loading } = useReportResult<
    PaymentOutReportFilter,
    PaymentOutReport
  >((filter) => api.paymentOutReport(filter), applied);
  return (
    <section className="stock-purchase-report" aria-label="Payment-Out report">
      <ReportHeading
        work="payment-out"
        chip="PAYMENT-OUT"
        title="Payment-Out Report"
        note="Active payments to suppliers by date. Reversed payments are left out."
      />
      <form
        className="card report-filters stock-purchase-filters"
        onSubmit={(event) => {
          event.preventDefault();
          if (from && to && from > to) {
            setFormError('From date must be on or before To date');
            return;
          }
          setFormError(null);
          setApplied({
            supplierId: supplierId || null,
            fromDate: from || null,
            toDate: to || null,
            method: (method || null) as PaymentOutMethod | null,
          });
        }}
      >
        <SupplierSelect
          parties={parties}
          value={supplierId}
          onChange={setSupplierId}
        />
        <Field label="Method">
          <select
            value={method}
            onChange={(event) => setMethod(event.target.value)}
          >
            <option value="">All methods</option>
            {Object.entries(METHOD_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="From date">
          <input
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
          />
        </Field>
        <Field label="To date">
          <input
            type="date"
            value={to}
            onChange={(event) => setTo(event.target.value)}
          />
        </Field>
        <DatePresetButtons
          onPick={(range) => {
            setFrom(range.fromDate);
            setTo(range.toDate);
          }}
        />
        <button type="submit" className="button primary" disabled={loading}>
          {loading ? 'Loading…' : 'Run report'}
        </button>
      </form>
      <ErrorBanner message={formError ?? error} />
      {loading && <p role="status">Loading payments…</p>}
      {result && (
        <>
          <section
            className="report-kpi-grid"
            aria-label="Payment-Out totals by method"
          >
            <div className="report-kpi-card payment-out-kpi">
              <span>Paid ({countLabel(result.paymentCount, 'payment')})</span>
              <strong data-testid="payment-out-report-total">
                {money(result.totalPaise)}
              </strong>
            </div>
            {result.byMethod.map((entry) => (
              <div className="report-kpi-card" key={entry.method}>
                <span>
                  {METHOD_LABELS[entry.method] ?? entry.method} (
                  {entry.paymentCount})
                </span>
                <strong>{money(entry.amountPaise)}</strong>
              </div>
            ))}
          </section>
          <ReportTable
            name="Payment-Out Report"
            caption="Active payments to suppliers"
            columns={paymentColumns}
            rows={result.rows}
            rowKey={(row) => row.id}
            memory={memory}
            memoryKey="paymentOutReport"
            empty="No payments in these dates."
            total={{
              label: `Total (${countLabel(result.paymentCount, 'payment')})`,
              cells: { amount: totalCell(result.totalPaise) },
            }}
          />
        </>
      )}
    </section>
  );
}

const payableColumns: ReportColumn<PayablesRow>[] = [
  {
    key: 'supplier',
    label: 'Supplier',
    cell: (row) => (
      <>
        {row.supplierName}
        {row.supplierPhone && (
          <small className="record-subtitle">{row.supplierPhone}</small>
        )}
      </>
    ),
    csv: (row) => row.supplierName,
    compare: (a, b) => a.supplierName.localeCompare(b.supplierName),
  },
  {
    key: 'open',
    label: 'Open bills',
    numeric: true,
    cell: (row) => row.openCount,
    csv: (row) => String(row.openCount),
    compare: (a, b) => a.openCount - b.openCount,
  },
  {
    key: 'oldest',
    label: 'Oldest bill',
    cell: (row) => displayDate(row.oldestDate),
    csv: (row) => displayDate(row.oldestDate),
    compare: (a, b) => a.oldestDate.localeCompare(b.oldestDate),
  },
  {
    key: 'oldestDue',
    label: 'Oldest due date',
    cell: (row) => displayDate(row.oldestDueDate),
    csv: (row) => displayDate(row.oldestDueDate),
    compare: (a, b) => a.oldestDueDate.localeCompare(b.oldestDueDate),
  },
  moneyColumn('d0', '0–30 days', (row) => row.days0To30Paise),
  moneyColumn('d31', '31–60 days', (row) => row.days31To60Paise),
  moneyColumn('d61', '61–90 days', (row) => row.days61To90Paise),
  moneyColumn('d90', 'Over 90 days', (row) => row.days90PlusPaise),
  moneyColumn('toPay', 'To pay', (row) => row.toPayPaise),
];

/** Who I have to pay: suppliers with To pay, by age of the bill date (#102). */
export function PayablesReportView({
  api,
  memory,
}: {
  api: BillingApi;
  memory?: string;
}) {
  const [asOf, setAsOf] = usePageMemory(memory, 'payables.asOf', '');
  const [applied, setApplied] = usePageMemory<{ asOfDate: string | null }>(
    memory,
    'payables.applied',
    { asOfDate: null },
  );
  const { result, error, loading } = useReportResult<
    { asOfDate: string | null },
    PayablesReport
  >((filter) => api.payablesReport(filter), applied);
  return (
    <section className="stock-purchase-report" aria-label="Who I have to pay">
      <ReportHeading
        work="payment-out"
        chip="TO PAY"
        title="Who I have to pay"
        note="Suppliers with To pay (bills + opening To pay − Payment-Out), by age of the bill date."
      />
      <form
        className="card report-filters stock-purchase-filters"
        onSubmit={(event) => {
          event.preventDefault();
          setApplied({ asOfDate: asOf || null });
        }}
      >
        <Field
          label="Age counted to"
          hint={`Blank = today (${displayDate(todayInIndia())})`}
        >
          <input
            type="date"
            value={asOf}
            onChange={(event) => setAsOf(event.target.value)}
          />
        </Field>
        <button type="submit" className="button primary" disabled={loading}>
          {loading ? 'Loading…' : 'Run report'}
        </button>
      </form>
      <ErrorBanner message={error} />
      {loading && <p role="status">Loading To pay…</p>}
      {result && (
        <>
          <section className="report-kpi-grid" aria-label="To pay totals">
            <div className="report-kpi-card payment-out-kpi">
              <span>To pay ({countLabel(result.rows.length, 'supplier')})</span>
              <strong data-testid="payables-total">
                {money(result.toPayPaise)}
              </strong>
            </div>
            <div className="report-kpi-card">
              <span>Over 90 days</span>
              <strong>{money(result.days90PlusPaise)}</strong>
            </div>
          </section>
          <p className="muted">
            Amounts are current. Age counted to {displayDate(result.asOfDate)}.
          </p>
          <ReportTable
            name="Who I have to pay"
            caption="Suppliers with To pay and ageing"
            columns={payableColumns}
            rows={result.rows}
            rowKey={(row) => row.supplierId}
            memory={memory}
            memoryKey="payables"
            empty="Nothing to pay. Every supplier is paid."
            total={{
              label: `Total (${countLabel(result.rows.length, 'supplier')})`,
              cells: {
                d0: totalCell(result.days0To30Paise),
                d31: totalCell(result.days31To60Paise),
                d61: totalCell(result.days61To90Paise),
                d90: totalCell(result.days90PlusPaise),
                toPay: totalCell(result.toPayPaise),
              },
            }}
          />
        </>
      )}
    </section>
  );
}
