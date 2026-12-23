import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { usePageMemory } from '../../components/pageMemory';
import { ListTable } from '../../components/register/ListTable';
import type {
  BillingApi,
  RecycleBinEntry,
} from '../../../../../packages/contracts';
import { DateInput } from '../../components/DateInput';
import { Button, Select } from '../../components/FormControls';
import { ListHeading, ListSearch } from '../../components/register/ListParts';
import { ErrorBanner } from '../../components/ui';
import { displayDate, errorMessage, money } from '../../lib/money';
import {
  loadPurchaseBinRows,
  type PurchaseBinRow,
} from '../purchases/purchaseRegisterModel';

const pageSize = 25;

export function RecycleBin({ api }: { api: BillingApi }) {
  const id = useId();
  const radios = useRef(new Map<string, HTMLInputElement>());
  const searchInput = useRef<HTMLInputElement>(null);
  const table = useRef<HTMLTableElement>(null);
  // Filters, page and the chosen row stay while the app is open (#77).
  const [fromDate, setFromDate] = usePageMemory('recycle-bin', 'from', '');
  const [toDate, setToDate] = usePageMemory('recycle-bin', 'to', '');
  const [cleared, setCleared] = useState(0);
  const [type, setType] = usePageMemory<
    'ALL' | RecycleBinEntry['transactionType'] | 'Purchase'
  >('recycle-bin', 'type', 'ALL');
  // Purchase bills sit in their own bin table (#99); shown read-only below.
  const purchaseOnly = type === 'Purchase';
  const [search, setSearch] = usePageMemory('recycle-bin', 'search', '');
  const [selectedId, setSelectedId] = usePageMemory<string | null>(
    'recycle-bin',
    'selected',
    null,
  );
  const [offset, setOffset] = usePageMemory('recycle-bin', 'offset', 0);
  const [refresh, setRefresh] = useState(0);
  const [response, setResponse] = useState<{
    identity: string;
    api: BillingApi;
    entries: RecycleBinEntry[];
    error: string | null;
  } | null>(null);
  const invalidRange = Boolean(fromDate && toDate && fromDate > toDate);
  const query = search.trim();
  const identity = JSON.stringify([
    fromDate,
    toDate,
    type,
    query,
    offset,
    refresh,
  ]);
  const current =
    response?.identity === identity && response.api === api ? response : null;
  const loading = !invalidRange && !purchaseOnly && !current;
  const error = current?.error ?? null;
  const visible =
    !invalidRange && !error ? (current?.entries.slice(0, pageSize) ?? []) : [];
  const hasNext = (current?.entries.length ?? 0) > pageSize;
  const selected = visible.find((entry) => entry.id === selectedId);
  const hasFilters = Boolean(fromDate || toDate || type !== 'ALL' || search);

  useEffect(() => {
    if (invalidRange || type === 'Purchase') return;
    let active = true;
    api
      .listRecycleBinEntries({
        partyId: null,
        fromDate: fromDate || null,
        toDate: toDate || null,
        transactionType: type === 'ALL' ? null : type,
        search: query || null,
        offset,
        limit: pageSize + 1,
      })
      .then((entries) => {
        if (active) setResponse({ identity, api, entries, error: null });
      })
      .catch((cause) => {
        if (active)
          setResponse({
            identity,
            api,
            entries: [],
            error: errorMessage(cause),
          });
      });
    return () => {
      active = false;
    };
  }, [api, fromDate, toDate, type, query, offset, identity, invalidRange]);

  const [purchases, setPurchases] = useState<{
    refresh: number;
    api: BillingApi;
    rows: PurchaseBinRow[];
    error: string | null;
  } | null>(null);
  useEffect(() => {
    let active = true;
    loadPurchaseBinRows(api)
      .then((rows) => {
        if (active) setPurchases({ refresh, api, rows, error: null });
      })
      .catch((cause) => {
        if (active)
          setPurchases({ refresh, api, rows: [], error: errorMessage(cause) });
      });
    return () => {
      active = false;
    };
  }, [api, refresh]);
  const purchaseRows =
    purchases?.api === api && purchases.refresh === refresh && !invalidRange
      ? purchases.rows.filter((row) => {
          const text = query.toLocaleLowerCase();
          return (
            (type === 'ALL' || purchaseOnly) &&
            (!fromDate || row.deletedOn >= fromDate) &&
            (!toDate || row.deletedOn <= toDate) &&
            (!text ||
              `${row.supplierName} ${row.purchaseNumber}`
                .toLocaleLowerCase()
                .includes(text))
          );
        })
      : [];
  const purchaseError =
    purchases?.api === api && (type === 'ALL' || purchaseOnly)
      ? purchases.error
      : null;
  const purchasesLoading =
    purchaseOnly &&
    !invalidRange &&
    !(purchases?.api === api && purchases.refresh === refresh);

  // Every new filter starts on the first page with no row chosen.
  function fromStart() {
    setSelectedId(null);
    setOffset(0);
  }
  function turnPage(step: number) {
    setSelectedId(null);
    setOffset((value) => Math.max(0, value + step * pageSize));
  }
  function clearFilters() {
    setFromDate('');
    setToDate('');
    // New date boxes, so a half typed date goes too.
    setCleared((count) => count + 1);
    setType('ALL');
    setSearch('');
    fromStart();
  }

  function selectRow(entry: RecycleBinEntry) {
    setSelectedId(entry.id);
    radios.current.get(entry.id)?.focus();
  }

  function selectWithKeyboard(
    event: KeyboardEvent<HTMLInputElement>,
    index: number,
  ) {
    if (event.key === 'Escape') {
      event.preventDefault();
      setSelectedId(null);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      selectRow(visible[index]);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = Math.max(
        0,
        Math.min(
          visible.length - 1,
          index + (event.key === 'ArrowDown' ? 1 : -1),
        ),
      );
      selectRow(visible[next]);
    }
  }

  const dateProblem = `${id}-date-error`;
  return (
    <section className="bill-list" aria-label="Recycle Bin">
      <ListHeading title="Recycle Bin" chip="Deleted">
        <Button
          disabled={loading || purchasesLoading || invalidRange}
          onClick={() => {
            setSelectedId(null);
            setRefresh((value) => value + 1);
          }}
        >
          Refresh
        </Button>
      </ListHeading>
      <p className="old-note">
        Sales, receipts and purchase bills that you delete stay here. You cannot
        restore them yet.
      </p>
      <div className="list-tools">
        <ListSearch
          label="Search party or reference"
          placeholder="Party name or reference"
          value={search}
          maxLength={1000}
          inputRef={searchInput}
          tableRef={table}
          onChange={(value) => {
            setSearch(value);
            fromStart();
          }}
        />
        <Select
          aria-label="Transaction type"
          value={type}
          onChange={(event) => {
            setType(event.target.value as typeof type);
            fromStart();
          }}
        >
          <option value="ALL">All Transactions</option>
          <option value="Sale">Sale</option>
          <option value="Payment-In">Payment-In</option>
          <option value="Purchase">Purchase</option>
        </Select>
        <div
          className="old-dates"
          role="group"
          aria-labelledby={`${id}-deleted`}
        >
          <span id={`${id}-deleted`}>Deleted on</span>
          {(
            [
              ['From', fromDate, setFromDate],
              ['To', toDate, setToDate],
            ] as const
          ).map(([label, value, change]) => (
            <label key={label} className="list-date">
              <span>{label}</span>
              <DateInput
                key={cleared}
                aria-label={label}
                value={value}
                aria-invalid={invalidRange || undefined}
                aria-describedby={invalidRange ? dateProblem : undefined}
                onChange={(date) => {
                  change(date);
                  fromStart();
                }}
              />
            </label>
          ))}
        </div>
        <Button disabled={!hasFilters} onClick={clearFilters}>
          Clear filters
        </Button>
      </div>
      <ErrorBanner
        message={error ? `Unable to load Recycle Bin: ${error}` : null}
      />
      {loading && (
        <p className="old-note" role="status">
          Loading deleted transactions…
        </p>
      )}
      {invalidRange && (
        <p className="list-problem" id={dateProblem} role="alert">
          From date must be on or before To date.
        </p>
      )}
      <div className="list-table-card old-table" hidden={purchaseOnly}>
        <div
          className="register-scroll"
          role="region"
          aria-label="Deleted transactions table"
          tabIndex={0}
        >
          <ListTable name="Recycle Bin" className="bill-table" ref={table}>
            <caption className="sr-only">Deleted transactions</caption>
            <thead>
              <tr>
                <th scope="col">Select</th>
                <th scope="col">Date</th>
                <th scope="col">Reference</th>
                <th scope="col">Party</th>
                <th scope="col">Type</th>
                <th scope="col">Method</th>
                <th scope="col" className="text-right">
                  Amount
                </th>
                <th scope="col">Deleted on</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((entry, index) => (
                <tr
                  key={entry.id}
                  data-selected={selected?.id === entry.id}
                  onClick={() => selectRow(entry)}
                >
                  <td>
                    <input
                      type="radio"
                      name={`${id}-selection`}
                      data-row-focus
                      aria-label={`Select ${entry.transactionType} ${entry.reference} for ${entry.partyName}`}
                      aria-describedby={`${id}-keyboard`}
                      checked={selected?.id === entry.id}
                      ref={(node) => {
                        if (node) radios.current.set(entry.id, node);
                        else radios.current.delete(entry.id);
                      }}
                      onChange={() => setSelectedId(entry.id)}
                      onKeyDown={(event) => selectWithKeyboard(event, index)}
                    />
                  </td>
                  <td>{displayDate(entry.transactionDate)}</td>
                  <td>{entry.reference}</td>
                  <td>{entry.partyName}</td>
                  <td>{entry.transactionType}</td>
                  <td>{entry.paymentMethod ?? '—'}</td>
                  <td className="sales-money">{money(entry.amountPaise)}</td>
                  <td>{displayDate(entry.deletedOn)}</td>
                </tr>
              ))}
            </tbody>
          </ListTable>
          {!loading && !error && !invalidRange && visible.length === 0 && (
            <div className="list-no-matches" role="status">
              <h2>
                {!hasFilters && offset === 0
                  ? purchaseRows.length
                    ? 'No deleted sales or payments'
                    : 'No deleted transactions yet'
                  : 'No matching transactions'}
              </h2>
              <p>
                {!hasFilters && offset === 0
                  ? 'Only what you move to the Recycle Bin comes here. Cancelled sales and reversed receipts stay in their own lists.'
                  : 'Change or clear the filters to see deleted transactions.'}
              </p>
            </div>
          )}
        </div>
        <div className="list-pages" aria-label="Recycle Bin pages">
          <span className="list-keys" id={`${id}-keyboard`}>
            {visible.length > 0
              ? '↑ ↓ move · Enter select · Esc clear'
              : 'Bills and payments are never removed from here.'}
          </span>
          <Button
            disabled
            title="Bills and payments are not permitted to be deleted for ever."
          >
            Delete Permanently
          </Button>
          <Button disabled title="Restore is on HOLD: it is not ready yet.">
            Restore
          </Button>
          <Button
            disabled={loading || invalidRange || offset === 0}
            onClick={() => turnPage(-1)}
          >
            Previous
          </Button>
          <span>Page {Math.floor(offset / pageSize) + 1}</span>
          <Button
            disabled={loading || !!error || invalidRange || !hasNext}
            onClick={() => turnPage(1)}
          >
            Next
          </Button>
        </div>
      </div>
      {(purchaseRows.length > 0 || purchaseError || purchaseOnly) && (
        <section className="old-more" aria-labelledby={`${id}-purchases`}>
          <h2 id={`${id}-purchases`}>Purchase bills in the Recycle Bin</h2>
          <ErrorBanner
            message={
              purchaseError
                ? `Unable to load deleted purchases: ${purchaseError}`
                : null
            }
          />
          {purchasesLoading && (
            <p className="old-note" role="status">
              Loading deleted purchases…
            </p>
          )}
          <div className="list-table-card old-table">
            <div
              className="register-scroll"
              role="region"
              aria-label="Deleted purchase bills table"
              tabIndex={0}
            >
              <ListTable name="Recycle Bin purchases" className="bill-table">
                <caption className="sr-only">Deleted purchase bills</caption>
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Reference</th>
                    <th scope="col">Party</th>
                    <th scope="col">Type</th>
                    <th scope="col">Reason</th>
                    <th scope="col" className="text-right">
                      Amount
                    </th>
                    <th scope="col">Deleted on</th>
                  </tr>
                </thead>
                <tbody>
                  {purchaseRows.map((row) => (
                    <tr key={row.id} data-purchase-bin-id={row.purchaseId}>
                      <td>{displayDate(row.billDate)}</td>
                      <td>{row.purchaseNumber}</td>
                      <td>{row.supplierName}</td>
                      <td>Purchase</td>
                      <td>{row.reason}</td>
                      <td className="sales-money">{money(row.totalPaise)}</td>
                      <td>{displayDate(row.deletedOn)}</td>
                    </tr>
                  ))}
                </tbody>
              </ListTable>
              {!purchasesLoading && !purchaseError && !purchaseRows.length && (
                <div className="list-no-matches" role="status">
                  <h2>No deleted purchases</h2>
                  <p>
                    A purchase bill that you move to the Recycle Bin from its
                    own page comes here.
                  </p>
                </div>
              )}
            </div>
          </div>
          <p className="old-note">
            Only for reading. A deleted purchase stays cancelled.
          </p>
        </section>
      )}
    </section>
  );
}
