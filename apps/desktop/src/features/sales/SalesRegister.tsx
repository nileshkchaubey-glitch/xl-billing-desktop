import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { usePageMemory } from '../../components/pageMemory';
import type {
  InvoiceSummary,
  SalesColumnKey,
} from '../../../../../packages/contracts';
import { ActionMenu } from '../../components/ActionMenu';
import { EmptyState } from '../../components/EmptyState';
import { Icon } from '../../components/Icon';
import { salesRowMenu, type SalesRowAction } from './salesRowMenu';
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
import { PageHeader } from '../../components/PageHeader';
import { StatusBadge } from '../../components/StatusBadge';
import {
  invoicePaymentStatus,
  invoicePaymentTone,
} from '../invoices/invoicePaymentStatus';
import { displayDate, money, rupees, todayInIndia } from '../../lib/money';
import { useRegisterDateRange } from '../../components/register/dateRange';
import {
  nextSort,
  SortHeader,
  type RegisterSort,
} from '../../components/register/SortHeader';
import {
  focusFirstRow,
  registerRowKeys,
  ROW_FOCUS,
} from '../../components/register/rowKeyboard';
import {
  RegisterExport,
  useRegisterPrint,
} from '../../components/register/RegisterExport';
import { RegisterTotalRow } from '../../components/register/RegisterTotalRow';
import { nativeBillingApi } from '../../services/billing-api';
import {
  clampSalesColumnWidth,
  salesColumnKeys,
  salesColumnSpecs,
  type SalesPreferencesApi,
} from './salesColumnWidths';
import { useSalesColumnWidths } from './useSalesColumnWidths';

type SortField = 'DATE' | 'NUMBER' | 'PARTY' | 'TOTAL' | 'RECEIVED' | 'BALANCE';
const dueDateFilters = [
  'All due dates',
  'Overdue',
  'Due today',
  'Upcoming',
  'No due date',
] as const;
type DueDateFilter = (typeof dueDateFilters)[number];

const optionalColumns = [
  ['date', 'Invoice date'],
  ['party', 'Party'],
  ['total', 'Invoice total'],
  ['received', 'Received'],
  ['due', 'Balance'],
  ['status', 'Status'],
  ['srNo', 'Sr. No.'],
] as const;
type ColumnVisibility = Partial<
  Record<(typeof optionalColumns)[number][0], boolean>
>;

function matchesPayment(record: InvoiceSummary, selection: string) {
  if (selection === 'DUE') {
    return record.status !== 'CANCELLED' && BigInt(record.balancePaise) > 0n;
  }
  return selection === 'ALL' || invoicePaymentStatus(record) === selection;
}

function dueDateStatus(
  dueDate: InvoiceSummary['dueDate'],
  today: string,
): Exclude<DueDateFilter, 'All due dates'> {
  if (!dueDate) return 'No due date';
  if (dueDate < today) return 'Overdue';
  return dueDate === today ? 'Due today' : 'Upcoming';
}

function compareInvoices(
  left: InvoiceSummary,
  right: InvoiceSummary,
  field: SortField,
) {
  if (field === 'NUMBER')
    return left.invoiceNumber.localeCompare(right.invoiceNumber, undefined, {
      numeric: true,
    });
  if (field === 'PARTY') return left.partyName.localeCompare(right.partyName);
  if (field === 'DATE')
    return left.invoiceDate.localeCompare(right.invoiceDate);
  const key =
    field === 'TOTAL'
      ? 'totalPaise'
      : field === 'RECEIVED'
        ? 'receivedPaise'
        : 'balancePaise';
  // Presentation-only ordering, with exact integer comparison even above Number.MAX_SAFE_INTEGER.
  const a = BigInt(left[key]),
    b = BigInt(right[key]);
  return a < b ? -1 : a > b ? 1 : 0;
}

