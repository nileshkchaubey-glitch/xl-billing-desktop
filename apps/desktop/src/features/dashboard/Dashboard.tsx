import { useEffect, useRef, useState } from 'react';
import type {
  BillingApi,
  DashboardPeriod,
  DashboardProjection,
  Party,
} from '../../../../../packages/contracts';
import { Button, Input, Select } from '../../components/FormControls';
import { Icon } from '../../components/Icon';
import {
  registerRowKeys,
  ROW_FOCUS,
} from '../../components/register/rowKeyboard';
import { StatusBadge } from '../../components/StatusBadge';
import { ErrorBanner, Field, Modal } from '../../components/ui';
import {
  displayDate,
  errorMessage,
  money,
  todayInIndia,
} from '../../lib/money';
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
import { HomeCard } from './HomeCard';
import { OfflineSmartInsights } from './OfflineSmartInsights';
import { SalesTrend } from './SalesTrend';
import { StockPurchaseCards } from './StockPurchaseCards';
import {
  countText,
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
  const recentTable = useRef<HTMLTableElement>(null);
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
      setError(`${validation} Choose other dates, or set Compare with to Off.`);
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
          throw new Error('Home got a different period. Load it again.');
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
    <div className="home-page">
      <header className="page-heading list-heading">
        <h1>Home</h1>
        <span>
          {new Intl.DateTimeFormat('en-IN', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            timeZone: 'Asia/Kolkata',
          }).format(new Date())}
        </span>
        <div className="list-actions">
          {onPresentation && (
            <details className="home-view">
              <summary className="form-button">Choose what shows</summary>
              <div className="home-view-choices">
                <Field label="Chart type">
                  <Select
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
                  </Select>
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
          <Button onClick={onReceivePayment}>
            <Icon name="payments" />
            Receive Payment
          </Button>
          <Button kind="main" shortcut="F2" onClick={onNewSale}>
            <Icon name="plus" />
            New Sale
          </Button>
        </div>
      </header>
      <div className="home-period">
        <Field label="Period">
          <Select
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
              <option key={preset} value={preset}>
                {preset === 'Custom range' ? 'Choose dates' : preset}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Compare with">
          <Select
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
              <option key={value} value={value}>
                {value === 'Custom range' ? 'Choose dates' : value}
              </option>
            ))}
          </Select>
        </Field>
        <div className="home-period-dates">
          <span>Showing</span>
          <strong data-testid="dashboard-period">
            {applied ? periodLabel(applied) : periodLabel(selection)}
          </strong>
          {appliedBaseline && (
            <span data-testid="dashboard-baseline-period">
              Compared with {periodLabel(appliedBaseline.period)}
            </span>
          )}
        </div>
      </div>
      {custom && (
        <form
          className="home-range"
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
          <Field label="From" error={customError}>
            <Input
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
            <Input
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
          <Button kind="main" type="submit">
            Apply
          </Button>
          <Button onClick={() => setCustom(false)}>Cancel</Button>
        </form>
      )}
      {comparisonCustom && (
        <form
          className="home-range"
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
          <Field label="Comparison From" error={comparisonError}>
            <Input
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
            <Input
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
          <Button kind="main" type="submit">
            Apply comparison
          </Button>
          <Button onClick={() => setComparisonCustom(false)}>
            Cancel comparison
          </Button>
        </form>
      )}
      <ErrorBanner message={error} />
      {error && (
        <Button onClick={() => setRetry((value) => value + 1)}>
          Load again
        </Button>
      )}
      {loading && (
        <p className="home-note" role="status">
          Loading {periodLabel(selection)}…
        </p>
      )}
      {data && (
        <div aria-busy={loading}>
          {(loading || error) && (
            <p className="home-note">
              These numbers are of {periodLabel(data.period)}.
              {appliedBaseline
                ? ` Compared with ${periodLabel(appliedBaseline.period)}.`
                : ''}
            </p>
          )}
          <div className="home-cards">
            <section className="home-card-group" aria-label="Period summary">
              <HomeCard
                label="Sale"
                value={money(data.salesPaise)}
                testId="dashboard-sales"
              >
                <span>{countText(data.invoiceCount, 'bill')}</span>
                {data.comparison && (
                  <TrendPill
                    current={data.salesPaise}
                    baseline={data.comparison.baseline.salesPaise}
                  />
                )}
                <BenchmarkBar
                  comparison={data.comparison}
                  title={appliedTitle}
                />
              </HomeCard>
              <HomeCard
                label="Money received"
                value={money(data.paymentsReceivedPaise)}
                testId="dashboard-payments"
              >
                <span>After reversed receipts</span>
                {data.comparison && (
                  <TrendPill
                    current={data.paymentsReceivedPaise}
                    baseline={data.comparison.baseline.paymentsReceivedPaise}
                  />
                )}
              </HomeCard>
              <HomeCard
                label="To receive"
                value={money(data.outstandingPaise)}
                testId="dashboard-outstanding"
              >
                <span>{countText(data.receivableCount, 'open due')}</span>
                {data.comparison && (
                  <TrendPill
                    current={data.outstandingPaise}
                    baseline={data.comparison.baseline.outstandingPaise}
                    inverse
                  />
                )}
              </HomeCard>
            </section>
            <StockPurchaseCards api={api} />
          </div>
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
              className="home-bills bill-list"
              aria-labelledby="home-bills-title"
            >
              <div className="card list-table-card">
                <div className="home-panel-heading">
                  <h2 id="home-bills-title">Last bills</h2>
                  <Button
                    disabled={loading}
                    onClick={() => onViewInvoices(data.period)}
                  >
                    See all bills
                  </Button>
                </div>
                {data.recentInvoices.length === 0 ? (
                  <p className="home-empty">No bills in this period.</p>
                ) : (
                  <div
                    className="register-scroll"
                    role="region"
                    aria-label="Last bills in this period"
                    tabIndex={0}
                  >
                    <table
                      ref={recentTable}
                      className="bill-table"
                      onKeyDown={registerRowKeys(recentTable)}
                    >
                      <caption className="sr-only">
                        Last five bills · {periodLabel(data.period)} · due at
                        the end of the period
                      </caption>
                      <thead>
                        <tr>
                          <th scope="col">Bill</th>
                          <th scope="col">Date</th>
                          <th scope="col">Party</th>
                          <th scope="col" className="text-right">
                            Total
                          </th>
                          <th scope="col">Status</th>
                          <th scope="col" className="text-right">
                            Due
                          </th>
                          <th scope="col">
                            <span className="sr-only">Payment</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.recentInvoices.map((row) => {
                          const paid = BigInt(row.balancePaise) === 0n;
                          return (
                            <tr key={row.id}>
                              <td>
                                <button
                                  type="button"
                                  className="invoice-link"
                                  {...{ [ROW_FOCUS]: '' }}
                                  onClick={() => onOpenInvoice(row.id)}
                                >
                                  {row.reference}
                                </button>
                              </td>
                              <td>{displayDate(row.date)}</td>
                              <td className="home-party">{row.partyName}</td>
                              <td className="sales-money">
                                {money(row.debitPaise)}
                              </td>
                              <td>
                                <StatusBadge tone={paid ? 'paid' : 'due'}>
                                  {paid ? 'Paid' : 'Due'}
                                </StatusBadge>
                              </td>
                              <td className="sales-money">
                                {money(row.balancePaise)}
                              </td>
                              <td>
                                {row.kind === 'INVOICE' &&
                                  BigInt(row.balancePaise) > 0n && (
                                    <button
                                      type="button"
                                      className="invoice-link"
                                      aria-label={`Receive payment for bill ${row.reference}`}
                                      disabled={loading || !!error || paying}
                                      onClick={() =>
                                        void receiveInvoice(row.id)
                                      }
                                    >
                                      Receive
                                    </button>
                                  )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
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
                  label: 'Sale',
                  current: data.salesPaise,
                  baseline: appliedBaseline?.salesPaise,
                },
                {
                  label: 'Bills',
                  current: String(data.invoiceCount),
                  baseline: appliedBaseline
                    ? String(appliedBaseline.invoiceCount)
                    : undefined,
                  count: true,
                },
                {
                  label: 'Money received',
                  current: data.paymentsReceivedPaise,
                  baseline: appliedBaseline?.paymentsReceivedPaise,
                },
                {
                  label: 'All receipts',
                  current: data.receiptsPaise,
                  baseline: appliedBaseline?.receiptsPaise,
                },
                {
                  label: 'Reversed receipts',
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
                  label: 'To receive',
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
            <div className="home-actions">
              {appliedBaseline && (
                <Button onClick={() => onViewInvoices(appliedBaseline.period)}>
                  See bills of the time before
                </Button>
              )}
              <Button kind="main" onClick={() => setExplain(false)}>
                Close
              </Button>
            </div>
          </Modal>
        </div>
      )}
      <span className="sr-only">India today: {todayInIndia()}</span>
    </div>
  );
}
