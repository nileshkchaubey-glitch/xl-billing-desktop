import { useCallback, type ComponentProps } from 'react';
import type {
  DashboardProjection,
  Party,
} from '../../../../../packages/contracts';
import { Button } from '../../components/FormControls';
import { Icon } from '../../components/Icon';
import { StatusBadge } from '../../components/StatusBadge';
import { ErrorBanner } from '../../components/ui';
import { money, todayInIndia } from '../../lib/money';
import { AskForPayment } from './AskForPayment';
import { Dashboard } from './Dashboard';
import { dashboardInsights } from './dashboardInsights';
import { shiftDays } from './dashboardPeriod';
import {
  countText,
  defaultPresentation,
  type DashboardPresentation,
} from './dashboardView';
import { HomeParts } from './HomeParts';
import { normalOrder, sameOrder, type HomeOrder } from './homeOrder';
import { NowCard } from './NowCard';
import { Planner } from './Planner';
import { ShowMenu } from './ShowMenu';
import { StockPanel } from './StockPanel';
import { useRead } from './useRead';

type PeriodProps = Omit<
  ComponentProps<typeof Dashboard>,
  'presentation' | 'onFormat' | 'children'
>;

/**
 * Home (#186). On top the numbers of now, left the chosen period, right what
 * needs work now, until the user moves a part (#239). Each part reads its own data, so one failed read does not
 * hide the others. Every amount comes from Rust.
 */
export function Home({
  presentation = defaultPresentation,
  onPresentation,
  order = normalOrder,
  onOrder,
  shop,
  parties,
  onNewSale,
  onReceivePayment,
  onPartyPayment,
  onViewStatement,
  onPendingPayments,
  onPayments,
  onNewPurchase,
  onOpeningStock,
  onItemCosts,
  onStockReport,
  ...period
}: PeriodProps & {
  presentation?: DashboardPresentation;
  onPresentation?: (presentation: DashboardPresentation) => void;
  /** The parts from top to bottom. */
  order?: HomeOrder;
  onOrder?: (order: HomeOrder) => void;
  /** Name of the business, for the payment reminder. */
  shop: string;
  parties: Party[];
  onNewSale: () => void;
  onReceivePayment: () => void;
  onPartyPayment: (partyId: string) => void;
  onViewStatement: (partyId: string) => void;
  onPendingPayments: () => void;
  /** Payment-Out. */
  onPayments: () => void;
  onNewPurchase: () => void;
  onOpeningStock: () => void;
  /** Item costs with only the items that need a cost. */
  onItemCosts: () => void;
  onStockReport: (onlyProblems: boolean) => void;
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
  const stock = useRead(
    useCallback(() => api.stockSummary({ asOfDate: null }), [api]),
  );
  const dues = useRead(
    useCallback(
      (wanted: () => boolean) => dashboardInsights(api, parties, today, wanted),
      [api, parties, today],
    ),
  );
  const late = dues.value?.overdueCount ?? 0;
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
            <ShowMenu
              show={presentation}
              onShow={onPresentation}
              onNormalOrder={
                onOrder && !sameOrder(order, normalOrder)
                  ? () => onOrder(normalOrder)
                  : undefined
              }
            />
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
      <Dashboard
        {...period}
        presentation={presentation}
        onFormat={
          onPresentation &&
          ((format) => onPresentation({ ...presentation, format }))
        }
      >
        {({ sale, recent }) => (
          <HomeParts
            order={order}
            onOrder={onOrder}
            parts={{
              now: (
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
                    onOpen={() =>
                      onViewInvoices({ fromDate: today, toDate: today })
                    }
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
                      <span>
                        Yesterday {money(before.paymentsReceivedPaise)}
                      </span>
                    )}
                  </NowCard>
                  <NowCard
                    work="sale"
                    icon="arrow-down"
                    label="To receive"
                    testId="dashboard-outstanding"
                    value={now && money(now.dueNowPaise)}
                    opens="Open Pending Payments"
                    onOpen={onPendingPayments}
                  >
                    {now && (
                      <span>{countText(now.dueNowCount, 'open due')}</span>
                    )}
                    {late > 0 && (
                      <StatusBadge tone="due">
                        {late === 1 ? '1 party late' : `${late} parties late`}
                      </StatusBadge>
                    )}
                  </NowCard>
                  <NowCard
                    work="payment-out"
                    icon="arrow-up"
                    label="To pay"
                    testId="dashboard-to-pay"
                    value={
                      pay.value && !pay.error
                        ? money(pay.value.toPayPaise)
                        : null
                    }
                    opens="Open Payment-Out"
                    onOpen={onPayments}
                  >
                    {pay.error ? (
                      <span>Could not load</span>
                    ) : (
                      pay.value && (
                        <span>
                          {countText(pay.value.suppliersToPay, 'supplier')}
                        </span>
                      )
                    )}
                  </NowCard>
                </section>
              ),
              sale,
              plan: presentation.plan && (
                <Planner api={api} today={today} wait={day.loading} />
              ),
              insights: presentation.insights && (
                <AskForPayment
                  shop={shop}
                  dues={dues.value}
                  error={dues.error}
                  onAgain={dues.again}
                  onReceive={onPartyPayment}
                  onStatement={onViewStatement}
                  onAll={onPendingPayments}
                />
              ),
              stock: presentation.stock && (
                <StockPanel
                  stock={stock.value}
                  error={stock.error}
                  onAgain={stock.again}
                  onReport={onStockReport}
                  onPurchase={onNewPurchase}
                  onStart={onOpeningStock}
                  onCosts={onItemCosts}
                />
              ),
              recent,
            }}
          />
        )}
      </Dashboard>
    </div>
  );
}
