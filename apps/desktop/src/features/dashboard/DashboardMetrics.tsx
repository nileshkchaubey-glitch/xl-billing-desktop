import type { DashboardComparison } from '../../../../../packages/contracts';
import { money } from '../../lib/money';

/** Display-only comparison: never round source paise or invent a percent for zero baseline. */
export function changeLabel(
  current: string | number,
  baseline: string | number,
) {
  const now = BigInt(current);
  const before = BigInt(baseline);
  if (before === 0n)
    return now === 0n
      ? { text: '0%', tone: 'flat' }
      : { text: 'New', tone: 'new' };
  if (before < 0n) return { text: '—', tone: 'flat' };
  const difference = now - before;
  const scaled =
    ((difference < 0n ? -difference : difference) * 1000n + before / 2n) /
    before;
  const whole = scaled / 10n;
  const fraction = scaled % 10n;
  const number = `${whole}${fraction ? `.${fraction}` : ''}`;
  return difference > 0n
    ? { text: `▲ +${number}%`, tone: 'up' }
    : difference < 0n
      ? { text: `▼ -${number}%`, tone: 'down' }
      : { text: '0%', tone: 'flat' };
}

export function TrendPill({
  current,
  baseline,
  inverse = false,
}: {
  current: string | number;
  baseline: string | number | undefined;
  inverse?: boolean;
}) {
  if (baseline === undefined) return null;
  const change = changeLabel(current, baseline);
  const tone =
    inverse && change.tone === 'up'
      ? 'down'
      : inverse && change.tone === 'down'
        ? 'up'
        : change.tone;
  return (
    <span className={`dashboard-trend-pill dashboard-trend-pill--${tone}`}>
      {change.text}
    </span>
  );
}

export function BenchmarkBar({
  comparison,
  title,
}: {
  comparison: DashboardComparison | null;
  title: string;
}) {
  if (!comparison) return null;
  const benchmark = comparison.benchmark;
  if (!benchmark)
    return <span className="dashboard-benchmark-none">No baseline target</span>;
  const achieved = benchmark.achievedPercent;
  const remaining =
    benchmark.state === 'EXCEEDED'
      ? `Comparison total exceeded by ${benchmark.exceededPercent}%`
      : benchmark.state === 'MATCHED'
        ? 'Comparison total matched · ₹0.00 remaining'
        : `${benchmark.remainingPercent}% · ${money(benchmark.remainingPaise)} remaining`;
  return (
    <div className="dashboard-mini-benchmark">
      <div className="dashboard-mini-benchmark-meta">
        <span>{achieved}% achieved</span>
        <span className="sr-only">vs {title}</span>
      </div>
      <progress
        aria-label={title}
        aria-valuetext={`${achieved}% achieved. ${remaining}`}
        max={100}
        value={Math.min(100, Number(achieved))}
      />
    </div>
  );
}

export type SummaryMetric = {
  label: string;
  current: string;
  baseline?: string;
  count?: boolean;
  inverse?: boolean;
};

export function SummaryComparison({ rows }: { rows: SummaryMetric[] }) {
  return (
    <div
      className="dashboard-comparison-scroll"
      role="region"
      aria-label="Period comparison"
      tabIndex={0}
    >
      <table className="dashboard-comparison-table">
        <thead>
          <tr>
            <th scope="col">Metric</th>
            <th scope="col">Current</th>
            <th scope="col">Baseline</th>
            <th scope="col">Change</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label}>
              <th scope="row">{row.label}</th>
              <td>
                {row.count
                  ? Number(row.current).toLocaleString('en-IN')
                  : money(row.current)}
              </td>
              <td>
                {row.baseline === undefined
                  ? '—'
                  : row.count
                    ? Number(row.baseline).toLocaleString('en-IN')
                    : money(row.baseline)}
              </td>
              <td>
                <TrendPill
                  current={row.current}
                  baseline={row.baseline}
                  inverse={row.inverse}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
