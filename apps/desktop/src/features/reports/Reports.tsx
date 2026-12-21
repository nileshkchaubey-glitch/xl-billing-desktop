import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { usePageMemory } from '../../components/pageMemory';
import {
  useCsvDownload,
  useUpdateActivity,
} from '../../services/update-activity';
import type {
  BillingApi,
  FinancialReport,
  InvoiceSummary,
  Item,
  Party,
  Payment,
  ReportFilter,
} from '../../../../../packages/contracts';
import { ErrorBanner, Field } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { PageHeader } from '../../components/PageHeader';
import { errorMessage, money, todayInIndia } from '../../lib/money';
import { completeReport, reportCsv } from './reportExport';
import {
  dateRange,
  matchingReportParties,
  reportDatePresets,
} from './reportFilters';
import { DailyCollections } from './DailyCollections';
import { SmartInsights } from './SmartInsights';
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
import type { StockPurchaseView } from './stockPurchaseReportModel';
import {
  StatementPrintPreview,
  type StatementPrintData,
} from './StatementPrintPreview';

// Same names as the report list below (#57, #70). Only labels; the
// report kinds, queries and figures are unchanged.
const financialKinds = {
  RECEIVABLES: 'Who has to pay (Outstanding)',
  AGING: 'Overdue by days (Ageing)',
  STATEMENT: 'Party Statement',
  SALES: 'Sale Report',
} satisfies Record<ReportFilter['kind'], string>;

type ReportView =
  | 'COLLECTIONS'
  | 'INSIGHTS'
  | 'ANALYTICS'
  | 'PERIOD'
  | 'REORDER'
  | 'CUSTOMER_VALUE'
  | 'CROSS_SELL'
  | 'DEMAND_TRENDS'
  | StockPurchaseView;

type ReportChoice = ReportFilter['kind'] | ReportView | 'PAYMENTS';

