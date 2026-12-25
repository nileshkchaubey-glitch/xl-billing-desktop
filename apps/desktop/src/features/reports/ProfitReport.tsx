import { useMemo, type ReactNode } from 'react';
import type {
  BillingApi,
  BillProfit,
  ProfitFilter,
  ProfitGroup,
  ProfitReport as Report,
  ProfitRow,
} from '../../../../../packages/contracts';
import { Select } from '../../components/FormControls';
import { usePageMemory } from '../../components/pageMemory';
import { ROW_FOCUS } from '../../components/register/rowKeyboard';
import { StatusBadge } from '../../components/StatusBadge';
import { ErrorBanner, Field } from '../../components/ui';
import { displayDate, money, rupees, todayInIndia } from '../../lib/money';
import { dateRange } from './reportFilters';
import {
  datesText,
  ReportCards,
  ReportFilters,
  ReportPage,
  ReportShowing,
} from './ReportParts';
import {
  ReportHeading,
  ReportTable,
  useReportDates,
  useReportResult,
  type ReportColumn,
  type ReportSumLine,
  type ReportTotal,
} from './ReportTable';
import { countLabel, sumPaise } from './stockPurchaseReportModel';

/** Profit of one bill, or of one party, item or month. All sums are Rust's. */
interface Row {
  id: string;
  /** Party of the bill, or the name of the group. */
  name: string;
  /** Bill date, or YYYY-MM of a month. */
  date: string;
  /** Place in Rust's order, oldest saved first. */
  place: number;
  number: string;
  /** Null when no bill of a group is counted. */
  sale: string | null;
  /** Null while a cost is missing. */
  cost: string | null;
  profit: string | null;
  percent: string | null;
  bills: number;
  counted: number;
  estimated: boolean;
  missing: string[];
}

const fromBill = (bill: BillProfit, place: number): Row => ({
  id: bill.invoiceId,
  name: bill.partyName,
  date: bill.invoiceDate,
  place,
  number: bill.invoiceNumber,
  sale: bill.salePaise,
  cost: bill.costPaise,
  profit: bill.profitPaise,
  percent: bill.percentOfSale,
  bills: 1,
  counted: bill.profitPaise === null ? 0 : 1,
  estimated: bill.status === 'ESTIMATED',
  missing: bill.missingItems.map((item) => item.itemName),
});

const fromGroup = (row: ProfitRow, place: number): Row => {
  const known = row.countedCount > 0;
  return {
    id: row.id,
    name: row.name,
    date: row.id,
    place,
    number: '',
    sale: known ? row.salePaise : null,
    cost: known ? row.costPaise : null,
    profit: known ? row.profitPaise : null,
    percent: row.percentOfSale,
    bills: row.billCount,
    counted: row.countedCount,
    estimated: row.estimatedCount > 0,
    missing: [],
  };
};

const isLoss = (row: Row) => row.profit !== null && BigInt(row.profit) < 0n;
const text = (left: string, right: string) =>
  left.localeCompare(right, undefined, { numeric: true });

/** A loss is red and has its minus sign. */
function signed(paise: string) {
  return BigInt(paise) < 0n ? (
    <span className="report-loss">{money(paise)}</span>
  ) : (
    money(paise)
  );
}

function moneyColumn(
  key: 'sale' | 'cost' | 'profit',
  label: string,
): ReportColumn<Row> {
  return {
    key,
    label,
    numeric: true,
    cell: (row) => (row[key] === null ? '—' : signed(row[key])),
    csv: (row) => (row[key] === null ? '' : rupees(row[key])),
    blank: (row) => row[key] === null,
    compare: (a, b) => {
      const left = BigInt(a[key] ?? 0),
        right = BigInt(b[key] ?? 0);
      return left < right ? -1 : left > right ? 1 : 0;
    },
  };
}

function statusText(row: Row) {
  if (row.missing.length) return 'Cost missing';
  if (!row.counted) return 'Not counted';
  return row.estimated ? 'Estimated' : 'Exact';
}

