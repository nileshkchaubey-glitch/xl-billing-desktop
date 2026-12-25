import type {
  BillingApi,
  Item,
  ItemStockLedger,
  ItemStockLedgerRow,
  StockCorrection,
  StockCorrectionKind,
  StockSummary,
  StockSummaryRow,
} from '../../../../../packages/contracts';
import { StatusBadge } from '../../components/StatusBadge';
import { DateInput } from '../../components/DateInput';
import { Input, Select } from '../../components/FormControls';
import { usePageMemory } from '../../components/pageMemory';
import { ErrorBanner, Field } from '../../components/ui';
import { displayDate, money, rupees } from '../../lib/money';
import {
  datesText,
  ReportCards,
  ReportFilters,
  ReportItemField,
  ReportPage,
  ReportShowing,
  without,
} from './ReportParts';
import {
  ReportHeading,
  ReportTable,
  type ReportColumn,
  useReportDates,
  useReportResult,
} from './ReportTable';
import {
  compareDecimal,
  countLabel,
  CORRECTION_KINDS,
  loadAllCorrections,
  MOVEMENT_LABELS,
  needsAttention,
  signedMoney,
  STATUS_LABELS,
  stockFlags,
  sumPaise,
  unitCostText,
} from './stockPurchaseReportModel';

const byPaise = (left: string, right: string) => {
  const a = BigInt(left),
    b = BigInt(right);
  return a < b ? -1 : a > b ? 1 : 0;
};

const statusTones: Record<string, 'due' | 'part' | 'paid'> = {
  [STATUS_LABELS.SHORT]: 'due',
  [STATUS_LABELS.LOW]: 'part',
  [STATUS_LABELS.COST_MISSING]: 'part',
  [STATUS_LABELS.OK]: 'paid',
};

const summaryColumns: ReportColumn<StockSummaryRow>[] = [
  {
    key: 'item',
    label: 'Item',
    long: true,
    cell: (row) => (
      <>
        {row.itemName}
        {!row.active && <small className="record-subtitle">Inactive</small>}
      </>
    ),
    csv: (row) => row.itemName,
    compare: (a, b) => a.itemName.localeCompare(b.itemName),
  },
  {
    key: 'qty',
    label: 'Qty',
    numeric: true,
    cell: (row) => `${row.qty} ${row.unit}`,
    csv: (row) => row.qty,
    compare: (a, b) => compareDecimal(a.qty, b.qty),
  },
  {
    key: 'unit',
    label: 'Unit',
    cell: (row) => row.unit,
    csv: (row) => row.unit,
  },
  {
    key: 'cost',
    label: 'Avg cost',
    numeric: true,
    cell: (row) => unitCostText(row.unitCostMillipaise),
    csv: (row) =>
      row.unitCostMillipaise === null
        ? ''
        : unitCostText(row.unitCostMillipaise).replace('₹', ''),
  },
  {
    key: 'value',
    label: 'Stock value',
    numeric: true,
    cell: (row) => money(row.valuePaise),
    csv: (row) => rupees(row.valuePaise),
    compare: (a, b) => byPaise(a.valuePaise, b.valuePaise),
  },
  {
    key: 'min',
    label: 'Min stock',
    numeric: true,
    cell: (row) => row.minStock ?? '—',
    csv: (row) => row.minStock ?? '',
  },
  {
    key: 'status',
    label: 'Status',
    cell: (row) => (
      <span className="stock-status-chips">
        {stockFlags(row).map((flag) => (
          <StatusBadge key={flag} tone={statusTones[flag]}>
            {flag}
          </StatusBadge>
        ))}
      </span>
    ),
    csv: (row) => stockFlags(row).join(' / '),
    compare: (a, b) => a.status.localeCompare(b.status),
  },
];

/**
 * Stock Summary and Low / Short / Cost missing (#102). Every number comes from
 * Rust `stock_summary`; the Total row of the full list equals item stock.
 */
