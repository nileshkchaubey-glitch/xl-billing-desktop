import type { StockPurchaseOverview } from '../../../../../packages/contracts';
import { StatusBadge } from '../../components/StatusBadge';
import { money } from '../../lib/money';
import { HomeCard } from './HomeCard';

/**
 * Stock value (#102), from Rust `stock_purchase_overview`. It is of now, not of
 * the chosen period, and stays hidden if the read fails.
 */
export function StockValueCard({
  overview,
}: {
  overview: StockPurchaseOverview | null;
}) {
  if (!overview) return null;
  const problems = (
    [
      ['due', overview.shortCount, 'short'],
      ['part', overview.lowCount, 'low'],
      ['part', overview.costMissingCount, 'cost missing'],
    ] as const
  ).filter(([, count]) => count > 0);
  return (
    <HomeCard
      label="Stock value"
      value={
        overview.stockStarted ? money(overview.stockValuePaise) : 'Not started'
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
  );
}
