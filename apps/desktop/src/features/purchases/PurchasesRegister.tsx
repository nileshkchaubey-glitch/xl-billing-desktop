import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type {
  BillingApi,
  PurchaseSummary,
} from '../../../../../packages/contracts';
import { EmptyState } from '../../components/EmptyState';
import { Icon } from '../../components/Icon';
import { PageHeader } from '../../components/PageHeader';
import { StatusBadge } from '../../components/StatusBadge';
import { usePageMemory } from '../../components/pageMemory';
import { ErrorBanner } from '../../components/ui';
import {
  AmountColumnFilter,
  ChoiceColumnFilter,
  TextColumnFilter,
} from '../../components/register/ColumnFilter';
import {
  amountMatches,
  textMatches,
  type AmountRange,
} from '../../components/register/columnFilters';
import {
  ColumnResizeHandle,
  useSessionColumnWidths,
} from '../../components/register/columnResize';
import {
  CUSTOM_DATES,
  useRegisterDateRange,
} from '../../components/register/dateRange';
import {
  RegisterExport,
  useRegisterPrint,
} from '../../components/register/RegisterExport';
import { RegisterTotalRow } from '../../components/register/RegisterTotalRow';
import {
  focusFirstRow,
  registerRowKeys,
  ROW_FOCUS,
} from '../../components/register/rowKeyboard';
import {
  nextSort,
  SortHeader,
  type RegisterSort,
} from '../../components/register/SortHeader';
import { displayDate, errorMessage, money } from '../../lib/money';
import {
  activeTotals,
  itemCountLabel,
  loadAllPurchases,
  matchesPurchaseSearch,
  purchaseExportRows,
  purchaseState,
  purchaseStateTone,
  type PurchaseState,
} from './purchaseRegisterModel';

const PAGE_SIZE = 25;
const TABLE_ID = 'purchase-register-table';

type SortField = 'DATE' | 'NUMBER' | 'BILL_NO' | 'SUPPLIER' | 'ITEMS' | 'TOTAL';
type StatusFilter = 'ALL' | PurchaseState;

const columns = {
  date: { label: 'Date', min: 96, max: 220 },
  number: { label: 'Our no.', min: 150, max: 320 },
  billNo: { label: 'Supplier bill no.', min: 120, max: 320 },
  supplier: { label: 'Supplier', min: 160, max: 480 },
  items: { label: 'Items', min: 80, max: 200 },
  total: { label: 'Total', min: 120, max: 280 },
  status: { label: 'Status', min: 110, max: 220 },
  actions: { label: 'Action', min: 80, max: 200 },
};
type Column = keyof typeof columns;

const statusOptions: [StatusFilter, string][] = [
  ['ALL', 'All statuses'],
  ['Active', 'Active'],
  ['Cancelled', 'Cancelled'],
  ['In bin', 'In bin'],
];

