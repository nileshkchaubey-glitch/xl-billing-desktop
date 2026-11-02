import type { DashboardComparison } from '../../../../../packages/contracts';
import { money } from '../../lib/money';

export function achievementText(
  comparison: DashboardComparison,
  title: string,
): string {
  const subject = title.replace(' benchmark', '').toLowerCase();
  if (!comparison.benchmark)
    return title === "Last week's sales benchmark"
      ? 'No sales benchmark last week'
      : 'No positive sales benchmark in comparison period';
  return `${comparison.benchmark.achievedPercent}% of ${subject} achieved`;
}

export function SalesBenchmark({
  comparison,
  title,
}: {
  comparison: DashboardComparison;
  title: string;
}) {
  const benchmark = comparison.benchmark;
  const achievement = achievementText(comparison, title);
  const remaining =
    benchmark?.state === 'EXCEEDED'
      ? `${title === "Last week's sales benchmark" ? "Last week's" : 'Comparison'} total exceeded by ${benchmark.exceededPercent}%`
      : benchmark?.state === 'MATCHED'
        ? 'Comparison total matched · ₹0.00 remaining'
        : benchmark
          ? `${benchmark.remainingPercent}% · ${money(benchmark.remainingPaise)} remaining`
          : `Comparison sales: ${money(comparison.baseline.salesPaise)}. Percentage unavailable.`;
  return (
    <div className="dashboard-benchmark">
      <div>
        <strong>{achievement}</strong>
        <span>{remaining}</span>
      </div>
      {benchmark && (
        <progress
          aria-label={title}
          aria-valuetext={`${achievement}. ${remaining}`}
          max={100}
          value={Math.min(100, Number(benchmark.achievedPercent))}
        />
      )}
      <small>
        {title} · {money(comparison.baseline.salesPaise)}
      </small>
    </div>
  );
}
