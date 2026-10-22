import { useEffect, useId, useRef, useState } from 'react';
import type { DashboardProjection } from '../../../../../packages/contracts';
import { money } from '../../lib/money';
import { periodLabel } from './dashboardPeriod';
import { SalesBenchmark } from './SalesBenchmark';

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
  benchmarkTitle,
  caption,
  onViewBaseline,
}: {
  data: DashboardProjection;
  benchmarkTitle: string;
  caption: string;
  onViewBaseline: () => void;
}) {
  const [showValues, setShowValues] = useState(false);
  const gradientId = useId().replace(/:/g, '');
  const chart = useRef<SVGSVGElement>(null);
  const [chartWidth, setChartWidth] = useState(768);
  useEffect(() => {
    const element = chart.current;
    if (!element) return;
    const measure = () => {
      const width = Math.round(element.getBoundingClientRect().width);
      if (width > 0) setChartWidth(width);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [data.invoiceCount, data.comparison?.baseline.invoiceCount]);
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
  const y = (amount: string) =>
    peak ? 100 - Number((BigInt(amount) * 76n) / peak) : 100;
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
    ? `${currentLine} L ${currentCoordinates[currentCoordinates.length - 1].px} 100 L ${currentCoordinates[0].px} 100 Z`
    : '';
  const monthly = data.series[0]?.date.length === 7;
  const weekly =
    !monthly &&
    aligned.length === 7 &&
    new Date(`${data.period.fromDate}T00:00:00Z`).getUTCDay() === 1 &&
    (!comparison ||
      new Date(
        `${comparison.baseline.period.fromDate}T00:00:00Z`,
      ).getUTCDay() === 1);
  const ticks = weekly
    ? [0, 1, 2, 3, 4, 5, 6]
    : [
        ...new Set([
          0,
          Math.floor((aligned.length - 1) / 2),
          aligned.length - 1,
        ]),
      ].filter((index) => index >= 0);
  return (
    <section className="dashboard-trend" aria-labelledby="sales-trend-title">
      <div className="dashboard-section-heading">
        <h2 id="sales-trend-title">Sales trend</h2>
        <span>{monthly ? 'By month' : 'By day'} · INR</span>
      </div>
      <div className="dashboard-chart-legend" id="dashboard-chart-legend">
        <span>
          <i className="current-line-key" />
          Current: {periodLabel(data.period)}
        </span>
        {comparison && (
          <span>
            <i className="baseline-line-key" />
            Baseline: {periodLabel(comparison.baseline.period)}
          </span>
        )}
      </div>
      {caption && <p className="dashboard-comparison-caption">{caption}</p>}
      {data.invoiceCount === 0 && !comparison?.baseline.invoiceCount ? (
        <div className="dashboard-chart-empty">
          No sales in this period. Your next saved sale will appear here.
        </div>
      ) : (
        <svg
          className="dashboard-chart"
          ref={chart}
          viewBox={`0 0 ${chartWidth} 132`}
          role="img"
          aria-label={`Sales trend. Current ${money(data.salesPaise)}${comparison ? `; baseline ${money(comparison.baseline.salesPaise)}` : ''}. Aligned by ${monthly ? 'calendar month' : 'day'} position; unelapsed current dates are unplotted.`}
          aria-describedby="dashboard-chart-legend"
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2563eb" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#2563eb" stopOpacity="0.015" />
            </linearGradient>
          </defs>
          {[24, 62, 100].map((row) => (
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
          {aligned.length <= 14 &&
            aligned.flatMap((point, index) =>
              (['baseline', 'current'] as const).flatMap((kind) => {
                const row = point[kind];
                return row ? (
                  <circle
                    key={`${kind}-${index}`}
                    cx={x(index)}
                    cy={y(row.salesPaise)}
                    r={kind === 'current' ? '3.8' : '3.3'}
                    stroke="#ffffff"
                    strokeWidth="1.7"
                    fill={kind === 'current' ? '#2563eb' : '#7b718f'}
                  >
                    <title>
                      {kind === 'current' ? 'Current' : 'Baseline'} · {row.date}
                      : {money(row.salesPaise)}
                    </title>
                  </circle>
                ) : (
                  []
                );
              }),
            )}
          <text x="44" y="18">
            {money(peak)}
          </text>
          <text x="36" y="104" textAnchor="end">
            0
          </text>
          {ticks.map((index) => (
            <text
              key={index}
              x={x(index)}
              y="124"
              textAnchor={
                index === 0
                  ? 'start'
                  : index === aligned.length - 1
                    ? 'end'
                    : 'middle'
              }
            >
              {weekly
                ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][index]
                : monthly
                  ? `Month ${index + 1}`
                  : `Day ${index + 1}`}
            </text>
          ))}
        </svg>
      )}
      {comparison && (
        <SalesBenchmark comparison={comparison} title={benchmarkTitle} />
      )}
      <div className="dashboard-chart-actions">
        <button
          type="button"
          className="dashboard-text-button"
          aria-expanded={showValues}
          onClick={() => setShowValues(!showValues)}
        >
          {showValues ? 'Hide' : 'Show'} exact chart values
        </button>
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
      {showValues && (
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
                {comparison && (
                  <>
                    <th scope="col">Baseline date</th>
                    <th scope="col">Sales</th>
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
