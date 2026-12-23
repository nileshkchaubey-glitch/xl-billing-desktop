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
    <span className={`home-change home-change--${tone}`}>{change.text}</span>
  );
}

/** How far the sale is on the way to the sale of the time before. */
export function BenchmarkBar({
  benchmark,
  title,
  before,
}: {
  benchmark: NonNullable<DashboardComparison['benchmark']>;
  title: string;
  /** Name of the time before, for example "Last week". */
  before: string;
}) {
  const achieved = benchmark.achievedPercent;
  const name = before.charAt(0).toLowerCase() + before.slice(1);
  const remaining =
    benchmark.state === 'EXCEEDED'
      ? `Comparison total exceeded by ${benchmark.exceededPercent}%`
      : benchmark.state === 'MATCHED'
        ? 'Comparison total matched · ₹0.00 remaining'
        : `${benchmark.remainingPercent}% · ${money(benchmark.remainingPaise)} remaining`;
  return (
    <div className="home-goal">
      <progress
        aria-label={title}
        aria-valuetext={`${achieved}% achieved. ${remaining}`}
        max={100}
        value={Math.min(100, Number(achieved))}
      />
      <span>
        {benchmark.state === 'EXCEEDED'
          ? `${benchmark.exceededPercent}% more than ${name}.`
          : benchmark.state === 'MATCHED'
            ? `Same as ${name}.`
            : `${achieved}% of ${name}. ${money(benchmark.remainingPaise)} more to match it.`}
      </span>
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
      className="home-compare"
      role="region"
      aria-label="Period comparison"
      tabIndex={0}
    >
      <table className="home-compare-table">
        <thead>
          <tr>
            <th scope="col">What</th>
            <th scope="col">This period</th>
            <th scope="col">Before</th>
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
