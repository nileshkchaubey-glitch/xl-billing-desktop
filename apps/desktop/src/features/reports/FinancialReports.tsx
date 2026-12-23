import { useEffect, useRef, useState } from 'react';
import type {
  BillingApi,
  FinancialReport,
  InvoiceSummary,
  Party,
  Payment,
  ReportFilter,
} from '../../../../../packages/contracts';
import { Button } from '../../components/FormControls';
import { ListTable } from '../../components/register/ListTable';
import { usePageMemory } from '../../components/pageMemory';
import { RegisterTotalRow } from '../../components/register/RegisterTotalRow';
import { ErrorBanner } from '../../components/ui';
import {
  displayDate,
  errorMessage,
  money,
  todayInIndia,
} from '../../lib/money';
import {
  useCsvDownload,
  useUpdateActivity,
} from '../../services/update-activity';
import { completeReport, reportCsv } from './reportExport';
import {
  datesText,
  ReportAsOf,
  ReportCards,
  ReportDates,
  ReportFilters,
  ReportPage,
  ReportPages,
  ReportPartyField,
  ReportResults,
  ReportShowing,
  without,
  type FilterProblems,
} from './ReportParts';
import { ReportHeading } from './ReportTable';
import {
  StatementPrintPreview,
  type StatementPrintData,
} from './StatementPrintPreview';
import { loadPaymentRegister } from '../payments/paymentRegister';
import { paperReference } from './statementRows';
import { countLabel } from './stockPurchaseReportModel';

export type FinancialKind = ReportFilter['kind'];

/** Words of the four reports that share one Rust query. The amounts are Rust's
    debit, credit and balance. The credit of a bill is money received plus
    discounts from imported records, so it is not called Received. */
const financialReports: Record<
  FinancialKind,
  {
    title: string;
    work: 'sale' | 'party';
    chip: string;
    note: string;
    rows: string;
    columns: [string, string, string];
    cards: [string, string, string];
  }
> = {
  SALES: {
    title: 'Sale Report',
    work: 'sale',
    chip: 'SALE',
    note: 'Saved bills by bill date. As of date decides which saved version of a bill counts.',
    rows: 'Bills',
    columns: ['Total', 'Paid or adjusted', 'Due'],
    cards: ['Net sale', 'Paid or adjusted', 'Due'],
  },
  STATEMENT: {
    title: 'Party Statement',
    work: 'party',
    chip: 'PARTY',
    note: 'Bills, receipts and changes of one party. Opening is the balance before the first date.',
    rows: 'Entries',
    columns: ['Debit', 'Credit', 'Balance'],
    cards: ['Debit', 'Credit', 'Closing'],
  },
  RECEIVABLES: {
    title: 'Who has to pay (Outstanding)',
    work: 'party',
    chip: 'PARTY',
    note: 'Bills and old dues that are not fully paid on the As of date.',
    rows: 'Dues',
    columns: ['Total', 'Paid or adjusted', 'Due'],
    cards: ['Total of these dues', 'Paid or adjusted', 'To receive'],
  },
  AGING: {
    title: 'Overdue by days (Ageing)',
    work: 'party',
    chip: 'PARTY',
    note: 'Dues that are not fully paid on the As of date, with how late they are. A bill without a Due date counts from its Bill date.',
    rows: 'Dues',
    columns: ['Total', 'Paid or adjusted', 'Due'],
    cards: ['Total of these dues', 'Paid or adjusted', 'To receive'],
  },
};

const PAGE_SIZE = 50;

