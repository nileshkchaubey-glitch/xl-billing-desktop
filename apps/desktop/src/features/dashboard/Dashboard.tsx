import { useEffect, useRef, useState } from 'react';
import type {
  BillingApi,
  DashboardPeriod,
  DashboardProjection,
  Party,
} from '../../../../../packages/contracts';
import { ErrorBanner, Field, Modal } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { errorMessage, money, todayInIndia } from '../../lib/money';
import {
  benchmarkTitle,
  comparisonCaption,
  comparisonModes,
  comparisonPeriod,
  type ComparisonMode,
  type ComparisonSelection,
  periodError,
  periodLabel,
  periodPresets,
  presetPeriod,
  type PeriodSelection,
} from './dashboardPeriod';
import { OfflineSmartInsights } from './OfflineSmartInsights';
import { SalesTrend } from './SalesTrend';
import { StockPurchaseCards } from './StockPurchaseCards';
import {
  defaultPresentation,
  optionalSections,
  trendFormats,
  type DashboardPresentation,
} from './dashboardView';
import { BenchmarkBar, SummaryComparison, TrendPill } from './DashboardMetrics';

export function Dashboard({
  api,
  selection,
  onSelection,
  comparisonSelection,
  onComparison,
  onNewSale,
  onReceivePayment,
  onViewInvoices,
  onOpenInvoice,
  parties,
  onPartyPayment,
  onViewStatement,
  onQuickPayInvoice,
  presentation = defaultPresentation,
  onPresentation,
}: {
  api: BillingApi;
  presentation?: DashboardPresentation;
  onPresentation?: (presentation: DashboardPresentation) => void;
  parties: Party[];
  onPartyPayment: (partyId: string) => void;
  onViewStatement: (partyId: string) => void;
  onQuickPayInvoice: (invoiceId: string) => Promise<void>;
  selection: PeriodSelection;
  onSelection: (period: PeriodSelection) => void;
  comparisonSelection: ComparisonSelection;
  onComparison: (selection: ComparisonSelection) => void;
  onNewSale: () => void;
  onReceivePayment: () => void;
  onViewInvoices: (period: DashboardPeriod) => void;
  onOpenInvoice: (id: string) => void;
}) {
  const paymentLock = useRef(false);
  const [paying, setPaying] = useState(false);
  async function receiveInvoice(id: string) {
    if (paymentLock.current) return;
    paymentLock.current = true;
    setPaying(true);
    try {
      await onQuickPayInvoice(id);
    } finally {
      paymentLock.current = false;
      setPaying(false);
    }
  }
  const [loaded, setLoaded] = useState<{
    data: DashboardProjection;
    selection: PeriodSelection;
    mode: ComparisonMode;
    api: BillingApi;
  } | null>(null);
  const data = loaded?.api === api ? loaded.data : null;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [custom, setCustom] = useState(false);
  const [comparisonCustom, setComparisonCustom] = useState(false);
  const [comparisonFrom, setComparisonFrom] = useState('');
  const [comparisonTo, setComparisonTo] = useState('');
  const [comparisonError, setComparisonError] = useState<string | null>(null);
  const [fromDate, setFromDate] = useState(selection.fromDate);
  const [toDate, setToDate] = useState(selection.toDate);
  const [customError, setCustomError] = useState<string | null>(null);
  const [explain, setExplain] = useState(false);
  const { fromDate: from, toDate: to, preset } = selection;
  const mode = comparisonSelection.mode;
  const baseline = comparisonPeriod(selection, comparisonSelection);
  const baselineFrom = baseline?.fromDate ?? null,
    baselineTo = baseline?.toDate ?? null;
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (event.key !== 'F2' || document.querySelector('[role="dialog"]'))
        return;
      event.preventDefault();
      onNewSale();
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [onNewSale]);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setExplain(false);
    const currentPeriod = { fromDate: from, toDate: to };
    const baselinePeriod =
      baselineFrom && baselineTo
        ? { fromDate: baselineFrom, toDate: baselineTo }
        : null;
    const validation =
      periodError(currentPeriod) ??
      (baselinePeriod ? periodError(baselinePeriod) : null);
    if (validation) {
      setError(`${validation} Choose another range or turn comparison Off.`);
      setLoading(false);
      return;
    }
    void api
      .dashboard(currentPeriod, baselinePeriod)
      .then((result) => {
        if (!active) return;
        if (
          result.period.fromDate !== from ||
          result.period.toDate !== to ||
          (result.comparison?.baseline.period.fromDate ?? null) !==
            baselineFrom ||
          (result.comparison?.baseline.period.toDate ?? null) !== baselineTo
        )
          throw new Error(
            'Dashboard returned a different period. Retry to refresh.',
          );
        setLoaded({
          data: result,
          selection: { preset, ...currentPeriod },
          mode,
          api,
        });
      })
      .catch((cause) => {
        if (active) setError(errorMessage(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, from, to, preset, mode, baselineFrom, baselineTo, retry]);
  const applied = data?.period;
  const appliedBaseline = data?.comparison?.baseline;
  const appliedTitle = loaded
    ? benchmarkTitle(loaded.selection.preset, loaded.mode)
    : '';
  const appliedCaption =
    loaded && appliedBaseline
      ? comparisonCaption(loaded.selection, loaded.mode, appliedBaseline.period)
      : '';
  return (
    <div className="dashboard-workspace">
      <header className="dashboard-header">
        <div>
          <h1>Dashboard</h1>
          <p>
            {new Intl.DateTimeFormat('en-IN', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
              timeZone: 'Asia/Kolkata',
            }).format(new Date())}{' '}
            · India
          </p>
        </div>
        <div className="dashboard-header-actions">
          {onPresentation && (
            <details className="dashboard-view-options">
              <summary className="button">Customize dashboard</summary>
              <div className="dashboard-view-controls">
                <Field label="Sales trend format">
                  <select
                    value={presentation.format}
                    onChange={(event) => {
                      const format = trendFormats.find(
                        (value) => value === event.target.value,
                      );
                      if (format) onPresentation({ ...presentation, format });
                    }}
                  >
                    {trendFormats.map((format) => (
                      <option key={format}>{format}</option>
                    ))}
                  </select>
                </Field>
                {optionalSections.map(({ key, label }) => (
                  <label key={key}>
                    <input
                      type="checkbox"
                      checked={presentation[key]}
                      onChange={(event) =>
                        onPresentation({
                          ...presentation,
                          [key]: event.target.checked,
                        })
                      }
                    />
                    {label}
                  </label>
                ))}
              </div>
            </details>
          )}
          <button className="button" onClick={onReceivePayment}>
            <Icon name="payments" />
            Receive Payment
          </button>
          <button className="button primary" onClick={onNewSale}>
            <Icon name="plus" />
            New Sale <kbd>F2</kbd>
          </button>
        </div>
      </header>
      <div className="dashboard-period-toolbar">
        <Field label="Period">
          <select
            aria-label="Period"
            value={custom ? 'Custom range' : selection.preset}
            onChange={(event) => {
              const preset = periodPresets.find(
                (value) => value === event.target.value,
              );
              if (!preset) return;
              if (preset === 'Custom range') {
                setFromDate(selection.fromDate);
                setToDate(selection.toDate);
                setCustomError(null);
                setCustom(true);
                setComparisonCustom(false);
              } else {
                setCustom(false);
                onSelection(presetPeriod(preset));
              }
            }}
          >
            {periodPresets.map((preset) => (
              <option key={preset}>{preset}</option>
            ))}
          </select>
        </Field>
        <Field label="Compare with">
          <select
            aria-label="Compare with"
            value={comparisonCustom ? 'Custom range' : mode}
            onChange={(event) => {
              const next = comparisonModes.find(
                (value) => value === event.target.value,
              );
              if (!next) return;
              if (next === 'Custom range') {
                setComparisonFrom(
                  comparisonSelection.custom?.fromDate ??
                    baseline?.fromDate ??
                    from,
                );
                setComparisonTo(
                  comparisonSelection.custom?.toDate ?? baseline?.toDate ?? to,
                );
                setComparisonError(null);
                setComparisonCustom(true);
                setCustom(false);
              } else {
                setComparisonCustom(false);
                onComparison({ ...comparisonSelection, mode: next });
              }
            }}
          >
            {comparisonModes.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </Field>
        <div className="dashboard-period-scope">
          <span>Applied period</span>
          <strong data-testid="dashboard-period">
            {applied ? periodLabel(applied) : periodLabel(selection)}
          </strong>
          {appliedBaseline && (
            <span data-testid="dashboard-baseline-period">
              Baseline: {periodLabel(appliedBaseline.period)}
            </span>
          )}
        </div>
        <span className="dashboard-local-label">Local · Live records</span>
      </div>
      {custom && (
        <form
          className="dashboard-custom-range"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            const next = { fromDate, toDate };
            const validation = periodError(next);
            setCustomError(validation);
            if (!validation) {
              setCustom(false);
              onSelection({ ...next, preset: 'Custom range' });
            }
          }}
        >
          <Field label="From">
            <input
              type="date"
              value={fromDate}
              min="1900-01-01"
              max="9998-12-31"
              onChange={(event) => {
                setFromDate(event.target.value);
                setCustomError(null);
              }}
            />
          </Field>
          <Field label="To">
            <input
              type="date"
              value={toDate}
              min="1900-01-01"
              max="9998-12-31"
              onChange={(event) => {
                setToDate(event.target.value);
                setCustomError(null);
              }}
            />
          </Field>
          <button className="button primary" type="submit">
            Apply
          </button>
          <button
            className="button"
            type="button"
            onClick={() => setCustom(false)}
          >
            Cancel
          </button>

          <ErrorBanner message={customError} />
        </form>
      )}
      {comparisonCustom && (
        <form
          className="dashboard-custom-range"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            const next = { fromDate: comparisonFrom, toDate: comparisonTo };
            const validation = periodError(next);
            setComparisonError(validation);
            if (!validation) {
              setComparisonCustom(false);
              onComparison({ mode: 'Custom range', custom: next });
            }
          }}
        >
          <Field label="Comparison From">
            <input
              type="date"
              min="1900-01-01"
              max="9998-12-31"
              value={comparisonFrom}
              onChange={(event) => {
                setComparisonFrom(event.target.value);
                setComparisonError(null);
              }}
            />
          </Field>
          <Field label="Comparison To">
            <input
              type="date"
              min="1900-01-01"
              max="9998-12-31"
              value={comparisonTo}
              onChange={(event) => {
                setComparisonTo(event.target.value);
                setComparisonError(null);
              }}
            />
          </Field>
          <button className="button primary" type="submit">
            Apply comparison
          </button>
          <button
            className="button"
            type="button"
            onClick={() => setComparisonCustom(false)}
          >
            Cancel comparison
          </button>

          <ErrorBanner message={comparisonError} />
        </form>
      )}
      <ErrorBanner message={error} />
      {error && (
        <button
          className="button"
          onClick={() => setRetry((value) => value + 1)}
        >
          Retry Dashboard
        </button>
      )}
      {loading && (
        <p className="dashboard-loading" role="status">
          Loading {periodLabel(selection)}…
        </p>
      )}
      {data && (
        <div aria-busy={loading}>
          {(loading || error) && (
            <p className="dashboard-previous-data">
              Showing last loaded period: {periodLabel(data.period)}.
              {appliedBaseline
                ? ` Baseline: ${periodLabel(appliedBaseline.period)}.`
                : ' Comparison Off.'}
            </p>
          )}
          <section className="dashboard-summary" aria-label="Period summary">
            <div className="dashboard-kpi dashboard-kpi--sales">
              <div className="dashboard-kpi-title">
                <span className="dashboard-kpi-icon">
                  <Icon name="sales" />
                </span>
                <span>Sales</span>
              </div>
              <strong data-testid="dashboard-sales">
                {money(data.salesPaise)}
              </strong>
              <div className="dashboard-kpi-meta">
                <span className="dashboard-count-pill">
                  {data.invoiceCount} Invoices
                </span>
                {data.comparison && (
                  <TrendPill
                    current={data.salesPaise}
                    baseline={data.comparison.baseline.salesPaise}
                  />
                )}
              </div>
              <BenchmarkBar comparison={data.comparison} title={appliedTitle} />
            </div>
            <div className="dashboard-kpi dashboard-kpi--payments">
              <div className="dashboard-kpi-title">
                <span className="dashboard-kpi-icon">
                  <Icon name="payments" />
                </span>
                <span>Payments received</span>
              </div>
              <strong data-testid="dashboard-payments">
                {money(data.paymentsReceivedPaise)}
              </strong>
              <div className="dashboard-kpi-meta">
                <span className="dashboard-count-pill">Net cash</span>
                {data.comparison && (
                  <TrendPill
                    current={data.paymentsReceivedPaise}
                    baseline={data.comparison.baseline.paymentsReceivedPaise}
                  />
                )}
              </div>
            </div>
            <div className="dashboard-kpi dashboard-kpi--due">
              <div className="dashboard-kpi-title">
                <span className="dashboard-kpi-icon">
                  <Icon name="reports" />
                </span>
                <span>Total due from parties</span>
              </div>
              <strong data-testid="dashboard-outstanding">
                {money(data.outstandingPaise)}
              </strong>
              <div className="dashboard-kpi-meta">
                <span className="dashboard-count-pill">
                  {data.receivableCount} Open
                </span>
                {data.comparison && (
                  <TrendPill
                    current={data.outstandingPaise}
                    baseline={data.comparison.baseline.outstandingPaise}
                    inverse
                  />
                )}
              </div>
            </div>
          </section>
          <StockPurchaseCards api={api} />
          {(presentation.trend || presentation.insights) && (
            <div
              className={
                presentation.trend && presentation.insights
                  ? 'dashboard-support'
                  : 'dashboard-support dashboard-support--single'
              }
            >
              {presentation.trend && (
                <SalesTrend
                  format={presentation.format}
                  data={data}
                  caption={appliedCaption}
                  onViewBaseline={() =>
                    appliedBaseline && onViewInvoices(appliedBaseline.period)
                  }
                />
              )}
              {presentation.insights && (
                <aside
                  className="dashboard-insights"
                  aria-label="Offline Smart Insights"
                >
                  <OfflineSmartInsights
                    api={api}
                    parties={parties}
                    data={data}
                    onReceivePayment={onPartyPayment}
                    onViewStatement={onViewStatement}
                    onNewSale={onNewSale}
                  />
                  <button
                    className="button dashboard-explain-button"
                    disabled={loading}
                    onClick={() => setExplain(true)}
                  >
                    Compare periods
                  </button>
                </aside>
              )}
            </div>
          )}
          {presentation.recent && (
            <section
              className="dashboard-recent"
              aria-labelledby="dashboard-recent-title"
            >
              <div className="dashboard-section-heading">
                <h2 id="dashboard-recent-title">Recent invoices</h2>
                <button
                  className="dashboard-text-button"
                  disabled={loading}
                  onClick={() => onViewInvoices(data.period)}
                >
                  View invoices →
                </button>
              </div>
              <div
                className="dashboard-invoice-scroll"
                role="region"
                aria-label="Recent invoices in selected period"
                tabIndex={0}
              >
                <table>
                  <caption className="sr-only">
                    Latest five invoices · {periodLabel(data.period)} · amounts
                    as of period end
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Invoice</th>
                      <th scope="col">Date</th>
                      <th scope="col">Party</th>
                      <th scope="col" className="dashboard-money">
                        Amount
                      </th>
                      <th scope="col" className="dashboard-money">
                        Balance
                      </th>
                      <th scope="col">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recentInvoices.map((row) => (
                      <tr key={row.id}>
                        <td>
                          <button
                            className="dashboard-text-button"
                            title="Open saved invoice · latest revision"
                            onClick={() => onOpenInvoice(row.id)}
                          >
                            {row.reference}
                          </button>
                        </td>
                        <td>{row.date}</td>
                        <td className="dashboard-party-name">
                          {row.partyName}
                        </td>
                        <td className="dashboard-money">
                          {money(row.debitPaise)}
                        </td>
                        <td className="dashboard-money">
                          <span
                            className={`dashboard-balance-pill ${BigInt(row.balancePaise) === 0n ? 'dashboard-balance-pill--paid' : 'dashboard-balance-pill--due'}`}
                          >
                            <span className="dashboard-balance-status">
                              {BigInt(row.balancePaise) === 0n ? 'Paid' : 'Due'}
                            </span>
                            <span>{money(row.balancePaise)}</span>
                          </span>
                        </td>
                        <td>
                          <div className="dashboard-row-actions">
                            <button
                              className="button"
                              aria-label={`View invoice ${row.reference}`}
                              onClick={() => onOpenInvoice(row.id)}
                            >
                              View
                            </button>
                            {row.kind === 'INVOICE' &&
                              BigInt(row.balancePaise) > 0n && (
                                <button
                                  className="button"
                                  aria-label={`Receive payment for invoice ${row.reference}`}
                                  disabled={loading || !!error || paying}
                                  onClick={() => void receiveInvoice(row.id)}
                                >
                                  Receive
                                </button>
                              )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {data.recentInvoices.length === 0 && (
                  <p className="dashboard-empty">
                    No invoices in the selected period
                  </p>
                )}
              </div>
            </section>
          )}
          <Modal
            open={explain}
            onOpenChange={setExplain}
            title="Period comparison"
            description={
              appliedBaseline
                ? `${periodLabel(data.period)} vs ${periodLabel(appliedBaseline.period)}`
                : periodLabel(data.period)
            }
          >
            <SummaryComparison
              rows={[
                {
                  label: 'Sales',
                  current: data.salesPaise,
                  baseline: appliedBaseline?.salesPaise,
                },
                {
                  label: 'Invoices',
                  current: String(data.invoiceCount),
                  baseline: appliedBaseline
                    ? String(appliedBaseline.invoiceCount)
                    : undefined,
                  count: true,
                },
                {
                  label: 'Net cash',
                  current: data.paymentsReceivedPaise,
                  baseline: appliedBaseline?.paymentsReceivedPaise,
                },
                {
                  label: 'Cash receipts',
                  current: data.receiptsPaise,
                  baseline: appliedBaseline?.receiptsPaise,
                },
                {
                  label: 'Reversals',
                  current: data.reversalsPaise,
                  baseline: appliedBaseline?.reversalsPaise,
                  inverse: true,
                },
                {
                  label: 'Discounts',
                  current: data.nonCashDiscountsPaise,
                  baseline: appliedBaseline?.nonCashDiscountsPaise,
                },
                {
                  label: 'Total due',
                  current: data.outstandingPaise,
                  baseline: appliedBaseline?.outstandingPaise,
                  inverse: true,
                },
                {
                  label: 'Open dues',
                  current: String(data.receivableCount),
                  baseline: appliedBaseline
                    ? String(appliedBaseline.receivableCount)
                    : undefined,
                  count: true,
                  inverse: true,
                },
              ]}
            />
            {data.comparison?.benchmark && (
              <BenchmarkBar comparison={data.comparison} title={appliedTitle} />
            )}
            <div className="dashboard-summary-actions">
              {appliedBaseline && (
                <button
                  className="button"
                  onClick={() => onViewInvoices(appliedBaseline.period)}
                >
                  Baseline invoices
                </button>
              )}
              <button
                className="button primary"
                onClick={() => setExplain(false)}
              >
                Close
              </button>
            </div>
          </Modal>
        </div>
      )}
      <span className="sr-only">India today: {todayInIndia()}</span>
    </div>
  );
}
