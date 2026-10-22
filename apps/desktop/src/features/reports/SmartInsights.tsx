import { useEffect, useState } from 'react';
import type {
  BillingApi,
  DashboardProjection,
  InvoiceSummary,
  Party,
} from '../../../../../packages/contracts';
import { ErrorBanner } from '../../components/ui';
import { errorMessage, money, todayInIndia } from '../../lib/money';
import { completeReport } from './reportExport';
import {
  eligibleInvoices,
  priorityDues,
  rankItems,
  type ItemVelocity,
  type PriorityDue,
} from './insightMetrics';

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
  invoices,
}: {
  api: BillingApi;
  parties: Party[];
  invoices: InvoiceSummary[];
}) {
  const [period, setPeriod] = useState<7 | 30>(7);
  const [result, setResult] = useState<{
    weekly: DashboardProjection;
    monthly: DashboardProjection;
    items: ItemVelocity[] | null;
    dues: PriorityDue[];
    limited: boolean;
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
    setError(null);
    void (async () => {
      const [weekly, monthly, receivables] = await Promise.all([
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
      ]);
      const candidates = eligibleInvoices(invoices, thirty, today);
      // A bounded local snapshot is not an inventory ledger or a server-side ranking.
      // Omit ranking rather than present partial records as complete when too many.
      const limited = candidates.length > 150;
      const snapshots = limited
        ? []
        : await Promise.all(
            candidates.map((invoice) => api.getInvoice(invoice.id)),
          );
      if (!alive) return;
      setResult({
        weekly,
        monthly,
        limited,
        items: limited ? null : rankItems(snapshots, seven, thirty, today),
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
  }, [api, parties, invoices, reload]);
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
            Local analysis Â· No AI API or internet required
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
      {loading && <p role="status">Reading saved local reportsâ€¦</p>}
      {result && (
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
          <div className="daily-collection-cards">
            <div className="daily-collection-card">
              <span>Sales</span>
              <strong>{money(data!.salesPaise)}</strong>
              <small>{data!.invoiceCount} invoices</small>
            </div>
            <div className="daily-collection-card">
              <span>Period trend</span>
              <strong>{trend(data!)}</strong>
              <small>Compared to prior equal-length period</small>
            </div>
            <div className="daily-collection-card">
              <span>Collections</span>
              <strong>{money(data!.paymentsReceivedPaise)}</strong>
              <small>Native Rust dashboard total</small>
            </div>
            <div className="daily-collection-card">
              <span>Total outstanding</span>
              <strong>{money(data!.outstandingPaise)}</strong>
              <small>As reported by SQLite</small>
            </div>
          </div>
          <h3>Priority collections</h3>
          <p className="muted">
            Overdue due-dates or balance at least â‚¹10,000. Suggestions only.
          </p>
          {result.dues.length === 0 ? (
            <p>No priority balances in current records.</p>
          ) : (
            <div className="register-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Party</th>
                    <th>Outstanding</th>
                    <th>Overdue</th>
                    <th>Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {result.dues
                    .slice(0, 12)
                    .map(({ party, overduePaise, highBalance }) => (
                      <tr key={party.id}>
                        <td>{party.name}</td>
                        <td>{money(party.outstandingPaise)}</td>
                        <td>{money(overduePaise.toString())}</td>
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
          <h3>Top selling items Â· Last 7 / 30 days</h3>
          <p className="muted">
            Saved invoice line quantities and pre-discount line values; not
            stock/profit.
          </p>
          {result.limited ? (
            <p>
              Too many invoices for the bounded local view. Full item ranking
              needs a dedicated native report.
            </p>
          ) : result.items?.length ? (
            <div className="register-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>7-day Qty</th>
                    <th>30-day Qty</th>
                    <th>7-day value</th>
                    <th>30-day value</th>
                  </tr>
                </thead>
                <tbody>
                  {result.items.slice(0, 10).map((item) => (
                    <tr key={item.id}>
                      <td>
                        {item.name} Â· {item.unit}
                      </td>
                      <td>{quantity(item.qty7)}</td>
                      <td>{quantity(item.qty30)}</td>
                      <td>{money(item.amount7.toString())}</td>
                      <td>{money(item.amount30.toString())}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>No saved item sales in the last 30 days.</p>
          )}
        </>
      )}
    </section>
  );
}
