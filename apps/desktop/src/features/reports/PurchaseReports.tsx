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
import { Input, Select } from '../../components/FormControls';
import { usePageMemory } from '../../components/pageMemory';
import { ErrorBanner, Field } from '../../components/ui';
import { displayDate, money, rupees, todayInIndia } from '../../lib/money';
import {
  datesText,
  ReportCards,
  ReportFilters,
  ReportPage,
  ReportPartyField,
  ReportShowing,
} from './ReportParts';
import {
  ReportHeading,
  ReportTable,
  type ReportColumn,
  useReportDates,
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

function supplierText(parties: Party[], id: string | null) {
  if (!id) return 'All suppliers';
  return parties.find((party) => party.id === id)?.name ?? 'Selected supplier';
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
    long: true,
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
  const dates = useReportDates(memory, 'purchaseReport');
  const [applied, setApplied] = usePageMemory<PurchaseReportFilter>(
    memory,
    'purchaseReport.applied',
    { supplierId: null, fromDate: null, toDate: null },
  );
  const { result, error, loading } = useReportResult<
    PurchaseReportFilter,
    PurchaseReport
  >((filter) => api.purchaseReport(filter), applied);
  const draft: PurchaseReportFilter = {
    supplierId: supplierId || null,
    ...dates.range,
  };
  const changed =
    draft.supplierId !== applied.supplierId ||
    draft.fromDate !== applied.fromDate ||
    draft.toDate !== applied.toDate;
  return (
    <ReportPage label="Purchase report">
      <ReportHeading
        work="purchase"
        chip="PURCHASE"
        title="Purchase Report"
        note="Active purchase bills by bill date. Cancelled and deleted bills are left out."
      />
      <ReportFilters
        loading={loading}
        problems={dates.problems}
        onRun={() => {
          if (dates.check()) setApplied(draft);
        }}
      >
        <ReportPartyField
          suppliers
          parties={parties}
          value={supplierId}
          onChange={setSupplierId}
        />
        {dates.field}
      </ReportFilters>
      <ErrorBanner message={error} />
      <ReportShowing
        label="Applied purchase filters"
        parts={[
          supplierText(parties, applied.supplierId),
          datesText(applied.fromDate, applied.toDate),
        ]}
        changed={changed}
      />
      {result && (
        <ReportCards
          label="Purchase totals"
          cards={[
            {
              label: `Purchases (${countLabel(result.billCount, 'bill')})`,
              value: money(result.totalPaise),
              testId: 'purchase-report-total',
            },
            {
              label: 'Paid',
              value: money(result.paidPaise),
              tone: 'credit',
            },
            {
              label: 'To pay',
              value: money(result.toPayPaise),
              tone: 'closing',
            },
          ]}
        />
      )}
      <ReportTable
        name="Purchase Report"
        caption="Active purchase bills with totals"
        columns={purchaseColumns}
        rows={result && result.rows}
        rowKey={(row) => row.id}
        memory={memory}
        memoryKey="purchaseReport"
        empty="No purchase bills in these dates."
        loading={loading ? 'Loading purchases…' : null}
        changed={changed}
        total={
          result && {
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
          }
        }
      />
    </ReportPage>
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
    long: true,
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
    long: true,
    cell: (row) =>
      row.source === 'PAID_NOW'
        ? `${row.reference ? `${row.reference} · ` : ''}Paid now`
        : row.reference || '—',
    csv: (row) => row.reference,
  },
  {
    key: 'paidFor',
    label: 'Paid for',
    long: true,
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
  const dates = useReportDates(memory, 'paymentOutReport');
  const [applied, setApplied] = usePageMemory<PaymentOutReportFilter>(
    memory,
    'paymentOutReport.applied',
    { supplierId: null, fromDate: null, toDate: null, method: null },
  );
  const { result, error, loading } = useReportResult<
    PaymentOutReportFilter,
    PaymentOutReport
  >((filter) => api.paymentOutReport(filter), applied);
  const draft: PaymentOutReportFilter = {
    supplierId: supplierId || null,
    ...dates.range,
    method: (method || null) as PaymentOutMethod | null,
  };
  const changed =
    draft.supplierId !== applied.supplierId ||
    draft.method !== applied.method ||
    draft.fromDate !== applied.fromDate ||
    draft.toDate !== applied.toDate;
  return (
    <ReportPage label="Payment-Out report">
      <ReportHeading
        work="payment-out"
        chip="PAYMENT-OUT"
        title="Payment-Out Report"
        note="Active payments to suppliers by date. Reversed payments are left out."
      />
      <ReportFilters
        loading={loading}
        problems={dates.problems}
        onRun={() => {
          if (dates.check()) setApplied(draft);
        }}
      >
        <ReportPartyField
          suppliers
          parties={parties}
          value={supplierId}
          onChange={setSupplierId}
        />
        <Field label="Method">
          <Select
            value={method}
            onChange={(event) => setMethod(event.target.value)}
          >
            <option value="">All methods</option>
            {Object.entries(METHOD_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        {dates.field}
      </ReportFilters>
      <ErrorBanner message={error} />
      <ReportShowing
        label="Applied payment filters"
        parts={[
          supplierText(parties, applied.supplierId),
          applied.method ? METHOD_LABELS[applied.method] : 'All methods',
          datesText(applied.fromDate, applied.toDate),
        ]}
        changed={changed}
      />
      {result && (
        <ReportCards
          label="Payment-Out totals by method"
          cards={[
            {
              label: `Paid (${countLabel(result.paymentCount, 'payment')})`,
              value: money(result.totalPaise),
              testId: 'payment-out-report-total',
            },
            ...result.byMethod.map((entry) => ({
              label: `${METHOD_LABELS[entry.method] ?? entry.method} (${entry.paymentCount})`,
              value: money(entry.amountPaise),
            })),
          ]}
        />
      )}
      <ReportTable
        name="Payment-Out Report"
        caption="Active payments to suppliers"
        columns={paymentColumns}
        rows={result && result.rows}
        rowKey={(row) => row.id}
        memory={memory}
        memoryKey="paymentOutReport"
        empty="No payments in these dates."
        loading={loading ? 'Loading payments…' : null}
        changed={changed}
        total={
          result && {
            label: `Total (${countLabel(result.paymentCount, 'payment')})`,
            cells: { amount: totalCell(result.totalPaise) },
          }
        }
      />
    </ReportPage>
  );
}

const payableColumns: ReportColumn<PayablesRow>[] = [
  {
    key: 'supplier',
    label: 'Supplier',
    long: true,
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
  const changed = (asOf || null) !== applied.asOfDate;
  return (
    <ReportPage label="Who I have to pay">
      <ReportHeading
        work="payment-out"
        chip="TO PAY"
        title="Who I have to pay"
        note="Suppliers with To pay: bills and opening To pay, less Payment-Out. Age is counted from the bill date."
      />
      <ReportFilters
        loading={loading}
        onRun={() => setApplied({ asOfDate: asOf || null })}
      >
        <Field
          label="Age counted to"
          hint={`Empty = today (${displayDate(todayInIndia())})`}
        >
          <Input
            type="date"
            value={asOf}
            onChange={(event) => setAsOf(event.target.value)}
          />
        </Field>
      </ReportFilters>
      <ErrorBanner message={error} />
      {result && (
        <>
          <ReportShowing
            label="Applied To pay filters"
            parts={[
              'Amounts are current',
              `Age counted to ${displayDate(result.asOfDate)}`,
            ]}
            changed={changed}
          />
          <ReportCards
            label="To pay totals"
            cards={[
              {
                label: `To pay (${countLabel(result.rows.length, 'supplier')})`,
                value: money(result.toPayPaise),
                tone: 'closing',
                testId: 'payables-total',
              },
              { label: 'Over 90 days', value: money(result.days90PlusPaise) },
            ]}
          />
        </>
      )}
      <ReportTable
        name="Who I have to pay"
        caption="Suppliers with To pay and its age"
        columns={payableColumns}
        rows={result && result.rows}
        rowKey={(row) => row.supplierId}
        memory={memory}
        memoryKey="payables"
        empty="Nothing to pay. Every supplier is paid."
        loading={loading ? 'Loading To pay…' : null}
        changed={changed}
        total={
          result && {
            label: `Total (${countLabel(result.rows.length, 'supplier')})`,
            cells: {
              d0: totalCell(result.days0To30Paise),
              d31: totalCell(result.days31To60Paise),
              d61: totalCell(result.days61To90Paise),
              d90: totalCell(result.days90PlusPaise),
              toPay: totalCell(result.toPayPaise),
            },
          }
        }
      />
    </ReportPage>
  );
}
