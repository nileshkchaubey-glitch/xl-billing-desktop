import type {
  StockSummary,
  StockSummaryRow,
} from '../../../../../packages/contracts';
import { Button } from '../../components/FormControls';
import { StatusBadge } from '../../components/StatusBadge';
import { ErrorBanner } from '../../components/ui';
import { money } from '../../lib/money';
import { countText } from './dashboardView';

const SHOWN = 4;
const order = (row: StockSummaryRow) => (row.short ? 0 : row.low ? 1 : 2);

/** Items to buy again, worst first. Rust decides Short, Low and Cost missing. */
export function StockPanel({
  stock,
  error,
  onAgain,
  onReport,
  onPurchase,
  onStart,
  onCosts,
}: {
  stock: StockSummary | null;
  error: string | null;
  onAgain: () => void;
  onReport: (onlyProblems: boolean) => void;
  onPurchase: () => void;
  onStart: () => void;
  onCosts: () => void;
}) {
  const rows = (stock?.rows ?? [])
    .filter((row) => row.active && (row.short || row.low || row.costMissing))
    .sort((a, b) => order(a) - order(b));
  const more = rows.length - SHOWN;
  return (
    <section className="home-panel" aria-labelledby="home-stock-title">
      <div className="home-panel-heading">
        <h2 id="home-stock-title">Stock</h2>
        {stock?.startDate && (
          <span>
            Value now{' '}
            <strong data-testid="dashboard-stock-value">
              {money(stock.totalValuePaise)}
            </strong>
          </span>
        )}
      </div>
      <ErrorBanner message={error && `Could not load the stock. ${error}`} />
      {error && <Button onClick={onAgain}>Load stock again</Button>}
      {!stock && !error && (
        <div className="home-wait" role="status">
          <span className="sr-only">Loading stock…</span>
          <i /> <i />
        </div>
      )}
      {stock && !error && !stock.startDate && (
        <>
          <p className="home-empty">
            Stock is not started. Save Opening stock to see what is low.
          </p>
          <div className="home-actions">
            <Button onClick={onStart}>Start stock</Button>
          </div>
        </>
      )}
      {stock?.startDate && !error && (
        <>
          <ul className="home-list">
            {rows.slice(0, SHOWN).map((row) => (
              <li key={row.itemId}>
                <span className="home-name" title={row.itemName}>
                  {row.itemName}
                </span>
                <span className="home-small">
                  {row.qty.replace('-', '−')} {row.unit}
                  {(row.short || row.low) &&
                    row.minStock &&
                    ` · min ${row.minStock}`}
                  <StatusBadge tone={row.short ? 'due' : 'part'}>
                    {row.short ? 'Short' : row.low ? 'Low' : 'Cost missing'}
                  </StatusBadge>
                </span>
              </li>
            ))}
          </ul>
          {!rows.length && (
            <p className="home-empty">
              <StatusBadge tone="paid">All items OK</StatusBadge> No item is
              short or low.
            </p>
          )}
          <div className="home-actions">
            <Button onClick={() => onReport(rows.length > 0)}>
              {more > 0
                ? `See ${countText(more, 'more item')}`
                : 'See stock report'}
            </Button>
            {rows.length > 0 && (
              <Button onClick={onPurchase}>New Purchase</Button>
            )}
            {rows.some((row) => row.costMissing) && (
              <Button onClick={onCosts}>Fill costs</Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
