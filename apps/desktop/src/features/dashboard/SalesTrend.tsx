import { useRef, useState, type KeyboardEvent } from 'react';
import type {
  DashboardPoint,
  DashboardProjection,
} from '../../../../../packages/contracts';
import { displayDate, money, todayInIndia } from '../../lib/money';
import { axisTop, shortMoney } from './chartMoney';
import type { PeriodNames } from './dashboardPeriod';
import { countText, trendFormats, type TrendFormat } from './dashboardView';

export function alignedSeries(data: DashboardProjection) {
  const baseline = data.comparison?.baseline.series ?? [];
  return Array.from(
    { length: Math.max(data.series.length, baseline.length) },
    (_, index) => ({
      current: data.series[index] ?? null,
      baseline: baseline[index] ?? null,
    }),
  );
}
const dateText = (point: DashboardPoint, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-IN', { ...options, timeZone: 'UTC' }).format(
    new Date(
      `${point.date.length === 7 ? `${point.date}-01` : point.date}T00:00:00Z`,
    ),
  );
const say = (point: DashboardPoint) =>
  `${displayDate(point.date)}: ${money(point.salesPaise)}, ${countText(point.invoiceCount, 'bill')}`;

/**
 * Sale of each day or month (#186). The chart is one Tab stop: ← → Home End move
 * between the days, and the line above it says the exact numbers of that day.
 */
