import type { DashboardProjection } from '../../../../../packages/contracts';
import { displayDate, money, todayInIndia } from '../../lib/money';
import { BenchmarkBar, TrendPill } from './DashboardMetrics';
import type { PeriodNames } from './dashboardPeriod';
import { countText } from './dashboardView';

/**
 * Sale and Money received of the chosen period (#186). A period that includes
 * today is still running: it shows how far it is, never a red or green change.
 */
export function PeriodFigures({
  data,
  names,
  goalTitle,
}: {
  data: DashboardProjection;
  names: PeriodNames;
  goalTitle: string;
}) {
  const before = data.comparison?.baseline;
  const today = todayInIndia();
  const running = data.period.toDate >= today;
  return (
    <>
      <dl className="home-figures">
        <div>
          <dt>Sale</dt>
          <dd>
            <strong data-testid="dashboard-sales">
              {money(data.salesPaise)}
            </strong>
            {!running && (
              <TrendPill
                current={data.salesPaise}
                baseline={before?.salesPaise}
              />
            )}
          </dd>
          <dd className="home-small">
            {countText(data.invoiceCount, 'bill')}
            {before && ` · ${names.before} ${money(before.salesPaise)}`}
          </dd>
        </div>
        <div>
          <dt>Money received</dt>
          <dd>
            <strong data-testid="dashboard-payments">
              {money(data.paymentsReceivedPaise)}
            </strong>
            {!running && (
              <TrendPill
                current={data.paymentsReceivedPaise}
                baseline={before?.paymentsReceivedPaise}
              />
            )}
          </dd>
          <dd className="home-small">
            {before
              ? `${names.before} ${money(before.paymentsReceivedPaise)}`
              : 'After reversed receipts'}
          </dd>
        </div>
        {/* The card of now is on top; this is the due on the last day. */}
        {data.period.toDate < today && (
          <div>
            <dt>To receive on {displayDate(data.period.toDate)}</dt>
            <dd>
              <strong data-testid="home-receive-then">
                {money(data.outstandingPaise)}
              </strong>
              <TrendPill
                current={data.outstandingPaise}
                baseline={before?.outstandingPaise}
                inverse
              />
            </dd>
            <dd className="home-small">
              {countText(data.receivableCount, 'open due')}
            </dd>
          </div>
        )}
      </dl>
      {running && data.comparison?.benchmark && (
        <BenchmarkBar
          benchmark={data.comparison.benchmark}
          title={goalTitle}
          before={names.before}
        />
      )}
    </>
  );
}
