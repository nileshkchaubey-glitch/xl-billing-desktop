import { useMemo, useState } from 'react';
import type { InvoiceSummary } from '../../../../../packages/contracts';
import { ActionMenu } from '../../components/ActionMenu';
import { EmptyState } from '../../components/EmptyState';
import { Icon } from '../../components/Icon';
import { PageHeader } from '../../components/PageHeader';
import { SortHeader } from '../../components/SortHeader';
import { StatusBadge } from '../../components/StatusBadge';
import { displayDate, money, todayInIndia } from '../../lib/money';

type SortField = 'DATE' | 'NUMBER' | 'PARTY' | 'TOTAL' | 'RECEIVED' | 'BALANCE';
function paymentStatus(record: InvoiceSummary) {
  return record.status === 'CANCELLED'
    ? 'Cancelled'
    : BigInt(record.balancePaise) === 0n
      ? 'Paid'
      : BigInt(record.balancePaise) < BigInt(record.totalPaise)
        ? 'Partially paid'
        : 'Unpaid';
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
  invoices,
  columns = 'DETAILED',
  search,
  onSearch,
  onNewSale,
  onOpenInvoice,
}: {
  invoices: InvoiceSummary[];
  columns?: 'STANDARD' | 'DETAILED';
  search: string;
  onSearch: (search: string) => void;
  onNewSale: () => void;
  onOpenInvoice: (id: string) => void;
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
    Partial<Record<'date' | 'received', boolean>>
  >({});
  const [density, setDensity] = useState('DEFAULT');
  const [advanced, setAdvanced] = useState(false);
  const showDate = columnOverrides.date ?? columns === 'DETAILED';
  const showReceived = columnOverrides.received ?? columns === 'DETAILED';
  const hasFilters = Boolean(
    search || status !== 'ALL' || source !== 'ALL' || fromDate || toDate,
  );
  const invalidDates = Boolean(fromDate && toDate && fromDate > toDate);
  const filtered = useMemo(() => {
    const query = search.toLocaleLowerCase();
    return invoices
      .filter(
        (record) =>
          `${record.invoiceNumber} ${record.partyName} ${record.status} ${paymentStatus(record)} ${paymentStatus(record) === 'Partially paid' ? 'Part paid' : ''}`
            .toLocaleLowerCase()
            .includes(query) &&
          (status === 'ALL' ||
            (status === 'DUE'
              ? record.status !== 'CANCELLED' &&
                BigInt(record.balancePaise) > 0n
              : paymentStatus(record) === status)) &&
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
  function header(label: string, field: SortField, numeric = false) {
    return (
      <SortHeader
        label={label}
        numeric={numeric}
        direction={
          sort.field === field
            ? sort.descending
              ? 'descending'
              : 'ascending'
            : undefined
        }
        onSort={() => changeSort(field)}
      />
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
        eyebrow="SALES REGISTER"
        title="Sales"
        description="Invoices, receipts and balances in one place."
        actions={
          <button className="button primary" onClick={onNewSale}>
            <Icon name="plus" />
            New Sale
          </button>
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
          <div
            className="segmented-control"
            role="group"
            aria-label="Payment state shortcuts"
          >
            {[
              ['All', 'ALL'],
              ['Due', 'DUE'],
              ['Paid', 'Paid'],
            ].map(([label, value]) => (
              <button
                key={value}
                type="button"
                aria-pressed={status === value}
                onClick={() => {
                  setStatus(value);
                  setPage(0);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            className="button sales-more-filters"
            type="button"
            aria-expanded={advanced}
            aria-controls="sales-detailed-filters"
            onClick={() => setAdvanced(!advanced)}
          >
            Filters & view
          </button>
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
            <ActionMenu
              label="Columns"
              text="Columns"
              icon="columns"
              items={[
                {
                  label: 'Date',
                  checked: showDate,
                  onSelect: () =>
                    setColumnOverrides({ ...columnOverrides, date: !showDate }),
                },
                {
                  label: 'Received',
                  checked: showReceived,
                  onSelect: () =>
                    setColumnOverrides({
                      ...columnOverrides,
                      received: !showReceived,
                    }),
                },
              ]}
            />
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
                <option value="DUE">Due (active invoices)</option>
                {['Paid', 'Partially paid', 'Unpaid', 'Cancelled'].map(
                  (value) => (
                    <option key={value} value={value}>
                      {value === 'Partially paid' ? 'Part paid' : value}
                    </option>
                  ),
                )}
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
          <p className="muted">
            Filtered invoice totals · {totals.count} active invoices · current
            balances, cancelled excluded
          </p>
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
              <span>Invoice due</span>
              <strong>{money(totals.due)}</strong>
            </div>
          </div>
        </section>
        <div className="card register sales-table-card">
          <div
            className="register-scroll"
            role="region"
            aria-label="Sales invoices, scroll horizontally for all columns"
            tabIndex={0}
          >
            <table
              className={`sales-table ${!showDate && !showReceived ? 'sales-table--simple' : ''}`}
            >
              <caption className="sr-only">
                Sales invoices. Activate a column heading to sort.
              </caption>
              <thead>
                <tr>
                  {header('Invoice', 'NUMBER')}
                  {showDate && header('Date', 'DATE')}
                  {header('Party', 'PARTY')}
                  {header('Total', 'TOTAL', true)}
                  {showReceived && header('Received', 'RECEIVED', true)}
                  {header('Due', 'BALANCE', true)}
                  <th scope="col">Status</th>
                  <th scope="col" className="sales-actions-cell">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered
                  .slice(currentPage * 25, (currentPage + 1) * 25)
                  .map((record) => {
                    const state = paymentStatus(record);
                    return (
                      <tr key={record.id} data-invoice-state={record.status}>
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
                        {showDate && (
                          <td className="sales-date-cell">
                            {displayDate(record.invoiceDate)}
                          </td>
                        )}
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
                          <StatusBadge
                            tone={
                              state === 'Paid'
                                ? 'success'
                                : state === 'Partially paid'
                                  ? 'warning'
                                  : state === 'Unpaid'
                                    ? 'info'
                                    : 'neutral'
                            }
                          >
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
              <p className="muted">
                Try another invoice number, Party or date range.
              </p>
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
          {!invoices.length && (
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