/** Sale Report, Party Statement, Who has to pay and Overdue by days. */
export function FinancialReports({
  api,
  kind,
  parties,
  invoiceSummaries,
  initialPartyId,
  initialFilter,
  onShowParties,
  embedded,
  memory,
}: {
  api: BillingApi;
  kind: FinancialKind;
  parties: Party[];
  invoiceSummaries: InvoiceSummary[];
  initialPartyId?: string;
  initialFilter?: ReportFilter;
  onShowParties?: () => void;
  /** Inside Parties: the statement of that Party, without heading and filters. */
  embedded: boolean;
  memory?: string;
}) {
  const runActivity = useUpdateActivity();
  const downloadCsv = useCsvDownload();
  const [partyId, setPartyId] = usePageMemory(
    memory,
    'party',
    initialFilter ? (initialFilter.partyId ?? '') : (initialPartyId ?? ''),
  );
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
            limit: PAGE_SIZE,
          }
        : null),
  );
  const [report, setReport] = useState<FinancialReport | null>(null);
  const [receipts, setReceipts] = useState<Payment[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [problems, setProblems] = useState<FilterProblems>({});
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [preparingPrint, setPreparingPrint] = useState(false);
  const [printData, setPrintData] = useState<StatementPrintData | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const words = financialReports[kind];
  // Numbers of another report never show under this heading.
  const applied = filter?.kind === kind ? filter : null;
  const changed =
    applied !== null &&
    (partyId !== (applied.partyId ?? '') ||
      fromDate !== (applied.fromDate ?? '') ||
      toDate !== (applied.toDate ?? '') ||
      asOfDate !== applied.asOfDate);
  const working = exporting || preparingPrint;
  const locked = changed || working || loading;

  useEffect(() => setProblems({}), [kind]);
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

  function run() {
    const found: FilterProblems = {};
    if (kind === 'STATEMENT' && !partyId)
      found.party = 'Choose a party for the statement.';
    if (fromDate && toDate && fromDate > toDate)
      found.dates = 'From date must be on or before To date.';
    setProblems(found);
    if (Object.keys(found).length) return;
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
      limit: PAGE_SIZE,
    });
  }

  function changePage(offset: number) {
    if (!applied) return;
    heading.current?.focus();
    setReport(null);
    setLoading(true);
    setFilter({ ...applied, offset });
  }

  async function exportRows() {
    if (!applied || !report) return;
    setExporting(true);
    setError(null);
    try {
      await runActivity('print', async () => {
        const csv = await reportCsv(
          api,
          applied,
          report.datasetToken,
          parties.find((party) => party.id === applied.partyId)?.name,
        );
        await downloadCsv(
          csv,
          `xl-billing-${applied.kind.toLowerCase()}-${applied.asOfDate}.csv`,
        );
      });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setExporting(false);
    }
  }

  async function previewStatement() {
    if (!applied || !report) return;
    setPreparingPrint(true);
    setError(null);
    try {
      await runActivity('print', async () => {
        const { summary, rows } = await completeReport(
          api,
          applied,
          report.datasetToken,
        );
        // Every receipt of the Party: a reversal can be of an older one. Only
        // for the words on paper, so without it the statement still opens.
        const payments = await loadPaymentRegister(api, {
          partyId: applied.partyId ?? null,
          fromDate: null,
          toDate: null,
        })
          .then((records) => records.rows)
          .catch(() => []);
        setPrintData({
          summary,
          rows: rows.map((row) => ({
            ...row,
            reference: paperReference(row, payments, invoiceSummaries),
          })),
          filter: applied,
          partyName:
            parties.find((party) => party.id === applied.partyId)?.name ??
            'Selected Party',
        });
      });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPreparingPrint(false);
    }
  }

  return (
    <ReportPage>
      {!embedded && (
        <>
          <ReportHeading
            work={words.work}
            chip={words.chip}
            title={words.title}
            note={words.note}
          >
            {(kind === 'RECEIVABLES' || kind === 'AGING') && onShowParties && (
              <Button onClick={onShowParties}>
                View current Party balances
              </Button>
            )}
          </ReportHeading>
          <ReportFilters
            onRun={run}
            loading={loading && applied !== null}
            disabled={working}
            problems={problems}
          >
            <ReportPartyField
              parties={parties}
              value={partyId}
              onlyOne={kind === 'STATEMENT'}
              problem={problems.party}
              onChange={(id) => {
                setPartyId(id);
                setProblems(without('party'));
              }}
            />
            <ReportDates
              from={fromDate}
              to={toDate}
              problem={problems.dates}
              onChange={(range) => {
                setFromDate(range.fromDate);
                setToDate(range.toDate);
                setProblems(without('dates'));
              }}
            />
            <ReportAsOf value={asOfDate} onChange={setAsOfDate} />
          </ReportFilters>
        </>
      )}
      {applied && (
        <>
          <ErrorBanner message={error} />
          <ReportShowing
            label="Applied report filters"
            parts={[
              words.title,
              applied.partyId
                ? (parties.find((party) => party.id === applied.partyId)
                    ?.name ?? 'Selected party')
                : 'All parties',
              datesText(applied.fromDate ?? null, applied.toDate ?? null),
              `As of ${displayDate(applied.asOfDate)}`,
            ]}
            changed={changed}
          />
          {report && (
            <ReportCards
              label="Report financial summary"
              cards={[
                ...(kind === 'STATEMENT'
                  ? [
                      {
                        label: 'Opening',
                        value: money(report.openingBalancePaise),
                      },
                    ]
                  : []),
                { label: words.cards[0], value: money(report.debitPaise) },
                {
                  label: words.cards[1],
                  value: money(report.creditPaise),
                  tone: 'credit',
                },
                {
                  label: words.cards[2],
                  value: money(report.closingBalancePaise),
                  tone: 'closing',
                },
              ]}
            />
          )}
          <ReportResults
            title={embedded ? words.title : words.rows}
            titleRef={heading}
            status={loading ? 'Loading report…' : null}
            rowsLabel="Report records"
            actions={
              report && (
                <>
                  <Button disabled={locked} onClick={() => void exportRows()}>
                    {exporting ? 'Exporting…' : 'Export all rows (CSV)'}
                  </Button>
                  {kind === 'STATEMENT' && applied.partyId && (
                    <Button
                      disabled={locked}
                      onClick={() => void previewStatement()}
                    >
                      {preparingPrint
                        ? 'Preparing statement…'
                        : 'Preview / print statement'}
                    </Button>
                  )}
                </>
              )
            }
            below={
              report && (
                <>
                  {!report.rows.length && (
                    <p className="report-empty">
                      Nothing matches these filters.
                    </p>
                  )}
                  <ReportPages
                    offset={applied.offset}
                    total={report.totalRows}
                    noun="rows"
                    disabled={locked}
                    onOffset={changePage}
                  />
                </>
              )
            }
          >
            {report && (
              <ListTable
                name="Bills report"
                className="report-table report-table--wide bill-table"
              >
                <caption className="sr-only">
                  {words.title}: saved records
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Reference</th>
                    <th scope="col">Party</th>
                    <th scope="col">Type</th>
                    {words.columns.map((column) => (
                      <th scope="col" className="text-right" key={column}>
                        {column}
                      </th>
                    ))}
                    <th scope="col">Due date / age</th>
                  </tr>
                </thead>
                <tbody>
                  {report.rows.map((row) => (
                    <tr key={`${row.kind}-${row.id}`}>
                      <td>{displayDate(row.date)}</td>
                      <td className="report-reference">
                        {row.kind === 'RECEIPT' || row.kind === 'REVERSAL' ? (
                          <details className="statement-reference">
                            <summary>
                              {receiptLabel(row, receipts, invoiceSummaries)}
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
                      <td>{kindLabel(row.kind)}</td>
                      <td className="sales-money">{money(row.debitPaise)}</td>
                      <td className="sales-money">{money(row.creditPaise)}</td>
                      <td className="sales-money report-balance">
                        {money(row.balancePaise)}
                      </td>
                      <td>
                        {row.dueDate ? displayDate(row.dueDate) : '—'}
                        <small className="record-subtitle">
                          {agingLabels[row.agingBucket] ?? row.agingBucket}
                        </small>
                      </td>
                    </tr>
                  ))}
                </tbody>
                {report.rows.length > 0 && (
                  <RegisterTotalRow
                    label={`Total (${countLabel(report.totalRows, 'row')})`}
                    cells={[
                      { key: 'reference' },
                      { key: 'party' },
                      { key: 'type' },
                      {
                        key: 'debit',
                        numeric: true,
                        content: money(report.debitPaise),
                      },
                      {
                        key: 'credit',
                        numeric: true,
                        content: money(report.creditPaise),
                      },
                      {
                        key: 'balance',
                        numeric: true,
                        content: money(report.closingBalancePaise),
                      },
                      { key: 'due' },
                    ]}
                  />
                )}
              </ListTable>
            )}
          </ReportResults>
        </>
      )}
      <StatementPrintPreview
        api={api}
        data={printData}
        onClose={() => setPrintData(null)}
      />
    </ReportPage>
  );
}

function kindLabel(kind: string) {
  if (kind === 'INVOICE') return 'Bill';
  return kind.charAt(0) + kind.slice(1).toLowerCase().replaceAll('_', ' ');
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
