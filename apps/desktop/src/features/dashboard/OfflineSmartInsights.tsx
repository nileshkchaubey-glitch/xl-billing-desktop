import { useEffect, useState } from 'react';
import type {
  BillingApi,
  DashboardProjection,
  Party,
} from '../../../../../packages/contracts';
import { Button } from '../../components/FormControls';
import { StatusBadge } from '../../components/StatusBadge';
import { ErrorBanner } from '../../components/ui';
import {
  displayDate,
  errorMessage,
  money,
  todayInIndia,
} from '../../lib/money';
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
    <section className="home-dues" aria-labelledby="home-dues-title">
      <div className="home-panel-heading">
        <h2 id="home-dues-title">Dues to follow up</h2>
        {result && <span>On {displayDate(result.today)}</span>}
      </div>
      {!current && <p role="status">Loading dues…</p>}
      <ErrorBanner message={current?.error ?? null} />
      {current?.error && (
        <Button onClick={() => setAttempt((value) => value + 1)}>
          Load dues again
        </Button>
      )}
      {result && (
        <>
          <dl className="home-dues-numbers">
            <div>
              <dt>Parties</dt>
              <dd>{parties.length}</dd>
            </div>
            <div>
              <dt>To receive</dt>
              <dd>{money(result.outstandingPaise)}</dd>
            </div>
            <div>
              <dt>Late parties</dt>
              <dd>{result.overdueCount}</dd>
            </div>
            <div>
              <dt>Parties with a due</dt>
              <dd>{result.outstandingCount}</dd>
            </div>
          </dl>
          <h3>Biggest dues</h3>
          <ol className="home-dues-list">
            {result.suggestions.map(({ party, overduePaise }) => (
              <li key={party.id}>
                <span className="home-dues-party" title={party.name}>
                  {party.name}
                </span>
                <strong className="home-dues-amount">
                  {money(party.outstandingPaise)}
                </strong>
                <StatusBadge tone={overduePaise > 0n ? 'due' : 'part'}>
                  {overduePaise > 0n ? 'Late' : 'Due'}
                </StatusBadge>
                <Button
                  className="home-icon-button"
                  aria-label={`Receive payment from ${party.name}`}
                  onClick={() => onReceivePayment(party.id)}
                  title={`Receive payment from ${party.name}`}
                >
                  <Icon name="payments" />
                </Button>
                <Button
                  className="home-icon-button"
                  title={`View statement for ${party.name}`}
                  aria-label={`View statement for ${party.name}`}
                  onClick={() => onViewStatement(party.id)}
                >
                  <Icon name="reports" />
                </Button>
              </li>
            ))}
          </ol>
          {!result.suggestions.length && (
            <p className="home-empty">
              {result.outstandingCount
                ? 'No due is late, and none is ₹10,000 or more.'
                : 'Nothing is due.'}
            </p>
          )}
          {!result.outstandingCount && (
            <Button onClick={onNewSale}>Make a sale</Button>
          )}
        </>
      )}
    </section>
  );
}
