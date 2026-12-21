import { useState } from 'react';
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
import { usePageMemory } from '../../components/pageMemory';
import { ErrorBanner, Field } from '../../components/ui';
import { displayDate, money, rupees } from '../../lib/money';
import { matchingReportItems } from './reportFilters';
import {
  DatePresetButtons,
  ReportHeading,
  ReportTable,
  type ReportColumn,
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

function statusTone(row: StockSummaryRow) {
  return row.short
    ? 'warning'
    : row.low || row.costMissing
      ? 'info'
      : 'success';
}

const summaryColumns: ReportColumn<StockSummaryRow>[] = [
  {
    key: 'item',
    label: 'Item',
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
          <StatusBadge key={flag} tone={statusTone(row)}>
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
}: {
  api: BillingApi;
  attentionOnly?: boolean;
  memory?: string;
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
  return (
    <section className="stock-purchase-report" aria-label={title}>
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
      <form
        className="card report-filters stock-purchase-filters"
        onSubmit={(event) => {
          event.preventDefault();
          setApplied({ asOfDate: asOf || null });
        }}
      >
        <Field label="Stock as on" hint="Blank = now">
          <input
            type="date"
            value={asOf}
            onChange={(event) => setAsOf(event.target.value)}
          />
        </Field>
        <Field label="Find item">
          <input
            type="search"
            value={search}
            placeholder="Item name"
            onChange={(event) => setSearch(event.target.value)}
          />
        </Field>
        <Field label="Status">
          <select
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
          </select>
        </Field>
        <button type="submit" className="button primary" disabled={loading}>
          {loading ? 'Loading…' : 'Run report'}
        </button>
      </form>
      <ErrorBanner message={error} />
      {loading && <p role="status">Loading stock…</p>}
      {result && !result.startDate && (
        <p className="settings-card muted">
          Stock has not started yet. Save Opening stock first (Items &amp; Stock
          group).
        </p>
      )}
      {result?.startDate && (
        <>
          <section
            className="report-kpi-grid"
            aria-label="Stock summary totals"
          >
            <div className="report-kpi-card stock-kpi">
              <span>Stock value</span>
              <strong data-testid="stock-total-value">
                {money(result.totalValuePaise)}
              </strong>
            </div>
            <div className="report-kpi-card">
              <span>Short</span>
              <strong>{result.shortCount}</strong>
            </div>
            <div className="report-kpi-card">
              <span>Low</span>
              <strong>{result.lowCount}</strong>
            </div>
            <div className="report-kpi-card">
              <span>Cost missing</span>
              <strong>{result.costMissingCount}</strong>
            </div>
          </section>
          <p className="muted">
            Stock started {displayDate(result.startDate)} ·{' '}
            {result.asOfDate
              ? `As on ${displayDate(result.asOfDate)}`
              : 'As on now'}
          </p>
          <ReportTable
            name={title}
            caption={`${title}: item, qty, average cost, value, min stock and status`}
            columns={summaryColumns}
            rows={rows}
            rowKey={(row) => row.itemId}
            memory={memory}
            memoryKey={prefix}
            empty={
              attentionOnly
                ? 'No item is Short, Low or Cost missing.'
                : 'No items match.'
            }
            total={{
              label: `Total (${countLabel(rows.length, 'item')})`,
              cells: {
                value: {
                  content: money(totalValue),
                  csv: rupees(totalValue),
                },
              },
            }}
          />
        </>
      )}
    </section>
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
  const [itemSearch, setItemSearch] = usePageMemory(
    memory,
    'stockLedger.search',
    '',
  );
  const [from, setFrom] = usePageMemory(memory, 'stockLedger.from', '');
  const [to, setTo] = usePageMemory(memory, 'stockLedger.to', '');
  const [formError, setFormError] = useState<string | null>(null);
  const [applied, setApplied] = usePageMemory<{
    itemId: string;
    fromDate: string | null;
    toDate: string | null;
  } | null>(memory, 'stockLedger.applied', null);
  const { result, error, loading } = useReportResult<
    { itemId: string; fromDate: string | null; toDate: string | null },
    ItemStockLedger
  >((filter) => api.itemStockLedger(filter), applied);
  const visible = matchingReportItems(items, itemSearch, itemId);
  return (
    <section className="stock-purchase-report" aria-label="Item stock ledger">
      <ReportHeading
        work="stock"
        chip="STOCK"
        title="Item Stock Ledger"
        note="Every stock row of one item with in, out and a running balance by date."
      />
      <form
        className="card report-filters stock-purchase-filters"
        onSubmit={(event) => {
          event.preventDefault();
          if (!itemId) {
            setFormError('Select an item');
            return;
          }
          if (from && to && from > to) {
            setFormError('From date must be on or before To date');
            return;
          }
          setFormError(null);
          setApplied({ itemId, fromDate: from || null, toDate: to || null });
        }}
      >
        <Field label="Find item">
          <input
            type="search"
            value={itemSearch}
            placeholder="Item name, brand or packing"
            onChange={(event) => setItemSearch(event.target.value)}
          />
        </Field>
        <Field label="Item">
          <select
            value={itemId}
            onChange={(event) => setItemId(event.target.value)}
          >
            <option value="">Select an item</option>
            {visible.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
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
      {loading && <p role="status">Loading stock rows…</p>}
      {result && (
        <>
          <section
            className="report-kpi-grid"
            aria-label="Item stock ledger totals"
          >
            <div className="report-kpi-card">
              <span>Opening</span>
              <strong>
                {result.openingQty} {result.unit}
              </strong>
              <small>{money(result.openingValuePaise)}</small>
            </div>
            <div className="report-kpi-card">
              <span>In</span>
              <strong>
                {result.inQty} {result.unit}
              </strong>
              <small>{money(result.inValuePaise)}</small>
            </div>
            <div className="report-kpi-card">
              <span>Out</span>
              <strong>
                {result.outQty} {result.unit}
              </strong>
              <small>{money(result.outValuePaise)}</small>
            </div>
            <div className="report-kpi-card stock-kpi">
              <span>Closing</span>
              <strong data-testid="ledger-closing">
                {result.closingQty} {result.unit}
              </strong>
              <small>{money(result.closingValuePaise)}</small>
            </div>
          </section>
          <ReportTable
            name={`Stock ledger ${result.itemName}`}
            caption={`Stock rows of ${result.itemName}`}
            columns={ledgerColumns}
            rows={result.rows}
            rowKey={(row) => row.id}
            memory={memory}
            memoryKey="stockLedger"
            empty={
              result.startDate
                ? 'No stock rows in these dates.'
                : 'Stock has not started yet.'
            }
            total={{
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
            }}
          />
        </>
      )}
    </section>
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
    cell: (row) => row.reason,
    csv: (row) => row.reason,
  },
  {
    key: 'items',
    label: 'Items',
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

/** Saved stock corrections in a date range with their value change (#102). */
export function StockCorrectionsReport({
  api,
  memory,
}: {
  api: BillingApi;
  memory?: string;
}) {
  const [kind, setKind] = usePageMemory(memory, 'stockCorrections.kind', '');
  const [from, setFrom] = usePageMemory(memory, 'stockCorrections.from', '');
  const [to, setTo] = usePageMemory(memory, 'stockCorrections.to', '');
  const [formError, setFormError] = useState<string | null>(null);
  const [applied, setApplied] = usePageMemory<{
    kind: string | null;
    fromDate: string | null;
    toDate: string | null;
  }>(memory, 'stockCorrections.applied', {
    kind: null,
    fromDate: null,
    toDate: null,
  });
  const { result, error, loading } = useReportResult(
    (filter: {
      kind: string | null;
      fromDate: string | null;
      toDate: string | null;
    }) =>
      loadAllCorrections(api, {
        kind: filter.kind as StockCorrectionKind | null,
        fromDate: filter.fromDate,
        toDate: filter.toDate,
      }),
    applied,
  );
  const rows = result ?? [];
  const total = sumPaise(rows.map((row) => row.valueChangePaise));
  return (
    <section
      className="stock-purchase-report"
      aria-label="Stock corrections list"
    >
      <ReportHeading
        work="stock"
        chip="STOCK"
        title="Stock corrections"
        note="Opening stock, Adjust stock, Stock count and Fix cost, newest first. Value change shows in Profit as Stock corrections."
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
            kind: kind || null,
            fromDate: from || null,
            toDate: to || null,
          });
        }}
      >
        <Field label="Kind">
          <select
            value={kind}
            onChange={(event) => setKind(event.target.value)}
          >
            <option value="">All kinds</option>
            {Object.entries(CORRECTION_KINDS).map(([value, label]) => (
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
      {loading && <p role="status">Loading corrections…</p>}
      {result && (
        <ReportTable
          name="Stock corrections"
          caption="Saved stock corrections with value change"
          columns={correctionColumns}
          rows={rows}
          rowKey={(row) => row.id}
          memory={memory}
          memoryKey="stockCorrections"
          empty="No stock corrections in these dates."
          total={{
            label: `Total (${countLabel(rows.length, 'correction')})`,
            cells: {
              value: { content: signedMoney(total), csv: rupees(total) },
            },
          }}
        />
      )}
    </section>
  );
}
