import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Button } from '../../components/FormControls';
import { ListTable } from '../../components/register/ListTable';
import { usePageMemory } from '../../components/pageMemory';
import type {
  BillingApi,
  Item,
  ItemSalesTraceFilter,
  ItemSalesTracePage,
  ItemSalesTraceSort,
} from '../../../../../packages/contracts';
import { useRegisterDateRange } from '../../components/register/dateRange';
import {
  ListDates,
  ListMatches,
  ListSearch,
} from '../../components/register/ListParts';
import {
  registerRowKeys,
  ROW_FOCUS,
} from '../../components/register/rowKeyboard';
import {
  SortHeader,
  type RegisterSort,
} from '../../components/register/SortHeader';
import { ErrorBanner } from '../../components/ui';
import { displayDate, errorMessage, money } from '../../lib/money';
import { ItemColumns } from './ItemColumns';

const pageSize = 25;
const searchDelay = 180;
const emptyFilters = { itemName: '', partyName: '' };
const initialSort = { field: 'date', descending: true } as const;
const optionalColumns = ['Quantity', 'Line amount', 'Source'];

export function ItemSalesTrace({
  api,
  item,
  onOpenInvoice,
}: {
  api: BillingApi;
  item: Item | null;
  onOpenInvoice: (id: string) => void;
}) {
  const heading = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const itemInput = useRef<HTMLInputElement>(null);
  const partyInput = useRef<HTMLInputElement>(null);
  const table = useRef<HTMLTableElement>(null);
  const exactItem = useRef(item);
  const [selected, setSelected] = useState(item);
  // Filters, sort, columns and page stay per item while the app is open,
  // so Back from an invoice returns to the same history (#77).
  const memory = `item-trace:${item?.id ?? 'all'}`;
  const [filters, setFilters] = usePageMemory(memory, 'filters', emptyFilters);
  const [sort, setSort] = usePageMemory<RegisterSort<ItemSalesTraceSort>>(
    memory,
    'sort',
    initialSort,
  );
  const [hidden, setHidden] = usePageMemory<string[]>(memory, 'hidden', []);
  const [offset, setOffset] = usePageMemory(memory, 'offset', 0);
  const [retry, setRetry] = useState(0);
  const [delay, setDelay] = useState(0);
  const dates = useRegisterDateRange(filtersChanged, memory);
  const { from: fromDate, to: toDate, invalid: datesInvalid } = dates;
  const [response, setResponse] = useState<{
    request: ItemSalesTraceFilter;
    api: BillingApi;
    retry: number;
    page: ItemSalesTracePage | null;
    error: string | null;
  } | null>(null);
  useEffect(() => {
    (exactItem.current ? headingRef : itemInput).current?.focus();
  }, []);

  const request = useMemo(() => {
    const itemName = filters.itemName.trim();
    const partyName = filters.partyName.trim();
    if (!selected && !itemName && !partyName && !fromDate && !toDate)
      return null;
    if (datesInvalid) return null;
    const query: ItemSalesTraceFilter = { offset, limit: pageSize };
    if (selected) query.itemId = selected.id;
    if (itemName || partyName || fromDate || toDate || sort !== initialSort) {
      query.search = {
        itemName: itemName || undefined,
        partyName: partyName || undefined,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        sort: sort.field,
        descending: sort.descending,
      };
    }
    return query;
  }, [selected, filters, fromDate, toDate, datesInvalid, offset, sort]);
  const current =
    response?.request === request &&
    response.api === api &&
    response.retry === retry
      ? response
      : null;

  useEffect(() => {
    if (!request) return;
    let active = true;
    function load() {
      if (!request) return;
      api
        .itemSalesTrace(request)
        .then((page) => {
          if (active) setResponse({ request, api, retry, page, error: null });
        })
        .catch((cause) => {
          if (active)
            setResponse({
              request,
              api,
              retry,
              page: null,
              error: errorMessage(cause),
            });
        });
    }
    const timer = delay ? window.setTimeout(load, delay) : undefined;
    if (!delay) load();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [api, delay, request, retry]);

  function filtersChanged() {
    setOffset(0);
    setDelay(searchDelay);
  }
  function updateFilter(field: keyof typeof filters, value: string) {
    if (field === 'itemName') setSelected(null);
    setFilters((current) => ({ ...current, [field]: value }));
    filtersChanged();
  }
  function changePage(next: number) {
    setOffset(next);
    setDelay(0);
    headingRef.current?.focus({ preventScroll: true });
  }
  function sortable(field: ItemSalesTraceSort, label: string) {
    return (
      <SortHeader
        label={label}
        field={field}
        sort={sort}
        numeric={field === 'rate'}
        onSort={() => {
          setSort({
            field,
            descending:
              field === sort.field ? !sort.descending : field === 'date',
          });
          setOffset(0);
          setDelay(0);
        }}
      />
    );
  }
  const rows = current?.page?.rows ?? [];
  const status = datesInvalid
    ? ''
    : !request
      ? 'Type an Item or Party name, or choose dates.'
      : !current
        ? 'Loading sales history…'
        : current.error
          ? ''
          : rows.length
            ? `Showing ${offset + 1}–${offset + rows.length} sales lines`
            : 'No sales match these filters.';
  const filtered =
    selected || filters.itemName || filters.partyName || fromDate || toDate;

  return (
    <section className="bill-list item-history" aria-labelledby={heading}>
      <h2 id={heading} tabIndex={-1} ref={headingRef}>
        {selected ? `Sales history: ${selected.name}` : 'Sales history'}
      </h2>
      <p>
        Names and rates as saved on each bill. An old imported bill shows here
        only when its Item is linked.
      </p>
      <div className="list-tools">
        <ListSearch
          label="Item name"
          placeholder="Item name"
          value={selected?.name ?? filters.itemName}
          onChange={(value) => updateFilter('itemName', value)}
          inputRef={itemInput}
          tableRef={table}
          maxLength={160}
        />
        <ListSearch
          label="Party name"
          placeholder="Party name"
          value={filters.partyName}
          onChange={(value) => updateFilter('partyName', value)}
          inputRef={partyInput}
          tableRef={table}
          maxLength={160}
        />
        <ListDates
          dates={dates}
          label="Bill dates"
          fromLabel="From date"
          toLabel="To date"
        />
        <ItemColumns
          columns={optionalColumns}
          hidden={hidden}
          onChange={setHidden}
        />
      </div>
      <ListMatches
        text={status}
        dates={dates}
        onClear={
          filtered
            ? () => {
                setSelected(null);
                setFilters(emptyFilters);
                dates.clear();
                setOffset(0);
                setDelay(0);
                itemInput.current?.focus();
              }
            : undefined
        }
      />
      {current?.error && (
        <div className="item-history-problem">
          <ErrorBanner message={current.error} />
          <Button
            onClick={() => {
              setDelay(0);
              setRetry((n) => n + 1);
              headingRef.current?.focus({ preventScroll: true });
            }}
          >
            Try again
          </Button>
        </div>
      )}
      {request && !current?.error && (
        <div className="card register list-table-card">
          <div
            className="register-scroll"
            role="region"
            aria-label="Item sales history, scroll horizontally for all columns"
            aria-busy={!current}
            tabIndex={0}
          >
            <ListTable
              name="Item sales history"
              ref={table}
              className="bill-table item-table"
              onKeyDown={registerRowKeys(table, itemInput)}
            >
              <thead>
                <tr>
                  {sortable('date', 'Date')}
                  {sortable('item', 'Item')}
                  {sortable('party', 'Party')}
                  {sortable('rate', 'Saved rate')}
                  <th scope="col">Invoice number</th>
                  {!hidden.includes('Quantity') && (
                    <th scope="col">Quantity</th>
                  )}
                  {!hidden.includes('Line amount') && (
                    <th
                      scope="col"
                      title="Before the bill discount"
                      className="text-right"
                    >
                      Line amount
                    </th>
                  )}
                  {!hidden.includes('Source') && <th scope="col">Source</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={`${row.invoiceId}:${row.imported}:${row.position}`}>
                    <td>{displayDate(row.invoiceDate)}</td>
                    <td>
                      <span className="item-text">{row.itemName}</span>
                    </td>
                    <td>
                      <span className="item-text">{row.partyName}</span>
                    </td>
                    <td className="text-right sales-money">
                      {money(row.ratePaise)}
                    </td>
                    <td>
                      <button
                        className="invoice-link"
                        type="button"
                        {...{ [ROW_FOCUS]: '' }}
                        aria-label={`Open invoice ${row.invoiceNumber}, line ${row.position + 1}`}
                        onClick={() => onOpenInvoice(row.invoiceId)}
                      >
                        {row.invoiceNumber}
                      </button>
                    </td>
                    {!hidden.includes('Quantity') && (
                      <td>
                        {row.quantity} {row.unit}
                      </td>
                    )}
                    {!hidden.includes('Line amount') && (
                      <td className="text-right sales-money">
                        {money(row.amountPaise)}
                      </td>
                    )}
                    {!hidden.includes('Source') && (
                      <td>{row.imported ? 'Imported' : 'This app'}</td>
                    )}
                  </tr>
                ))}
              </tbody>
            </ListTable>
          </div>
          <div className="list-pages">
            <span className="list-keys">
              ↑ ↓ move · Enter open bill · Esc back to search, then Item list
            </span>
            <Button
              disabled={offset === 0}
              onClick={() => changePage(Math.max(0, offset - pageSize))}
            >
              Previous
            </Button>
            <Button
              disabled={!current?.page?.hasMore}
              onClick={() => changePage(offset + pageSize)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
