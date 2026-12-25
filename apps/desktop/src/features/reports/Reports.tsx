import { useId, useRef, type ReactNode } from 'react';
import type {
  BillingApi,
  InvoiceSummary,
  Item,
  Party,
  ProfitGroup,
  ReportFilter,
} from '../../../../../packages/contracts';
import { Button, Input } from '../../components/FormControls';
import { usePageMemory } from '../../components/pageMemory';
import { ListHeading } from '../../components/register/ListParts';
import { DailyCollections } from './DailyCollections';
import { SmartInsights } from './SmartInsights';
import { FinancialReports, type FinancialKind } from './FinancialReports';
import { PartyItemSales } from './PartyItemSales';
import { PeriodSales } from './PeriodSales';
import { ReorderOpportunities } from './ReorderOpportunities';
import { CustomerValue } from './CustomerValue';
import { CrossSell } from './CrossSell';
import { DemandTrends } from './DemandTrends';
import {
  ItemStockLedgerReport,
  StockCorrectionsReport,
  StockSummaryReport,
} from './StockReports';
import {
  PayablesReportView,
  PaymentOutReportView,
  PurchaseReportView,
} from './PurchaseReports';
import { ProfitReport } from './ProfitReport';
import type { StockPurchaseView } from './stockPurchaseReportModel';

type ReportView =
  | 'COLLECTIONS'
  | 'INSIGHTS'
  | 'ANALYTICS'
  | 'PERIOD'
  | 'REORDER'
  | 'CUSTOMER_VALUE'
  | 'CROSS_SELL'
  | 'DEMAND_TRENDS'
  | StockPurchaseView
  | `PROFIT_${ProfitGroup}`;

type ReportChoice = FinancialKind | ReportView | 'PAYMENTS';

// Short, simple names in Vyapar-style groups. Each entry opens the same
// report view as before; only the list names and grouping changed (#55).
const reportGroups: {
  name: string;
  reports: [ReportChoice, string, string][];
}[] = [
  {
    name: 'Sales',
    reports: [
      ['SALES', 'Sale Report', 'Every bill with its total, paid and due'],
      [
        'PERIOD',
        'Day / Month Sale Summary',
        'Total sale of each day, month or year',
      ],
      [
        'ANALYTICS',
        'Party / Item wise Sale',
        'Who bought which item, how much and when',
      ],
    ],
  },
  // Profit on goods (#105). The bill lists every sale; the others group it.
  {
    name: 'Profit',
    reports: [
      [
        'PROFIT_BILL',
        'Bill wise Profit',
        'Sale, cost and profit of every bill, also only the losses',
      ],
      ['PROFIT_ITEM', 'Item wise Profit', 'What each item earned'],
      ['PROFIT_PARTY', 'Party wise Profit', 'What was earned from each party'],
      ['PROFIT_MONTH', 'Month wise Profit', 'What was earned in each month'],
    ],
  },
  {
    name: 'Parties',
    reports: [
      [
        'STATEMENT',
        'Party Statement',
        'Bills, receipts and changes with the balance',
      ],
      [
        'RECEIVABLES',
        'Who has to pay (Outstanding)',
        'Bills and old dues not fully paid',
      ],
      [
        'AGING',
        'Overdue by days (Ageing)',
        'The same dues with how late they are',
      ],
    ],
  },
  {
    name: 'Payments',
    reports: [
      ['PAYMENTS', 'Payment-In Report', 'Opens the Payment-In page'],
      [
        'COLLECTIONS',
        'Daily Cash Collection',
        'Cash, UPI and Bank received each day',
      ],
    ],
  },
  // Stock and purchase reports (#102). What customers buy is
  // called sale above; Purchase here is what the shop buys from Suppliers.
  {
    name: 'Purchase',
    reports: [
      [
        'PURCHASE_REPORT',
        'Purchase Report',
        'Purchase bills by date with discount, charges and totals',
      ],
      [
        'PAYMENT_OUT_REPORT',
        'Payment-Out Report',
        'Payments to suppliers by date and method',
      ],
      ['PAYABLES', 'Who I have to pay', 'Supplier To pay by age of bill'],
    ],
  },
  {
    name: 'Stock',
    reports: [
      ['STOCK_SUMMARY', 'Stock Summary', 'Qty, average cost and stock value'],
      ['STOCK_LEDGER', 'Item Stock Ledger', 'In, out and balance of one item'],
      [
        'STOCK_ATTENTION',
        'Low / Short / Cost missing',
        'Items below zero, below min stock or without cost',
      ],
      [
        'STOCK_CORRECTIONS',
        'Stock corrections',
        'Opening, Adjust stock, Stock count and Fix cost',
      ],
    ],
  },
  {
    name: 'Business tips',
    reports: [
      ['INSIGHTS', 'Business Summary', 'Sale, dues and top items at a glance'],
      [
        'CUSTOMER_VALUE',
        'Best Customers / Buying less',
        'Who buys most, buys less or has stopped',
      ],
      [
        'CROSS_SELL',
        'Items sold together',
        'Items often sold on the same bill',
      ],
      [
        'DEMAND_TRENDS',
        'Top Selling Items',
        'Sale of each item in two equal periods',
      ],
      ['REORDER', 'Items to order again', 'Who usually buys again by now'],
    ],
  },
];

