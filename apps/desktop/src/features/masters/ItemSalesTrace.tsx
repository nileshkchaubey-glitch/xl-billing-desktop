import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { usePageMemory } from '../../components/pageMemory';
import type {
  BillingApi,
  Item,
  ItemSalesTraceFilter,
  ItemSalesTracePage,
  ItemSalesTraceSort,
} from '../../../../../packages/contracts';
import { ErrorBanner } from '../../components/ui';
import { displayDate, errorMessage, money } from '../../lib/money';
import { ItemColumns, ItemSortHeader } from './ItemRegisterColumns';

const pageSize = 25;
const searchDelay = 180;
const emptyFilters = { itemName: '', partyName: '', fromDate: '', toDate: '' };
const initialSort = { key: 'date', descending: true } as const;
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
  const exactItem = useRef(item);
  const [selected, setSelected] = useState(item);
  // Filters, sort, columns and page stay per item while the app is open,
  // so Back from an invoice returns to the same history (#77).
  const memory = `item-trace:${item?.id ?? 'all'}`;
  const [filters, setFilters] = usePageMemory(memory, 'filters', emptyFilters);
  const [sort, setSort] = usePageMemory<{
    key: ItemSalesTraceSort;
    descending: boolean;
  }>(memory, 'sort', initialSort);
  const [hidden, setHidden] = usePageMemory<string[]>(memory, 'hidden', []);
  const [offset, setOffset] = usePageMemory(memory, 'offset', 0);
  const [retry, setRetry] = useState(0);
  const [delay, setDelay] = useState(0);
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
    const { fromDate, toDate } = filters;
    if (!selected && !itemName && !partyName && !fromDate && !toDate)
      return null;
    if (fromDate && toDate && fromDate > toDate) return null;
    const query: ItemSalesTraceFilter = { offset, limit: pageSize };
    if (selected) query.itemId = selected.id;
    if (itemName || partyName || fromDate || toDate || sort !== initialSort) {
      query.search = {
        itemName: itemName || undefined,
        partyName: partyName || undefined,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        sort: sort.key,
        descending: sort.descending,
      };
    }
    return query;
  }, [selected, filters, offset, sort]);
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

  function updateFilter(field: keyof typeof filters, value: string) {
    if (field === 'itemName') setSelected(null);
    setFilters((current) => ({ ...current, [field]: value }));
    setOffset(0);
    setDelay(searchDelay);
  }
  function changePage(next: number) {
    setOffset(next);
    setDelay(0);
    headingRef.current?.focus({ preventScroll: true });
  }
  function sortable(key: ItemSalesTraceSort, label: string) {
    return (
      <ItemSortHeader
        label={label}
        numeric={key === 'rate'}
        direction={
          sort.key === key
            ? sort.descending
              ? 'descending'
              : 'ascending'
            : undefined
        }
        onSort={() => {
          setSort({
            key,
            descending: key === sort.key ? !sort.descending : key === 'date',
          });
          setOffset(0);
          setDelay(0);
        }}
      />
    );
  }

  return (
    <section
      className="card register item-register item-rate-history"
      aria-labelledby={heading}
    >
      <div className="item-history-heading">
        <h2 id={heading} tabIndex={-1} ref={headingRef}>
          {selected
            ? `Sales Rate History — ${selected.name}`
            : 'Sales Rate History'}
        </h2>
        <p className="muted">
          Search current Item and Party names. Results show names and rates
          saved on issued invoices. Imported lines need a verified Item link.
        </p>
      </div>
      <div className="item-search-toolbar item-history-filters">
        <label className="item-register-field">
          <span>Item name</span>
          <input
            ref={itemInput}
            maxLength={160}
            value={selected?.name ?? filters.itemName}
            autoComplete="off"
            onChange={(event) => updateFilter('itemName', event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                updateFilter('itemName', '');
              }
            }}
          />
        </label>
        <label className="item-register-field">
          <span>Party name</span>
          <input
            maxLength={160}
            value={filters.partyName}
            autoComplete="off"
            onChange={(event) => updateFilter('partyName', event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                updateFilter('partyName', '');
              }
            }}
          />
        </label>
        <label className="item-register-field">
          <span>From date</span>
          <input
            type="date"
            value={filters.fromDate}
            onChange={(event) => updateFilter('fromDate', event.target.value)}
          />
        </label>
        <label className="item-register-field">
          <span>To date</span>
          <input
            type="date"
            value={filters.toDate}
            onChange={(event) => updateFilter('toDate', event.target.value)}
          />
        </label>
        <button
          className="button"
          type="button"
          onClick={() => {
            setSelected(null);
            setFilters(emptyFilters);
            setOffset(0);
            setDelay(0);
            itemInput.current?.focus();
          }}
        >
          Clear filters
        </button>
        <ItemColumns
          columns={optionalColumns}
          hidden={hidden}
          onChange={setHidden}
        />
      </div>
      {filters.fromDate &&
      filters.toDate &&
      filters.fromDate > filters.toDate ? (
        <ErrorBanner message="From date must be on or before To date." />
      ) : !request ? (
        <p className="item-history-message" role="status">
          Enter an Item or Party name, or choose a date range.
        </p>
      ) : (
        <>
          <div
            className="register-scroll"
            role="region"
            aria-label="Item sales history, scroll horizontally for all columns"
            aria-busy={!current}
            tabIndex={0}
          >
            <table className="item-table">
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
                      title="Before invoice discount"
                      className="text-right"
                    >
                      Line amount
                    </th>
                  )}
                  {!hidden.includes('Source') && <th scope="col">Source</th>}
                </tr>
              </thead>
              <tbody>
                {current?.page?.rows.map((row) => (
                  <tr key={`${row.invoiceId}:${row.imported}:${row.position}`}>
                    <td>{displayDate(row.invoiceDate)}</td>
                    <td>
                      <strong className="item-cell-text">{row.itemName}</strong>
                    </td>
                    <td className="item-history-party">
                      <span className="item-cell-text">{row.partyName}</span>
                    </td>
                    <td className="text-right item-rate">
                      {money(row.ratePaise)}
                    </td>
                    <td>
                      <button
                        className="button item-invoice-link"
                        type="button"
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
                      <td className="text-right">{money(row.amountPaise)}</td>
                    )}
                    {!hidden.includes('Source') && (
                      <td>{row.imported ? 'Imported' : 'Native'}</td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!current && (
            <p className="item-history-message" role="status">
              Loading sales history…
            </p>
          )}
          {current?.error && (
            <div className="item-history-message">
              <ErrorBanner message={current.error} />
              <button
                className="button"
                type="button"
                onClick={() => {
                  setDelay(0);
                  setRetry((n) => n + 1);
                  headingRef.current?.focus({ preventScroll: true });
                }}
              >
                Retry sales history
              </button>
            </div>
          )}
          {current?.page && (
            <div className="register-toolbar item-register-footer">
              <span role="status">
                {current.page.rows.length
                  ? `Showing ${offset + 1}–${offset + current.page.rows.length} sales lines`
                  : 'No issued sales lines match these filters.'}
              </span>
              <nav aria-label="Item sales history pages">
                <button
                  className="button"
                  type="button"
                  disabled={offset === 0}
                  onClick={() => changePage(Math.max(0, offset - pageSize))}
                >
                  Previous sales
                </button>
                <button
                  className="button"
                  type="button"
                  disabled={!current.page.hasMore}
                  onClick={() => changePage(offset + pageSize)}
                >
                  Next sales
                </button>
              </nav>
            </div>
          )}
        </>
      )}
    </section>
  );
}