export function SalesRegister({
  api = nativeBillingApi,
  invoices,
  columns = 'DETAILED',
  search,
  onSearch,
  onNewSale,
  onOpenInvoice,
  onInvoiceAction,
  onQuickPayInvoice,
  pendingPayments = false,
  onViewAging,
  memoryPage,
}: {
  api?: SalesPreferencesApi;
  invoices: InvoiceSummary[];
  columns?: 'STANDARD' | 'DETAILED';
  search: string;
  onSearch: (search: string) => void;
  onNewSale: () => void;
  onOpenInvoice: (id: string) => void;
  /** Row menu actions; the invoice page runs its usual checks for each. */
  onInvoiceAction?: (id: string, action: SalesRowAction) => void;
  onQuickPayInvoice?: (id: string) => void;
  pendingPayments?: boolean;
  onViewAging?: () => void;
  /** Page name under which filters, sort and place are remembered (#77). */
  memoryPage?: string;
}) {
  const memory = memoryPage;
  const [status, setStatus] = usePageMemory(memory, 'status', 'ALL');
  const [dueDateFilter, setDueDateFilter] = usePageMemory<DueDateFilter>(
    memory,
    'dueDate',
    'All due dates',
  );
  const [source, setSource] = usePageMemory(memory, 'source', 'ALL');
  const [textFilters, setTextFilters] = usePageMemory(memory, 'text', {
    invoice: '',
    party: '',
  });
  const [amountFilters, setAmountFilters] = usePageMemory<
    Partial<Record<'total' | 'received' | 'due', AmountRange>>
  >(memory, 'amounts', {});
  const [page, setPage] = usePageMemory(memory, 'page', 0);
  const dates = useRegisterDateRange(() => setPage(0), memory);
  const fromDate = dates.from;
  const toDate = dates.to;
  const [sort, setSort] = usePageMemory<RegisterSort<SortField>>(
    memory,
    'sort',
    { field: 'DATE', descending: true },
  );
  // The invoice opened last gets focus again when the list comes back.
  const [lastInvoiceId, setLastInvoiceId] = usePageMemory<string | null>(
    memory,
    'lastInvoice',
    null,
  );
  function openInvoice(id: string) {
    setLastInvoiceId(id);
    onOpenInvoice(id);
  }
  const invoiceAction =
    onInvoiceAction &&
    ((id: string, action: SalesRowAction) => {
      setLastInvoiceId(id);
      onInvoiceAction(id, action);
    });
  const quickPay =
    onQuickPayInvoice &&
    ((id: string) => {
      setLastInvoiceId(id);
      onQuickPayInvoice(id);
    });
  const [exportError, setExportError] = useState<string | null>(null);
  const { printing, startPrint } = useRegisterPrint(setExportError);
  const tableRef = useRef<HTMLTableElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  // Back from an invoice: focus its row again, once (#77).
  useEffect(() => {
    if (!lastInvoiceId) return;
    const row = tableRef.current?.querySelector<HTMLElement>(
      `tr[data-invoice-id="${CSS.escape(lastInvoiceId)}"] [${ROW_FOCUS}]`,
    );
    setLastInvoiceId(null);
    if (!row) return;
    row.focus();
    row.scrollIntoView?.({ block: 'center' });
    // Runs once when the list opens; later opens set the id again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [columnOverrides, setColumnOverrides] = usePageMemory<ColumnVisibility>(
    memory,
    'columns',
    {},
  );
  const [columnDraft, setColumnDraft] = useState<ColumnVisibility>({});
  const [density, setDensity] = usePageMemory(memory, 'density', 'DEFAULT');
  const [advanced, setAdvanced] = usePageMemory(memory, 'advanced', false);
  function isColumnVisible(key: SalesColumnKey, overrides = columnOverrides) {
    return (
      key === 'invoice' ||
      key === 'actions' ||
      (overrides[key] ?? (key !== 'received' || columns === 'DETAILED'))
    );
  }
  const columnWidths = useSalesColumnWidths(api);
  const [widthColumn, setWidthColumn] = useState<SalesColumnKey>('party');
  const drag = useRef<{
    key: SalesColumnKey;
    pointerId: number;
    startX: number;
    startWidth: number;
  } | null>(null);
  const moneyMinimums = useMemo(
    () =>
      invoices.reduce(
        (minimums, invoice) => {
          for (const [key, value] of [
            ['total', invoice.totalPaise],
            ['received', invoice.receivedPaise],
            ['due', invoice.balancePaise],
          ] as const) {
            // Reserve room for the full formatted value, including the Due pill.
            minimums[key] = Math.max(
              minimums[key],
              money(value).length * 9 + 48,
            );
          }
          return minimums;
        },
        { total: 160, received: 160, due: 160 },
      ),
    [invoices],
  );
  function minimumWidth(key: SalesColumnKey) {
    return key === 'total' || key === 'received' || key === 'due'
      ? moneyMinimums[key]
      : salesColumnSpecs[key].min;
  }
  function actualWidth(key: SalesColumnKey) {
    return Math.max(minimumWidth(key), columnWidths.widths[key]);
  }
  const visibleColumns = salesColumnKeys.filter((key) => isColumnVisible(key));
  function resizeColumn(key: SalesColumnKey, value: number, save = true) {
    columnWidths.resize(key, Math.max(minimumWidth(key), value), save);
  }
  function cancelDrag() {
    const active = drag.current;
    drag.current = null;
    if (active) columnWidths.resize(active.key, active.startWidth, false);
  }
  function endDrag(event: PointerEvent<HTMLSpanElement>) {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    drag.current = null;
    const width = Math.max(
      minimumWidth(active.key),
      clampSalesColumnWidth(
        active.key,
        active.startWidth + event.clientX - active.startX,
      ),
    );
    resizeColumn(active.key, width, width !== active.startWidth);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }
  function resizeHandle(key: SalesColumnKey) {
    const spec = salesColumnSpecs[key];
    return (
      <span
        className="sales-column-resizer"
        role="separator"
        aria-label={`Resize ${spec.label} column`}
        aria-orientation="vertical"
        aria-valuemin={minimumWidth(key)}
        aria-valuemax={spec.max}
        aria-valuenow={actualWidth(key)}
        aria-valuetext={`${actualWidth(key)} pixels`}
        aria-controls="sales-invoice-table"
        aria-describedby="sales-resize-help"
        aria-disabled={!columnWidths.ready}
        tabIndex={columnWidths.ready ? 0 : -1}
        title={`Resize ${spec.label}: drag or use Left/Right arrows`}
        onClick={(event) => event.stopPropagation()}
        onPointerDown={(event) => {
          if (!columnWidths.ready || event.button !== 0 || drag.current) return;
          event.preventDefault();
          event.stopPropagation();
          event.currentTarget.focus();
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = {
            key,
            pointerId: event.pointerId,
            startX: event.clientX,
            startWidth: actualWidth(key),
          };
        }}
        onPointerMove={(event) => {
          const active = drag.current;
          if (!active || active.pointerId !== event.pointerId) return;
          resizeColumn(
            active.key,
            active.startWidth + event.clientX - active.startX,
            false,
          );
        }}
        onPointerUp={endDrag}
        onPointerCancel={cancelDrag}
        onLostPointerCapture={cancelDrag}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            cancelDrag();
            return;
          }
          if (!columnWidths.ready || drag.current) return;
          const step = event.shiftKey ? 40 : 16;
          const width =
            event.key === 'ArrowLeft'
              ? actualWidth(key) - step
              : event.key === 'ArrowRight'
                ? actualWidth(key) + step
                : event.key === 'Home'
                  ? minimumWidth(key)
                  : event.key === 'End'
                    ? spec.max
                    : undefined;
          if (width === undefined) return;
          event.preventDefault();
          event.stopPropagation();
          resizeColumn(key, width);
        }}
      />
    );
  }
  const today = todayInIndia();
  const hasDueDateFilter = pendingPayments && dueDateFilter !== 'All due dates';
  const hasColumnFilters = Boolean(
    textFilters.invoice ||
    textFilters.party ||
    Object.keys(amountFilters).length,
  );
  const hasFilters = Boolean(
    hasColumnFilters ||
    search ||
    status !== 'ALL' ||
    source !== 'ALL' ||
    fromDate ||
    toDate ||
    hasDueDateFilter,
  );
  const invalidDates = dates.invalid;
  const statusOptions: [string, string][] = [
    ['ALL', 'All statuses'],
    ...(!pendingPayments
      ? [['DUE', 'Due (active invoices)'] as [string, string]]
      : []),
    ...(pendingPayments
      ? ['Partially paid', 'Unpaid']
      : ['Paid', 'Partially paid', 'Unpaid', 'Cancelled']
    ).map((value): [string, string] => [value, value]),
  ];
  const scopedInvoices = useMemo(() => {
    const query = search.toLocaleLowerCase();
    return invoices.filter(
      (record) =>
        `${record.invoiceNumber} ${record.partyName} ${record.status} ${invoicePaymentStatus(record)} ${invoicePaymentStatus(record) === 'Partially paid' ? 'Part paid' : ''}`
          .toLocaleLowerCase()
          .includes(query) &&
        (source === 'ALL' ||
          Boolean(record.imported) === (source === 'IMPORTED')) &&
        (!fromDate || record.invoiceDate >= fromDate) &&
        (!toDate || record.invoiceDate <= toDate) &&
        (!hasDueDateFilter ||
          dueDateStatus(record.dueDate, today) === dueDateFilter) &&
        textMatches(record.invoiceNumber, textFilters.invoice) &&
        textMatches(record.partyName, textFilters.party) &&
        amountMatches(record.totalPaise, amountFilters.total) &&
        amountMatches(record.receivedPaise, amountFilters.received) &&
        amountMatches(record.balancePaise, amountFilters.due),
    );
  }, [
    invoices,
    textFilters,
    amountFilters,
    search,
    source,
    fromDate,
    toDate,
    hasDueDateFilter,
    dueDateFilter,
    today,
  ]);
  const paymentCounts = useMemo(() => {
    const counts: Record<string, number> = {
      ALL: scopedInvoices.length,
      DUE: 0,
    };
    for (const record of scopedInvoices) {
      const state = invoicePaymentStatus(record);
      counts[state] = (counts[state] ?? 0) + 1;
      if (matchesPayment(record, 'DUE')) counts.DUE += 1;
    }
    return counts;
  }, [scopedInvoices]);
  const filtered = useMemo(
    () =>
      scopedInvoices
        .filter((record) => matchesPayment(record, status))
        .sort(
          (left, right) =>
            (sort.descending ? -1 : 1) *
              compareInvoices(left, right, sort.field) ||
            left.id.localeCompare(right.id),
        ),
    [scopedInvoices, status, sort],
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / 25));
  const currentPage = Math.min(page, pageCount - 1);
  const totals = filtered.reduce(
    (sum, record) =>
      record.status === 'CANCELLED'
        ? sum
        : {
            sales: sum.sales + BigInt(record.totalPaise),
            received: sum.received + BigInt(record.receivedPaise),
            due: sum.due + BigInt(record.balancePaise),
            count: sum.count + 1,
          },
    { sales: 0n, received: 0n, due: 0n, count: 0 },
  );
  function changeSort(field: SortField) {
    setSort(nextSort(sort, field));
    setPage(0);
  }
  function header(
    label: string,
    field: SortField,
    key: SalesColumnKey,
    numeric = false,
  ) {
    return (
      <SortHeader
        label={label}
        field={field}
        sort={sort}
        onSort={changeSort}
        numeric={numeric}
      >
        {columnFilter(key, label)}
        {resizeHandle(key)}
      </SortHeader>
    );
  }
  // Funnel filters in the column headings; they narrow rows, totals and exports.
  function columnFilter(key: SalesColumnKey, label: string) {
    if (key === 'invoice' || key === 'party')
      return (
        <TextColumnFilter
          label={label}
          value={textFilters[key]}
          onApply={(value) => {
            setTextFilters((current) => ({ ...current, [key]: value }));
            setPage(0);
          }}
        />
      );
    if (key === 'total' || key === 'received' || key === 'due')
      return (
        <AmountColumnFilter
          label={label}
          value={amountFilters[key]}
          onApply={(value) => {
            setAmountFilters((current) => {
              const next = { ...current };
              if (value) next[key] = value;
              else delete next[key];
              return next;
            });
            setPage(0);
          }}
        />
      );
    if (key === 'date')
      return (
        <ChoiceColumnFilter
          label={label}
          value={dates.preset}
          allValue="All dates"
          options={dates.presets.map(([name]) => [name, name])}
          onApply={(value) => dates.choose(value)}
        />
      );
    return null;
  }
  function exportRows(): string[][] {
    return [
      [
        'Sr. No.',
        'Invoice',
        'Date',
        'Party',
        'Total',
        'Received',
        'Due',
        'Status',
        'Source',
      ],
      ...filtered.map((record, index) => [
        String(index + 1),
        record.invoiceNumber,
        displayDate(record.invoiceDate),
        record.partyName,
        rupees(record.totalPaise),
        rupees(record.receivedPaise),
        rupees(record.balancePaise),
        invoicePaymentStatus(record),
        record.imported ? 'Imported' : 'Desktop',
      ]),
      [
        `Total (${totals.count} active)`,
        '',
        '',
        '',
        rupees(totals.sales),
        rupees(totals.received),
        rupees(totals.due),
        '',
        '',
      ],
    ];
  }
  const shownRows = printing
    ? filtered
    : filtered.slice(currentPage * 25, (currentPage + 1) * 25);
  const firstShown = printing ? 0 : currentPage * 25;
  function clearFilters() {
    onSearch('');
    setStatus('ALL');
    setDueDateFilter('All due dates');
    setSource('ALL');
    dates.clear();
    setTextFilters({ invoice: '', party: '' });
    setAmountFilters({});
    setPage(0);
  }
  return (
    <>
      <PageHeader
        eyebrow={pendingPayments ? 'COLLECTIONS' : 'SALES REGISTER'}
        title={pendingPayments ? 'Pending Payments' : 'Sales'}
        description={
          pendingPayments
            ? 'Invoices with money still due'
            : 'Invoices & balances'
        }
        actions={
          pendingPayments ? (
            <button className="button" onClick={onViewAging}>
              <Icon name="reports" />
              Aging report
            </button>
          ) : (
            <button className="button primary" onClick={onNewSale}>
              <Icon name="plus" />
              New Sale
            </button>
          )
        }
      />
      <div className="sales-register" data-table-density={density}>
        <div className="sales-search-toolbar">
          <div className="search-control">
            <Icon name="search" />
            <input
              className="search-input"
              aria-label="Search invoices"
              placeholder="Invoice no. or party"
              autoFocus
              autoComplete="off"
              ref={searchRef}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown' && focusFirstRow(tableRef))
                  event.preventDefault();
              }}
              value={search}
              onChange={(event) => {
                onSearch(event.target.value);
                setPage(0);
              }}
            />
          </div>
          <label className="sales-date-control">
            <Icon name="calendar" />
            <span className="sr-only">Invoice date range</span>
            <select
              value={dates.preset}
              onChange={(event) => {
                if (!dates.choose(event.target.value)) setAdvanced(true);
              }}
            >
              {dates.presets.map(([label]) => (
                <option key={label}>{label}</option>
              ))}
              <option value="Custom dates">Choose dates</option>
            </select>
          </label>
          <label className="sales-status-control">
            <span className="sr-only">Status</span>
            <select
              aria-label="Invoice status"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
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
          <ActionMenu
            label="Columns"
            text="Columns"
            icon="columns"
            showChevron
            onOpen={() => setColumnDraft(columnOverrides)}
            items={optionalColumns.map(([key, label]) => ({
              label,
              checked: isColumnVisible(key, columnDraft),
              onSelect: () =>
                setColumnDraft((current) => ({
                  ...current,
                  [key]: !isColumnVisible(key, current),
                })),
            }))}
            footerItems={[
              {
                label: 'Reset columns',
                keepOpen: true,
                onSelect: () => setColumnDraft({}),
              },
              {
                label: 'Apply',
                primary: true,
                onSelect: () => setColumnOverrides(columnDraft),
              },
            ]}
          />
          <button
            className="button sales-more-filters"
            type="button"
            aria-expanded={advanced}
            aria-controls="sales-detailed-filters"
            onClick={() => setAdvanced(!advanced)}
          >
            Filters &amp; view
          </button>
          <RegisterExport
            name={pendingPayments ? 'Pending payments' : 'Sales'}
            rows={exportRows}
            onPrint={startPrint}
            disabled={!filtered.length}
          />
        </div>
        {exportError && (
          <p className="field-error no-print" role="alert">
            {exportError}
          </p>
        )}
        <div
          className="sales-status-filters"
          role="group"
          aria-label="Payment state shortcuts"
        >
          {[
            ['All', 'ALL'],
            ['Unpaid', 'Unpaid'],
            ['Partially paid', 'Partially paid'],
            ...(!pendingPayments
              ? [
                  ['Paid', 'Paid'],
                  ['Due', 'DUE'],
                ]
              : []),
          ].map(([label, value]) => (
            <button
              key={value}
              type="button"
              aria-pressed={status === value}
              data-payment-state={value}
              onClick={() => {
                setStatus(value);
                setPage(0);
              }}
            >
              {label} ({paymentCounts[value] ?? 0})
            </button>
          ))}
        </div>
        {pendingPayments && (
          <div
            className="sales-status-filters"
            role="group"
            aria-label="Due date follow-up"
          >
            {dueDateFilters.map((filter) => (
              <button
                key={filter}
                type="button"
                aria-pressed={dueDateFilter === filter}
                onClick={() => {
                  setDueDateFilter(filter);
                  setPage(0);
                }}
              >
                {filter}
              </button>
            ))}
          </div>
        )}
        <div className="sales-range-line">
          <span className="muted sales-match-count" role="status">
            {filtered.length} matching / {invoices.length} saved invoices
          </span>
          {(fromDate || toDate) && (
            <span>
              {fromDate ? displayDate(fromDate) : 'Through'}
              {toDate
                ? `${fromDate ? ' – ' : ' '}${displayDate(toDate)}`
                : ' onwards'}
            </span>
          )}
          {hasFilters && (
            <button className="text-button" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>
        <div id="sales-detailed-filters" hidden={!advanced}>
          <div className="sales-view-controls">
            <label className="sr-only" htmlFor="sales-density">
              Sales row density
            </label>
            <select
              id="sales-density"
              value={density}
              onChange={(event) => setDensity(event.target.value)}
            >
              <option value="DEFAULT">Workspace density</option>
              <option value="COMPACT">Compact rows</option>
              <option value="COMFORTABLE">Comfortable rows</option>
            </select>
            <label htmlFor="sales-width-column">Column width</label>
            <select
              id="sales-width-column"
              value={widthColumn}
              onChange={(event) => {
                const key = salesColumnKeys.find(
                  (key) => key === event.target.value,
                );
                if (key) setWidthColumn(key);
              }}
            >
              {salesColumnKeys.map((key) => (
                <option key={key} value={key}>
                  {salesColumnSpecs[key].label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="button"
              aria-label={`Decrease ${salesColumnSpecs[widthColumn].label} column width`}
              disabled={
                !columnWidths.ready ||
                actualWidth(widthColumn) <= minimumWidth(widthColumn)
              }
              onClick={() =>
                resizeColumn(widthColumn, actualWidth(widthColumn) - 16)
              }
            >
              −
            </button>
            <output aria-label="Selected column width">
              {actualWidth(widthColumn)} px
            </output>
            <button
              type="button"
              className="button"
              aria-label={`Increase ${salesColumnSpecs[widthColumn].label} column width`}
              disabled={
                !columnWidths.ready ||
                actualWidth(widthColumn) >= salesColumnSpecs[widthColumn].max
              }
              onClick={() =>
                resizeColumn(widthColumn, actualWidth(widthColumn) + 16)
              }
            >
              +
            </button>
          </div>
          <div
            className="sales-filters"
            role="group"
            aria-label="Invoice filters"
          >
            <label>
              Source
              <select
                aria-label="Invoice source"
                value={source}
                onChange={(event) => {
                  setSource(event.target.value);
                  setPage(0);
                }}
              >
                <option value="ALL">All sources</option>
                <option value="IMPORTED">Imported</option>
                <option value="DESKTOP">Desktop</option>
              </select>
            </label>
            <label>
              From
              <input
                aria-label="Invoice from date"
                type="date"
                value={fromDate}
                aria-invalid={invalidDates || undefined}
                aria-describedby={invalidDates ? 'sales-date-error' : undefined}
                onChange={(event) => dates.setFrom(event.target.value)}
              />
            </label>
            <label>
              To
              <input
                aria-label="Invoice to date"
                type="date"
                value={toDate}
                aria-invalid={invalidDates || undefined}
                aria-describedby={invalidDates ? 'sales-date-error' : undefined}
                onChange={(event) => dates.setTo(event.target.value)}
              />
            </label>
            <label>
              Sort
              <select
                aria-label="Invoice sort"
                value={`${sort.field}_${sort.descending ? 'DESC' : 'ASC'}`}
                onChange={(event) => {
                  const [field, direction] = event.target.value.split('_');
                  const selected = sortOptions.find(
                    (option) =>
                      option.field === field && option.direction === direction,
                  );
                  if (selected)
                    setSort({
                      field: selected.field,
                      descending: selected.direction === 'DESC',
                    });
                  setPage(0);
                }}
              >
                {sortOptions.map((option) => (
                  <option
                    key={`${option.field}_${option.direction}`}
                    value={`${option.field}_${option.direction}`}
                  >
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
        {invalidDates && (
          <p
            id="sales-date-error"
            className="field-error sales-date-error"
            role="alert"
          >
            Choose a From date on or before the To date.
          </p>
        )}
        <section
          aria-label="Filtered invoice totals"
          className="invoice-totals-section"
        >
          <span className="register-count-pill">
            {totals.count}{' '}
            {pendingPayments
              ? totals.count === 1
                ? 'pending bill'
                : 'pending bills'
              : 'Active'}
          </span>
          <div className="invoice-total-cards">
            <div className="card">
              <span>Sales</span>
              <strong>{money(totals.sales)}</strong>
            </div>
            <div className="card">
              <span>Invoice cash received</span>
              <strong>{money(totals.received)}</strong>
            </div>
            <div className="card">
              <span>
                {pendingPayments ? 'Remaining balance' : 'Invoice due'}
              </span>
              <strong>{money(totals.due)}</strong>
            </div>
          </div>
        </section>
        <div className="card register sales-table-card">
          <div className="sales-resize-toolbar">
            <span id="sales-resize-help">
              Drag header dividers or focus one and use ← / →. Width buttons are
              in Filters &amp; view.
            </span>
            <button
              type="button"
              className="button"
              disabled={!columnWidths.ready}
              onClick={() => {
                cancelDrag();
                columnWidths.reset();
              }}
            >
              Reset column widths
            </button>
            <span
              role="status"
              className={columnWidths.failed ? 'field-error' : 'muted'}
            >
              {columnWidths.message}
            </span>
            {columnWidths.failed && (
              <button
                type="button"
                className="text-button"
                onClick={columnWidths.retry}
              >
                Retry column widths
              </button>
            )}
          </div>
          <div
            className="register-scroll"
            role="region"
            aria-label="Sales invoices, scroll horizontally for all columns"
            tabIndex={0}
          >
            <table
              id="sales-invoice-table"
              ref={tableRef}
              onKeyDown={registerRowKeys(tableRef, searchRef)}
              className="sales-table sales-table--resizable"
              style={{
                width: visibleColumns.reduce(
                  (sum, key) => sum + actualWidth(key),
                  0,
                ),
              }}
            >
              <caption className="sr-only">
                Sales invoices. Activate a sortable column heading to sort. Use
                Up and Down arrows to move between invoices.
              </caption>
              <colgroup>
                {visibleColumns.map((key) => (
                  <col
                    key={key}
                    data-sales-column={key}
                    style={{ width: actualWidth(key) }}
                  />
                ))}
              </colgroup>
              <thead>
                <tr>
                  {isColumnVisible('srNo') && (
                    <th
                      scope="col"
                      className="sales-ordinal-cell"
                      aria-label="Sr. No."
                    >
                      Sr. No.
                      {resizeHandle('srNo')}
                    </th>
                  )}
                  {header('Invoice', 'NUMBER', 'invoice')}
                  {isColumnVisible('date') && header('Date', 'DATE', 'date')}
                  {isColumnVisible('party') &&
                    header('Party', 'PARTY', 'party')}
                  {isColumnVisible('total') &&
                    header('Total', 'TOTAL', 'total', true)}
                  {isColumnVisible('received') &&
                    header('Received', 'RECEIVED', 'received', true)}
                  {isColumnVisible('due') &&
                    header(
                      pendingPayments ? 'Balance' : 'Due',
                      'BALANCE',
                      'due',
                      true,
                    )}
                  {isColumnVisible('status') && (
                    <th scope="col" aria-label="Status">
                      Status
                      <ChoiceColumnFilter
                        label="Status"
                        value={status}
                        allValue="ALL"
                        options={statusOptions}
                        onApply={(value) => {
                          setStatus(value);
                          setPage(0);
                        }}
                      />
                      {resizeHandle('status')}
                    </th>
                  )}
                  <th
                    scope="col"
                    className="sales-actions-cell"
                    aria-label="Actions"
                  >
                    <span className="sr-only">Actions</span>
                    {resizeHandle('actions')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {shownRows.map((record, rowIndex) => {
                  const state = invoicePaymentStatus(record);
                  const followUp = pendingPayments
                    ? dueDateStatus(record.dueDate, today)
                    : null;
                  return (
                    <tr
                      key={record.id}
                      data-invoice-id={record.id}
                      data-invoice-state={record.status}
                      data-payment-state={state}
                    >
                      {isColumnVisible('srNo') && (
                        <td className="sales-ordinal-cell">
                          {firstShown + rowIndex + 1}
                        </td>
                      )}
                      <td className="sales-invoice-cell">
                        <button
                          className="invoice-link"
                          {...{ [ROW_FOCUS]: '' }}
                          aria-label={`Open invoice ${record.invoiceNumber}`}
                          onClick={() => openInvoice(record.id)}
                        >
                          {record.invoiceNumber}
                        </button>
                        {record.imported && (
                          <span className="imported-label">Imported</span>
                        )}
                      </td>
                      {isColumnVisible('date') && (
                        <td className="sales-date-cell">
                          {displayDate(record.invoiceDate)}
                        </td>
                      )}
                      {isColumnVisible('party') && (
                        <td className="sales-party-cell">
                          <span title={record.partyName}>
                            {record.partyName}
                          </span>
                        </td>
                      )}
                      {isColumnVisible('total') && (
                        <td className="text-right sales-money sales-total">
                          {money(record.totalPaise)}
                        </td>
                      )}
                      {isColumnVisible('received') && (
                        <td className="text-right sales-money">
                          {money(record.receivedPaise)}
                        </td>
                      )}
                      {isColumnVisible('due') && (
                        <td className="text-right sales-money sales-balance">
                          <span
                            className={`balance-pill ${record.status === 'CANCELLED' ? 'balance-pill--neutral' : BigInt(record.balancePaise) > 0n ? 'balance-pill--due' : 'balance-pill--paid'}`}
                          >
                            {money(record.balancePaise)}
                          </span>
                          {followUp && (
                            <small
                              className="record-subtitle sales-due-date"
                              data-overdue={followUp === 'Overdue'}
                            >
                              {followUp}
                              {record.dueDate && (
                                <>
                                  {' · '}
                                  <time dateTime={record.dueDate}>
                                    {displayDate(record.dueDate)}
                                  </time>
                                </>
                              )}
                            </small>
                          )}
                        </td>
                      )}
                      {isColumnVisible('status') && (
                        <td>
                          <StatusBadge tone={invoicePaymentTone(state)}>
                            {state}
                          </StatusBadge>
                          {record.status === 'CANCELLED' && (
                            <small className="record-subtitle">
                              No amount due
                            </small>
                          )}
                        </td>
                      )}
                      <td className="sales-actions-cell">
                        <div className="sales-row-actions">
                          <button
                            type="button"
                            className="sales-open-invoice text-button"
                            aria-label={`Open details for ${record.invoiceNumber}`}
                            onClick={() => openInvoice(record.id)}
                          >
                            Open
                          </button>
                          {invoiceAction && (
                            <button
                              type="button"
                              className="sales-print-invoice icon-button"
                              aria-label={`Print ${record.invoiceNumber}`}
                              title="Print"
                              onClick={() => invoiceAction(record.id, 'print')}
                            >
                              <Icon name="print" />
                            </button>
                          )}
                          <ActionMenu
                            label={`Invoice actions for ${record.invoiceNumber}`}
                            items={salesRowMenu(record, {
                              onOpenInvoice: openInvoice,
                              onInvoiceAction: invoiceAction,
                              onQuickPayInvoice: quickPay,
                            })}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              {filtered.length > 0 && (
                <RegisterTotalRow
                  label={`Total (${totals.count})`}
                  cells={visibleColumns
                    .filter((key) => key !== visibleColumns[0])
                    .map((key) => ({
                      key,
                      numeric:
                        key === 'total' || key === 'received' || key === 'due',
                      content:
                        key === 'total'
                          ? money(totals.sales)
                          : key === 'received'
                            ? money(totals.received)
                            : key === 'due'
                              ? money(totals.due)
                              : null,
                    }))}
                />
              )}
            </table>
          </div>
          {invoices.length > 0 && !filtered.length && (
            <div className="sales-no-results">
              <Icon name="search" />
              <h2>No invoices match these filters.</h2>

              <button className="button" onClick={clearFilters}>
                Reset search and filters
              </button>
            </div>
          )}
          {filtered.length > 0 && (
            <div className="sales-pagination no-print">
              <span className="muted">
                Showing {currentPage * 25 + 1}–
                {Math.min((currentPage + 1) * 25, filtered.length)} of{' '}
                {filtered.length}{' '}
                {pendingPayments ? 'pending invoices' : 'sales'}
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
              </div>
            </div>
          )}
          {!invoices.length && pendingPayments && (
            <div className="empty-state">
              <h2>No pending invoice payments</h2>
            </div>
          )}
          {!invoices.length && !pendingPayments && (
            <EmptyState
              title="Your first sale starts here"
              description="Create a Party, add Items, and save an invoice. No sample business data is added."
              action="Create New Sale"
              onAction={onNewSale}
            />
          )}
        </div>
      </div>
    </>
  );
}

const sortOptions: {
  field: SortField;
  direction: 'ASC' | 'DESC';
  label: string;
}[] = [
  { field: 'DATE', direction: 'DESC', label: 'Newest first' },
  { field: 'DATE', direction: 'ASC', label: 'Oldest first' },
  ...(['NUMBER', 'PARTY', 'TOTAL', 'RECEIVED', 'BALANCE'] as const).flatMap(
    (field) => [
      {
        field,
        direction: 'ASC' as const,
        label: `${field === 'NUMBER' ? 'Invoice' : field === 'BALANCE' ? 'Due' : field[0] + field.slice(1).toLowerCase()} ↑`,
      },
      {
        field,
        direction: 'DESC' as const,
        label: `${field === 'NUMBER' ? 'Invoice' : field === 'BALANCE' ? 'Due' : field[0] + field.slice(1).toLowerCase()} ↓`,
      },
    ],
  ),
];
