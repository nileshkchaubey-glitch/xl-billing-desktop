import { useEffect, useRef, useState } from 'react';
import type {
  BillingApi,
  DashboardPeriod,
  DashboardProjection,
} from '../../../../../packages/contracts';
import { Button, Select } from '../../components/FormControls';
import { ListTable } from '../../components/register/ListTable';
import {
  registerRowKeys,
  ROW_FOCUS,
} from '../../components/register/rowKeyboard';
import { StatusBadge } from '../../components/StatusBadge';
import {
  invoicePaymentStatus,
  invoiceStatusTone,
} from '../invoices/invoicePaymentStatus';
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
  periodNames,
  periodPresets,
  presetPeriod,
  type PeriodSelection,
} from './dashboardPeriod';
import { DateRange } from './DateRange';
import { PeriodFigures } from './PeriodFigures';
import { SalesTrend } from './SalesTrend';
import {
  defaultPresentation,
  type DashboardPresentation,
  type TrendFormat,
} from './dashboardView';
import { BenchmarkBar, SummaryComparison } from './DashboardMetrics';

export function Dashboard({
  api,
  selection,
  onSelection,
  comparisonSelection,
  onComparison,
  onViewInvoices,
  onOpenInvoice,
  onQuickPayInvoice,
  presentation = defaultPresentation,
  onFormat,
}: {
  api: BillingApi;
  presentation?: DashboardPresentation;
  onFormat?: (format: TrendFormat) => void;
  onQuickPayInvoice: (invoiceId: string) => Promise<void>;
  selection: PeriodSelection;
  onSelection: (period: PeriodSelection) => void;
  comparisonSelection: ComparisonSelection;
  onComparison: (selection: ComparisonSelection) => void;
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
  /** Which date boxes "Choose dates" has open. */
  const [choosing, setChoosing] = useState<'period' | 'before' | null>(null);
  const [explain, setExplain] = useState(false);
  const recentTable = useRef<HTMLTableElement>(null);
  const { fromDate: from, toDate: to, preset } = selection;
  const mode = comparisonSelection.mode;
  const baseline = comparisonPeriod(selection, comparisonSelection);
  const baselineFrom = baseline?.fromDate ?? null,
    baselineTo = baseline?.toDate ?? null;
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
        if (active) setError(`Could not load the sale. ${errorMessage(cause)}`);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, from, to, preset, mode, baselineFrom, baselineTo, retry]);
  const appliedBaseline = data?.comparison?.baseline;
  const shown = data && loaded ? loaded : { selection, mode };
  const names = periodNames(shown.selection.preset, shown.mode);
  const appliedTitle = benchmarkTitle(shown.selection.preset, shown.mode);
  const appliedCaption = appliedBaseline
    ? comparisonCaption(shown.selection, shown.mode, appliedBaseline.period)
    : '';
  const anySale = !!(data?.invoiceCount || appliedBaseline?.invoiceCount);
  return (
    <>
      <section
        className="home-panel home-sale"
        aria-labelledby="home-sale-title"
      >
        <div className="home-period">
          <div className="home-period-dates">
            <h2 id="home-sale-title">{names.now}</h2>
            <span data-testid="dashboard-period">
              {periodLabel(data?.period ?? selection)}
            </span>
            {appliedBaseline && (
              <span data-testid="dashboard-baseline-period">
                Compared with {periodLabel(appliedBaseline.period)}
              </span>
            )}
          </div>
          <Field label="Period">
            <Select
              value={choosing === 'period' ? 'Custom range' : selection.preset}
              onChange={(event) => {
                const preset = periodPresets.find(
                  (value) => value === event.target.value,
                );
                if (!preset) return;
                if (preset === 'Custom range') return setChoosing('period');
                setChoosing(null);
                onSelection(presetPeriod(preset));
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
              value={choosing === 'before' ? 'Custom range' : mode}
              onChange={(event) => {
                const next = comparisonModes.find(
                  (value) => value === event.target.value,
                );
                if (!next) return;
                if (next === 'Custom range') return setChoosing('before');
                setChoosing(null);
                onComparison({ ...comparisonSelection, mode: next });
              }}
            >
              {comparisonModes.map((value) => (
                <option key={value} value={value}>
                  {value === 'Custom range' ? 'Choose dates' : value}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        {choosing === 'period' && (
          <DateRange
            start={selection}
            onCancel={() => setChoosing(null)}
            onApply={(period) => {
              setChoosing(null);
              onSelection({ ...period, preset: 'Custom range' });
            }}
          />
        )}
        {choosing === 'before' && (
          <DateRange
            comparison
            start={comparisonSelection.custom ?? baseline ?? selection}
            onCancel={() => setChoosing(null)}
            onApply={(custom) => {
              setChoosing(null);
              onComparison({ mode: 'Custom range', custom });
            }}
          />
        )}
        <ErrorBanner message={error} />
        {error && (
          <Button onClick={() => setRetry((value) => value + 1)}>
            Load again
          </Button>
        )}
        {loading && (
          <div className={data ? undefined : 'home-wait'} role="status">
            <span className="sr-only">Loading {periodLabel(selection)}…</span>
            {!data && (
              <>
                <i /> <i /> <i />
              </>
            )}
          </div>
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
            <PeriodFigures data={data} names={names} goalTitle={appliedTitle} />
            {presentation.trend && anySale && (
              <SalesTrend
                format={presentation.format}
                onFormat={onFormat}
                data={data}
                names={names}
                caption={appliedCaption}
              />
            )}
            {!anySale && <p className="home-empty">No sale in this period.</p>}
            <div className="home-actions">
              <Button disabled={loading} onClick={() => setExplain(true)}>
                Compare periods
              </Button>
            </div>
          </div>
        )}
      </section>
      {data && (
        <>
          {presentation.recent && (
            <section
              className="home-bills bill-list"
              aria-labelledby="home-bills-title"
            >
              <div className="card list-table-card">
                <div className="home-panel-heading">
                  <h2 id="home-bills-title">Last bills</h2>
                  <span>{names.now}</span>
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
                    <ListTable
                      name="Last bills"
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
                          // The same words as on the Sale list (#232); only a
                          // bill with nothing paid says Due here.
                          const state = invoicePaymentStatus({
                            status: 'ISSUED',
                            totalPaise: row.debitPaise,
                            balancePaise: row.balancePaise,
                          });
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
                                <StatusBadge tone={invoiceStatusTone(state)}>
                                  {state === 'Unpaid' ? 'Due' : state}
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
                    </ListTable>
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
                  label: 'To receive on last day',
                  current: data.outstandingPaise,
                  baseline: appliedBaseline?.outstandingPaise,
                  inverse: true,
                },
                {
                  label: 'Open dues on last day',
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
              <BenchmarkBar
                benchmark={data.comparison.benchmark}
                title={appliedTitle}
                before={names.before}
              />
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
        </>
      )}
      <span className="sr-only">India today: {todayInIndia()}</span>
    </>
  );
}
