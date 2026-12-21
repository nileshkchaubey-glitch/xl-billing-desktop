import { useEffect, useState } from 'react';
import type {
  BillingApi,
  StockPurchaseOverview,
} from '../../../../../packages/contracts';
import { money } from '../../lib/money';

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
  const attention =
    overview.shortCount + overview.lowCount + overview.costMissingCount;
  return (
    <section
      className="dashboard-summary dashboard-stock-purchase"
      aria-label="To pay and stock"
    >
      <div className="dashboard-kpi dashboard-kpi--to-pay">
        <div className="dashboard-kpi-title">
          <span className="dashboard-work-chip">PAYMENT-OUT</span>
          <span>To pay</span>
        </div>
        <strong data-testid="dashboard-to-pay">
          {money(overview.toPayPaise)}
        </strong>
        <div className="dashboard-kpi-meta">
          <span className="dashboard-count-pill">
            {overview.suppliersToPay} suppliers · now
          </span>
        </div>
      </div>
      <div className="dashboard-kpi dashboard-kpi--stock">
        <div className="dashboard-kpi-title">
          <span className="dashboard-work-chip">STOCK</span>
          <span>Stock value</span>
        </div>
        <strong data-testid="dashboard-stock-value">
          {overview.stockStarted
            ? money(overview.stockValuePaise)
            : 'Not started'}
        </strong>
        <div className="dashboard-kpi-meta">
          <span className="dashboard-count-pill">
            {overview.stockStarted
              ? `${attention ? `${overview.shortCount} short · ${overview.lowCount} low · ${overview.costMissingCount} cost missing` : 'All items OK'} · now`
              : 'Save Opening stock to start'}
          </span>
        </div>
      </div>
    </section>
  );
}
