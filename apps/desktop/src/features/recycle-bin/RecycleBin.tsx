import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { usePageMemory } from '../../components/pageMemory';
import type {
  BillingApi,
  RecycleBinEntry,
} from '../../../../../packages/contracts';
import { PageHeader } from '../../components/PageHeader';
import { ErrorBanner, Field } from '../../components/ui';
import { displayDate, errorMessage, money } from '../../lib/money';
import {
  loadPurchaseBinRows,
  type PurchaseBinRow,
} from '../purchases/purchaseRegisterModel';

const pageSize = 25;

export function RecycleBin({ api }: { api: BillingApi }) {
  const id = useId();
  const radios = useRef(new Map<string, HTMLInputElement>());
  // Filters, page and the chosen row stay while the app is open (#77).
  const [fromDate, setFromDate] = usePageMemory('recycle-bin', 'from', '');
  const [toDate, setToDate] = usePageMemory('recycle-bin', 'to', '');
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

  function clearFilters() {
    setFromDate('');
    setToDate('');
    setType('ALL');
    setSearch('');
    setSelectedId(null);
    setOffset(0);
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

  return (
    <section className="recycle-bin" aria-label="Recycle Bin">
      <PageHeader
        eyebrow="Utilities"
        title="Recycle Bin"
        description="Review deleted sales, payments and purchases. Records stay here and cannot be restored yet."
      />
      <div className="recycle-bin-filters">
        <fieldset className="recycle-bin-dates">
          <legend>Deleted-on date range</legend>
          <Field label="From">
            <input
              type="date"
              value={fromDate}
              aria-invalid={invalidRange || undefined}
              aria-describedby={invalidRange ? `${id}-date-error` : undefined}
              onChange={(event) => {
                setFromDate(event.target.value);
                setSelectedId(null);
                setOffset(0);
              }}
            />
          </Field>
          <Field label="To">
            <input
              type="date"
              value={toDate}
              aria-invalid={invalidRange || undefined}
              aria-describedby={invalidRange ? `${id}-date-error` : undefined}
              onChange={(event) => {
                setToDate(event.target.value);
                setSelectedId(null);
                setOffset(0);
              }}
            />
          </Field>
        </fieldset>
        <Field label="Transaction type">
          <select
            value={type}
            onChange={(event) => {
              setType(event.target.value as typeof type);
              setSelectedId(null);
              setOffset(0);
            }}
          >
            <option value="ALL">All Transactions</option>
            <option value="Sale">Sale</option>
            <option value="Payment-In">Payment-In</option>
            <option value="Purchase">Purchase</option>
          </select>
        </Field>
        <Field label="Search party or reference">
          <input
            type="text"
            placeholder="Party name or reference"
            value={search}
            maxLength={1000}
            onChange={(event) => {
              setSearch(event.target.value);
              setSelectedId(null);
              setOffset(0);
            }}
          />
        </Field>
        <button
          className="button"
          disabled={!hasFilters}
          onClick={clearFilters}
        >
          Clear filters
        </button>
        <button
          className="button"
          disabled={loading || purchasesLoading || invalidRange}
          onClick={() => {
            setSelectedId(null);
            setRefresh((value) => value + 1);
          }}
        >
          Refresh
        </button>
      </div>
      <ErrorBanner
        message={error ? `Unable to load Recycle Bin: ${error}` : null}
      />
      {loading && <p role="status">Loading deleted transactions…</p>}
      {invalidRange && (
        <p
          className="recycle-bin-date-error"
          id={`${id}-date-error`}
          role="alert"
        >
          From date must be on or before To date.
        </p>
      )}
      <div className="recycle-bin-register" hidden={purchaseOnly}>
        <div
          className="recycle-bin-scroll"
          role="region"
          aria-label="Deleted transactions table"
          tabIndex={0}
        >
          <table>
            <caption className="sr-only">Deleted transactions</caption>
            <thead>
              <tr>
                <th scope="col">Select</th>
                <th scope="col">Transaction date</th>
                <th scope="col">Reference</th>
                <th scope="col">Party</th>
                <th scope="col">Transaction type</th>
                <th scope="col">Payment method</th>
                <th scope="col" className="recycle-bin-amount">
                  Amount
                </th>
                <th scope="col">Deleted-on date</th>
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
                  <td className="recycle-bin-reference">{entry.reference}</td>
                  <td className="recycle-bin-party">{entry.partyName}</td>
                  <td>{entry.transactionType}</td>
                  <td>{entry.paymentMethod ?? '—'}</td>
                  <td className="recycle-bin-amount">
                    {money(entry.amountPaise)}
                  </td>
                  <td>{displayDate(entry.deletedOn)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && !error && !invalidRange && visible.length === 0 && (
            <div className="recycle-bin-empty" role="status">
              <h2>
                {!hasFilters && offset === 0
                  ? purchaseRows.length
                    ? 'No deleted sales or payments'
                    : 'No deleted transactions yet'
                  : 'No matching transactions'}
              </h2>
              <p className="muted">
                {!hasFilters && offset === 0
                  ? 'Only transactions explicitly moved to Recycle Bin appear here. Existing cancelled sales and reversed receipts remain in their original history.'
                  : 'Change or clear the filters to see deleted transactions.'}
              </p>
            </div>
          )}
        </div>
        <div className="recycle-bin-actions" aria-label="Recycle Bin pages">
          <button
            className="button"
            disabled={loading || invalidRange || offset === 0}
            onClick={() => {
              setSelectedId(null);
              setOffset((value) => Math.max(0, value - pageSize));
            }}
          >
            Previous
          </button>
          <span>Page {Math.floor(offset / pageSize) + 1}</span>
          <button
            className="button"
            disabled={loading || !!error || invalidRange || !hasNext}
            onClick={() => {
              setSelectedId(null);
              setOffset((value) => value + pageSize);
            }}
          >
            Next
          </button>
        </div>
        <div className="recycle-bin-actions">
          <p className="muted" id={`${id}-keyboard`}>
            {visible.length > 0
              ? 'Select a row. Use ↑ / ↓ to move, Enter to select, Esc to clear.'
              : 'Financial records stay in the Recycle Bin.'}
          </p>
          <div>
            <button
              className="button"
              disabled
              title="Delete Permanently is not permitted for financial transactions."
            >
              Delete Permanently
            </button>
            <button
              className="button primary"
              disabled
              title="Restore is on HOLD."
            >
              Restore
            </button>
          </div>
        </div>
      </div>
      {(purchaseRows.length > 0 || purchaseError || purchaseOnly) && (
        <section
          className="recycle-bin-register recycle-bin-purchases"
          aria-labelledby={`${id}-purchases`}
        >
          <h2 id={`${id}-purchases`}>Purchase bills in the Recycle Bin</h2>
          <ErrorBanner
            message={
              purchaseError
                ? `Unable to load deleted purchases: ${purchaseError}`
                : null
            }
          />
          {purchasesLoading && <p role="status">Loading deleted purchases…</p>}
          <div
            className="recycle-bin-scroll"
            role="region"
            aria-label="Deleted purchase bills table"
            tabIndex={0}
          >
            <table>
              <caption className="sr-only">Deleted purchase bills</caption>
              <thead>
                <tr>
                  <th scope="col">Transaction date</th>
                  <th scope="col">Reference</th>
                  <th scope="col">Party</th>
                  <th scope="col">Transaction type</th>
                  <th scope="col">Reason</th>
                  <th scope="col" className="recycle-bin-amount">
                    Amount
                  </th>
                  <th scope="col">Deleted-on date</th>
                </tr>
              </thead>
              <tbody>
                {purchaseRows.map((row) => (
                  <tr key={row.id} data-purchase-bin-id={row.purchaseId}>
                    <td>{displayDate(row.billDate)}</td>
                    <td className="recycle-bin-reference">
                      {row.purchaseNumber}
                    </td>
                    <td className="recycle-bin-party">{row.supplierName}</td>
                    <td>Purchase</td>
                    <td>{row.reason}</td>
                    <td className="recycle-bin-amount">
                      {money(row.totalPaise)}
                    </td>
                    <td>{displayDate(row.deletedOn)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!purchasesLoading && !purchaseError && !purchaseRows.length && (
              <div className="recycle-bin-empty" role="status">
                <h2>No deleted purchases</h2>
                <p className="muted">
                  Purchase bills moved to the Recycle Bin from their purchase
                  page appear here.
                </p>
              </div>
            )}
          </div>
          <p className="muted">
            Read only. A deleted purchase stays cancelled and cannot be restored
            yet.
          </p>
        </section>
      )}
    </section>
  );
}
