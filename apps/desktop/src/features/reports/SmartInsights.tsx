import { useEffect, useState } from 'react';
import type {
  BillingApi,
  DashboardProjection,
  ItemSalesRow,
  Party,
} from '../../../../../packages/contracts';
import { ErrorBanner } from '../../components/ui';
import { errorMessage, money, todayInIndia } from '../../lib/money';
import { completeReport } from './reportExport';
import { priorityDues, type PriorityDue } from './insightMetrics';

function minusDays(date: string, days: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

function quantity(value: bigint) {
  const whole = value / 1000000n;
  const decimal = String(value % 1000000n)
    .padStart(6, '0')
    .replace(/0+$/, '');
  return decimal ? `${whole}.${decimal}` : String(whole);
}

function trend(data: DashboardProjection) {
  const before = BigInt(data.comparison?.baseline.salesPaise ?? '0');
  const now = BigInt(data.salesPaise);
  if (!data.comparison) return 'Comparison unavailable';
  if (before === 0n) return now === 0n ? 'No change' : 'New sales';
  const diff = ((now - before) * 10000n) / before;
  const sign = diff > 0n ? '+' : '';
  return `${sign}${diff / 100n}% vs previous period`;
}

export function SmartInsights({
  api,
  parties,
}: {
  api: BillingApi;
  parties: Party[];
}) {
  const [period, setPeriod] = useState<7 | 30>(7);
  const [showAllItems, setShowAllItems] = useState(false);
  const [result, setResult] = useState<{
    weekly: DashboardProjection;
    monthly: DashboardProjection;
    items: ItemSalesRow[];
    dues: PriorityDue[];
    excludedUnresolvedLines: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let alive = true;
    const today = todayInIndia();
    const seven = minusDays(today, 6);
    const thirty = minusDays(today, 29);
    setLoading(true);
    setResult(null);
    setShowAllItems(false);
    setError(null);
    void (async () => {
      const [weekly, monthly, receivables, ranked] = await Promise.all([
        api.dashboard(
          { fromDate: seven, toDate: today },
          { fromDate: minusDays(today, 13), toDate: minusDays(today, 7) },
        ),
        api.dashboard(
          { fromDate: thirty, toDate: today },
          { fromDate: minusDays(today, 59), toDate: minusDays(today, 30) },
        ),
        completeReport(api, {
          kind: 'RECEIVABLES',
          partyId: null,
          fromDate: null,
          toDate: null,
          asOfDate: today,
          offset: 0,
          limit: 200,
        }),
        api.topSellingItems(today),
      ]);
      if (!alive) return;
      setResult({
        weekly,
        monthly,
        items: ranked.items,
        excludedUnresolvedLines: ranked.excludedUnresolvedLines,
        dues: priorityDues(parties, receivables.rows, today),
      });
    })()
      .catch((reason) => {
        if (alive) setError(errorMessage(reason));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [api, parties, reload]);
  const data = period === 7 ? result?.weekly : result?.monthly;
  return (
    <section
      className="smart-insights card"
      aria-label="Smart Insights and Reports"
    >
      <header className="register-toolbar">
        <div>
          <h2>Smart Insights &amp; Reports</h2>
          <p className="muted">
            Local analysis · No AI API or internet required
          </p>
        </div>
        <button
          className="button"
          type="button"
          disabled={loading}
          onClick={() => setReload((n) => n + 1)}
        >
          Refresh
        </button>
      </header>
      <ErrorBanner message={error} />
      {loading && <p role="status">Reading saved local reports…</p>}
      {result && data && (
        <>
          <div
            className="smart-insights-period"
            role="group"
            aria-label="Sales period"
          >
            <button
              className="button"
              aria-pressed={period === 7}
              onClick={() => setPeriod(7)}
            >
              Last 7 days
            </button>
            <button
              className="button"
              aria-pressed={period === 30}
              onClick={() => setPeriod(30)}
            >
              Last 30 days
            </button>
          </div>
          <p className="report-scope-note report-applied">
            <strong>Sales and collections scope</strong> · All Parties ·{' '}
            {data.period.fromDate} to {data.period.toDate}
          </p>
          <div className="daily-collection-cards">
            <div className="daily-collection-card">
              <span>Sales</span>
              <strong>{money(data.salesPaise)}</strong>
              <small>{data.invoiceCount} invoices</small>
            </div>
            <div className="daily-collection-card">
              <span>Period trend</span>
              <strong>{trend(data)}</strong>
              <small>Compared to prior equal-length period</small>
            </div>
            <div className="daily-collection-card">
              <span>Collections</span>
              <strong>{money(data.paymentsReceivedPaise)}</strong>
              <small>Native Rust dashboard total</small>
            </div>
            <div className="daily-collection-card">
              <span>Total outstanding</span>
              <strong>{money(data.outstandingPaise)}</strong>
              <small>Outstanding as of {data.period.toDate}</small>
            </div>
          </div>
          <h3>Priority collections</h3>
          <p className="muted">
            Overdue due-dates or balance at least ₹10,000. Suggestions only.
          </p>
          {result.dues.length === 0 ? (
            <p>No priority balances in current records.</p>
          ) : (
            <div
              className="register-scroll report-scroll"
              role="region"
              aria-label="Priority collections records"
              tabIndex={0}
            >
              <table>
                <thead>
                  <tr>
                    <th>Party</th>
                    <th className="financial-number">Outstanding</th>
                    <th className="financial-number">Overdue</th>
                    <th>Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {result.dues
                    .slice(0, 12)
                    .map(({ party, overduePaise, highBalance }) => (
                      <tr key={party.id}>
                        <td>{party.name}</td>
                        <td className="financial-number">
                          {money(party.outstandingPaise)}
                        </td>
                        <td className="financial-number">
                          {money(overduePaise.toString())}
                        </td>
                        <td>
                          {overduePaise > 0n
                            ? 'Past due date'
                            : highBalance
                              ? 'High balance'
                              : ''}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
          <h3>Top selling items · Last 7 / 30 days</h3>
          <p className="muted">
            Saved invoice line quantities and pre-discount line values; not
            stock/profit.
          </p>
          {result.items.length ? (
            <div
              className="register-scroll report-scroll"
              role="region"
              aria-label="Top selling items records"
              tabIndex={0}
            >
              <table>
                <thead>
                  <tr>
                    <th>Item</th>
                    <th className="financial-number">7-day Qty</th>
                    <th className="financial-number">30-day Qty</th>
                    <th className="financial-number">7-day value</th>
                    <th className="financial-number">30-day value</th>
                  </tr>
                </thead>
                <tbody>
                  {(showAllItems
                    ? result.items
                    : result.items.slice(0, 10)
                  ).map((item) => (
                    <tr key={item.id}>
                      <td>
                        {item.name} · {item.unit}
                      </td>
                      <td className="financial-number">
                        {quantity(BigInt(item.qty7))}
                      </td>
                      <td className="financial-number">
                        {quantity(BigInt(item.qty30))}
                      </td>
                      <td className="financial-number">
                        {money(item.amount7.toString())}
                      </td>
                      <td className="financial-number">
                        {money(item.amount30.toString())}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>No saved item sales in the last 30 days.</p>
          )}
          {result.items.length > 10 && (
            <button
              className="button"
              type="button"
              onClick={() => setShowAllItems((current) => !current)}
            >
              {showAllItems
                ? 'Show top 10 only'
                : `Show all ${result.items.length} ranked Items`}
            </button>
          )}
          {result.excludedUnresolvedLines > 0 && (
            <p className="muted" role="status">
              {result.excludedUnresolvedLines} unresolved legacy invoice line(s)
              were excluded because no verified Item identity is available.
            </p>
          )}
        </>
      )}
    </section>
  );
}
