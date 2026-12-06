import { useRef, useState } from 'react';
import type {
  BillingApi,
  Party,
  PeriodSalesFilter,
  PeriodSalesReport,
} from '../../../../../packages/contracts';
import { Icon } from '../../components/Icon';
import { ErrorBanner, Field } from '../../components/ui';
import { errorMessage, money, todayInIndia } from '../../lib/money';
import {
  dateRange,
  matchingReportParties,
  reportDatePresets,
} from './reportFilters';
import { csvCell } from './reportExport';

const PAGE_SIZE = 50;

export function periodSalesCsv(
  filter: PeriodSalesFilter,
  data: PeriodSalesReport,
) {
  const rows = [
    ['XL Billing net sales summary', filter.groupBy],
    ['Party ID', filter.partyId ?? 'All Parties'],
    ['From date', filter.fromDate],
    ['To date', filter.toDate],
    ['As of date', filter.asOfDate],
    ['Net invoice sales (paise)', data.netSalesPaise],
    ['Invoice count', String(data.invoiceCount)],
    ['Dataset token', data.datasetToken],
    [],
    [
      'Period',
      'From date',
      'To date',
      'Coverage',
      'Invoices',
      'Net invoice sales (paise)',
    ],
    ...data.rows.map((row) => [
      row.period,
      row.fromDate,
      row.toDate,
      row.partial ? 'Partial' : 'Full',
      String(row.invoiceCount),
      row.netSalesPaise,
    ]),
  ];
  return '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
}

