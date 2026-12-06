import { useRef, useState } from 'react';
import type {
  BillingApi,
  Item,
  Party,
  PartyItemSalesFilter,
  PartyItemSalesDetailPage,
  PartyItemSalesPage,
} from '../../../../../packages/contracts';
import { Icon } from '../../components/Icon';
import { ErrorBanner, Field } from '../../components/ui';
import { errorMessage, money, todayInIndia } from '../../lib/money';
import {
  dateRange,
  matchingReportParties,
  reportDatePresets,
} from './reportFilters';

import { purchaseCsv, type PurchaseView } from './purchaseExport';

const PAGE_SIZE = 50;

// Display the exact Rust fixed-scale value without a floating point conversion.
function quantity(value: string) {
  const n = BigInt(value);
  const whole = (n / 1000000n).toLocaleString('en-IN');
  const fraction = (n % 1000000n)
    .toString()
    .padStart(6, '0')
    .replace(/0+$/, '');
  return fraction ? whole + '.' + fraction : whole;
}

export function PartyItemSales({
  api,
  parties,
  items,
  onOpenInvoice,
}: {
  api: BillingApi;
  parties: Party[];
  items: Item[];
  onOpenInvoice?: (id: string) => void;
}) {
  const [range, setRange] = useState(() =>
    dateRange('this-month', todayInIndia()),
  );
  const [partyId, setPartyId] = useState('');
  const [itemId, setItemId] = useState('');
  const [partySearch, setPartySearch] = useState('');
  const [itemSearch, setItemSearch] = useState('');
  const [applied, setApplied] = useState<PartyItemSalesFilter | null>(null);
  const [page, setPage] = useState<PartyItemSalesPage | null>(null);
  const [detailPage, setDetailPage] = useState<PartyItemSalesDetailPage | null>(
    null,
  );
  const [view, setView] = useState<PurchaseView>('summary');
  const result = view === 'summary' ? page : detailPage;
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const visibleParties = matchingReportParties(parties, partySearch, partyId);
  const terms = itemSearch.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const visibleItems = items.filter(
    (item) =>
      item.id === itemId ||
      terms.every((term) =>
        [item.name, item.brand, item.packing, item.unit]
          .join(' ')
          .toLowerCase()
          .includes(term),
      ),
  );
  const changed =
    applied !== null &&
    (range.fromDate !== applied.fromDate ||
      range.toDate !== applied.toDate ||
      (partyId || null) !== applied.partyId ||
      (itemId || null) !== applied.itemId);

  async function load(
    filter: PartyItemSalesFilter,
    nextView: PurchaseView,
    totalRows?: number,
  ) {
    if (request.current) return;
    request.current = true;
    setLoading(true);
    setError(null);
    setPage(null);
    setDetailPage(null);
    setView(nextView);
    setApplied(filter);
    try {
      const response =
        nextView === 'summary'
          ? { view: 'summary' as const, data: await api.partyItemSales(filter) }
          : {
              view: 'details' as const,
              data: await api.partyItemSalesDetails(filter),
            };
      const result = response.data;
      if (
        !result.datasetToken ||
        (filter.expectedDatasetToken !== null &&
          result.datasetToken !== filter.expectedDatasetToken) ||
        (totalRows !== undefined && result.totalRows !== totalRows) ||
        result.rows.length !==
          Math.min(filter.limit, Math.max(0, result.totalRows - filter.offset))
      ) {
        throw new Error(
          'Sales data changed or the page is incomplete. Run the report again.',
        );
      }
      if (response.view === 'summary') setPage(response.data);
      else setDetailPage(response.data);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      request.current = false;
      setLoading(false);
    }
  }

  function changePage(offset: number) {
    if (!applied || !result || changed || loading || exporting) return;
    heading.current?.focus();
    void load(
      { ...applied, offset, expectedDatasetToken: result.datasetToken },
      view,
      result.totalRows,
    );
  }

  function switchView(next: PurchaseView) {
    if (!applied || !result || next === view || changed || loading || exporting)
      return;
    heading.current?.focus();
    void load(
      { ...applied, offset: 0, expectedDatasetToken: result.datasetToken },
      next,
    );
  }

  async function exportRows() {
    if (!applied || !result || changed || request.current) return;
    request.current = true;
    setExporting(true);
    setError(null);
    try {
      const csv = await purchaseCsv(api, applied, view, result);
      const url = URL.createObjectURL(
        new Blob([csv], { type: 'text/csv;charset=utf-8' }),
      );
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `xl-billing-purchases-${view}-${applied.fromDate}-${applied.toDate}.csv`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setError(errorMessage(cause));
      setPage(null);
      setDetailPage(null);
    } finally {
      request.current = false;
      setExporting(false);
    }
  }

  return (
    <section
      className="party-item-workspace"
      aria-label="Party and Item sales analytics"
    >
      <form
        className="card report-filters"
        onSubmit={(event) => {
          event.preventDefault();
          if (
            !range.fromDate ||
            !range.toDate ||
            range.fromDate > range.toDate
          ) {
            setError('Choose a valid From and To date.');
            return;
          }
          void load(
            {
              ...range,
              partyId: partyId || null,
              itemId: itemId || null,
              offset: 0,
              limit: PAGE_SIZE,
              expectedDatasetToken: null,
            },
            'summary',
          );
        }}
      >
        <h2>Party &amp; Item sales</h2>
        <p className="muted report-help">
          Review saved purchases by Party, Item and unit. Choose up to 366 days.
          Values are before invoice-level discounts, not profit or collections.
        </p>
        <div className="workflow-fields report-filter-fields">
          <Field label="Find Party">
            <input
              type="search"
              value={partySearch}
              disabled={loading || exporting}
              placeholder="Name, city or phone"
              onChange={(e) => setPartySearch(e.target.value)}
            />
          </Field>
          <Field label="Party">
            <select
              value={partyId}
              disabled={loading || exporting}
              onChange={(e) => setPartyId(e.target.value)}
            >
              <option value="">All Parties</option>
              {visibleParties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Find Item">
            <input
              type="search"
              value={itemSearch}
              disabled={loading || exporting}
              placeholder="Name, brand, packing or unit"
              onChange={(e) => setItemSearch(e.target.value)}
            />
          </Field>
          <Field label="Item">
            <select
              value={itemId}
              disabled={loading || exporting}
              onChange={(e) => setItemId(e.target.value)}
            >
              <option value="">All Items</option>
              {visibleItems.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} · {item.unit}
                </option>
              ))}
            </select>
          </Field>
          <Field label="From date">
            <input
              type="date"
              required
              value={range.fromDate}
              disabled={loading || exporting}
              onChange={(e) => setRange({ ...range, fromDate: e.target.value })}
            />
          </Field>
          <Field label="To date">
            <input
              type="date"
              required
              value={range.toDate}
              disabled={loading || exporting}
              onChange={(e) => setRange({ ...range, toDate: e.target.value })}
            />
          </Field>
        </div>
        <div
          className="report-date-presets"
          role="group"
          aria-label="Quick sales date range"
        >
          {reportDatePresets
            .filter((preset) => preset.value !== 'all')
            .map(({ value, label }) => (
              <button
                type="button"
                key={value}
                className="button report-date-preset"
                disabled={loading || exporting}
                onClick={() => setRange(dateRange(value, todayInIndia()))}
              >
                {label}
              </button>
            ))}
        </div>
        <button
          type="submit"
          className="button primary report-run"
          disabled={loading || exporting}
        >
          <Icon name="reports" />
          Run sales summary
        </button>
      </form>
      <ErrorBanner message={error} />
      {applied && (
        <section
          className="card register workflow-section report-results"
          aria-busy={loading}
        >
          <div className="register-toolbar report-results-heading">
            <h2 ref={heading} tabIndex={-1}>
              {view === 'summary' ? 'Purchase summary' : 'Purchase details'}
            </h2>
            {loading && <span role="status">Loading purchases…</span>}
            {result && (
              <>
                <button
                  type="button"
                  className="button"
                  aria-pressed={view === 'summary'}
                  disabled={changed || loading || exporting}
                  onClick={() => switchView('summary')}
                >
                  Summary
                </button>
                <button
                  type="button"
                  className="button"
                  aria-pressed={view === 'details'}
                  disabled={changed || loading || exporting}
                  onClick={() => switchView('details')}
                >
                  Details
                </button>
                <button
                  type="button"
                  className="button"
                  disabled={
                    changed || loading || exporting || result.totalRows > 10000
                  }
                  onClick={() => void exportRows()}
                >
                  {exporting ? 'Exporting…' : 'Export all rows (CSV)'}
                </button>
                {result.totalRows > 10000 && (
                  <span className="muted">
                    Narrow filters to export at most 10,000 rows.
                  </span>
                )}
              </>
            )}
          </div>
          <div className="report-scope-note">
            <p>
              <strong>Applied:</strong>{' '}
              {applied.partyId
                ? (parties.find((p) => p.id === applied.partyId)?.name ??
                  'Selected Party')
                : 'All Parties'}{' '}
              ·{' '}
              {applied.itemId
                ? (items.find((i) => i.id === applied.itemId)?.name ??
                  'Selected Item')
                : 'All Items'}{' '}
              · {applied.fromDate} to {applied.toDate}
            </p>
            <p>
              Currently valid issued invoices only. Historical status at the end
              date is not reconstructed.
            </p>
            {changed && (
              <p role="status">Filters changed. Run sales summary to update.</p>
            )}
            {result && (
              <p>
                {result.totalRows}{' '}
                {view === 'summary'
                  ? 'Party / Item / Unit groups'
                  : 'saved invoice lines'}{' '}
                · {result.excludedUnresolvedLinesInWindow} unresolved imported
                lines excluded across the date window.
              </p>
            )}
          </div>
          {result && (
            <>
              <div
                className="register-scroll report-scroll"
                role="region"
                aria-label={
                  view === 'summary'
                    ? 'Purchase summary records'
                    : 'Purchase detail records'
                }
                tabIndex={0}
              >
                {page && (
                  <table className="party-item-sales-table">
                    <caption className="sr-only">
                      Saved purchase summary, ordered by line value across the
                      full result
                    </caption>
                    <thead>
                      <tr>
                        <th>Party</th>
                        <th>Item</th>
                        <th>Quantity</th>
                        <th>Unit</th>
                        <th>Line value (before discount)</th>
                        <th>Invoices</th>
                        <th>Purchase days</th>
                        <th>First purchase</th>
                        <th>Last purchase</th>
                        <th>Invoice reference</th>
                      </tr>
                    </thead>
                    <tbody>
                      {page.rows.map((row) => (
                        <tr
                          key={JSON.stringify([
                            row.partyId,
                            row.itemId,
                            row.unit,
                          ])}
                        >
                          <td>{row.partyName}</td>
                          <td>{row.itemName}</td>
                          <td className="financial-number">
                            {quantity(row.quantityMicroUnits)}
                          </td>
                          <td>{row.unit}</td>
                          <td className="financial-number">
                            {money(row.lineValuePaise)}
                          </td>
                          <td className="financial-number">
                            {row.invoiceCount}
                          </td>
                          <td className="financial-number">
                            {row.purchaseDayCount}
                          </td>
                          <td>{row.firstPurchaseDate}</td>
                          <td>{row.lastPurchaseDate}</td>
                          <td>
                            {onOpenInvoice ? (
                              <button
                                type="button"
                                className="button"
                                disabled={changed || exporting}
                                onClick={() =>
                                  onOpenInvoice(row.lastPurchaseInvoiceId)
                                }
                              >
                                {row.lastPurchaseInvoiceNumber}
                              </button>
                            ) : (
                              row.lastPurchaseInvoiceNumber
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {detailPage && (
                  <table className="party-item-sales-table">
                    <caption className="sr-only">
                      Saved invoice-line purchase history
                    </caption>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Invoice</th>
                        <th>Party</th>
                        <th>Item</th>
                        <th>Quantity</th>
                        <th>Unit</th>
                        <th>Saved rate</th>
                        <th>Line value (before discount)</th>
                        <th>Source</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detailPage.rows.map((row) => (
                        <tr key={JSON.stringify([row.invoiceId, row.position])}>
                          <td>{row.date}</td>
                          <td>
                            {onOpenInvoice ? (
                              <button
                                type="button"
                                className="button"
                                disabled={changed || exporting}
                                onClick={() => onOpenInvoice(row.invoiceId)}
                              >
                                {row.invoiceNumber}
                              </button>
                            ) : (
                              row.invoiceNumber
                            )}
                          </td>
                          <td>{row.partyName}</td>
                          <td>{row.itemName}</td>
                          <td className="financial-number">
                            {quantity(row.quantityMicroUnits)}
                          </td>
                          <td>{row.unit}</td>
                          <td className="financial-number">
                            {money(row.ratePaise)}
                          </td>
                          <td className="financial-number">
                            {money(row.lineValuePaise)}
                          </td>
                          <td>{row.imported ? 'Imported' : 'Native'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
              {!result.rows.length && (
                <p className="settings-card muted">
                  No matching saved purchases.
                </p>
              )}
              <div className="register-toolbar report-pagination">
                <button
                  type="button"
                  className="button"
                  disabled={changed || exporting || applied.offset === 0}
                  onClick={() =>
                    changePage(Math.max(0, applied.offset - PAGE_SIZE))
                  }
                >
                  Previous
                </button>
                <span>
                  {result.totalRows} {view === 'summary' ? 'groups' : 'lines'} ·
                  Page {Math.floor(applied.offset / PAGE_SIZE) + 1}
                </span>
                <button
                  type="button"
                  className="button"
                  disabled={
                    changed ||
                    exporting ||
                    applied.offset + result.rows.length >= result.totalRows
                  }
                  onClick={() => changePage(applied.offset + PAGE_SIZE)}
                >
                  Next
                </button>
              </div>
            </>
          )}
        </section>
      )}
    </section>
  );
}
