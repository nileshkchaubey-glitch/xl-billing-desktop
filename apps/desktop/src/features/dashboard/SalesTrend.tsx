import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type {
  DashboardPoint,
  DashboardProjection,
} from '../../../../../packages/contracts';
import { money } from '../../lib/money';
import { periodLabel } from './dashboardPeriod';
import type { TrendFormat } from './dashboardView';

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
export function SalesTrend({
  data,
  caption,
  onViewBaseline,
  format = 'Line',
}: {
  data: DashboardProjection;
  format?: TrendFormat;
  caption: string;
  onViewBaseline: () => void;
}) {
  const [showValues, setShowValues] = useState(false);
  const [active, setActive] = useState<{
    data: DashboardProjection;
    row: DashboardPoint;
    format: TrendFormat;
    index: number;
    kind: 'current' | 'baseline';
  } | null>(null);
  const tooltipId = useId();
  const selected =
    active?.data === data && active.format === format ? active : null;
  const gradientId = useId().replace(/:/g, '');
  const chart = useRef<SVGSVGElement>(null);
  const [chartSize, setChartSize] = useState({ width: 768, height: 240 });
  const { width: chartWidth, height: chartHeight } = chartSize;
  useEffect(() => {
    const element = chart.current;
    if (!element) return;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0)
        setChartSize({
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        });
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [format, data.invoiceCount, data.comparison?.baseline.invoiceCount]);
  const aligned = alignedSeries(data),
    comparison = data.comparison;
  const peak = aligned.reduce(
    (max, point) =>
      [point.current, point.baseline].reduce(
        (value, row) =>
          row && BigInt(row.salesPaise) > value
            ? BigInt(row.salesPaise)
            : value,
        max,
      ),
    0n,
  );
  const x = (index: number) =>
    aligned.length > 1
      ? 44 + (index * (chartWidth - 64)) / (aligned.length - 1)
      : chartWidth / 2;
  // Only dimensionless, bounded pixel ratios become numbers. Money stays exact.
  const floor = chartHeight - 36;
  const y = (amount: string) =>
    peak
      ? floor -
        Number((BigInt(amount) * BigInt(Math.max(1, floor - 30))) / peak)
      : floor;
  const points = (kind: 'current' | 'baseline') =>
    aligned
      .flatMap((point, index) =>
        point[kind] ? [`${x(index)},${y(point[kind].salesPaise)}`] : [],
      )
      .join(' ');
  const currentCoordinates = data.series.map((row, index) => ({
    px: x(index),
    py: y(row.salesPaise),
  }));
  const currentLine = currentCoordinates
    .map((point, index) => {
      if (index === 0) return `M ${point.px} ${point.py}`;
      const previous = currentCoordinates[index - 1];
      const midpoint = (previous.px + point.px) / 2;
      return `C ${midpoint} ${previous.py}, ${midpoint} ${point.py}, ${point.px} ${point.py}`;
    })
    .join(' ');
  const currentArea = currentCoordinates.length
    ? `${currentLine} L ${currentCoordinates[currentCoordinates.length - 1].px} ${floor} L ${currentCoordinates[0].px} ${floor} Z`
    : '';
  const groupWidth = Math.min(
    26,
    (Math.max(1, chartWidth - 64) * 0.6) / Math.max(1, aligned.length),
  );
  const barWidth = comparison ? groupWidth / 2 : groupWidth;
  const monthly = data.series[0]?.date.length === 7;
  const ticks = [
    ...new Set([
      0,
      ...(chartWidth >= 480 ? [Math.floor((aligned.length - 1) / 2)] : []),
      aligned.length - 1,
    ]),
  ].filter((index) => index >= 0);
  const tickLabel = (index: number) => {
    const date =
      aligned[index]?.current?.date ?? aligned[index]?.baseline?.date;
    if (!date) return '';
    const label = new Intl.DateTimeFormat('en-IN', {
      ...(monthly
        ? { month: 'short' as const, year: 'numeric' as const }
        : { day: 'numeric' as const, month: 'short' as const }),
      timeZone: 'UTC',
    }).format(new Date(`${date.length === 7 ? `${date}-01` : date}T00:00:00Z`));
    return aligned[index]?.current ? label : `Baseline ${label}`;
  };
  return (
    <section className="dashboard-trend" aria-labelledby="sales-trend-title">
      <div className="dashboard-section-heading">
        <h2 id="sales-trend-title">Sales trend</h2>
        <span>{monthly ? 'By month' : 'By day'} · INR</span>
      </div>
      <div className="dashboard-chart-legend" id="dashboard-chart-legend">
        <span>
          <i className="current-line-key" />
          Current <span className="sr-only">{periodLabel(data.period)}</span>
        </span>
        {comparison && (
          <span>
            <i className="baseline-line-key" />
            Baseline{' '}
            <span className="sr-only">
              {periodLabel(comparison.baseline.period)}
            </span>
          </span>
        )}
      </div>
      {caption && <span className="sr-only">{caption}</span>}
      {format !== 'Table' && (
        <div
          className="dashboard-chart-frame"
          onMouseLeave={() => setActive(null)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setActive(null);
              event.stopPropagation();
            }
          }}
        >
          {data.invoiceCount === 0 && !comparison?.baseline.invoiceCount ? (
            <div className="dashboard-chart-empty">No sales</div>
          ) : (
            <svg
              className="dashboard-chart"
              ref={chart}
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
              role="group"
              aria-roledescription="interactive chart"
              aria-label={`Sales trend. Current ${money(data.salesPaise)}${comparison ? `; baseline ${money(comparison.baseline.salesPaise)}` : ''}. Aligned by ${monthly ? 'calendar month' : 'day'} position; unelapsed current dates are unplotted.`}
              aria-describedby="dashboard-chart-legend"
            >
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#2563eb" stopOpacity="0.34" />
                  <stop offset="100%" stopColor="#2563eb" stopOpacity="0.015" />
                </linearGradient>
              </defs>
              {[30, (30 + floor) / 2, floor].map((row) => (
                <line
                  key={row}
                  x1="44"
                  y1={row}
                  x2={chartWidth - 20}
                  y2={row}
                  stroke="#dbe4f1"
                  strokeDasharray="4 6"
                />
              ))}
              {format === 'Line' && (
                <>
                  {currentArea && (
                    <path
                      className="dashboard-current-area"
                      d={currentArea}
                      fill={`url(#${gradientId})`}
                    />
                  )}
                  {comparison && (
                    <polyline
                      className="dashboard-baseline-line"
                      points={points('baseline')}
                      stroke="#7b718f"
                      strokeWidth="2.5"
                      strokeDasharray="7 5"
                      fill="none"
                    />
                  )}
                  <path
                    className="dashboard-current-line"
                    d={currentLine}
                    stroke="#2563eb"
                    strokeWidth="3.4"
                    fill="none"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </>
              )}
              {(format === 'Bar' || aligned.length <= 366) &&
                aligned.flatMap((point, index) =>
                  (['baseline', 'current'] as const).flatMap((kind) => {
                    const row = point[kind];
                    if (!row) return [];
                    const top = y(row.salesPaise);
                    const fill = kind === 'current' ? '#2563eb' : '#7b718f';
                    const activate = () =>
                      setActive({ data, row, index, kind, format });
                    const interactive =
                      aligned.length <= 366
                        ? {
                            role: 'button',
                            tabIndex: 0,
                            'aria-label': `${kind === 'current' ? 'Current' : 'Baseline'} ${row.date}: ${money(row.salesPaise)}, ${row.invoiceCount} invoices`,
                            'aria-describedby':
                              selected?.index === index &&
                              selected.kind === kind
                                ? tooltipId
                                : undefined,
                            onMouseEnter: activate,
                            onFocus: activate,
                            onBlur: () => setActive(null),
                            onClick: activate,
                            onKeyDown: (event: KeyboardEvent<SVGElement>) => {
                              if (event.key === 'Enter' || event.key === ' ') {
                                event.preventDefault();
                                activate();
                              }
                            },
                          }
                        : {};
                    const key = `${kind}-${index}`;
                    return format === 'Bar' ? (
                      <rect
                        key={key}
                        {...interactive}
                        className="dashboard-chart-point"
                        x={
                          x(index) -
                          groupWidth / 2 +
                          (comparison && kind === 'current' ? barWidth : 0)
                        }
                        y={Math.min(top, floor - 1)}
                        width={barWidth}
                        height={Math.max(1, floor - top)}
                        fill={fill}
                      />
                    ) : (
                      <circle
                        key={key}
                        {...interactive}
                        className="dashboard-chart-point"
                        cx={x(index)}
                        cy={top}
                        r={kind === 'current' ? '5' : '4'}
                        stroke="#ffffff"
                        strokeWidth="1.7"
                        fill={fill}
                      />
                    );
                  }),
                )}
              <text x="44" y="18">
                {money(peak)}
              </text>
              <text x="36" y={floor + 4} textAnchor="end">
                0
              </text>
              {ticks.map((index) => (
                <text
                  key={index}
                  x={x(index)}
                  y={chartHeight - 10}
                  textAnchor={
                    index === 0
                      ? 'start'
                      : index === aligned.length - 1
                        ? 'end'
                        : 'middle'
                  }
                >
                  {tickLabel(index)}
                </text>
              ))}
            </svg>
          )}
          {selected && (
            <div
              id={tooltipId}
              role="tooltip"
              className="dashboard-chart-tooltip"
              style={{
                left: `clamp(8px, calc(${(x(selected.index) / chartWidth) * 100}% - 110px), calc(100% - 228px))`,
                top: Math.max(
                  8,
                  Math.min(
                    chartHeight - 112,
                    y(selected.row.salesPaise) < 120
                      ? y(selected.row.salesPaise) + 16
                      : y(selected.row.salesPaise) - 110,
                  ),
                ),
              }}
            >
              <span>
                {selected.kind === 'current' ? 'Current' : 'Baseline'}
                {monthly ? ' · Month total' : ''}
              </span>
              <strong>
                {selected.row.date}
                {!monthly &&
                  ` · ${new Intl.DateTimeFormat('en-IN', { weekday: 'long', timeZone: 'Asia/Kolkata' }).format(new Date(`${selected.row.date}T00:00:00+05:30`))}`}
              </strong>
              <b>{money(selected.row.salesPaise)}</b>
              <span>
                {selected.row.invoiceCount}{' '}
                {selected.row.invoiceCount === 1 ? 'invoice' : 'invoices'}
              </span>
            </div>
          )}
        </div>
      )}
      <div className="dashboard-chart-actions">
        {format !== 'Table' && (
          <button
            type="button"
            className="dashboard-text-button"
            aria-expanded={showValues}
            onClick={() => setShowValues(!showValues)}
          >
            {showValues ? 'Hide' : 'Show'} exact chart values
          </button>
        )}
        {comparison && (
          <button
            type="button"
            className="dashboard-text-button"
            onClick={onViewBaseline}
          >
            Baseline invoices →
          </button>
        )}
      </div>
      {(format === 'Table' || showValues) && (
        <div
          className="dashboard-values"
          tabIndex={0}
          role="region"
          aria-label="Exact sales chart values"
        >
          <table>
            <caption>
              Sales by {monthly ? 'month' : 'day'} position · exact scopes above
            </caption>
            <thead>
              <tr>
                <th scope="col">Current date</th>
                <th scope="col">Sales</th>
                <th scope="col">Invoices</th>
                {comparison && (
                  <>
                    <th scope="col">Baseline date</th>
                    <th scope="col">Sales</th>
                    <th scope="col">Invoices</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {aligned.map((point, index) => (
                <tr key={index}>
                  <td>
                    {point.current?.date ?? 'Outside current scope / unelapsed'}
                  </td>
                  <td>
                    {point.current ? money(point.current.salesPaise) : '—'}
                  </td>
                  <td>{point.current?.invoiceCount ?? '—'}</td>
                  {comparison && (
                    <>
                      <td>
                        {point.baseline?.date ?? 'Outside baseline scope'}
                      </td>
                      <td>
                        {point.baseline
                          ? money(point.baseline.salesPaise)
                          : '—'}
                      </td>
                      <td>{point.baseline?.invoiceCount ?? '—'}</td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
