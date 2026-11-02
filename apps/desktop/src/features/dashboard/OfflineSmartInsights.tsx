import { useEffect, useState } from 'react';
import type {
  BillingApi,
  DashboardProjection,
  Party,
} from '../../../../../packages/contracts';
import { ErrorBanner } from '../../components/ui';
import { errorMessage, money, todayInIndia } from '../../lib/money';
import { Icon } from '../../components/Icon';
import { dashboardInsights } from './dashboardInsights';

export function OfflineSmartInsights({
  api,
  parties,
  onReceivePayment,
  onViewStatement,
  onNewSale,
}: {
  api: BillingApi;
  parties: Party[];
  data: DashboardProjection;
  onReceivePayment: (id: string) => void;
  onViewStatement: (id: string) => void;
  onNewSale: () => void;
}) {
  const today = todayInIndia();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{
    api: BillingApi;
    parties: Party[];
    today: string;
    attempt: number;
    result: Awaited<ReturnType<typeof dashboardInsights>>;
    error: string | null;
  } | null>(null);
  const current =
    state?.api === api &&
    state.parties === parties &&
    state.today === today &&
    state.attempt === attempt
      ? state
      : null;
  useEffect(() => {
    let active = true;
    void dashboardInsights(api, parties, today, () => active)
      .then((result) => {
        if (active)
          setState({ api, parties, today, attempt, result, error: null });
      })
      .catch((cause) => {
        if (active)
          setState({
            api,
            parties,
            today,
            attempt,
            result: null,
            error: errorMessage(cause),
          });
      });
    return () => {
      active = false;
    };
  }, [api, parties, today, attempt]);
  const result = current?.result;
  return (
    <section
      className="dashboard-smart-insights"
      aria-labelledby="dashboard-insights-title"
    >
      <div className="dashboard-section-heading">
        <h2 id="dashboard-insights-title">Smart Insights</h2>
        <span className="dashboard-offline-badge">Offline</span>
      </div>
      {!current && <p role="status">Reading local receivables…</p>}
      <ErrorBanner message={current?.error ?? null} />
      {current?.error && (
        <button
          className="button"
          onClick={() => setAttempt((value) => value + 1)}
        >
          Retry insights
        </button>
      )}
      {result && (
        <>
          <span className="dashboard-insight-note">
            As of {result.today} · India
          </span>
          <dl className="dashboard-insight-metrics">
            <div>
              <Icon name="parties" />
              <dt>Parties</dt>
              <dd>{parties.length}</dd>
            </div>
            <div>
              <Icon name="payments" />
              <dt>Outstanding</dt>
              <dd>{money(result.outstandingPaise)}</dd>
            </div>
            <div>
              <Icon name="reports" />
              <dt>Overdue parties</dt>
              <dd>{result.overdueCount}</dd>
            </div>
            <div>
              <Icon name="sales" />
              <dt>Open parties</dt>
              <dd>{result.outstandingCount}</dd>
            </div>
          </dl>
          <h3>Top 3 High Due Parties</h3>
          <ol className="dashboard-follow-ups">
            {result.suggestions.map(({ party, overduePaise }) => (
              <li key={party.id}>
                <span className="dashboard-party-avatar" aria-hidden="true">
                  {Array.from(party.name.trim())[0]?.toLocaleUpperCase('en-IN')}
                </span>
                <span className="dashboard-follow-up-name" title={party.name}>
                  {party.name}
                </span>
                <strong className="dashboard-follow-up-amount">
                  {money(party.outstandingPaise)}
                </strong>
                <span
                  className={`dashboard-due-status ${overduePaise > 0n ? 'dashboard-due-status--overdue' : ''}`}
                >
                  {overduePaise > 0n ? 'Overdue' : 'Outstanding'}
                </span>
                <button
                  className="dashboard-receive-button"
                  aria-label={`Receive payment from ${party.name}`}
                  onClick={() => onReceivePayment(party.id)}
                  title={`Receive payment from ${party.name}`}
                >
                  <Icon name="payments" />
                </button>
                <button
                  className="button icon-button"
                  title={`View statement for ${party.name}`}
                  aria-label={`View statement for ${party.name}`}
                  onClick={() => onViewStatement(party.id)}
                >
                  <Icon name="reports" />
                </button>
              </li>
            ))}
          </ol>
          {!result.suggestions.length && (
            <p className="dashboard-insight-empty">
              {result.outstandingCount
                ? 'No priority balances of ₹10,000 or more.'
                : 'No unpaid balances.'}
            </p>
          )}
          {!result.outstandingCount && (
            <button className="button" onClick={onNewSale}>
              Create a sale
            </button>
          )}
        </>
      )}
    </section>
  );
}
