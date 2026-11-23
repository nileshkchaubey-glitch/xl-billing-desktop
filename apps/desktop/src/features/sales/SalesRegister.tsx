import { useMemo, useRef, useState, type PointerEvent } from 'react';
import type {
  InvoiceSummary,
  SalesColumnKey,
} from '../../../../../packages/contracts';
import { ActionMenu } from '../../components/ActionMenu';
import { EmptyState } from '../../components/EmptyState';
import { Icon } from '../../components/Icon';
import { PageHeader } from '../../components/PageHeader';
import { StatusBadge } from '../../components/StatusBadge';
import {
  invoicePaymentStatus,
  invoicePaymentTone,
} from '../invoices/invoicePaymentStatus';
import { displayDate, money, todayInIndia } from '../../lib/money';
import { nativeBillingApi } from '../../services/billing-api';
import {
  clampSalesColumnWidth,
  salesColumnKeys,
  salesColumnSpecs,
  type SalesPreferencesApi,
} from './salesColumnWidths';
import { useSalesColumnWidths } from './useSalesColumnWidths';

type SortField = 'DATE' | 'NUMBER' | 'PARTY' | 'TOTAL' | 'RECEIVED' | 'BALANCE';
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
  onQuickPayInvoice,
  pendingPayments = false,
  onViewAging,
}: {
  api?: SalesPreferencesApi;
  invoices: InvoiceSummary[];
  columns?: 'STANDARD' | 'DETAILED';
  search: string;
  onSearch: (search: string) => void;
  onNewSale: () => void;
  onOpenInvoice: (id: string) => void;
  onQuickPayInvoice?: (id: string) => void;
  pendingPayments?: boolean;
  onViewAging?: () => void;
}) {
  const [status, setStatus] = useState('ALL');
  const [source, setSource] = useState('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sort, setSort] = useState<{ field: SortField; descending: boolean }>({
    field: 'DATE',
    descending: true,
  });
  const [page, setPage] = useState(0);
  const [columnOverrides, setColumnOverrides] = useState<
    Partial<Record<'received', boolean>>
  >({});
  const [density, setDensity] = useState('DEFAULT');
  const [advanced, setAdvanced] = useState(false);
  const showReceived = columnOverrides.received ?? columns === 'DETAILED';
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
  const visibleColumns = salesColumnKeys.filter(
    (key) => showReceived || key !== 'received',
  );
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
  const hasFilters = Boolean(
    search || status !== 'ALL' || source !== 'ALL' || fromDate || toDate,
  );
  const invalidDates = Boolean(fromDate && toDate && fromDate > toDate);
  const filtered = useMemo(() => {
    const query = search.toLocaleLowerCase();
    return invoices
      .filter(
        (record) =>
          `${record.invoiceNumber} ${record.partyName} ${record.status} ${invoicePaymentStatus(record)} ${invoicePaymentStatus(record) === 'Partially paid' ? 'Part paid' : ''}`
            .toLocaleLowerCase()
            .includes(query) &&
          (status === 'ALL' ||
            (status === 'DUE'
              ? record.status !== 'CANCELLED' &&
                BigInt(record.balancePaise) > 0n
              : invoicePaymentStatus(record) === status)) &&
          (source === 'ALL' ||
            Boolean(record.imported) === (source === 'IMPORTED')) &&
          (!fromDate || record.invoiceDate >= fromDate) &&
          (!toDate || record.invoiceDate <= toDate),
      )
      .sort(
        (left, right) =>
          (sort.descending ? -1 : 1) *
            compareInvoices(left, right, sort.field) ||
          left.id.localeCompare(right.id),
      );
  }, [invoices, search, status, source, fromDate, toDate, sort]);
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
  const today = todayInIndia();
  const previous = new Date(`${today}T12:00:00Z`);
  previous.setUTCDate(previous.getUTCDate() - 1);
  const yesterday = previous.toISOString().slice(0, 10);
  const monthStart = `${today.slice(0, 7)}-01`;
  function chooseRange(from: string, to: string) {
    setFromDate(from);
    setToDate(to);
    setPage(0);
  }
  function changeSort(field: SortField) {
    setSort({
      field,
      descending: sort.field === field ? !sort.descending : false,
    });
    setPage(0);
  }
  function header(
    label: string,
    field: SortField,
    key: SalesColumnKey,
    numeric = false,
  ) {
    const direction =
      sort.field === field
        ? sort.descending
          ? 'descending'
          : 'ascending'
        : 'none';
    return (
      <th
        scope="col"
        aria-label={label}
        aria-sort={direction}
        className={numeric ? 'text-right' : undefined}
      >
        <button
          type="button"
          className="sort-header"
          aria-label={`Sort by ${label}`}
          onClick={() => changeSort(field)}
        >
          {label}
          <Icon
            name={
              direction === 'ascending'
                ? 'arrow-up'
                : direction === 'descending'
                  ? 'arrow-down'
                  : 'sort'
            }
          />
        </button>
        {resizeHandle(key)}
      </th>
    );
  }
  function clearFilters() {
    onSearch('');
    setStatus('ALL');
    setSource('ALL');
    setFromDate('');
    setToDate('');
    setPage(0);
  }
  return (
    <>
      <PageHeader
        eyebrow={pendingPayments ? 'COLLECTIONS' : 'SALES REGISTER'}
        title={pendingPayments ? 'Pending Payments' : 'Sales'}
        description={
          pendingPayments
            ? 'Issued invoices with a remaining balance'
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
              placeholder="Search invoice number or Party…"
              autoFocus
              autoComplete="off"
              value={search}
              onChange={(event) => {
                onSearch(event.target.value);
                setPage(0);
              }}
            />
          </div>
          <div
            className="segmented-control"
            role="group"
            aria-label="Quick invoice dates"
          >
            {[
              ['Today', today, today],
              ['Yesterday', yesterday, yesterday],
              ['This month', monthStart, today],
            ].map(([label, from, to]) => (
              <button
                key={label}
                type="button"
                aria-pressed={fromDate === from && toDate === to}
                onClick={() => chooseRange(from, to)}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              aria-expanded={advanced}
              aria-controls="sales-detailed-filters"
              onClick={() => setAdvanced(!advanced)}
            >
              Choose dates
            </button>
          </div>
          <ActionMenu
            label="Columns"
            text="Columns"
            icon="columns"
            items={[
              {
                label: 'Received',
                checked: showReceived,
                onSelect: () =>
                  setColumnOverrides({
                    ...columnOverrides,
                    received: !showReceived,
                  }),
              },
              {
                label: 'Reset visible columns',
                onSelect: () => setColumnOverrides({}),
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
        </div>
        <div
          className="sales-status-filters"
          role="group"
          aria-label="Payment state shortcuts"
        >
          {[
            ['All', 'ALL'],
            ...(!pendingPayments ? [['Due', 'DUE']] : []),
            ['Unpaid', 'Unpaid'],
            ['Part paid', 'Partially paid'],
            ...(!pendingPayments ? [['Paid', 'Paid']] : []),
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
              {label}
            </button>
          ))}
        </div>
        <div className="sales-range-line">
          <span className="muted sales-match-count" role="status">
            {filtered.length} matching / {invoices.length} saved invoices
          </span>
          <span>
            {fromDate ? displayDate(fromDate) : 'All dates'}
            {toDate ? ` – ${displayDate(toDate)}` : fromDate ? ' onwards' : ''}
          </span>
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
              Status
              <select
                aria-label="Invoice status"
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value);
                  setPage(0);
                }}
              >
                <option value="ALL">All statuses</option>
                {!pendingPayments && (
                  <option value="DUE">Due (active invoices)</option>
                )}
                {(pendingPayments
                  ? ['Partially paid', 'Unpaid']
                  : ['Paid', 'Partially paid', 'Unpaid', 'Cancelled']
                ).map((value) => (
                  <option key={value} value={value}>
                    {value === 'Partially paid' ? 'Part paid' : value}
                  </option>
                ))}
              </select>
            </label>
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
                onChange={(event) => {
                  setFromDate(event.target.value);
                  setPage(0);
                }}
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
                onChange={(event) => {
                  setToDate(event.target.value);
                  setPage(0);
                }}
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
              className="sales-table sales-table--resizable"
              style={{
                width: visibleColumns.reduce(
                  (sum, key) => sum + actualWidth(key),
                  0,
                ),
              }}
            >
              <caption className="sr-only">
                Sales invoices. Activate a sortable column heading to sort.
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
                  <th
                    scope="col"
                    className="sales-ordinal-cell"
                    aria-label="Sr. No."
                  >
                    Sr. No.
                    {resizeHandle('srNo')}
                  </th>
                  {header('Invoice', 'NUMBER', 'invoice')}
                  {header('Date', 'DATE', 'date')}
                  {header('Party', 'PARTY', 'party')}
                  {header('Total', 'TOTAL', 'total', true)}
                  {showReceived &&
                    header('Received', 'RECEIVED', 'received', true)}
                  {header('Due', 'BALANCE', 'due', true)}
                  <th scope="col" aria-label="Status">
                    Status{resizeHandle('status')}
                  </th>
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
                {filtered
                  .slice(currentPage * 25, (currentPage + 1) * 25)
                  .map((record, rowIndex) => {
                    const state = invoicePaymentStatus(record);
                    return (
                      <tr
                        key={record.id}
                        data-invoice-state={record.status}
                        data-payment-state={state}
                      >
                        <td className="sales-ordinal-cell">
                          {currentPage * 25 + rowIndex + 1}
                        </td>
                        <td className="sales-invoice-cell">
                          <button
                            className="invoice-link"
                            aria-label={`Open invoice ${record.invoiceNumber}`}
                            onClick={() => onOpenInvoice(record.id)}
                          >
                            {record.invoiceNumber}
                          </button>
                          {record.imported && (
                            <span className="imported-label">Imported</span>
                          )}
                        </td>
                        <td className="sales-date-cell">
                          {displayDate(record.invoiceDate)}
                        </td>
                        <td className="sales-party-cell">
                          <span title={record.partyName}>
                            {record.partyName}
                          </span>
                        </td>
                        <td className="text-right sales-money sales-total">
                          {money(record.totalPaise)}
                        </td>
                        {showReceived && (
                          <td className="text-right sales-money">
                            {money(record.receivedPaise)}
                          </td>
                        )}
                        <td className="text-right sales-money sales-balance">
                          <span
                            className={`balance-pill ${record.status === 'CANCELLED' ? 'balance-pill--neutral' : BigInt(record.balancePaise) > 0n ? 'balance-pill--due' : 'balance-pill--paid'}`}
                          >
                            {money(record.balancePaise)}
                          </span>
                        </td>
                        <td>
                          <StatusBadge tone={invoicePaymentTone(state)}>
                            {state === 'Partially paid' ? 'Part paid' : state}
                          </StatusBadge>
                          {record.status === 'CANCELLED' && (
                            <small className="record-subtitle">
                              No amount due
                            </small>
                          )}
                        </td>
                        <td className="sales-actions-cell">
                          <ActionMenu
                            label={`Invoice actions for ${record.invoiceNumber}`}
                            items={[
                              {
                                label: 'Open invoice',
                                onSelect: () => onOpenInvoice(record.id),
                              },
                              ...(onQuickPayInvoice &&
                              record.status === 'ISSUED' &&
                              BigInt(record.balancePaise) > 0n
                                ? [
                                    {
                                      label: 'Receive payment',
                                      onSelect: () =>
                                        onQuickPayInvoice(record.id),
                                    },
                                  ]
                                : []),
                            ]}
                          />
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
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
            <div className="sales-pagination">
              <span className="muted">
                Showing {currentPage * 25 + 1}–
                {Math.min((currentPage + 1) * 25, filtered.length)} of{' '}
                {filtered.length}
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
              <p className="muted">
                Issued invoices with a remaining balance appear here.
              </p>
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