export function StockSummaryReport({
  api,
  attentionOnly = false,
  memory,
  onItemCosts,
}: {
  api: BillingApi;
  attentionOnly?: boolean;
  memory?: string;
  onItemCosts?: () => void;
}) {
  const prefix = attentionOnly ? 'stockAttention' : 'stockSummary';
  const [asOf, setAsOf] = usePageMemory(memory, `${prefix}.asOf`, '');
  const [search, setSearch] = usePageMemory(memory, `${prefix}.search`, '');
  const [status, setStatus] = usePageMemory(memory, `${prefix}.status`, 'ALL');
  const [applied, setApplied] = usePageMemory<{ asOfDate: string | null }>(
    memory,
    `${prefix}.applied`,
    { asOfDate: null },
  );
  const { result, error, loading } = useReportResult<
    { asOfDate: string | null },
    StockSummary
  >((filter) => api.stockSummary(filter), applied);
  const query = search.trim().toLowerCase();
  const rows = (result?.rows ?? []).filter(
    (row) =>
      (!attentionOnly || needsAttention(row)) &&
      (status === 'ALL' ||
        (status === 'SHORT' && row.short) ||
        (status === 'LOW' && row.low) ||
        (status === 'COST_MISSING' && row.costMissing) ||
        (status === 'OK' && !needsAttention(row))) &&
      (!query || row.itemName.toLowerCase().includes(query)),
  );
  const filtered = rows.length !== (result?.rows.length ?? 0);
  // The full list shows Rust's total; a narrowed list adds its own rows exactly.
  const totalValue =
    result && !filtered
      ? result.totalValuePaise
      : sumPaise(rows.map((row) => row.valuePaise));
  const title = attentionOnly ? 'Low / Short / Cost missing' : 'Stock Summary';
  const changed = (asOf || null) !== applied.asOfDate;
  return (
    <ReportPage label={title}>
      <ReportHeading
        work="stock"
        chip="STOCK"
        title={title}
        note={
          attentionOnly
            ? 'Items below zero (Short), at or below their min stock (Low) or without a cost (Cost missing).'
            : 'Qty, average cost and value of every item. Totals equal the stock ledger.'
        }
      />
      <ReportFilters
        loading={loading}
        onRun={() => setApplied({ asOfDate: asOf || null })}
      >
        <Field label="Stock as on" hint="Empty = now">
          <DateInput value={asOf} onChange={setAsOf} />
        </Field>
        <Field label="Find item">
          <Input
            type="search"
            value={search}
            placeholder="Item name"
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Escape' || !search) return;
              event.preventDefault();
              event.stopPropagation();
              setSearch('');
            }}
          />
        </Field>
        <Field label="Status">
          <Select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="ALL">
              {attentionOnly ? 'Short, Low or Cost missing' : 'All statuses'}
            </option>
            <option value="SHORT">{STATUS_LABELS.SHORT}</option>
            <option value="LOW">{STATUS_LABELS.LOW}</option>
            <option value="COST_MISSING">{STATUS_LABELS.COST_MISSING}</option>
            {!attentionOnly && <option value="OK">{STATUS_LABELS.OK}</option>}
          </Select>
        </Field>
      </ReportFilters>
      <ErrorBanner message={error} />
      {result?.startDate && (
        <>
          <ReportShowing
            label="Applied stock filters"
            parts={[
              result.asOfDate
                ? `As on ${displayDate(result.asOfDate)}`
                : 'As on now',
              `Stock started ${displayDate(result.startDate)}`,
            ]}
            changed={changed}
          />
          <ReportCards
            label="Stock summary totals"
            cards={[
              {
                label: 'Stock value',
                value: money(result.totalValuePaise),
                testId: 'stock-total-value',
              },
              { label: 'Short', value: result.shortCount },
              { label: 'Low', value: result.lowCount },
              {
                label: 'Cost missing',
                value: result.costMissingCount,
                // Item costs lists active items as they are now.
                note: onItemCosts &&
                  !result.asOfDate &&
                  result.rows.some((row) => row.active && row.costMissing) && (
                    <button
                      type="button"
                      className="text-button no-print"
                      onClick={onItemCosts}
                    >
                      Fill costs
                    </button>
                  ),
              },
            ]}
          />
        </>
      )}
      {result && !result.startDate ? (
        <p className="card report-empty">
          Stock has not started yet. Save Opening stock first (Items &amp; Stock
          group).
        </p>
      ) : (
        <ReportTable
          name={title}
          caption={`${title}: item, qty, average cost, value, min stock and status`}
          columns={summaryColumns}
          rows={result && rows}
          rowKey={(row) => row.itemId}
          memory={memory}
          memoryKey={prefix}
          empty={
            attentionOnly
              ? 'No item is Short, Low or Cost missing.'
              : 'No items match.'
          }
          loading={loading ? 'Loading stock…' : null}
          changed={changed}
          total={{
            label: `Total (${countLabel(rows.length, 'item')})`,
            cells: {
              value: { content: money(totalValue), csv: rupees(totalValue) },
            },
          }}
        />
      )}
    </ReportPage>
  );
}

