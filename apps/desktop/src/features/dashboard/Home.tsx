import { useCallback, useEffect, type ComponentProps } from 'react';
import type { DashboardProjection } from '../../../../../packages/contracts';
import { Button, Select } from '../../components/FormControls';
import { Icon } from '../../components/Icon';
import { ErrorBanner, Field } from '../../components/ui';
import { money, todayInIndia } from '../../lib/money';
import { Dashboard } from './Dashboard';
import { shiftDays } from './dashboardPeriod';
import {
  countText,
  defaultPresentation,
  optionalSections,
  trendFormats,
  type DashboardPresentation,
} from './dashboardView';
import { NowCard } from './NowCard';
import { OfflineSmartInsights } from './OfflineSmartInsights';
import { StockValueCard } from './StockPurchaseCards';
import { useRead } from './useRead';

type PeriodProps = Omit<ComponentProps<typeof Dashboard>, 'presentation'>;

/**
 * Home (#186). On top the numbers of now, left the chosen period, right what
 * needs work now. Each part reads its own data, so one failed read does not
 * hide the others. Every amount comes from Rust.
 */
export function Home({
  presentation = defaultPresentation,
  onPresentation,
  parties,
  onNewSale,
  onReceivePayment,
  onPartyPayment,
  onViewStatement,
  onPendingPayments,
  onPayments,
  ...period
}: PeriodProps & {
  presentation?: DashboardPresentation;
  onPresentation?: (presentation: DashboardPresentation) => void;
  parties: ComponentProps<typeof OfflineSmartInsights>['parties'];
  onNewSale: () => void;
  onReceivePayment: () => void;
  onPartyPayment: (partyId: string) => void;
  onViewStatement: (partyId: string) => void;
  onPendingPayments: () => void;
  /** Payment-Out. */
  onPayments: () => void;
}) {
  const { api, onViewInvoices } = period;
  const today = todayInIndia();
  const yesterday = shiftDays(today, -1);
  const day = useRead<DashboardProjection>(
    useCallback(
      () =>
        api.dashboard(
          { fromDate: today, toDate: today },
          { fromDate: yesterday, toDate: yesterday },
        ),
      [api, today, yesterday],
    ),
  );
  const pay = useRead(useCallback(() => api.stockPurchaseOverview(), [api]));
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
  const now = day.value;
  const before = now?.comparison?.baseline;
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
      <ErrorBanner
        message={day.error && `Could not load today's numbers. ${day.error}`}
      />
      {day.error && <Button onClick={day.again}>Load today again</Button>}
      <section
        className="home-now"
        aria-busy={day.loading}
        aria-label="Today and now"
      >
        <NowCard
          work="sale"
          icon="sales"
          label="Sale today"
          testId="home-sale-today"
          value={now && money(now.salesPaise)}
          opens="See the bills of today"
          onOpen={() => onViewInvoices({ fromDate: today, toDate: today })}
        >
          {now && (
            <span>
              {now.invoiceCount
                ? countText(now.invoiceCount, 'bill')
                : 'No bill yet'}
              {before && ` · Yesterday ${money(before.salesPaise)}`}
            </span>
          )}
        </NowCard>
        <NowCard
          work="payment-in"
          icon="payments"
          label="Money received today"
          testId="home-received-today"
          value={now && money(now.paymentsReceivedPaise)}
          opens="Open Payment-In"
          onOpen={onReceivePayment}
        >
          {before && (
            <span>Yesterday {money(before.paymentsReceivedPaise)}</span>
          )}
        </NowCard>
        <NowCard
          work="sale"
          icon="arrow-down"
          label="To receive"
          testId="dashboard-outstanding"
          value={now && money(now.outstandingPaise)}
          opens="Open Pending Payments"
          onOpen={onPendingPayments}
        >
          {now && <span>{countText(now.receivableCount, 'open due')}</span>}
        </NowCard>
        <NowCard
          work="payment-out"
          icon="arrow-up"
          label="To pay"
          testId="dashboard-to-pay"
          value={pay.value && !pay.error ? money(pay.value.toPayPaise) : null}
          opens="Open Payment-Out"
          onOpen={onPayments}
        >
          {pay.error ? (
            <span>Could not load</span>
          ) : (
            pay.value && (
              <span>{countText(pay.value.suppliersToPay, 'supplier')}</span>
            )
          )}
        </NowCard>
      </section>
      <div className="home-columns">
        <div className="home-column">
          <Dashboard {...period} presentation={presentation} />
        </div>
        <div className="home-column">
          {presentation.insights && (
            <aside
              className="home-panel home-dues-panel"
              aria-label="Dues to follow up"
            >
              <OfflineSmartInsights
                api={api}
                parties={parties}
                onReceivePayment={onPartyPayment}
                onViewStatement={onViewStatement}
                onNewSale={onNewSale}
              />
            </aside>
          )}
          <StockValueCard overview={pay.value} />
        </div>
      </div>
    </div>
  );
}