function comparePurchases(
  left: PurchaseSummary,
  right: PurchaseSummary,
  field: SortField,
) {
  if (field === 'NUMBER')
    return left.purchaseNumber.localeCompare(right.purchaseNumber, undefined, {
      numeric: true,
    });
  if (field === 'BILL_NO')
    return (left.supplierBillNo ?? '').localeCompare(
      right.supplierBillNo ?? '',
      undefined,
      { numeric: true },
    );
  if (field === 'SUPPLIER')
    return left.supplierName.localeCompare(right.supplierName);
  if (field === 'DATE') return left.billDate.localeCompare(right.billDate);
  if (field === 'ITEMS') return left.lineCount - right.lineCount;
  // Exact integer order, even above Number.MAX_SAFE_INTEGER.
  const a = BigInt(left.totalPaise),
    b = BigInt(right.totalPaise);
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Purchases register (#99): every purchase bill with the shared register
 * tools (sort, column filters, date range, pinned total row, CSV and print,
 * row keys). Filters, sort and page stay while the app is open.
 */
export function PurchasesRegister({
  api,
  onOpenPurchase,
  onNewPurchase,
  memoryPage = 'purchases',
}: {
  api: BillingApi;
  onOpenPurchase: (id: string) => void;
  onNewPurchase: () => void;
  memoryPage?: string;
}) {
  const memory = memoryPage;
  const [records, setRecords] = useState<PurchaseSummary[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [search, setSearch] = usePageMemory(memory, 'search', '');
  const [status, setStatus] = usePageMemory<StatusFilter>(
    memory,
    'status',
    'ALL',
  );
  const [textFilters, setTextFilters] = usePageMemory(memory, 'text', {
    number: '',
    billNo: '',
    supplier: '',
  });
  const [amountFilter, setAmountFilter] = usePageMemory<
    AmountRange | undefined
  >(memory, 'amount', undefined);
  const [page, setPage] = usePageMemory(memory, 'page', 0);
  const dates = useRegisterDateRange(() => setPage(0), memory);
  const [sort, setSort] = usePageMemory<RegisterSort<SortField>>(
    memory,
    'sort',
    { field: 'DATE', descending: true },
  );
  // The bill opened last gets focus again when the list comes back.
  const [lastOpened, setLastOpened] = usePageMemory<string | null>(
    memory,
    'lastPurchase',
    null,
  );
  const [exportError, setExportError] = useState<string | null>(null);
  const { printing, startPrint } = useRegisterPrint(setExportError);
  const tableRef = useRef<HTMLTableElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const columnWidths = useSessionColumnWidths('purchases', columns, tableRef);

  useEffect(() => {
    let active = true;
    setLoadError(null);
    loadAllPurchases(api)
      .then((rows) => {
        if (active) setRecords(rows);
      })
      .catch((cause) => {
        if (active) {
          setRecords([]);
          setLoadError(errorMessage(cause));
        }
      });
    return () => {
      active = false;
    };
  }, [api, refresh]);

  // Back from a purchase: focus its row again, once.
  const restored = useRef(false);
  useEffect(() => {
    if (!records || restored.current) return;
    restored.current = true;
    if (!lastOpened) return;
    const row = tableRef.current?.querySelector<HTMLElement>(
      `tr[data-purchase-id="${CSS.escape(lastOpened)}"] [${ROW_FOCUS}]`,
    );
    setLastOpened(null);
    if (!row) return;
    row.focus();
    row.scrollIntoView?.({ block: 'center' });
  }, [records, lastOpened, setLastOpened]);

  function open(id: string) {
    setLastOpened(id);
    onOpenPurchase(id);
  }

  const all = useMemo(() => records ?? [], [records]);
  const scoped = useMemo(
    () =>
      all.filter(
        (record) =>
          matchesPurchaseSearch(record, search) &&
          dates.contains(record.billDate) &&
          textMatches(record.purchaseNumber, textFilters.number) &&
          textMatches(record.supplierBillNo ?? '', textFilters.billNo) &&
          textMatches(record.supplierName, textFilters.supplier) &&
          amountMatches(record.totalPaise, amountFilter),
      ),
    // dates.contains reads from and to.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [all, search, dates.from, dates.to, textFilters, amountFilter],
  );
  const counts = useMemo(() => {
    const result: Record<StatusFilter, number> = {
      ALL: scoped.length,
      Active: 0,
      Cancelled: 0,
      'In bin': 0,
    };
    for (const record of scoped) result[purchaseState(record)] += 1;
    return result;
  }, [scoped]);
  const filtered = useMemo(
    () =>
      scoped
        .filter(
          (record) => status === 'ALL' || purchaseState(record) === status,
        )
        .sort(
          (left, right) =>
            (sort.descending ? -1 : 1) *
              comparePurchases(left, right, sort.field) ||
            left.id.localeCompare(right.id),
        ),
    [scoped, status, sort],
  );
  const totals = activeTotals(filtered);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const shownRows = printing
    ? filtered
    : filtered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const hasFilters = Boolean(
    search ||
    status !== 'ALL' ||
    dates.from ||
    dates.to ||
    textFilters.number ||
    textFilters.billNo ||
    textFilters.supplier ||
    amountFilter,
  );

  function clearFilters() {
    setSearch('');
    setStatus('ALL');
    dates.clear();
    setTextFilters({ number: '', billNo: '', supplier: '' });
    setAmountFilter(undefined);
    setPage(0);
  }
  function changeSort(field: SortField) {
    setSort(nextSort(sort, field));
    setPage(0);
  }
  function resizeHandle(key: Column) {
    const spec = columns[key];
    return (
      <ColumnResizeHandle
        label={spec.label}
        min={spec.min}
        max={spec.max}
        value={() => columnWidths.width(key)}
        tableId={TABLE_ID}
        onResize={(width) => columnWidths.resize(key, width)}
      />
    );
  }
  function textFilter(key: 'number' | 'billNo' | 'supplier') {
    return (
      <TextColumnFilter
        label={columns[key].label}
        value={textFilters[key]}
        onApply={(value) => {
          setTextFilters((current) => ({ ...current, [key]: value }));
          setPage(0);
        }}
      />
    );
  }
  function header(
    key: Column,
    field: SortField,
    filter: ReactNode = null,
    numeric = false,
  ) {
    return (
      <SortHeader
        label={columns[key].label}
        field={field}
        sort={sort}
        onSort={changeSort}
        numeric={numeric}
      >
        {filter}
        {resizeHandle(key)}
      </SortHeader>
    );
  }

  return (
    <div className="purchase-register-page">
      <PageHeader
        eyebrow="PURCHASE REGISTER"
        title="Purchases"
        description="Purchase bills from suppliers"
        actions={
          <button
            type="button"
            className="button primary purchase-save"
            onClick={onNewPurchase}
          >
            <Icon name="plus" />
            New Purchase
          </button>
        }
      />
      <div className="sales-register purchase-register">
        <div className="sales-search-toolbar">
          <div className="search-control">
            <Icon name="search" />
            <input
              className="search-input"
              aria-label="Search purchases"
              placeholder="Our no., supplier bill no. or supplier"
              autoFocus
              autoComplete="off"
              ref={searchRef}
              value={search}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown' && focusFirstRow(tableRef))
                  event.preventDefault();
              }}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(0);
              }}
            />
          </div>
          <label className="sales-date-control">
            <Icon name="calendar" />
            <span className="sr-only">Bill date range</span>
            <select
              aria-label="Bill date range"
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
              <label>
                From
                <input
                  aria-label="Purchase from date"
                  type="date"
                  value={dates.from}
                  aria-invalid={dates.invalid || undefined}
                  onChange={(event) => dates.setFrom(event.target.value)}
                />
              </label>
              <label>
                To
                <input
                  aria-label="Purchase to date"
                  type="date"
                  value={dates.to}
                  aria-invalid={dates.invalid || undefined}
                  onChange={(event) => dates.setTo(event.target.value)}
                />
              </label>
            </>
          )}
          <label className="sales-status-control">
            <span className="sr-only">Status</span>
            <select
              aria-label="Purchase status"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as StatusFilter);
                setPage(0);
              }}
            >
              {statusOptions.map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
          </label>
          <RegisterExport
            name="Purchases"
            rows={() => purchaseExportRows(filtered)}
            onPrint={startPrint}
            disabled={!filtered.length}
          />
        </div>
        <ErrorBanner message={loadError} />
        {loadError && (
          <button
            type="button"
            className="button no-print"
            onClick={() => setRefresh((value) => value + 1)}
          >
            Try again
          </button>
        )}
        {exportError && (
          <p className="field-error no-print" role="alert">
            {exportError}
          </p>
        )}
        <div
          className="sales-status-filters"
          role="group"
          aria-label="Purchase status shortcuts"
        >
          {statusOptions.map(([value, text]) => (
            <button
              key={value}
              type="button"
              aria-pressed={status === value}
              onClick={() => {
                setStatus(value);
                setPage(0);
              }}
            >
              {value === 'ALL' ? 'All' : text} ({counts[value]})
            </button>
          ))}
        </div>
        <div className="sales-range-line">
          <span className="muted sales-match-count" role="status">
            {records === null
              ? 'Loading purchases…'
              : `${filtered.length} matching / ${all.length} saved purchases`}
          </span>
          {(dates.from || dates.to) && (
            <span>
              {dates.from ? displayDate(dates.from) : 'Through'}
              {dates.to
                ? `${dates.from ? ' – ' : ' '}${displayDate(dates.to)}`
                : ' onwards'}
            </span>
          )}
          {hasFilters && (
            <button className="text-button" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>
        {dates.invalid && (
          <p className="field-error sales-date-error" role="alert">
            Choose a From date on or before the To date.
          </p>
        )}
        <div className="card register sales-table-card purchase-table-card">
          <div
            className="register-scroll"
            role="region"
            aria-label="Purchase bills, scroll horizontally for all columns"
            tabIndex={0}
          >
            <table
              id={TABLE_ID}
              ref={tableRef}
              onKeyDown={registerRowKeys(tableRef, searchRef)}
              className={
                columnWidths.sized
                  ? 'purchase-register-table register-table--sized'
                  : 'purchase-register-table'
              }
              style={
                columnWidths.tableWidth
                  ? { width: columnWidths.tableWidth }
                  : undefined
              }
            >
              <caption className="sr-only">
                Purchase bills. Activate a sortable column heading to sort. Use
                Up and Down arrows to move between bills and Enter to open one.
              </caption>
              {columnWidths.sized && (
                <colgroup>
                  {(Object.keys(columns) as Column[]).map((key) => (
                    <col key={key} style={{ width: columnWidths.width(key) }} />
                  ))}
                </colgroup>
              )}
              <thead>
                <tr>
                  {header(
                    'date',
                    'DATE',
                    <ChoiceColumnFilter
                      label="Date"
                      value={dates.preset}
                      allValue="All dates"
                      options={dates.presets.map(([name]) => [name, name])}
                      onApply={(value) => dates.choose(value)}
                    />,
                  )}
                  {header('number', 'NUMBER', textFilter('number'))}
                  {header('billNo', 'BILL_NO', textFilter('billNo'))}
                  {header('supplier', 'SUPPLIER', textFilter('supplier'))}
                  {header('items', 'ITEMS')}
                  {header(
                    'total',
                    'TOTAL',
                    <AmountColumnFilter
                      label="Total"
                      value={amountFilter}
                      onApply={(value) => {
                        setAmountFilter(value);
                        setPage(0);
                      }}
                    />,
                    true,
                  )}
                  <th scope="col" aria-label="Status">
                    Status
                    <ChoiceColumnFilter
                      label="Status"
                      value={status}
                      allValue="ALL"
                      options={statusOptions}
                      onApply={(value) => {
                        setStatus(value as StatusFilter);
                        setPage(0);
                      }}
                    />
                    {resizeHandle('status')}
                  </th>
                  <th scope="col" aria-label="Action">
                    <span className="sr-only">Action</span>
                    {resizeHandle('actions')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {shownRows.map((record) => {
                  const state = purchaseState(record);
                  return (
                    <tr
                      key={record.id}
                      data-purchase-id={record.id}
                      data-purchase-state={state}
                    >
                      <td>{displayDate(record.billDate)}</td>
                      <td>
                        <button
                          type="button"
                          className="invoice-link"
                          {...{ [ROW_FOCUS]: '' }}
                          aria-label={`Open purchase ${record.purchaseNumber}`}
                          onClick={() => open(record.id)}
                        >
                          {record.purchaseNumber}
                        </button>
                      </td>
                      <td>{record.supplierBillNo || '—'}</td>
                      <td>
                        <span title={record.supplierName}>
                          {record.supplierName}
                        </span>
                      </td>
                      <td>{itemCountLabel(record.lineCount)}</td>
                      <td className="text-right sales-money">
                        {money(record.totalPaise)}
                      </td>
                      <td>
                        <StatusBadge tone={purchaseStateTone(state)}>
                          {state}
                        </StatusBadge>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="text-button"
                          aria-label={`Open details for ${record.purchaseNumber}`}
                          onClick={() => open(record.id)}
                        >
                          Open
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              {filtered.length > 0 && (
                <RegisterTotalRow
                  label={`Total (${totals.count} active)`}
                  cells={[
                    { key: 'number' },
                    { key: 'billNo' },
                    { key: 'supplier' },
                    { key: 'items' },
                    {
                      key: 'total',
                      numeric: true,
                      content: money(totals.totalPaise),
                    },
                    { key: 'status' },
                    { key: 'actions' },
                  ]}
                />
              )}
            </table>
          </div>
          {all.length > 0 && !filtered.length && (
            <div className="sales-no-results">
              <Icon name="search" />
              <h2>No purchases match these filters.</h2>
              <button className="button" onClick={clearFilters}>
                Reset search and filters
              </button>
            </div>
          )}
          {filtered.length > 0 && (
            <div className="sales-pagination no-print">
              <span className="muted">
                Showing {currentPage * PAGE_SIZE + 1}–
                {Math.min((currentPage + 1) * PAGE_SIZE, filtered.length)} of{' '}
                {filtered.length} purchases
              </span>
              <div>
                <button
                  className="button"
                  disabled={currentPage === 0}
                  onClick={() => setPage(currentPage - 1)}
                >
                  Previous
                </button>
                <span role="status">
                  Page {currentPage + 1} of {pageCount}
                </span>
                <button
                  className="button"
                  disabled={currentPage + 1 >= pageCount}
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
            </div>
          )}
          {records !== null && !all.length && !loadError && (
            <EmptyState
              title="No purchase bills yet"
              description="Save a purchase bill from a supplier and it shows here."
              action="Create New Purchase"
              onAction={onNewPurchase}
            />
          )}
        </div>
      </div>
    </div>
  );
}