const ledgerColumns: ReportColumn<ItemStockLedgerRow>[] = [
  {
    key: 'date',
    label: 'Date',
    cell: (row) => displayDate(row.businessDate),
    csv: (row) => displayDate(row.businessDate),
  },
  {
    key: 'kind',
    label: 'Type',
    cell: (row) => MOVEMENT_LABELS[row.kind] ?? row.kind,
    csv: (row) => MOVEMENT_LABELS[row.kind] ?? row.kind,
  },
  {
    key: 'reference',
    label: 'Reference',
    cell: (row) =>
      CORRECTION_KINDS[row.sourceReference] ?? row.sourceReference ?? '',
    csv: (row) =>
      CORRECTION_KINDS[row.sourceReference] ?? row.sourceReference ?? '',
  },
  {
    key: 'in',
    label: 'In',
    numeric: true,
    cell: (row) => (row.inQty === '0' ? '' : row.inQty),
    csv: (row) => row.inQty,
  },
  {
    key: 'out',
    label: 'Out',
    numeric: true,
    cell: (row) => (row.outQty === '0' ? '' : row.outQty),
    csv: (row) => row.outQty,
  },
  {
    key: 'value',
    label: 'Value change',
    numeric: true,
    cell: (row) => signedMoney(row.valuePaise),
    csv: (row) => rupees(row.valuePaise),
  },
  {
    key: 'balance',
    label: 'Balance qty',
    numeric: true,
    cell: (row) => row.balanceQty,
    csv: (row) => row.balanceQty,
  },
  {
    key: 'balanceValue',
    label: 'Balance value',
    numeric: true,
    cell: (row) => money(row.balanceValuePaise),
    csv: (row) => rupees(row.balanceValuePaise),
  },
  {
    key: 'cost',
    label: 'Cost',
    cell: (row) =>
      row.costStatus === 'EXACT'
        ? 'Exact'
        : row.costStatus === 'ESTIMATED'
          ? 'Estimated'
          : 'Cost missing',
    csv: (row) => row.costStatus,
  },
];

interface LedgerFilter {
  itemId: string;
  fromDate: string | null;
  toDate: string | null;
}

/** One item's stock rows with opening, in, out and a running balance (#102). */
export function ItemStockLedgerReport({
  api,
  items,
  memory,
}: {
  api: BillingApi;
  items: Item[];
  memory?: string;
}) {
  const [itemId, setItemId] = usePageMemory(memory, 'stockLedger.item', '');
  const dates = useReportDates(memory, 'stockLedger');
  const [applied, setApplied] = usePageMemory<LedgerFilter | null>(
    memory,
    'stockLedger.applied',
    null,
  );
  const { result, error, loading } = useReportResult<
    LedgerFilter,
    ItemStockLedger
  >((filter) => api.itemStockLedger(filter), applied);
  const draft: LedgerFilter = { itemId, ...dates.range };
  const changed =
    applied !== null &&
    (draft.itemId !== applied.itemId ||
      draft.fromDate !== applied.fromDate ||
      draft.toDate !== applied.toDate);
  const withUnit = (qty: string) => `${qty} ${result?.unit}`;
  return (
    <ReportPage label="Item stock ledger">
      <ReportHeading
        work="stock"
        chip="STOCK"
        title="Item Stock Ledger"
        note="Every stock row of one item, with in, out and the balance after each row."
      />
      <ReportFilters
        loading={loading}
        problems={dates.problems}
        onRun={() => {
          if (dates.check({ item: itemId ? undefined : 'Choose an item.' }))
            setApplied(draft);
        }}
      >
        <ReportItemField
          onlyOne
          items={items}
          value={itemId}
          problem={dates.problems.item}
          onChange={(id) => {
            setItemId(id);
            dates.setProblems(without('item'));
          }}
        />
        {dates.field}
      </ReportFilters>
      <ErrorBanner message={error} />
      {applied && (
        <ReportShowing
          label="Applied ledger filters"
          parts={[
            result?.itemName ??
              items.find((item) => item.id === applied.itemId)?.name ??
              'Selected item',
            datesText(applied.fromDate, applied.toDate),
          ]}
          changed={changed}
        />
      )}
      {result && (
        <ReportCards
          label="Item stock ledger totals"
          cards={[
            {
              label: 'Opening',
              value: withUnit(result.openingQty),
              note: money(result.openingValuePaise),
            },
            {
              label: 'In',
              value: withUnit(result.inQty),
              note: money(result.inValuePaise),
            },
            {
              label: 'Out',
              value: withUnit(result.outQty),
              note: money(result.outValuePaise),
            },
            {
              label: 'Closing',
              value: withUnit(result.closingQty),
              note: money(result.closingValuePaise),
              testId: 'ledger-closing',
            },
          ]}
        />
      )}
      {applied && (
        <ReportTable
          name={result ? `Stock ledger ${result.itemName}` : 'Stock ledger'}
          caption={`Stock rows of ${result?.itemName ?? 'one item'}`}
          columns={ledgerColumns}
          rows={result && result.rows}
          rowKey={(row) => row.id}
          memory={memory}
          memoryKey="stockLedger"
          empty={
            result?.startDate
              ? 'No stock rows in these dates.'
              : 'Stock has not started yet.'
          }
          loading={loading ? 'Loading stock rows…' : null}
          changed={changed}
          total={
            result && {
              label: `Total (${countLabel(result.rows.length, 'row')})`,
              cells: {
                in: { content: result.inQty, csv: result.inQty },
                out: { content: result.outQty, csv: result.outQty },
                balance: { content: result.closingQty, csv: result.closingQty },
                balanceValue: {
                  content: money(result.closingValuePaise),
                  csv: rupees(result.closingValuePaise),
                },
              },
            }
          }
        />
      )}
    </ReportPage>
  );
}