const amounts: ReportColumn<Row>[] = [
  moneyColumn('sale', 'Sale'),
  {
    ...moneyColumn('cost', 'Cost'),
    // What the cost is stands beside it, so every column fits the screen.
    cell: (row) =>
      row.cost === null ? (
        <span title={row.missing.join(', ') || undefined}>
          <StatusBadge tone="part">{statusText(row)}</StatusBadge>
        </span>
      ) : (
        <>
          {row.estimated && <small>Estimated</small>}
          {money(row.cost)}
        </>
      ),
  },
  moneyColumn('profit', 'Profit'),
  {
    key: 'percent',
    label: '% of sale',
    numeric: true,
    cell: (row) => (row.percent === null ? '—' : `${row.percent}%`),
    csv: (row) => row.percent ?? '',
    blank: (row) => row.percent === null,
    compare: (a, b) => Number(a.percent) - Number(b.percent),
  },
];

/** Only in the CSV: exact or estimated, and the items without a cost. */
const costIs = {
  label: 'Cost is',
  csv: (row: Row) => [statusText(row), ...row.missing].join(' · '),
};

const nameColumn = (label: string): ReportColumn<Row> => ({
  key: 'name',
  label,
  long: true,
  cell: (row) => row.name,
  csv: (row) => row.name,
  compare: (a, b) => text(a.name, b.name),
});

const dateColumn = (label: string): ReportColumn<Row> => ({
  key: 'date',
  label,
  cell: (row) => displayDate(row.date),
  csv: (row) => displayDate(row.date),
  // The bills of one day stand in the order they were saved.
  compare: (a, b) => a.date.localeCompare(b.date) || a.place - b.place,
});

const billColumns = (open?: (id: string) => void): ReportColumn<Row>[] => [
  dateColumn('Bill date'),
  {
    key: 'number',
    label: 'Bill no.',
    cell: (row) =>
      open ? (
        <button
          type="button"
          className="invoice-link"
          {...{ [ROW_FOCUS]: '' }}
          onClick={() => open(row.id)}
        >
          {row.number}
        </button>
      ) : (
        row.number
      ),
    csv: (row) => row.number,
    compare: (a, b) => text(a.number, b.number),
  },
  nameColumn('Party'),
  ...amounts,
];

const groupColumns = (first: ReportColumn<Row>): ReportColumn<Row>[] => [
  first,
  {
    key: 'bills',
    label: 'Bills counted',
    numeric: true,
    cell: (row) =>
      row.counted === row.bills ? row.bills : `${row.counted} of ${row.bills}`,
    csv: (row) => `${row.counted} of ${row.bills}`,
    compare: (a, b) => a.bills - b.bills,
  },
  ...amounts,
];

const views = {
  BILL: {
    title: 'Bill wise Profit',
    one: 'bill',
    all: 'All bills',
    missing: 'Cost missing',
    columns: billColumns,
    firstSort: { field: 'date', descending: true },
  },
  ITEM: {
    title: 'Item wise Profit',
    one: 'item',
    all: 'All items',
    missing: 'Not fully counted',
    columns: () => groupColumns(nameColumn('Item')),
    firstSort: { field: 'profit', descending: true },
  },
  PARTY: {
    title: 'Party wise Profit',
    one: 'party',
    all: 'All parties',
    missing: 'Not fully counted',
    columns: () => groupColumns(nameColumn('Party')),
    firstSort: { field: 'profit', descending: true },
  },
  MONTH: {
    title: 'Month wise Profit',
    one: 'month',
    all: 'All months',
    missing: 'Not fully counted',
    columns: () => groupColumns(dateColumn('Month')),
    firstSort: { field: 'date', descending: true },
  },
} satisfies Record<ProfitGroup, unknown>;

type Show = 'ALL' | 'LOSS' | 'MISSING';

const rowsLabel = (count: number, one: string) =>
  one === 'party' && count !== 1 ? `${count} parties` : countLabel(count, one);