// Short, simple names in Vyapar-style groups. Each entry opens the same
// report view as before; only the list names and grouping changed (#55).
const reportGroups: {
  name: string;
  reports: [ReportChoice, string, string][];
}[] = [
  {
    name: 'Sales',
    reports: [
      ['SALES', 'Sale Report', 'Saved sales by their original dates'],
      [
        'PERIOD',
        'Day / Month Sale Summary',
        'Daily, monthly and yearly net sales',
      ],
      [
        'ANALYTICS',
        'Party / Item wise Sale',
        'Purchase summaries and saved invoice lines',
      ],
    ],
  },
  {
    name: 'Parties',
    reports: [
      ['STATEMENT', 'Party Statement', 'Bills, receipts and adjustments'],
      [
        'RECEIVABLES',
        'Who has to pay (Outstanding)',
        'Outstanding invoices and openings',
      ],
      ['AGING', 'Overdue by days (Ageing)', 'Outstanding by due date'],
    ],
  },
  {
    name: 'Payments',
    reports: [
      ['PAYMENTS', 'Payment-In Report', 'Opens the Payment-In register'],
      ['COLLECTIONS', 'Daily Cash Collection', 'Cash, UPI and Bank by date'],
    ],
  },
  // Stock and purchase reports (#102). Customer reports above keep their
  // existing "purchase" wording; these name Purchase bills and Suppliers.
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
      ['INSIGHTS', 'Business Summary', 'Top Items, dues and trends'],
      [
        'CUSTOMER_VALUE',
        'Best Customers / Buying less',
        'Net sales, purchase activity and cadence',
      ],
      [
        'CROSS_SELL',
        'Items sold together',
        'Item pairs supported by saved invoices',
      ],
      [
        'DEMAND_TRENDS',
        'Top Selling Items',
        'Compare purchases across equal periods',
      ],
      [
        'REORDER',
        'Items to order again',
        'Repeat buying and follow-up signals',
      ],
    ],
  },
];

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
  onShowPayments,
  onShowParties,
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
  onShowPayments?: () => void;
  onShowParties?: () => void;
  embedded?: boolean;
  /** Page name under which choices and filters are remembered (#77). */
  memoryPage?: string;
}) {
  const runActivity = useUpdateActivity();
  const downloadCsv = useCsvDownload();
  // The chosen report, its filters and search stay while the app is open,
  // so Back from an invoice shows the same report (#77).
  const memory = memoryPage;
  const [kind, setKind] = usePageMemory<ReportFilter['kind']>(
    memory,
    'kind',
    initialFilter?.kind ?? (initialPartyId ? 'STATEMENT' : 'RECEIVABLES'),
  );
  const [partyId, setPartyId] = usePageMemory(
    memory,
    'party',
    initialFilter ? (initialFilter.partyId ?? '') : (initialPartyId ?? ''),
  );
  const [partySearch, setPartySearch] = usePageMemory(
    memory,
    'partySearch',
    '',
  );
  const visibleParties = matchingReportParties(parties, partySearch, partyId);
  const [fromDate, setFromDate] = usePageMemory(
    memory,
    'from',
    initialFilter?.fromDate ?? '',
  );
  const [toDate, setToDate] = usePageMemory(
    memory,
    'to',
    initialFilter?.toDate ?? '',
  );
  const [asOfDate, setAsOfDate] = usePageMemory(
    memory,
    'asOf',
    initialFilter?.asOfDate ?? todayInIndia(),
  );
  const [filter, setFilter] = usePageMemory<ReportFilter | null>(
    memory,
    'filter',
    () =>
      initialFilter ??
      (initialPartyId
        ? {
            kind: 'STATEMENT',
            partyId: initialPartyId,
            fromDate: null,
            toDate: null,
            asOfDate,
            offset: 0,
            limit: 50,
          }
        : null),
  );
  const [report, setReport] = useState<FinancialReport | null>(null);
  const resultsHeading = useRef<HTMLHeadingElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [preparingPrint, setPreparingPrint] = useState(false);
  const [printData, setPrintData] = useState<StatementPrintData | null>(null);
  const [receipts, setReceipts] = useState<Payment[]>([]);
  const [reportView, setReportView] = usePageMemory<ReportView | null>(
    memory,
    'view',
    null,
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
  const filtersChanged =
    filter !== null &&
    (kind !== filter.kind ||
      partyId !== (filter.partyId ?? '') ||
      fromDate !== (filter.fromDate ?? '') ||
      toDate !== (filter.toDate ?? '') ||
      asOfDate !== filter.asOfDate);
  const reportActionsBusy = exporting || preparingPrint;
  useEffect(() => {
    let active = true;
    if (!filter) return;
    setLoading(true);
    setError(null);
    setReport(null);
    api
      .financialReport(filter)
      .then((result) => {
        if (active) setReport(result);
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
  }, [api, filter]);
  useEffect(() => {
    let active = true;
    setReceipts([]);
    if (!report || filter?.kind !== 'STATEMENT') return;
    const dates = report.rows
      .filter((row) => row.kind === 'RECEIPT')
      .map((row) => row.date)
      .sort();
    if (!dates.length) return;
    // Labels only: query the visible receipts' date window, not all Party history.
    // A reversal may refer to an older receipt outside this window; fall back to
    // its exact identity disclosure rather than guessing a payment date.
    void api
      .listPayments({
        partyId: filter.partyId,
        fromDate: dates[0],
        toDate: dates[dates.length - 1],
        offset: 0,
        limit: 200,
      })
      .then((result) => {
        if (active) setReceipts(result.rows);
      })
      .catch(() => {
        // Optional presentation enrichment must not hide a valid statement.
      });
    return () => {
      active = false;
    };
  }, [api, filter, report]);

  function changePage(offset: number) {
    if (!filter) return;
    resultsHeading.current?.focus();
    setReport(null);
    setLoading(true);
    setFilter({ ...filter, offset });
  }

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
        <PageHeader
          eyebrow="REPORTING CENTER"
          title="Reports & statements"
          description="Financial reports, purchase history and local insights"
        />
      )}
      <LayoutBox className={embedded ? undefined : 'reports-layout'}>
        {!embedded && (
          <div
            className="report-list"
            role="group"
            aria-label="Choose a report"
          >
            <input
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
          {!embedded && (
            <div className="report-view-tools">
              <button
                className="button"
                type="button"
                aria-pressed={expanded}
                aria-controls={panelId}
                onClick={() => setExpanded((value) => !value)}
              >
                Expand results
              </button>
            </div>
          )}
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
              <StockSummaryReport api={api} memory={memory} />
            )}
            {reportView === 'STOCK_ATTENTION' && !embedded && (
              <StockSummaryReport api={api} memory={memory} attentionOnly />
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
              <>
                <ErrorBanner message={error} />
                {!embedded && (kind === 'RECEIVABLES' || kind === 'AGING') && (
                  <div className="report-scope-note">
                    <p>Outstanding · As of selected date</p>
                    {onShowParties && (
                      <button
                        className="button"
                        type="button"
                        onClick={onShowParties}
                      >
                        View current Party balances
                      </button>
                    )}
                  </div>
                )}
                <form
                  className="card report-filters"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (fromDate && toDate && fromDate > toDate) {
                      setError('From date must be on or before To date');
                      return;
                    }
                    if (kind === 'STATEMENT' && !partyId) {
                      setError('Select a Party for a statement');
                      return;
                    }
                    setReport(null);
                    setError(null);
                    setLoading(true);
                    setFilter({
                      kind,
                      partyId: partyId || null,
                      fromDate: fromDate || null,
                      toDate: toDate || null,
                      asOfDate,
                      offset: 0,
                      limit: 50,
                    });
                  }}
                >
                  {!embedded && (
                    <h2 className="report-filter-title">Report filters</h2>
                  )}
                  <div className="workflow-fields report-filter-fields">
                    <Field label="Report">
                      <select
                        value={kind}
                        onChange={(event) =>
                          setKind(event.target.value as ReportFilter['kind'])
                        }
                      >
                        {Object.entries(financialKinds).map(
                          ([value, label]) => (
                            <option key={value} value={value}>
                              {label}
                            </option>
                          ),
                        )}
                      </select>
                    </Field>
                    <Field label="Find Party">
                      <input
                        type="search"
                        value={partySearch}
                        placeholder="Name, city or phone"
                        onChange={(event) => setPartySearch(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Escape' && partySearch) {
                            event.preventDefault();
                            event.stopPropagation();
                            setPartySearch('');
                          }
                        }}
                      />
                    </Field>
                    <Field label="Party">
                      <select
                        value={partyId}
                        onChange={(event) => setPartyId(event.target.value)}
                      >
                        <option value="">All Parties</option>
                        {visibleParties.map((party) => (
                          <option key={party.id} value={party.id}>
                            {party.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="From date">
                      <input
                        type="date"
                        value={fromDate}
                        onChange={(event) => setFromDate(event.target.value)}
                      />
                    </Field>
                    <Field label="To date">
                      <input
                        type="date"
                        value={toDate}
                        onChange={(event) => setToDate(event.target.value)}
                      />
                    </Field>
                    <Field label="As of date">
                      <input
                        type="date"
                        required
                        value={asOfDate}
                        onChange={(event) => setAsOfDate(event.target.value)}
                      />
                    </Field>
                  </div>
                  <div
                    className="report-date-presets"
                    role="group"
                    aria-label="Quick date range"
                  >
                    {reportDatePresets.map(({ value, label }) => (
                      <button
                        key={value}
                        type="button"
                        className="button report-date-preset"
                        onClick={() => {
                          const range = dateRange(value, todayInIndia());
                          setFromDate(range.fromDate);
                          setToDate(range.toDate);
                        }}
                      >
                        {label}
                      </button>
                    ))}
                    <span className="muted">
                      Date range only; As of date stays unchanged.
                    </span>
                  </div>
                  <button
                    type="submit"
                    className="button primary report-run"
                    disabled={loading || reportActionsBusy}
                  >
                    <Icon name="reports" />
                    {loading ? 'Loading report…' : 'Run report'}
                  </button>
                  <p className="muted report-help">
                    {kind === 'STATEMENT'
                      ? 'Includes the opening balance before From date. As of date limits which events are included.'
                      : kind === 'SALES'
                        ? 'Date range uses invoice dates. As of date controls which saved invoice state is used.'
                        : 'Date range limits the records included. As of date controls outstanding balances and aging.'}
                  </p>
                </form>
                {filter && (
                  <section className="card register workflow-section report-results">
                    <div className="register-toolbar report-results-heading">
                      <h2 ref={resultsHeading} tabIndex={-1}>
                        {financialKinds[filter.kind]}
                      </h2>
                      {loading && <span role="status">Loading report…</span>}
                      {report && (
                        <>
                          <button
                            className="button"
                            disabled={filtersChanged || reportActionsBusy}
                            onClick={async () => {
                              setExporting(true);
                              setError(null);
                              try {
                                await runActivity('print', async () => {
                                  const csv = await reportCsv(
                                    api,
                                    filter,
                                    report.datasetToken,
                                    parties.find(
                                      (party) => party.id === filter.partyId,
                                    )?.name,
                                  );
                                  await downloadCsv(
                                    csv,
                                    `xl-billing-${filter.kind.toLowerCase()}-${filter.asOfDate}.csv`,
                                  );
                                });
                              } catch (cause) {
                                setError(errorMessage(cause));
                              } finally {
                                setExporting(false);
                              }
                            }}
                          >
                            {exporting ? 'Exporting…' : 'Export all rows (CSV)'}
                          </button>
                          {filter.kind === 'STATEMENT' && filter.partyId && (
                            <button
                              type="button"
                              className="button"
                              disabled={
                                filtersChanged || reportActionsBusy || loading
                              }
                              onClick={async () => {
                                setPreparingPrint(true);
                                setError(null);
                                try {
                                  await runActivity('print', async () => {
                                    const { summary, rows } =
                                      await completeReport(
                                        api,
                                        filter,
                                        report.datasetToken,
                                      );
                                    setPrintData({
                                      summary,
                                      rows,
                                      filter,
                                      partyName:
                                        parties.find(
                                          (party) =>
                                            party.id === filter.partyId,
                                        )?.name ?? 'Selected Party',
                                    });
                                  });
                                } catch (cause) {
                                  setError(errorMessage(cause));
                                } finally {
                                  setPreparingPrint(false);
                                }
                              }}
                            >
                              {preparingPrint
                                ? 'Preparing statement…'
                                : 'Preview / print statement'}
                            </button>
                          )}
                        </>
                      )}
                    </div>
                    <section
                      className="report-scope-note report-applied"
                      aria-label="Applied report filters"
                    >
                      <p>
                        <strong>Applied scope</strong> ·{' '}
                        {financialKinds[filter.kind]} ·{' '}
                        {filter.partyId
                          ? (parties.find(
                              (party) => party.id === filter.partyId,
                            )?.name ?? 'Selected Party')
                          : 'All Parties'}
                        {' · '}
                        {filter.fromDate || filter.toDate
                          ? `From ${filter.fromDate ?? 'earliest'} to ${filter.toDate ?? 'latest'}`
                          : 'All dates'}
                        {' · As of '}
                        {filter.asOfDate}
                      </p>
                      {filtersChanged && (
                        <p role="status">
                          Filters changed. Results still use the applied
                          filters. Run report to update.
                        </p>
                      )}
                    </section>
                    {report && (
                      <section
                        className="report-kpi-grid"
                        aria-label="Report financial summary"
                      >
                        {filter.kind === 'STATEMENT' && (
                          <div className="report-kpi-card">
                            <span>Opening</span>
                            <strong>{money(report.openingBalancePaise)}</strong>
                          </div>
                        )}
                        <div className="report-kpi-card">
                          <span>
                            {filter.kind === 'STATEMENT'
                              ? 'Debit'
                              : filter.kind === 'SALES'
                                ? 'Net invoice sales'
                                : 'Debit on outstanding records'}
                          </span>
                          <strong>{money(report.debitPaise)}</strong>
                        </div>
                        <div className="report-kpi-card report-kpi-card--credit">
                          <span>
                            {filter.kind === 'STATEMENT'
                              ? 'Credit'
                              : 'Applied credits'}
                          </span>
                          <strong>{money(report.creditPaise)}</strong>
                        </div>
                        <div className="report-kpi-card report-kpi-card--closing">
                          <span>
                            {filter.kind === 'STATEMENT'
                              ? 'Closing'
                              : 'Outstanding'}
                          </span>
                          <strong>{money(report.closingBalancePaise)}</strong>
                        </div>
                      </section>
                    )}
                    {report && (
                      <>
                        <div
                          className="register-scroll report-scroll"
                          role="region"
                          aria-label="Report records"
                          tabIndex={0}
                        >
                          <table className="report-table">
                            <caption className="sr-only">
                              Saved financial report records
                            </caption>
                            <thead>
                              <tr>
                                <th>Date</th>
                                <th>Reference</th>
                                <th>Party</th>
                                <th>Type</th>
                                <th className="financial-number">Debit</th>
                                <th className="financial-number">Credit</th>
                                <th className="financial-number">Balance</th>
                                <th>Due date / aging</th>
                              </tr>
                            </thead>
                            <tbody>
                              {report.rows.map((row) => (
                                <tr key={`${row.kind}-${row.id}`}>
                                  <td>{row.date}</td>
                                  <td className="report-reference">
                                    {row.kind === 'RECEIPT' ||
                                    row.kind === 'REVERSAL' ? (
                                      <details className="statement-reference">
                                        <summary>
                                          {receiptLabel(
                                            row,
                                            receipts,
                                            invoiceSummaries,
                                          )}
                                        </summary>
                                        <dl>
                                          <dt>Record ID</dt>
                                          <dd>{row.id}</dd>
                                          <dt>Source reference</dt>
                                          <dd>{row.reference}</dd>
                                        </dl>
                                      </details>
                                    ) : (
                                      row.reference
                                    )}
                                  </td>
                                  <td className="report-party">
                                    {row.partyName}
                                  </td>
                                  <td>
                                    {row.kind.charAt(0) +
                                      row.kind
                                        .slice(1)
                                        .toLowerCase()
                                        .replaceAll('_', ' ')}
                                  </td>
                                  <td className="financial-number">
                                    {money(row.debitPaise)}
                                  </td>
                                  <td className="financial-number">
                                    {money(row.creditPaise)}
                                  </td>
                                  <td className="financial-number report-balance">
                                    {money(row.balancePaise)}
                                  </td>
                                  <td>
                                    {row.dueDate ?? '—'}
                                    <small className="record-subtitle">
                                      {agingLabels[row.agingBucket] ??
                                        row.agingBucket}
                                    </small>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        {!report.rows.length && (
                          <p className="settings-card muted">
                            No records match these filters.
                          </p>
                        )}
                        <div className="register-toolbar report-pagination">
                          <button
                            className="button"
                            disabled={
                              loading ||
                              filtersChanged ||
                              reportActionsBusy ||
                              !filter.offset
                            }
                            onClick={() =>
                              changePage(Math.max(0, filter.offset - 50))
                            }
                          >
                            Previous
                          </button>
                          <span>
                            {report.totalRows} rows · Page{' '}
                            {Math.floor(filter.offset / 50) + 1}
                          </span>
                          <button
                            className="button"
                            disabled={
                              loading ||
                              filtersChanged ||
                              reportActionsBusy ||
                              filter.offset + report.rows.length >=
                                report.totalRows
                            }
                            onClick={() => changePage(filter.offset + 50)}
                          >
                            Next
                          </button>
                        </div>
                      </>
                    )}
                  </section>
                )}
              </>
            )}
          </div>
        </LayoutBox>
      </LayoutBox>
      <StatementPrintPreview
        api={api}
        data={printData}
        onClose={() => setPrintData(null)}
      />
    </>
  );
}

function receiptLabel(
  row: FinancialReport['rows'][number],
  receipts: Payment[],
  invoices: InvoiceSummary[],
) {
  const id =
    row.kind === 'REVERSAL' ? row.id.replace(/^reversal:/, '') : row.id;
  const receipt = receipts.find(
    (payment) => payment.id === id && payment.partyId === row.partyId,
  );
  if (receipt?.reference.trim()) return receipt.reference;
  const invoiceId = row.reference.startsWith('invoice:')
    ? row.reference.slice('invoice:'.length)
    : null;
  const invoice = invoices.find((entry) => entry.id === invoiceId);
  return invoice
    ? `Receipt · ${invoice.invoiceNumber}`
    : row.kind === 'REVERSAL'
      ? 'Receipt reversal'
      : 'Receipt';
}

const agingLabels: Record<string, string> = {
  NOT_DUE: 'Not due',
  '1_30': '1–30 days',
  '31_60': '31–60 days',
  '61_90': '61–90 days',
  '90_PLUS': 'Over 90 days',
  UNKNOWN: 'No due date',
};
