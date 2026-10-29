import { useEffect, useState } from 'react';
import type {
  BillingApi,
  DashboardProjection,
  Party,
} from '../../../../../packages/contracts';
import { ErrorBanner } from '../../components/ui';
import { errorMessage, money, todayInIndia } from '../../lib/money';
import { periodLabel } from './dashboardPeriod';
import { dashboardInsights } from './dashboardInsights';

export function OfflineSmartInsights({
  api,
  parties,
  data,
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
      <h2 id="dashboard-insights-title">Offline Smart Insights</h2>
      <p className="dashboard-insight-note">Rule-based local analysis</p>
      <p>
        For {periodLabel(data.period)}, you sold {money(data.salesPaise)} across{' '}
        {data.invoiceCount} invoices. Cash received after reversals was{' '}
        {money(data.paymentsReceivedPaise)}. Cash may include collections for
        older invoices.
      </p>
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
          <p className="dashboard-insight-note">
            Balances as of {result.today} · India today
          </p>
          <p>
            {money(result.outstandingPaise)} outstanding across{' '}
            {result.outstandingCount} parties. {money(result.overduePaise)}{' '}
            overdue across {result.overdueCount} parties with a recorded due
            date before today.
          </p>
          <h3>
            {result.overdueCount
              ? 'Top overdue follow-ups'
              : 'High outstanding suggestions'}
          </h3>
          {!result.overdueCount && (
            <p>
              No overdue balances with recorded due dates. Missing due dates are
              never treated as overdue.
            </p>
          )}
          <ol className="dashboard-follow-ups">
            {result.suggestions.map(({ party, overduePaise }) => (
              <li key={party.id}>
                <strong>{party.name}</strong>
                <span>
                  {overduePaise > 0n
                    ? `${money(overduePaise)} overdue`
                    : `${money(party.outstandingPaise)} high outstanding · not overdue`}
                </span>
                <div className="dashboard-row-actions">
                  <button
                    className="button"
                    aria-label={`Receive payment from ${party.name}`}
                    onClick={() => onReceivePayment(party.id)}
                  >
                    Receive payment
                  </button>
                  <button
                    className="dashboard-text-button"
                    aria-label={`View statement for ${party.name}`}
                    onClick={() => onViewStatement(party.id)}
                  >
                    View statement
                  </button>
                </div>
              </li>
            ))}
          </ol>
          {!result.suggestions.length && (
            <p>
              {result.outstandingCount
                ? 'No high outstanding balances of ₹10,000 or more. Review statements for smaller unpaid balances.'
                : 'No unpaid balances in local records.'}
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
