import { useEffect, useRef, useState } from 'react';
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
  StatementPrintPreview,
  type StatementPrintData,
} from './StatementPrintPreview';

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
}) {
  const [kind, setKind] = useState<ReportFilter['kind']>(
    initialFilter?.kind ?? (initialPartyId ? 'STATEMENT' : 'RECEIVABLES'),
  );
  const [partyId, setPartyId] = useState(
    initialFilter ? (initialFilter.partyId ?? '') : (initialPartyId ?? ''),
  );
  const [partySearch, setPartySearch] = useState('');
  const visibleParties = matchingReportParties(parties, partySearch, partyId);
  const [fromDate, setFromDate] = useState(initialFilter?.fromDate ?? '');
  const [toDate, setToDate] = useState(initialFilter?.toDate ?? '');
  const [asOfDate, setAsOfDate] = useState(
    initialFilter?.asOfDate ?? todayInIndia(),
  );
  const [filter, setFilter] = useState<ReportFilter | null>(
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
  const [showCollections, setShowCollections] = useState(false);
  const [showInsights, setShowInsights] = useState(false);
  const [specialReport, setSpecialReport] = useState<
    | 'ANALYTICS'
    | 'PERIOD'
    | 'REORDER'
    | 'CUSTOMER_VALUE'
    | 'CROSS_SELL'
    | 'DEMAND_TRENDS'
    | null
  >(null);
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

  return (
    <>
      {!embedded && (
        <PageHeader
          eyebrow="REPORTING CENTER"
          title="Reports & statements"
          description="Business sales and financial reports"
        />
      )}
      <div
        className={`reports-workspace${embedded ? ' reports-embedded' : ''}${showCollections || showInsights ? ' reports-show-collections' : ''}`}
      >
        {!embedded && (
          <div
            className="report-families"
            role="group"
            aria-label="Choose a report"
          >
            {(
              [
                [
                  'RECEIVABLES',
                  'Who owes me',
                  'Outstanding invoices and openings',
                  'parties',
                ],
                ['AGING', 'Aging', 'Overdue balances by due date', 'calendar'],
                [
                  'REORDER',
                  'Smart reorder opportunities',
                  'Repeat buying and follow-up signals',
                  'reports',
                ],
                [
                  'CUSTOMER_VALUE',
                  'Customer value & decline',
                  'Net sales, purchase activity and cadence',
                  'reports',
                ],
                [
                  'CROSS_SELL',
                  'Cross-sell intelligence',
                  'Item pairs supported by saved invoices',
                  'items',
                ],
                [
                  'PERIOD',
                  'Sales summary',
                  'Daily, monthly and yearly net sales',
                  'reports',
                ],
                [
                  'DEMAND_TRENDS',
                  'Demand trends & ranking',
                  'Compare saved Item purchases across equal periods',
                  'items',
                ],
                [
                  'ANALYTICS',
                  'Party & Item sales',
                  'Purchase patterns and saved quantities',
                  'items',
                ],
                [
                  'SALES',
                  'Sales',
                  'Saved sales by their original dates',
                  'sales',
                ],
                [
                  'PAYMENTS',
                  'Payments received',
                  'Open receipt ledger →',
                  'payments',
                ],
                [
                  'INSIGHTS',
                  'Smart insights',
                  'Top Items, dues and trends',
                  'reports',
                ],
                [
                  'COLLECTIONS',
                  'Daily collection',
                  'Cash, UPI and Bank by date',
                  'payments',
                ],
                [
                  'STATEMENT',
                  'Party statement',
                  'Bills, receipts and adjustments',
                  'archive',
                ],
              ] as const
            )
              .filter(([value]) => value !== 'PAYMENTS' || onShowPayments)
              .map(([value, title, description, icon]) => (
                <button
                  key={value}
                  type="button"
                  className={`card report-family${value === 'PAYMENTS' ? ' report-ledger-link' : ''}`}
                  aria-pressed={
                    value === 'PAYMENTS'
                      ? undefined
                      : value === 'COLLECTIONS'
                        ? showCollections
                        : value === 'INSIGHTS'
                          ? showInsights
                          : specialReport
                            ? specialReport === value
                            : !showCollections &&
                              !showInsights &&
                              kind === value
                  }
                  onClick={() => {
                    if (value === 'PAYMENTS') {
                      onShowPayments?.();
                      return;
                    }
                    if (
                      value === 'ANALYTICS' ||
                      value === 'PERIOD' ||
                      value === 'REORDER' ||
                      value === 'CUSTOMER_VALUE' ||
                      value === 'CROSS_SELL' ||
                      value === 'DEMAND_TRENDS'
                    ) {
                      setSpecialReport(value);
                      setShowCollections(false);
                      setShowInsights(false);
                    } else {
                      setSpecialReport(null);
                      setShowCollections(value === 'COLLECTIONS');
                      setShowInsights(value === 'INSIGHTS');
                      if (value !== 'COLLECTIONS' && value !== 'INSIGHTS')
                        setKind(value);
                    }
                  }}
                >
                  <strong className="report-family-title">
                    <Icon name={icon} />
                    {title}
                  </strong>{' '}
                  <span className="muted">{description}</span>
                </button>
              ))}
          </div>
        )}
        {specialReport === 'ANALYTICS' && !embedded && (
          <PartyItemSales
            api={api}
            parties={parties}
            items={items}
            onOpenInvoice={onOpenInvoice}
          />
        )}
        {specialReport === 'PERIOD' && !embedded && (
          <PeriodSales api={api} parties={parties} />
        )}
        {specialReport === 'REORDER' && !embedded && (
          <ReorderOpportunities
            api={api}
            parties={parties}
            onOpenInvoice={onOpenInvoice}
          />
        )}
        {specialReport === 'CUSTOMER_VALUE' && !embedded && (
          <CustomerValue
            api={api}
            parties={parties}
            onOpenInvoice={onOpenInvoice}
          />
        )}
        {specialReport === 'CROSS_SELL' && !embedded && (
          <CrossSell
            api={api}
            parties={parties}
            onOpenInvoice={onOpenInvoice}
          />
        )}
        {specialReport === 'DEMAND_TRENDS' && !embedded && (
          <DemandTrends
            api={api}
            items={items}
            parties={parties}
            onOpenInvoice={onOpenInvoice}
          />
        )}
        {!specialReport && (
          <>
            {showCollections && !embedded && (
              <DailyCollections api={api} parties={parties} />
            )}
            {showInsights && !embedded && (
              <SmartInsights api={api} parties={parties} />
            )}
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
            {filter && !showCollections && !showInsights && (
              <section
                className="report-scope-note"
                aria-label="Applied report filters"
              >
                <p>
                  <strong>Applied:</strong>{' '}
                  {filter.kind === 'STATEMENT'
                    ? 'Party statement'
                    : filter.kind.charAt(0) +
                      filter.kind.slice(1).toLowerCase()}
                  {' · '}
                  {filter.partyId
                    ? (parties.find((party) => party.id === filter.partyId)
                        ?.name ?? 'Selected Party')
                    : 'All Parties'}
                  {' · From '}
                  {filter.fromDate ?? 'all dates'}
                  {' · To '}
                  {filter.toDate ?? 'all dates'}
                  {' · As of '}
                  {filter.asOfDate}
                </p>
                {filtersChanged && (
                  <p aria-live="polite">
                    Filters changed. Results still use the applied filters. Run
                    report to update.
                  </p>
                )}
              </section>
            )}
            {report && filter && (
              <section
                className="report-kpi-grid"
                aria-label="Report financial summary"
              >
                <div className="report-kpi-card report-kpi-card--opening">
                  <span>Opening</span>
                  <strong>{money(report.openingBalancePaise)}</strong>
                </div>
                <div className="report-kpi-card report-kpi-card--debit">
                  <span>Debit</span>
                  <strong>{money(report.debitPaise)}</strong>
                </div>
                <div className="report-kpi-card report-kpi-card--credit">
                  <span>Credit</span>
                  <strong>{money(report.creditPaise)}</strong>
                </div>
                <div className="report-kpi-card report-kpi-card--closing">
                  <span>Closing</span>
                  <strong>{money(report.closingBalancePaise)}</strong>
                </div>
              </section>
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
              <div className="workflow-fields report-filter-fields">
                <Field label="Report">
                  <select
                    value={kind}
                    onChange={(event) =>
                      setKind(event.target.value as ReportFilter['kind'])
                    }
                  >
                    <option value="RECEIVABLES">Receivables</option>
                    <option value="AGING">Aging</option>
                    <option value="STATEMENT">Party statement</option>
                    <option value="SALES">Sales</option>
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
                As of date limits events and aging. Statements include the
                opening balance before From date. Choose filters, then run the
                report.
              </p>
            </form>
            {filter && (
              <section
                className="card register workflow-section report-results"
                aria-busy={loading}
              >
                <div className="register-toolbar report-results-heading">
                  <h2 ref={resultsHeading} tabIndex={-1}>
                    {filter.kind === 'STATEMENT'
                      ? 'Party statement'
                      : filter.kind.charAt(0) +
                        filter.kind.slice(1).toLowerCase()}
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
                            const csv = await reportCsv(
                              api,
                              filter,
                              report.datasetToken,
                              parties.find(
                                (party) => party.id === filter.partyId,
                              )?.name,
                            );
                            const url = URL.createObjectURL(
                              new Blob([csv], {
                                type: 'text/csv;charset=utf-8',
                              }),
                            );
                            const anchor = document.createElement('a');
                            anchor.href = url;
                            anchor.download = `xl-billing-${filter.kind.toLowerCase()}-${filter.asOfDate}.csv`;
                            anchor.click();
                            setTimeout(() => URL.revokeObjectURL(url), 1000);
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
                              const { summary, rows } = await completeReport(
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
                                    (party) => party.id === filter.partyId,
                                  )?.name ?? 'Selected Party',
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
                              <td className="report-party">{row.partyName}</td>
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
                          filter.offset + report.rows.length >= report.totalRows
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
            {!filter && (
              <div className="card report-start">
                <h2>Choose a report to get started</h2>
                <p className="muted">Choose filters · Run report</p>
              </div>
            )}
          </>
        )}
      </div>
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