export function PeriodSales({
  api,
  parties,
}: {
  api: BillingApi;
  parties: Party[];
}) {
  const [draft, setDraft] = useState<PeriodSalesFilter>(() => ({
    ...dateRange('this-month', todayInIndia()),
    asOfDate: todayInIndia(),
    partyId: null,
    groupBy: 'DAY',
  }));
  const [search, setSearch] = useState('');
  const [applied, setApplied] = useState<PeriodSalesFilter | null>(null);
  const [data, setData] = useState<PeriodSalesReport | null>(null);
  const [offset, setOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const changed =
    applied !== null &&
    (Object.keys(draft) as (keyof PeriodSalesFilter)[]).some(
      (key) => draft[key] !== applied[key],
    );
  const visible = matchingReportParties(parties, search, draft.partyId ?? '');
  function update(patch: Partial<PeriodSalesFilter>) {
    setDraft((previous) => ({ ...previous, ...patch }));
  }

  async function run() {
    if (request.current) return;
    if (
      !draft.fromDate ||
      !draft.toDate ||
      !draft.asOfDate ||
      draft.fromDate > draft.toDate ||
      draft.toDate > draft.asOfDate
    ) {
      setError('Choose a valid date range ending on or before As of date.');
      return;
    }
    request.current = true;
    setBusy(true);
    setError(null);
    setData(null);
    setOffset(0);
    const scope = { ...draft };
    setApplied(scope);
    try {
      setData(await api.periodSales(scope));
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      request.current = false;
      setBusy(false);
    }
  }
  async function exportRows() {
    if (!data || !applied || changed || request.current) return;
    request.current = true;
    setBusy(true);
    setError(null);
    try {
      const verified = await api.periodSales(applied);
      if (!verified.datasetToken || verified.datasetToken !== data.datasetToken)
        throw new Error('Sales data changed. Run sales summary again.');
      const url = URL.createObjectURL(
        new Blob([periodSalesCsv(applied, verified)], {
          type: 'text/csv;charset=utf-8',
        }),
      );
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download =
        'xl-billing-net-sales-' +
        applied.groupBy.toLowerCase() +
        '-' +
        applied.fromDate +
        '-' +
        applied.toDate +
        '.csv';
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setData(null);
      setError(errorMessage(cause));
    } finally {
      request.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="party-item-workspace" aria-label="Net sales summary">
      <form
        className="card report-filters"
        onSubmit={(event) => {
          event.preventDefault();
          void run();
        }}
      >
        <h2>Sales summary</h2>
        <p className="muted report-help">
          Net issued invoice totals after invoice-level discounts, using the
          existing financial report as of the selected date. Not collections or
          profit. Year means calendar year.
        </p>
        <div className="workflow-fields report-filter-fields">
          <Field label="Find Party">
            <input
              type="search"
              disabled={busy}
              value={search}
              placeholder="Name, city or phone"
              onChange={(e) => setSearch(e.target.value)}
            />
          </Field>
          <Field label="Party">
            <select
              disabled={busy}
              value={draft.partyId ?? ''}
              onChange={(e) => update({ partyId: e.target.value || null })}
            >
              <option value="">All Parties</option>
              {visible.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="From date">
            <input
              required
              type="date"
              disabled={busy}
              value={draft.fromDate}
              onChange={(e) => update({ fromDate: e.target.value })}
            />
          </Field>
          <Field label="To date">
            <input
              required
              type="date"
              disabled={busy}
              value={draft.toDate}
              onChange={(e) => update({ toDate: e.target.value })}
            />
          </Field>
          <Field label="As of date">
            <input
              required
              type="date"
              disabled={busy}
              value={draft.asOfDate}
              onChange={(e) => update({ asOfDate: e.target.value })}
            />
          </Field>
          <Field label="Group by">
            <select
              disabled={busy}
              value={draft.groupBy}
              onChange={(e) =>
                update({
                  groupBy: e.target.value as PeriodSalesFilter['groupBy'],
                })
              }
            >
              <option value="DAY">Day</option>
              <option value="MONTH">Month</option>
              <option value="YEAR">Year</option>
            </select>
          </Field>
        </div>
        <div
          className="report-date-presets"
          role="group"
          aria-label="Quick sales date range"
        >
          {reportDatePresets
            .filter((p) => p.value !== 'all')
            .map(({ value, label }) => (
              <button
                key={value}
                type="button"
                className="button report-date-preset"
                disabled={busy}
                onClick={() => update(dateRange(value, todayInIndia()))}
              >
                {label}
              </button>
            ))}
        </div>
        <button
          type="submit"
          className="button primary report-run"
          disabled={busy}
        >
          <Icon name="reports" />
          Run sales summary
        </button>
      </form>
      <ErrorBanner message={error} />
      {busy && <p role="status">Preparing sales summary…</p>}
      {applied && (
        <div className="report-scope-note report-applied">
          <p>
            <strong>Applied:</strong>{' '}
            {applied.partyId
              ? (parties.find((p) => p.id === applied.partyId)?.name ??
                'Selected Party')
              : 'All Parties'}{' '}
            · {applied.fromDate} to {applied.toDate} · As of {applied.asOfDate}{' '}
            ·{' '}
            {applied.groupBy === 'DAY'
              ? 'Daily'
              : applied.groupBy === 'MONTH'
                ? 'Monthly'
                : 'Calendar-year'}
          </p>
          {changed && (
            <p role="status">Filters changed. Run sales summary to update.</p>
          )}
        </div>
      )}
      {data && (
        <>
          <section className="report-kpi-grid" aria-label="Net sales totals">
            <div className="report-kpi-card">
              <span>Net invoice sales</span>
              <strong>{money(data.netSalesPaise)}</strong>
            </div>
            <div className="report-kpi-card">
              <span>Issued invoices</span>
              <strong>{data.invoiceCount}</strong>
            </div>
            <div className="report-kpi-card">
              <span>Periods</span>
              <strong>{data.rows.length}</strong>
            </div>
          </section>
          <section className="card register workflow-section report-results">
            <div className="register-toolbar report-results-heading">
              <h2 ref={heading} tabIndex={-1}>
                Period totals
              </h2>
              <button
                type="button"
                className="button"
                disabled={changed || busy}
                onClick={() => void exportRows()}
              >
                Export all rows (CSV)
              </button>
            </div>
            <div
              className="register-scroll report-scroll"
              role="region"
              tabIndex={0}
              aria-label="Period totals records"
            >
              <table className="party-item-sales-table">
                <caption className="sr-only">
                  Net sales by selected calendar period
                </caption>
                <thead>
                  <tr>
                    <th>Period</th>
                    <th>From date</th>
                    <th>To date</th>
                    <th>Coverage</th>
                    <th className="financial-number">Invoices</th>
                    <th className="financial-number">Net invoice sales</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.slice(offset, offset + PAGE_SIZE).map((row) => (
                    <tr key={row.period}>
                      <td>{row.period}</td>
                      <td>{row.fromDate}</td>
                      <td>{row.toDate}</td>
                      <td>{row.partial ? 'Partial' : 'Full'}</td>
                      <td className="financial-number">{row.invoiceCount}</td>
                      <td className="financial-number">
                        {money(row.netSalesPaise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {data.invoiceCount === 0 && (
              <p className="muted">No issued sales in this date range.</p>
            )}
            <div className="register-toolbar report-pagination">
              <button
                type="button"
                className="button"
                disabled={changed || busy || offset === 0}
                onClick={() => {
                  heading.current?.focus();
                  setOffset(Math.max(0, offset - PAGE_SIZE));
                }}
              >
                Previous
              </button>
              <span>
                {data.rows.length} periods · Page{' '}
                {Math.floor(offset / PAGE_SIZE) + 1}
              </span>
              <button
                type="button"
                className="button"
                disabled={
                  changed || busy || offset + PAGE_SIZE >= data.rows.length
                }
                onClick={() => {
                  heading.current?.focus();
                  setOffset(offset + PAGE_SIZE);
                }}
              >
                Next
              </button>
            </div>
          </section>
        </>
      )}
    </section>
  );
}
