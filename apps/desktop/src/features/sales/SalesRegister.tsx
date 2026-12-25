import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { usePageMemory } from '../../components/pageMemory';
import type {
  BillingApi,
  BillProfit,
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
import { Button, Select } from '../../components/FormControls';
import {
  ListDates,
  ListHeading,
  ListMatches,
  ListPages,
  ListSearch,
  NoMatches,
} from '../../components/register/ListParts';
import { StatusBadge } from '../../components/StatusBadge';
import { Field } from '../../components/ui';
import {
  invoicePaymentStatus,
  invoiceStatusTone,
} from '../invoices/invoicePaymentStatus';
import { displayDate, money, rupees, todayInIndia } from '../../lib/money';
import { useRegisterDateRange } from '../../components/register/dateRange';
import {
  nextSort,
  sortBills,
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
import {
  fillWidths,
  growColumn,
  shrinkWidths,
  useTableRoom,
} from '../../components/register/columnResize';
import { RegisterTotalRow } from '../../components/register/RegisterTotalRow';
import { payBy } from '../../lib/lateBill';
import { nativeBillingApi } from '../../services/billing-api';
import {
  salesColumnKeys,
  salesColumnSpecs,
  type SalesPreferencesApi,
} from './salesColumnWidths';
import { useSalesColumnWidths } from './useSalesColumnWidths';
import { ProfitEye } from '../profit/ProfitEye';
import { Profit } from '../profit/ProfitPanel';
import { useBillProfits, useProfitTotal } from '../profit/useBillProfits';

const PAGE_SIZE = 25;

/** Profit is only for the open eye (#104): it has no saved width or filter. */
type ColumnKey = SalesColumnKey | 'profit';
const columnKeys: ColumnKey[] = salesColumnKeys.flatMap((key): ColumnKey[] =>
  key === 'status' ? ['profit', key] : [key],
);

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

function dueDateStatus(record: InvoiceSummary, today: string) {
  const day = payBy(record.dueDate, record.invoiceDate);
  if (day < today) return 'Overdue';
  return day === today ? 'Due today' : 'Upcoming';
}

function matchesDueDate(
  record: InvoiceSummary,
  filter: DueDateFilter,
  today: string,
) {
  // These bills are also Overdue, Due today or Upcoming, by their Bill date.
  if (filter === 'No due date') return !record.dueDate;
  return dueDateStatus(record, today) === filter;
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
  api?: SalesPreferencesApi & Partial<Pick<BillingApi, 'profitReport'>>;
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
  const profit = useBillProfits(api, invoices, dates, setExportError);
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
  function isColumnChosen(key: ColumnKey, overrides = columnOverrides) {
    // Never on paper: a printed list is the list without the eye.
    if (key === 'profit') return profit.shown && !printing;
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
    movedBefore: SalesColumnKey;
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
            // Reserve room for the full formatted value.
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
  // While profit is shown the other columns are squeezed: do not save that.
  const canResize = columnWidths.ready && !profit.shown;
  const profitWidth = useMemo(() => {
    let width = 176;
    for (const bill of profit.bills?.values() ?? [])
      if (bill.profitPaise)
        width = Math.max(
          width,
          money(bill.profitPaise).length * 9 +
            (bill.status === 'ESTIMATED' ? 104 : 32),
        );
    return width;
  }, [profit.bills]);
  function minimumWidth(key: ColumnKey) {
    if (key === 'profit') return profitWidth;
    if (key === 'due' && pendingPayments)
      // "Overdue · 23/12/2026" stands beside the amount.
      return moneyMinimums.due + 90;
    return key === 'total' || key === 'received' || key === 'due'
      ? moneyMinimums[key]
      : salesColumnSpecs[key].min;
  }
  const room = useTableRoom(tableRef);
  // Profit needs room: on a small screen Received, then Due, then Sr. No. wait
  // until the eye is closed. Money totals stay in the line above the table.
  const waiting: ColumnKey[] = [];
  if (isColumnChosen('profit'))
    for (const next of ['received', 'due', 'srNo'] as const) {
      const needed = columnKeys
        .filter((key) => isColumnChosen(key) && !waiting.includes(key))
        .reduce((total, key) => total + minimumWidth(key), 0);
      if (room >= needed) break;
      waiting.push(next);
    }
  function isColumnVisible(key: ColumnKey) {
    return isColumnChosen(key) && !waiting.includes(key);
  }
  const visibleColumns = columnKeys.filter((key) => isColumnVisible(key));
  // Party takes what is left of the box. After Party was moved, the widest
  // column right of the last moved one takes it.
  const [moved, setMoved] = useState<SalesColumnKey>('party');
  const partyFills = columnWidths.free('party') && isColumnVisible('party');
  const smallest = Object.fromEntries(
    columnKeys.map((key) => [
      key,
      key === 'profit'
        ? profitWidth
        : Math.max(minimumWidth(key), columnWidths.widths[key]),
    ]),
  ) as Record<ColumnKey, number>;
  // First room for "Cancelled" with "No amount due" beside it.
  const sum = visibleColumns.reduce((total, key) => total + smallest[key], 0);
  const withStatus = columnWidths.free('status') && isColumnVisible('status');
  // On a small screen Party and Invoice give room, so the buttons stay in view.
  const fitting = shrinkWidths(
    visibleColumns,
    withStatus
      ? fillWidths(visibleColumns, smallest, Math.min(room, sum + 60), 'status')
      : smallest,
    {
      ...smallest,
      party: salesColumnSpecs.party.min,
      invoice: salesColumnSpecs.invoice.min,
    },
    room,
    (['party', 'invoice'] as const).filter(
      (key) => columnWidths.free(key) && isColumnVisible(key),
    ),
  );
  const shownWidths = fillWidths(
    visibleColumns,
    fitting,
    room,
    partyFills ? 'party' : growColumn(visibleColumns, smallest, moved),
  );
  function actualWidth(key: ColumnKey) {
    return shownWidths[key];
  }
  function resizeColumn(key: SalesColumnKey, value: number, save = true) {
    // Another column than before: the widths on the screen are the new start.
    const start =
      partyFills || key === moved
        ? {}
        : Object.fromEntries(visibleColumns.map((k) => [k, shownWidths[k]]));
    setMoved(key);
    columnWidths.resize(key, Math.max(minimumWidth(key), value), save, start);
  }
  function cancelDrag() {
    const active = drag.current;
    drag.current = null;
    if (!active) return;
    columnWidths.back();
    setMoved(active.movedBefore);
  }
  function endDrag(event: PointerEvent<HTMLSpanElement>) {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    drag.current = null;
    const by = event.clientX - active.startX;
    if (by) resizeColumn(active.key, active.startWidth + by);
    else {
      columnWidths.back();
      setMoved(active.movedBefore);
    }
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
        aria-valuemax={Math.max(spec.max, actualWidth(key))}
        aria-valuenow={actualWidth(key)}
        aria-valuetext={`${actualWidth(key)} pixels`}
        aria-controls="sales-invoice-table"
        aria-describedby="sales-resize-help"
        aria-disabled={!canResize}
        tabIndex={canResize ? 0 : -1}
        title={
          profit.shown
            ? undefined
            : `Resize ${spec.label}: drag or use Left/Right arrows`
        }
        onClick={(event) => event.stopPropagation()}
        onPointerDown={(event) => {
          if (!canResize || event.button !== 0 || drag.current) return;
          event.preventDefault();
          event.stopPropagation();
          event.currentTarget.focus();
          event.currentTarget.setPointerCapture(event.pointerId);
          columnWidths.mark();
          drag.current = {
            key,
            pointerId: event.pointerId,
            startX: event.clientX,
            startWidth: actualWidth(key),
            movedBefore: moved,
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
          if (!canResize || drag.current) return;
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
  const statusOptions: [string, string][] = [
    ['ALL', 'All statuses'],
    ...(!pendingPayments ? [['DUE', 'Due'] as [string, string]] : []),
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
        (!hasDueDateFilter || matchesDueDate(record, dueDateFilter, today)) &&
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
      sortBills(
        scopedInvoices.filter((record) => matchesPayment(record, status)),
        sort,
        compareInvoices,
      ),
    [scopedInvoices, status, sort],
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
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
  const moneyTotals: [ColumnKey, bigint][] = [
    ['total', totals.sales],
    ['received', totals.received],
    ['due', totals.due],
  ];
  const profitTotal = useProfitTotal(filtered, profit.bills);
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
    : filtered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const firstShown = printing ? 0 : currentPage * PAGE_SIZE;
  function clearFilters() {
    onSearch('');
    setStatus('ALL');
    setDueDateFilter('All due dates');
    setSource('ALL');
    dates.clear();
    setTextFilters({ invoice: '', party: '' });
    setAmountFilters({});
    setPage(0);
    searchRef.current?.focus();
  }
  return (
    <>
      <ListHeading
        title={pendingPayments ? 'Pending Payments' : 'Sales'}
        chip="Sale"
      >
        {!pendingPayments && (
          <ProfitEye
            shown={profit.shown}
            onChange={(shown) => {
              cancelDrag();
              profit.show(shown);
            }}
          />
        )}
        <RegisterExport
          name={pendingPayments ? 'Pending payments' : 'Sales'}
          rows={exportRows}
          onPrint={startPrint}
          disabled={!filtered.length}
        />
        {pendingPayments ? (
          <Button onClick={onViewAging}>Aging report</Button>
        ) : (
          <Button kind="main" onClick={onNewSale}>
            <Icon name="plus" />
            New Sale
          </Button>
        )}
      </ListHeading>
      <div className="bill-list" data-table-density={density}>
        <div className="list-tools no-print">
          <ListSearch
            label="Search invoices"
            placeholder="Invoice no. or party"
            value={search}
            onChange={(value) => {
              onSearch(value);
              setPage(0);
            }}
            inputRef={searchRef}
            tableRef={tableRef}
          />
          <ListDates
            dates={dates}
            label="Invoice date range"
            fromLabel="Invoice from date"
            toLabel="Invoice to date"
          />
          {pendingPayments && (
            <Select
              aria-label="Due date"
              value={dueDateFilter}
              onChange={(event) => {
                setDueDateFilter(event.target.value as DueDateFilter);
                setPage(0);
              }}
            >
              {dueDateFilters.map((filter) => (
                <option key={filter}>{filter}</option>
              ))}
            </Select>
          )}
          <Select
            aria-label="Invoice status"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(0);
            }}
          >
            {statusOptions.map(([value, text]) => (
              <option key={value} value={value}>
                {text} ({paymentCounts[value] ?? 0})
              </option>
            ))}
          </Select>
          <Button
            aria-expanded={advanced}
            aria-controls="sales-more-filters"
            onClick={() => setAdvanced(!advanced)}
          >
            More filters
            <Icon name="chevron-down" />
          </Button>
        </div>
        <div
          id="sales-more-filters"
          className="list-tools list-more no-print"
          role="group"
          aria-label="More filters"
          hidden={!advanced}
        >
          <Field label="Invoice source">
            <Select
              value={source}
              onChange={(event) => {
                setSource(event.target.value);
                setPage(0);
              }}
            >
              <option value="ALL">All sources</option>
              <option value="IMPORTED">Imported</option>
              <option value="DESKTOP">Desktop</option>
            </Select>
          </Field>
          <Field label="Sort by">
            <Select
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
            </Select>
          </Field>
          <Field label="Row height">
            <Select
              value={density}
              onChange={(event) => setDensity(event.target.value)}
            >
              <option value="DEFAULT">Normal</option>
              <option value="COMPACT">Small</option>
              <option value="COMFORTABLE">Big</option>
            </Select>
          </Field>
          <ActionMenu
            label="Columns"
            text="Columns"
            icon="columns"
            showChevron
            onOpen={() => setColumnDraft(columnOverrides)}
            items={optionalColumns.map(([key, label]) => ({
              label,
              checked: isColumnChosen(key, columnDraft),
              onSelect: () =>
                setColumnDraft((current) => ({
                  ...current,
                  [key]: !isColumnChosen(key, current),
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
          <Field label="Column width">
            <Select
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
            </Select>
          </Field>
          <Button
            aria-label={`Decrease ${salesColumnSpecs[widthColumn].label} column width`}
            disabled={
              !canResize ||
              actualWidth(widthColumn) <= minimumWidth(widthColumn)
            }
            onClick={() =>
              resizeColumn(widthColumn, actualWidth(widthColumn) - 16)
            }
          >
            −
          </Button>
          <output aria-label="Selected column width">
            {actualWidth(widthColumn)} px
          </output>
          <Button
            aria-label={`Increase ${salesColumnSpecs[widthColumn].label} column width`}
            disabled={
              !canResize ||
              actualWidth(widthColumn) >= salesColumnSpecs[widthColumn].max
            }
            onClick={() =>
              resizeColumn(widthColumn, actualWidth(widthColumn) + 16)
            }
          >
            +
          </Button>
          <Button
            disabled={!canResize}
            onClick={() => {
              cancelDrag();
              columnWidths.reset();
            }}
          >
            Reset column widths
          </Button>
          <p id="sales-resize-help">
            You can also drag the line between two headings, or press Tab to
            reach it and use ← →.
          </p>
        </div>
        {columnWidths.failed && (
          <p className="list-problem no-print" role="status">
            {columnWidths.message}{' '}
            <button
              type="button"
              className="text-button"
              onClick={columnWidths.retry}
            >
              Retry column widths
            </button>
          </p>
        )}
        {exportError && (
          <p className="list-problem no-print" role="alert">
            {exportError}
          </p>
        )}
        <ListMatches
          text={`${filtered.length} matching / ${invoices.length} saved invoices`}
          dates={dates}
          onClear={hasFilters ? clearFilters : undefined}
        >
          {/* A hidden money column still shows its total here. */}
          {moneyTotals
            .filter(([key]) => !isColumnVisible(key))
            .map(([key, value]) => (
              <span key={key}>
                Total {key === 'total' ? 'sales' : key} {money(value)}
              </span>
            ))}
          {profitTotal && (
            <span className="no-print">
              Profit: {profitTotal.counted} of{' '}
              {profitTotal.counted + profitTotal.needCost} bills counted
              {profitTotal.needCost > 0 &&
                ` · ${profitTotal.needCost} ${profitTotal.needCost === 1 ? 'bill needs' : 'bills need'} a cost`}
            </span>
          )}
          {!columnWidths.failed && (
            <span className="no-print" role="status">
              {columnWidths.message}
            </span>
          )}
        </ListMatches>
        <div className="card register list-table-card">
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
              className="bill-table sales-table sales-table--resizable"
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
                    className={key === 'profit' ? 'no-print' : undefined}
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
                  {isColumnVisible('profit') && (
                    <th scope="col" className="text-right no-print">
                      Profit
                    </th>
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
                    ? dueDateStatus(record, today)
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
                          {money(record.balancePaise)}
                        </td>
                      )}
                      {isColumnVisible('profit') && (
                        <td className="text-right sales-money no-print">
                          <SaleProfit
                            record={record}
                            bill={profit.bills?.get(record.id)}
                          />
                        </td>
                      )}
                      {isColumnVisible('status') && (
                        <td>
                          <StatusBadge tone={invoiceStatusTone(state)}>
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
                        key === 'total' ||
                        key === 'received' ||
                        key === 'due' ||
                        key === 'profit',
                      noPrint: key === 'profit',
                      content:
                        key === 'profit' ? (
                          profitTotal ? (
                            <Profit paise={profitTotal.profit.toString()} />
                          ) : (
                            '…'
                          )
                        ) : (
                          moneyTotals
                            .filter(([column]) => column === key)
                            .map(([, value]) => money(value))
                        ),
                    }))}
                />
              )}
            </table>
          </div>
          {invoices.length > 0 && !filtered.length && (
            <NoMatches
              text="No invoices match these filters."
              onReset={clearFilters}
            />
          )}
          {filtered.length > 0 && (
            <ListPages
              page={currentPage}
              pageSize={PAGE_SIZE}
              total={filtered.length}
              noun={pendingPayments ? 'pending invoices' : 'sales'}
              onPage={setPage}
            />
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

/** Cancelled and imported bills have no profit. "…" until Rust answers. */
function SaleProfit({
  record,
  bill,
}: {
  record: InvoiceSummary;
  bill?: BillProfit;
}) {
  if (record.status === 'CANCELLED' || record.imported) return <>—</>;
  if (!bill) return <>…</>;
  if (!bill.profitPaise)
    return <StatusBadge tone="part">Cost missing</StatusBadge>;
  return (
    <>
      {bill.status === 'ESTIMATED' && <small>Estimated</small>}
      <Profit paise={bill.profitPaise} />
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