/** What changes the profit of the period but belongs to no bill (FIN-20). */
function periodLines(report: Report): ReportSumLine[] {
  const line = (label: string, paise: string, content?: ReactNode) => ({
    key: label,
    label,
    content: content ?? signed(paise),
    csv: rupees(paise),
  });
  const extra = [
    line(
      'Stock cost adjustments (from purchases)',
      report.stockCostAdjustmentsPaise,
    ),
    line(
      'Stock corrections (count, adjust, fix cost)',
      report.stockCorrectionsPaise,
    ),
    line('Freight and charges of old purchases', report.purchaseChargesPaise),
    line('Discounts of old purchases', report.purchaseDiscountsPaise),
  ].filter(({ csv }) => csv !== '0.00');
  if (!extra.length) return [];
  return [
    line('Profit of all counted bills', report.profitPaise),
    ...extra,
    line('Profit after these', report.profitAfterPaise),
  ];
}

/**
 * Profit report (#105): by bill, item, party or month. Rust gives every row
 * and sum; the sums are the same in all four. The dates stay when another one
 * of the four is chosen.
 */
export function ProfitReport({
  api,
  group,
  onOpenInvoice,
  onItemCosts,
  memory,
}: {
  api: BillingApi;
  group: ProfitGroup;
  onOpenInvoice?: (id: string) => void;
  /** Item costs with only the items that need a cost. */
  onItemCosts?: () => void;
  memory?: string;
}) {
  const view = views[group];
  // The dates are kept for the day: on the next one "This month" starts anew.
  const today = todayInIndia();
  const kept = `profitReport.${today}`;
  const dates = useReportDates(memory, kept, dateRange('this-month', today));
  const [applied, setApplied] = usePageMemory(
    memory,
    `${kept}.applied`,
    dates.range,
  );
  const [show, setShow] = usePageMemory<Show>(
    memory,
    `profitReport.${group}.show`,
    'ALL',
  );
  const filter = useMemo<ProfitFilter>(
    () => ({ ...applied, group }),
    [applied, group],
  );
  const { result, error, loading } = useReportResult<ProfitFilter, Report>(
    (wanted) => api.profitReport(wanted),
    filter,
  );
  const all = useMemo(
    () =>
      result &&
      (group === 'BILL'
        ? // Old records have no cost; the newest saved bill of a day is first.
          result.bills
            .filter((bill) => bill.status !== 'IMPORTED')
            .map(fromBill)
            .reverse()
        : result.rows.map(fromGroup)),
    [result, group],
  );
  const rows = useMemo(
    () =>
      all &&
      (show === 'LOSS'
        ? all.filter(isLoss)
        : show === 'MISSING'
          ? all.filter((row) => row.counted < row.bills)
          : all),
    [all, show],
  );
  const columns = useMemo(
    () => view.columns(onOpenInvoice),
    [view, onOpenInvoice],
  );
  const changed =
    dates.range.fromDate !== applied.fromDate ||
    dates.range.toDate !== applied.toDate;
  const showText =
    show === 'LOSS'
      ? 'Loss only'
      : show === 'MISSING'
        ? view.missing
        : view.all;

  // The full list has Rust's total. A shorter one adds its own rows exactly.
  const total = (): ReportTotal | null => {
    if (!result || !rows?.length) return null;
    const cell = (paise: string) => ({
      content: signed(paise),
      csv: rupees(paise),
    });
    if (show !== 'ALL') {
      const counted = rows.filter((row) => row.counted > 0);
      // Nothing counted has no total, never one of ₹0.
      if (!counted.length) return null;
      const sum = (key: 'sale' | 'cost' | 'profit') =>
        cell(sumPaise(counted.map((row) => row[key]!)));
      return {
        label: `Total (${
          counted.length < rows.length ? `${counted.length} of ` : ''
        }${rowsLabel(rows.length, view.one)})`,
        cells: {
          sale: sum('sale'),
          cost: sum('cost'),
          profit: sum('profit'),
        },
      };
    }
    return {
      label: `Total (${countLabel(result.countedCount, 'bill')})`,
      cells: {
        sale: cell(result.salePaise),
        cost: cell(result.costPaise),
        profit: cell(result.profitPaise),
        percent: {
          content:
            result.percentOfSale === null ? '—' : `${result.percentOfSale}%`,
          csv: result.percentOfSale ?? '',
        },
      },
    };
  };
  const needCost =
    result && result.needCostCount > 0
      ? `${countLabel(result.needCostCount, 'bill')} ${result.needCostCount === 1 ? 'needs' : 'need'} a cost`
      : null;

  return (
    <ReportPage label={view.title}>
      <ReportHeading
        work="profit"
        chip="PROFIT"
        title={view.title}
        note="Profit on goods. Shop expenses are not included."
      />
      <ReportFilters
        loading={loading}
        problems={dates.problems}
        onRun={() => {
          if (dates.check()) setApplied(dates.range);
        }}
      >
        {dates.field}
        <Field label="Show">
          <Select
            value={show}
            onChange={(event) => setShow(event.target.value as Show)}
          >
            <option value="ALL">{view.all}</option>
            <option value="LOSS">Loss only</option>
            <option value="MISSING">{view.missing}</option>
          </Select>
        </Field>
      </ReportFilters>
      <ErrorBanner message={error} />
      <ReportShowing
        label="Applied profit filters"
        parts={[datesText(applied.fromDate, applied.toDate), showText]}
        changed={changed}
      />
      {result && (
        <ReportCards
          label="Profit totals"
          cards={[
            {
              label: 'Profit',
              value: money(result.profitPaise),
              note:
                result.percentOfSale !== null &&
                `${result.percentOfSale}% of sale`,
              tone:
                result.profitPaise === '0'
                  ? undefined
                  : result.profitPaise.startsWith('-')
                    ? 'closing'
                    : 'credit',
              testId: 'profit-total',
            },
            {
              label: 'Sale',
              value: money(result.salePaise),
              note: needCost && 'Only the counted bills',
            },
            {
              label: 'Cost',
              value: money(result.costPaise),
              note:
                result.estimatedCount > 0 &&
                `Estimated in ${countLabel(result.estimatedCount, 'bill')}`,
            },
            {
              label: 'Bills counted',
              value: `${result.countedCount} of ${result.billCount}`,
              note:
                needCost &&
                (onItemCosts ? (
                  <button
                    type="button"
                    className="text-button no-print"
                    onClick={onItemCosts}
                  >
                    {needCost}
                  </button>
                ) : (
                  needCost
                )),
              testId: 'profit-counted',
            },
          ]}
        />
      )}
      <ReportTable
        name={view.title}
        caption={`${view.title}: sale, cost, profit and % of sale`}
        columns={columns}
        csvExtra={costIs}
        rows={rows}
        rowKey={(row) => row.id}
        memory={memory}
        memoryKey={`profitReport.${group}`}
        firstSort={view.firstSort}
        pages={{
          noun: view.one === 'party' ? 'parties' : `${view.one}s`,
          of: `${applied.fromDate} ${applied.toDate} ${show}`,
        }}
        empty={
          show === 'LOSS'
            ? 'No loss in these dates.'
            : show === 'MISSING'
              ? 'Every bill in these dates is counted.'
              : 'No bills in these dates.'
        }
        loading={loading ? 'Loading profit…' : null}
        changed={changed}
        total={total()}
        sum={
          result
            ? {
                label: 'Profit after stock and old purchases',
                column: 'profit',
                lines: periodLines(result),
              }
            : undefined
        }
      />
      {result && result.importedCount > 0 && (
        <p className="report-note">
          {countLabel(result.importedCount, 'old record')} not counted: old
          records have no cost.
        </p>
      )}
    </ReportPage>
  );
}
