import { useEffect, useState } from 'react';
import type {
  BillingApi,
  StockPurchaseOverview,
} from '../../../../../packages/contracts';
import { StatusBadge } from '../../components/StatusBadge';
import { money } from '../../lib/money';
import { countText } from './dashboardView';
import { HomeCard } from './HomeCard';

/**
 * Dashboard "To pay" and "Stock value" cards (#102). Both numbers come from
 * Rust `stock_purchase_overview` and are current (not for the chosen period).
 * The Dashboard has no hide-amounts eye, so they show plainly. If the read
 * fails the cards stay hidden and the rest of the Dashboard is unchanged.
 */
export function StockPurchaseCards({ api }: { api: BillingApi }) {
  const [overview, setOverview] = useState<StockPurchaseOverview | null>(null);
  useEffect(() => {
    let active = true;
    Promise.resolve()
      .then(() => api.stockPurchaseOverview())
      .then((result) => {
        if (active && result) setOverview(result);
      })
      .catch(() => {
        if (active) setOverview(null);
      });
    return () => {
      active = false;
    };
  }, [api]);
  if (!overview) return null;
  const problems = (
    [
      ['due', overview.shortCount, 'short'],
      ['part', overview.lowCount, 'low'],
      ['part', overview.costMissingCount, 'cost missing'],
    ] as const
  ).filter(([, count]) => count > 0);
  return (
    <section className="home-card-group" aria-label="To pay and stock">
      <HomeCard
        label="To pay"
        value={money(overview.toPayPaise)}
        testId="dashboard-to-pay"
      >
        <span>{countText(overview.suppliersToPay, 'supplier')} · now</span>
      </HomeCard>
      <HomeCard
        label="Stock value"
        value={
          overview.stockStarted
            ? money(overview.stockValuePaise)
            : 'Not started'
        }
        testId="dashboard-stock-value"
      >
        {!overview.stockStarted ? (
          <span>Save Opening stock to start</span>
        ) : (
          <>
            <span>Now</span>
            {problems.map(([tone, count, text]) => (
              <StatusBadge key={text} tone={tone}>
                {count} {text}
              </StatusBadge>
            ))}
            {!problems.length && (
              <StatusBadge tone="paid">All items OK</StatusBadge>
            )}
          </>
        )}
      </HomeCard>
    </section>
  );
}