export function SalesTrend({
  data,
  names,
  caption,
  format = 'Bar',
  onFormat,
}: {
  data: DashboardProjection;
  names: PeriodNames;
  /** How the two times compare, for a screen reader. */
  caption: string;
  format?: TrendFormat;
  onFormat?: (format: TrendFormat) => void;
}) {
  const points = alignedSeries(data);
  const last = points.length - 1;
  const [stop, setStop] = useState(0);
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState<number | null>(null);
  const bars = useRef<HTMLDivElement>(null);
  const tabStop = Math.min(stop, last);
  const at = hovered ?? (focused ? tabStop : null);
  const chosen = at === null ? null : (points[at] ?? null);

  const peak = points
    .flatMap((point) => [point.current, point.baseline])
    .reduce(
      (most, point) =>
        point && BigInt(point.salesPaise) > most
          ? BigInt(point.salesPaise)
          : most,
      0n,
    );
  // Only the height of a bar becomes a number. Money stays exact.
  const { top, lines } = axisTop(peak);
  const percent = (paise: bigint) =>
    top ? Number((paise * 1000n) / top) / 10 : 0;
  const height = (point: DashboardPoint | null) =>
    point ? percent(BigInt(point.salesPaise)) : 0;
  const best = data.series.reduce<DashboardPoint | null>(
    (most, point) =>
      BigInt(point.salesPaise) > BigInt(most?.salesPaise ?? '0') ? point : most,
    null,
  );

  const monthly = data.series[0]?.date.length === 7;
  const unit = monthly ? 'month' : 'day';
  const today = todayInIndia().slice(0, monthly ? 7 : 10);
  const todayAt = points.findIndex((point) => point.current?.date === today);
  const few = points.length <= 12;
  const every = few ? 1 : Math.ceil(points.length / 8);
  /** Not every day has a name in a long period; today always has. */
  const under = (index: number) => {
    if (index === todayAt) return monthly ? 'Now' : 'Today';
    const nearToday = todayAt >= 0 && Math.abs(index - todayAt) < every;
    if (index % every || (nearToday && !few)) return '';
    const point = points[index].current ?? points[index].baseline;
    if (!point) return '';
    if (monthly) return dateText(point, { month: 'short', year: '2-digit' });
    return points.length <= 7
      ? dateText(point, { weekday: 'short' })
      : dateText(point, { day: 'numeric', month: 'short' });
  };
  function move(event: KeyboardEvent) {
    const next = {
      ArrowRight: tabStop + 1,
      ArrowLeft: tabStop - 1,
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setHovered(null);
    const days = bars.current?.querySelectorAll('button');
    days?.[Math.max(0, Math.min(last, next))]?.focus();
  }
  const line = (kind: 'current' | 'baseline') =>
    points
      .flatMap((point, index) =>
        point[kind]
          ? [
              `${((index + 0.5) * 100) / points.length},${100 - height(point[kind])}`,
            ]
          : [],
      )
      .join(' ');
  return (
    <section className="home-trend" aria-labelledby="sales-trend-title">
      <div className="home-panel-heading">
        <h3 id="sales-trend-title">Sales trend</h3>
        {onFormat && (
          <div className="home-kind" role="group" aria-label="Chart type">
            {trendFormats.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={format === value}
                onClick={() => onFormat(value)}
              >
                {value}
              </button>
            ))}
          </div>
        )}
      </div>
      {caption && <span className="sr-only">{caption}</span>}
      {format === 'Table' ? (
        <div
          className="home-values"
          tabIndex={0}
          role="region"
          aria-label="Exact sales chart values"
        >
          <table>
            <caption>Sale of each {unit}</caption>
            <thead>
              <tr>
                <th scope="col">{names.now}</th>
                <th scope="col">Sale</th>
                <th scope="col">Bills</th>
                {data.comparison && (
                  <>
                    <th scope="col">{names.before}</th>
                    <th scope="col">Sale</th>
                    <th scope="col">Bills</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {points.map(({ current, baseline }, index) => (
                <tr key={index}>
                  <td>
                    {current
                      ? displayDate(current.date)
                      : 'Not yet, or not in this period'}
                  </td>
                  <td>{current ? money(current.salesPaise) : '—'}</td>
                  <td>{current?.invoiceCount ?? '—'}</td>
                  {data.comparison && (
                    <>
                      <td>
                        {baseline
                          ? displayDate(baseline.date)
                          : 'Not in that time'}
                      </td>
                      <td>{baseline ? money(baseline.salesPaise) : '—'}</td>
                      <td>{baseline?.invoiceCount ?? '—'}</td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <div className="home-legend">
            <span>
              <i className="home-key" /> {names.now}
            </span>
            {data.comparison && (
              <span>
                <i
                  className={`home-key home-key--${format === 'Line' ? 'dash' : 'before'}`}
                />{' '}
                {names.before}
              </span>
            )}
            <span className="home-readout" data-testid="home-chart-readout">
              {chosen?.current && (
                <>
                  {displayDate(chosen.current.date)}:{' '}
                  <strong>{money(chosen.current.salesPaise)}</strong> ·{' '}
                  {countText(chosen.current.invoiceCount, 'bill')}
                </>
              )}
              {chosen?.current && chosen.baseline && ' · '}
              {chosen?.baseline && (
                <>
                  {names.before} {money(chosen.baseline.salesPaise)}
                </>
              )}
              {!chosen && best && (
                <>
                  Best {unit}:{' '}
                  {dateText(
                    best,
                    monthly
                      ? { month: 'short', year: 'numeric' }
                      : { day: 'numeric', month: 'short' },
                  )}
                  , <strong>{money(best.salesPaise)}</strong>
                </>
              )}
            </span>
          </div>
          <div className="home-plot">
            <div className="home-axis" aria-hidden="true">
              {lines.map((amount) => (
                <span
                  key={String(amount)}
                  style={{ bottom: `${percent(amount)}%` }}
                >
                  {shortMoney(amount)}
                </span>
              ))}
            </div>
            <div
              ref={bars}
              className="home-bars"
              role="group"
              aria-label={`Sales trend, sale of each ${unit}. Use the left and right arrow keys.`}
              onKeyDown={move}
              onMouseLeave={() => setHovered(null)}
              onBlur={() => setFocused(false)}
            >
              <div className="home-grid" aria-hidden="true">
                {lines.map((amount) => (
                  <i
                    key={String(amount)}
                    style={{ bottom: `${percent(amount)}%` }}
                  />
                ))}
              </div>
              {format === 'Line' && (
                <svg
                  className="home-lines"
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  fill="none"
                  aria-hidden="true"
                >
                  {data.comparison && (
                    <polyline
                      className="home-line-before"
                      points={line('baseline')}
                    />
                  )}
                  <polyline points={line('current')} />
                </svg>
              )}
              {points.map(({ current, baseline }, index) => {
                const now = height(current);
                return (
                  <button
                    key={index}
                    type="button"
                    className={`home-bar${index === at ? ' home-bar--on' : ''}${index === todayAt ? ' home-bar--today' : ''}`}
                    tabIndex={index === tabStop ? 0 : -1}
                    aria-label={[
                      current
                        ? `${index === todayAt ? 'Today, ' : ''}${say(current)}`
                        : 'Not yet, or not in this period',
                      ...(baseline
                        ? [`${names.before}, ${say(baseline)}`]
                        : []),
                    ].join('. ')}
                    onFocus={() => {
                      setStop(index);
                      setFocused(true);
                    }}
                    onMouseEnter={() => setHovered(index)}
                  >
                    <span className="home-bar-space">
                      {format === 'Bar' && baseline && (
                        <i
                          className="home-fill home-fill--before"
                          style={{ height: `${height(baseline)}%` }}
                        />
                      )}
                      {format === 'Bar' && current && (
                        <i
                          className="home-fill"
                          style={{ height: `${now}%` }}
                        />
                      )}
                      {format === 'Line' && current && points.length <= 31 && (
                        <i className="home-dot" style={{ bottom: `${now}%` }} />
                      )}
                      {points.length <= 7 &&
                        current &&
                        BigInt(current.salesPaise) > 0n && (
                          <b
                            className="home-bar-amount"
                            style={{
                              bottom: `${format === 'Bar' ? Math.max(now, height(baseline)) : now}%`,
                            }}
                          >
                            {shortMoney(BigInt(current.salesPaise))}
                          </b>
                        )}
                    </span>
                    <span className="home-day">{under(index)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