const profitGroups: ProfitGroup[] = ['BILL', 'ITEM', 'PARTY', 'MONTH'];

// The embedded Party statement keeps its old markup: no layout wrappers.
function LayoutBox({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return className ? <div className={className}>{children}</div> : children;
}

function matchingReportGroups(search: string, showPayments: boolean) {
  const query = search.trim().toLowerCase();
  return reportGroups
    .map(({ name, reports }) => ({
      name,
      reports: reports.filter(
        ([value, title, description]) =>
          (value !== 'PAYMENTS' || showPayments) &&
          (!query ||
            title.toLowerCase().includes(query) ||
            description.toLowerCase().includes(query)),
      ),
    }))
    .filter(({ reports }) => reports.length > 0);
}

export function Reports({
  api,
  parties,
  invoiceSummaries = [],
  items = [],
  onOpenInvoice,
  initialPartyId,
  initialFilter,
  initialView = null,
  onShowPayments,
  onShowParties,
  onItemCosts,
  embedded = false,
  memoryPage,
}: {
  api: BillingApi;
  parties: Party[];
  invoiceSummaries?: InvoiceSummary[];
  items?: Item[];
  onOpenInvoice?: (id: string) => void;
  initialPartyId?: string;
  initialFilter?: ReportFilter;
  /** The report to open first, for example from the Stock part of Home. */
  initialView?: ReportView | null;
  onShowPayments?: () => void;
  onShowParties?: () => void;
  /** Item costs with only the items that need a cost. */
  onItemCosts?: () => void;
  embedded?: boolean;
  /** Page name under which choices and filters are remembered (#77). */
  memoryPage?: string;
}) {
  // The chosen report, its filters and search stay while the app is open,
  // so Back from an invoice shows the same report (#77).
  const memory = memoryPage;
  const [kind, setKind] = usePageMemory<FinancialKind>(
    memory,
    'kind',
    initialFilter?.kind ?? (initialPartyId ? 'STATEMENT' : 'RECEIVABLES'),
  );
  const [reportView, setReportView] = usePageMemory<ReportView | null>(
    memory,
    'view',
    initialView,
  );
  const [expanded, setExpanded] = usePageMemory(memory, 'expanded', false);
  const [reportSearch, setReportSearch] = usePageMemory(
    memory,
    'reportSearch',
    '',
  );
  const visibleReportGroups = matchingReportGroups(
    reportSearch,
    Boolean(onShowPayments),
  );
  const reportPanel = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const activeReport = reportView ?? kind;

  function selectReport(value: ReportChoice) {
    switch (value) {
      case 'PAYMENTS':
        onShowPayments?.();
        return;
      case 'RECEIVABLES':
      case 'AGING':
      case 'STATEMENT':
      case 'SALES':
        setKind(value);
        setReportView(null);
        break;
      default:
        setReportView(value);
    }
    reportPanel.current?.focus();
  }

  return (
    <>
      {!embedded && (
        <ListHeading title="Reports" chip="REPORTS">
          <Button
            aria-pressed={expanded}
            aria-controls={panelId}
            onClick={() => setExpanded((value) => !value)}
          >
            Expand results
          </Button>
        </ListHeading>
      )}
      <LayoutBox className={embedded ? undefined : 'reports-layout'}>
        {!embedded && (
          <div
            className="report-list"
            role="group"
            aria-label="Choose a report"
          >
            <Input
              type="search"
              className="report-list-search"
              aria-label="Find a report"
              placeholder="Find a report"
              value={reportSearch}
              onChange={(event) => setReportSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && reportSearch) {
                  event.preventDefault();
                  event.stopPropagation();
                  setReportSearch('');
                }
              }}
            />
            {visibleReportGroups.map(({ name, reports }) => {
              const groupId = `${panelId}-group-${name.replace(/\W+/g, '-')}`;
              return (
                <section
                  key={name}
                  className="report-list-group"
                  aria-labelledby={groupId}
                >
                  <h2 id={groupId}>{name}</h2>
                  {reports.map(([value, title, description]) => (
                    <button
                      key={value}
                      type="button"
                      className="report-list-item"
                      title={description}
                      aria-pressed={
                        value === 'PAYMENTS'
                          ? undefined
                          : activeReport === value
                      }
                      aria-controls={value === 'PAYMENTS' ? undefined : panelId}
                      onClick={() => selectReport(value)}
                    >
                      {title}
                    </button>
                  ))}
                </section>
              );
            })}
            {!visibleReportGroups.length && (
              <p className="muted report-list-empty">No report matches.</p>
            )}
          </div>
        )}
        <LayoutBox className={embedded ? undefined : 'reports-main'}>
          <div
            className={`reports-workspace report-panel${embedded ? ' reports-embedded' : ''}`}
            id={panelId}
            ref={reportPanel}
            data-expanded={!embedded && expanded ? true : undefined}
            tabIndex={embedded ? undefined : -1}
            role={embedded ? undefined : 'region'}
            aria-label={embedded ? undefined : 'Report workspace'}
          >
            {reportView === 'ANALYTICS' && !embedded && (
              <PartyItemSales
                api={api}
                parties={parties}
                items={items}
                onOpenInvoice={onOpenInvoice}
              />
            )}
            {profitGroups.map(
              (group) =>
                reportView === `PROFIT_${group}` &&
                !embedded && (
                  <ProfitReport
                    key={group}
                    api={api}
                    group={group}
                    memory={memory}
                    onOpenInvoice={onOpenInvoice}
                    onItemCosts={onItemCosts}
                  />
                ),
            )}
            {reportView === 'PERIOD' && !embedded && (
              <PeriodSales api={api} parties={parties} />
            )}
            {reportView === 'REORDER' && !embedded && (
              <ReorderOpportunities
                api={api}
                parties={parties}
                onOpenInvoice={onOpenInvoice}
              />
            )}
            {reportView === 'CUSTOMER_VALUE' && !embedded && (
              <CustomerValue
                api={api}
                parties={parties}
                onOpenInvoice={onOpenInvoice}
              />
            )}
            {reportView === 'CROSS_SELL' && !embedded && (
              <CrossSell
                api={api}
                parties={parties}
                onOpenInvoice={onOpenInvoice}
              />
            )}
            {reportView === 'DEMAND_TRENDS' && !embedded && (
              <DemandTrends
                api={api}
                items={items}
                parties={parties}
                onOpenInvoice={onOpenInvoice}
              />
            )}
            {reportView === 'COLLECTIONS' && !embedded && (
              <DailyCollections api={api} parties={parties} />
            )}
            {reportView === 'INSIGHTS' && !embedded && (
              <SmartInsights api={api} parties={parties} />
            )}
            {reportView === 'STOCK_SUMMARY' && !embedded && (
              <StockSummaryReport
                api={api}
                memory={memory}
                onItemCosts={onItemCosts}
              />
            )}
            {reportView === 'STOCK_ATTENTION' && !embedded && (
              <StockSummaryReport
                api={api}
                memory={memory}
                attentionOnly
                onItemCosts={onItemCosts}
              />
            )}
            {reportView === 'STOCK_LEDGER' && !embedded && (
              <ItemStockLedgerReport api={api} items={items} memory={memory} />
            )}
            {reportView === 'STOCK_CORRECTIONS' && !embedded && (
              <StockCorrectionsReport api={api} memory={memory} />
            )}
            {reportView === 'PURCHASE_REPORT' && !embedded && (
              <PurchaseReportView api={api} parties={parties} memory={memory} />
            )}
            {reportView === 'PAYMENT_OUT_REPORT' && !embedded && (
              <PaymentOutReportView
                api={api}
                parties={parties}
                memory={memory}
              />
            )}
            {reportView === 'PAYABLES' && !embedded && (
              <PayablesReportView api={api} memory={memory} />
            )}
            {!reportView && (
              <FinancialReports
                api={api}
                kind={kind}
                parties={parties}
                invoiceSummaries={invoiceSummaries}
                initialPartyId={initialPartyId}
                initialFilter={initialFilter}
                onShowParties={onShowParties}
                embedded={embedded}
                memory={memory}
              />
            )}
          </div>
        </LayoutBox>
      </LayoutBox>
    </>
  );
}