const correctionColumns: ReportColumn<StockCorrection>[] = [
  {
    key: 'date',
    label: 'Date',
    cell: (row) => displayDate(row.businessDate),
    csv: (row) => displayDate(row.businessDate),
    compare: (a, b) => a.businessDate.localeCompare(b.businessDate),
  },
  {
    key: 'kind',
    label: 'Number / kind',
    cell: (row) =>
      `${row.number ? `${row.number} · ` : ''}${CORRECTION_KINDS[row.kind] ?? row.kind}`,
    csv: (row) =>
      `${row.number ? `${row.number} · ` : ''}${CORRECTION_KINDS[row.kind] ?? row.kind}`,
  },
  {
    key: 'reason',
    label: 'Reason',
    long: true,
    cell: (row) => row.reason,
    csv: (row) => row.reason,
  },
  {
    key: 'items',
    label: 'Items',
    long: true,
    cell: (row) =>
      row.lines.length === 1
        ? row.lines[0].itemName
        : `${row.lines.length} items`,
    csv: (row) => row.lines.map((line) => line.itemName).join('; '),
  },
  {
    key: 'value',
    label: 'Value change',
    numeric: true,
    cell: (row) => signedMoney(row.valueChangePaise),
    csv: (row) => rupees(row.valueChangePaise),
    compare: (a, b) => byPaise(a.valueChangePaise, b.valueChangePaise),
  },
];

interface CorrectionFilter {
  kind: StockCorrectionKind | null;
  fromDate: string | null;
  toDate: string | null;
}

/** Saved stock corrections in a date range with their value change (#102). */
export function StockCorrectionsReport({
  api,
  memory,
}: {
  api: BillingApi;
  memory?: string;
}) {
  const [kind, setKind] = usePageMemory(memory, 'stockCorrections.kind', '');
  const dates = useReportDates(memory, 'stockCorrections');
  const [applied, setApplied] = usePageMemory<CorrectionFilter>(
    memory,
    'stockCorrections.applied',
    { kind: null, fromDate: null, toDate: null },
  );
  const { result, error, loading } = useReportResult(
    (filter: CorrectionFilter) => loadAllCorrections(api, filter),
    applied,
  );
  const draft: CorrectionFilter = {
    kind: (kind || null) as StockCorrectionKind | null,
    ...dates.range,
  };
  const changed =
    draft.kind !== applied.kind ||
    draft.fromDate !== applied.fromDate ||
    draft.toDate !== applied.toDate;
  const rows = result ?? [];
  const total = sumPaise(rows.map((row) => row.valueChangePaise));
  return (
    <ReportPage label="Stock corrections list">
      <ReportHeading
        work="stock"
        chip="STOCK"
        title="Stock corrections"
        note="Opening stock, Adjust stock, Stock count and Fix cost, newest first."
      />
      <ReportFilters
        loading={loading}
        problems={dates.problems}
        onRun={() => {
          if (dates.check()) setApplied(draft);
        }}
      >
        <Field label="Kind">
          <Select
            value={kind}
            onChange={(event) => setKind(event.target.value)}
          >
            <option value="">All kinds</option>
            {Object.entries(CORRECTION_KINDS).map(([value, label]) => (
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
        label="Applied correction filters"
        parts={[
          applied.kind ? CORRECTION_KINDS[applied.kind] : 'All kinds',
          datesText(applied.fromDate, applied.toDate),
        ]}
        changed={changed}
      />
      <ReportTable
        name="Stock corrections"
        caption="Saved stock corrections with value change"
        columns={correctionColumns}
        rows={result}
        rowKey={(row) => row.id}
        memory={memory}
        memoryKey="stockCorrections"
        empty="No stock corrections in these dates."
        loading={loading ? 'Loading corrections…' : null}
        changed={changed}
        total={{
          label: `Total (${countLabel(rows.length, 'correction')})`,
          cells: {
            value: { content: signedMoney(total), csv: rupees(total) },
          },
        }}
      />
    </ReportPage>
  );
}
