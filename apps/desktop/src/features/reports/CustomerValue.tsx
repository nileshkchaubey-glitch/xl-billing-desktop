import { useRef, useState } from 'react';
import type {
  BillingApi,
  CustomerSignal,
  CustomerValueFilter,
  CustomerValuePeriod,
  CustomerValueReport,
  Party,
} from '../../../../../packages/contracts';
import { ErrorBanner, Field } from '../../components/ui';
import {
  displayDate,
  errorMessage,
  money,
  todayInIndia,
} from '../../lib/money';
import { matchingReportParties } from './reportFilters';

const PAGE_SIZE = 50;
const labels: Record<CustomerSignal, string> = {
  HIGH_VALUE: 'High value',
  FREQUENT: 'Frequent',
  NEW_OBSERVED: 'New to observed history',
  DECLINING: 'Declining',
  INACTIVE: 'Inactive by cadence',
};

type Scope = Omit<
  CustomerValueFilter,
  'offset' | 'limit' | 'expectedDatasetToken'
>;

function dateRange(period: CustomerValuePeriod) {
  return `${displayDate(period.fromDate)} to ${displayDate(period.toDate)}`;
}

export function CustomerValue({
  api,
  parties,
  onOpenInvoice,
}: {
  api: BillingApi;
  parties: Party[];
  onOpenInvoice?: (id: string) => void;
}) {
  const [draft, setDraft] = useState<Scope>(() => ({
    through: todayInIndia(),
    periodDays: 90,
    partyId: null,
    signal: null,
  }));
  const [search, setSearch] = useState('');
  const [result, setResult] = useState<{
    filter: CustomerValueFilter;
    partyLabel: string;
    data: CustomerValueReport;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const applied = result?.filter;
  const changed =
    applied &&
    (applied.through !== draft.through ||
      applied.periodDays !== draft.periodDays ||
      applied.partyId !== draft.partyId ||
      applied.signal !== draft.signal);

  async function run(scope: Scope, offset = 0, token: string | null = null) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    const filter: CustomerValueFilter = {
      ...scope,
      offset,
      limit: PAGE_SIZE,
      expectedDatasetToken: token,
    };
    const partyLabel = scope.partyId
      ? (parties.find((party) => party.id === scope.partyId)?.name ??
        'Selected Party')
      : 'All Parties';
    try {
      const data = await api.customerValue(filter);
      if (
        !data.datasetToken ||
        data.current.toDate !== scope.through ||
        (token && data.datasetToken !== token) ||
        data.rows.length !==
          Math.min(PAGE_SIZE, Math.max(0, data.totalRows - offset))
      ) {
        throw new Error('Customer value results changed. Run report again.');
      }
      setResult({ filter, data, partyLabel });
    } catch (cause) {
      setResult(null);
      setError(errorMessage(cause));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function page(offset: number) {
    if (!result || changed) return;
    heading.current?.focus();
    void run(result.filter, offset, result.data.datasetToken);
  }

  const report = result?.data;
  return (
    <section
      className="party-item-workspace"
      aria-label="Customer value and decline analysis"
    >
      <form
        className="card report-filters"
        onSubmit={(event) => {
          event.preventDefault();
          void run(draft);
        }}
      >
        <h2>Customer Value &amp; Decline Analysis</h2>
        <p className="muted report-help">
          Compares net sales after invoice discounts and before payments or
          settlement adjustments. Uses currently valid issued invoices by
          business date. Latest saved revisions apply, including when reviewing
          past dates.
        </p>
        <div className="workflow-fields report-filter-fields">
          <Field label="Find Party">
            <input
              type="search"
              value={search}
              disabled={busy}
              onChange={(e) => setSearch(e.target.value)}
            />
          </Field>
          <Field label="Party">
            <select
              value={draft.partyId ?? ''}
              disabled={busy}
              onChange={(e) =>
                setDraft({ ...draft, partyId: e.target.value || null })
              }
            >
              <option value="">All Parties</option>
              {matchingReportParties(parties, search, draft.partyId ?? '').map(
                (party) => (
                  <option value={party.id} key={party.id}>
                    {party.name}
                  </option>
                ),
              )}
            </select>
          </Field>
          <Field label="Reference date">
            <input
              type="date"
              required
              value={draft.through}
              disabled={busy}
              onChange={(e) => setDraft({ ...draft, through: e.target.value })}
            />
          </Field>
          <Field label="Days per period">
            <select
              value={draft.periodDays}
              disabled={busy}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  periodDays: Number(e.target.value) as Scope['periodDays'],
                })
              }
            >
              <option value={30}>30 days</option>
              <option value={90}>90 days</option>
              <option value={180}>180 days</option>
            </select>
          </Field>
          <Field label="Signal">
            <select
              value={draft.signal ?? ''}
              disabled={busy}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  signal: (e.target.value || null) as Scope['signal'],
                })
              }
            >
              <option value="">All activity</option>
              {Object.entries(labels).map(([signal, label]) => (
                <option key={signal} value={signal}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <button className="button primary" type="submit" disabled={busy}>
          Run report
        </button>
      </form>

      <p role="status" className="report-scope-note">
        {busy
          ? 'Running customer value report…'
          : changed
            ? 'Filters changed. Run report to apply them.'
            : report
              ? `${report.totalRows} matching Parties.`
              : ''}
      </p>
      {error && <ErrorBanner message={error} />}
      {report && applied && result && (
        <section
          className="card register workflow-section report-results"
          aria-busy={busy}
        >
          <div className="register-toolbar report-results-heading">
            <h2 ref={heading} tabIndex={-1}>
              Customer activity
            </h2>
            <span className="muted">Highest current net sales first</span>
          </div>
          <p className="report-scope-note report-applied">
            <strong>Applied scope</strong> · {result.partyLabel} ·{' '}
            {applied.signal ? labels[applied.signal] : 'All activity'} ·{' '}
            {applied.periodDays} days each
            <br />
            Current {dateRange(report.current)} · Prior{' '}
            {dateRange(report.prior)}
            <br />
            Purchase history {displayDate(report.historyFrom)} to{' '}
            {displayDate(report.current.toDate)}
          </p>
          <p className="report-scope-note report-coverage muted">
            Only saved history within these dates is visible. Missing or
            unimported invoices can make activity appear lower. Parties with no
            observed purchases in the history window are omitted. Net sales and
            purchase dates use invoice headers, including eligible imported
            invoices with unmapped Items.
            {report.importCutoff && (
              <> Import cutoff {displayDate(report.importCutoff)}.</>
            )}
            {report.comparisonMayBeIncomplete && (
              <>
                {' '}
                The comparison reaches before the import cutoff and may be
                incomplete. Declining and inactive signals are withheld.
              </>
            )}
          </p>
          <details className="report-scope-note">
            <summary>How signals are calculated</summary>
            <ul>
              <li>
                High value uses the top fifth of Parties with positive current
                net sales, rounded up and including ties. A minimum of five is
                required.{' '}
                {report.highValueThresholdPaise === null
                  ? 'No threshold in this scope.'
                  : `Business-wide threshold ${money(report.highValueThresholdPaise)}.`}
              </li>
              <li>
                Frequent means at least four distinct purchase days in the
                current period.
              </li>
              <li>
                New to observed history means the first saved purchase in the
                history window falls in the current period.
              </li>
              <li>
                Declining means current net sales are at least 20% lower, with
                positive prior net sales and at least two prior purchase days.
              </li>
              <li>
                Inactive by cadence means no current purchases and days since
                last purchase above the longest observed gap. Cadence requires
                four purchase days and all gaps between half and twice the
                median.
              </li>
            </ul>
          </details>
          {report.rows.length === 0 ? (
            <p className="report-scope-note">
              No observed customer activity matches the applied scope.
            </p>
          ) : (
            <div
              className="register-scroll report-scroll"
              tabIndex={0}
              role="region"
              aria-label="Customer value results"
            >
              <table className="party-item-sales-table customer-value-table">
                <thead>
                  <tr>
                    <th scope="col">Party / latest invoice</th>
                    <th scope="col">Signals</th>
                    <th scope="col" className="number">
                      Current net
                    </th>
                    <th scope="col" className="number">
                      Prior net
                    </th>
                    <th scope="col" className="number">
                      Net change
                    </th>
                    <th scope="col" className="number">
                      Invoices
                      <br />
                      Current / prior
                    </th>
                    <th scope="col" className="number">
                      Purchase days
                      <br />
                      Current / prior
                    </th>
                    <th scope="col">Observed purchases</th>
                    <th scope="col">Customer cadence</th>
                  </tr>
                </thead>
                <tbody>
                  {report.rows.map((row) => (
                    <tr key={row.partyId}>
                      <td>
                        <strong>{row.partyName}</strong>
                        <br />
                        {onOpenInvoice ? (
                          <button
                            className="button"
                            type="button"
                            disabled={busy || changed}
                            onClick={() => onOpenInvoice(row.lastInvoiceId)}
                          >
                            {row.lastInvoiceNumber}
                          </button>
                        ) : (
                          row.lastInvoiceNumber
                        )}
                      </td>
                      <td>
                        {row.signals.length
                          ? row.signals
                              .map((signal) => labels[signal])
                              .join(', ')
                          : '—'}
                      </td>
                      <td className="number">{money(row.current.netPaise)}</td>
                      <td className="number">{money(row.prior.netPaise)}</td>
                      <td className="number">
                        {money(row.changePaise)}
                        <br />
                        {row.changePercent === null
                          ? '— (zero prior)'
                          : `${row.changePercent}%`}
                      </td>
                      <td className="number">
                        {row.current.invoiceCount} / {row.prior.invoiceCount}
                      </td>
                      <td className="number">
                        {row.current.purchaseDays} / {row.prior.purchaseDays}
                      </td>
                      <td>
                        Last {displayDate(row.lastPurchaseDate)} ·{' '}
                        {row.daysSince} days before reference
                        <br />
                        First {displayDate(row.firstObservedDate)}
                      </td>
                      <td>
                        {row.cadenceSupported ? (
                          <>
                            {row.gaps.medianDays} days typical
                            <br />
                            Range {row.gaps.minDays}–{row.gaps.maxDays} days
                          </>
                        ) : row.gaps.medianDays === null ? (
                          'Sparse history'
                        ) : (
                          'Irregular gaps'
                        )}
                        <br />
                        {row.historyPurchaseDays} observed days
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {report.totalRows > PAGE_SIZE && (
            <div className="register-toolbar">
              <span>
                {applied.offset + 1}–{applied.offset + report.rows.length} of{' '}
                {report.totalRows}
              </span>
              <button
                className="button"
                type="button"
                disabled={busy || changed || applied.offset === 0}
                onClick={() => page(applied.offset - PAGE_SIZE)}
              >
                Previous
              </button>
              <button
                className="button"
                type="button"
                disabled={
                  busy ||
                  changed ||
                  applied.offset + PAGE_SIZE >= report.totalRows
                }
                onClick={() => page(applied.offset + PAGE_SIZE)}
              >
                Next
              </button>
            </div>
          )}
        </section>
      )}
    </section>
  );
}
