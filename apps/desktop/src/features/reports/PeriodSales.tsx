import { useRef, useState } from 'react';
import type {
  BillingApi,
  Party,
  PeriodSalesFilter,
  PeriodSalesReport,
} from '../../../../../packages/contracts';
import { Button, Select } from '../../components/FormControls';
import { ListTable } from '../../components/register/ListTable';
import { RegisterTotalRow } from '../../components/register/RegisterTotalRow';
import { ErrorBanner, Field } from '../../components/ui';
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
import { csvCell } from './reportExport';
import { dateRange } from './reportFilters';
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
import { countLabel } from './stockPurchaseReportModel';

const PAGE_SIZE = 50;

export function periodSalesCsv(
  filter: PeriodSalesFilter,
  data: PeriodSalesReport,
) {
  const rows = [
    ['XL Billing net sales summary', filter.groupBy],
    ['Party ID', filter.partyId ?? 'All Parties'],
    ['From date', filter.fromDate],
    ['To date', filter.toDate],
    ['As of date', filter.asOfDate],
    ['Net invoice sales (paise)', data.netSalesPaise],
    ['Invoice count', String(data.invoiceCount)],
    ['Dataset token', data.datasetToken],
    [],
    [
      'Period',
      'From date',
      'To date',
      'Coverage',
      'Invoices',
      'Net invoice sales (paise)',
    ],
    ...data.rows.map((row) => [
      row.period,
      row.fromDate,
      row.toDate,
      row.partial ? 'Partial' : 'Full',
      String(row.invoiceCount),
      row.netSalesPaise,
    ]),
  ];
  return '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
}

const periodNames = {
  DAY: { every: 'Day by day', one: 'day', many: 'Days' },
  MONTH: { every: 'Month by month', one: 'month', many: 'Months' },
  YEAR: { every: 'Year by year', one: 'year', many: 'Years' },
} satisfies Record<
  PeriodSalesFilter['groupBy'],
  { every: string; one: string; many: string }
>;

export function PeriodSales({
  api,
  parties,
}: {
  api: BillingApi;
  parties: Party[];
}) {
  const runActivity = useUpdateActivity();
  const downloadCsv = useCsvDownload();
  const [draft, setDraft] = useState<PeriodSalesFilter>(() => ({
    ...dateRange('this-month', todayInIndia()),
    asOfDate: todayInIndia(),
    partyId: null,
    groupBy: 'DAY',
  }));
  const [applied, setApplied] = useState<PeriodSalesFilter | null>(null);
  const [data, setData] = useState<PeriodSalesReport | null>(null);
  const [offset, setOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [problems, setProblems] = useState<FilterProblems>({});
  const request = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const changed =
    applied !== null &&
    (Object.keys(draft) as (keyof PeriodSalesFilter)[]).some(
      (key) => draft[key] !== applied[key],
    );
  function update(patch: Partial<PeriodSalesFilter>) {
    setDraft((previous) => ({ ...previous, ...patch }));
  }

  async function run() {
    if (request.current) return;
    const found: FilterProblems = {};
    if (!draft.fromDate || !draft.toDate) found.dates = 'Choose both dates.';
    else if (draft.fromDate > draft.toDate)
      found.dates = 'From date must be on or before To date.';
    else if (!draft.asOfDate || draft.toDate > draft.asOfDate)
      found.asOf = 'As of date must be on or after To date.';
    setProblems(found);
    if (Object.keys(found).length) return;
    request.current = true;
    setBusy(true);
    setError(null);
    setData(null);
    setOffset(0);
    const scope = { ...draft };
    setApplied(scope);
    try {
      setData(await api.periodSales(scope));
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      request.current = false;
      setBusy(false);
    }
  }
  async function exportRows() {
    if (!data || !applied || changed || request.current) return;
    request.current = true;
    setBusy(true);
    setError(null);
    try {
      await runActivity('print', async () => {
        const verified = await api.periodSales(applied);
        if (
          !verified.datasetToken ||
          verified.datasetToken !== data.datasetToken
        )
          throw new Error('Sale bills changed. Run the report again.');
        await downloadCsv(
          periodSalesCsv(applied, verified),
          `xl-billing-net-sales-${applied.groupBy.toLowerCase()}-${applied.fromDate}-${applied.toDate}.csv`,
        );
      });
    } catch (cause) {
      setData(null);
      setError(errorMessage(cause));
    } finally {
      request.current = false;
      setBusy(false);
    }
  }
  return (
    <ReportPage label="Net sales summary">
      <ReportHeading
        work="sale"
        chip="SALE"
        title="Day / Month Sale Summary"
        note="Bill totals after bill discount, by bill date. This is not money received and not profit."
      />
      <ReportFilters
        onRun={() => void run()}
        loading={busy}
        problems={problems}
      >
        <ReportPartyField
          parties={parties}
          value={draft.partyId ?? ''}
          disabled={busy}
          onChange={(id) => update({ partyId: id || null })}
        />
        <ReportDates
          from={draft.fromDate}
          to={draft.toDate}
          needed
          disabled={busy}
          problem={problems.dates}
          onChange={(range) => {
            update(range);
            setProblems({});
          }}
        />
        <ReportAsOf
          value={draft.asOfDate}
          disabled={busy}
          problem={problems.asOf}
          onChange={(asOfDate) => {
            update({ asOfDate });
            setProblems(without('asOf'));
          }}
        />
        <Field label="Group by">
          <Select
            disabled={busy}
            value={draft.groupBy}
            onChange={(e) =>
              update({
                groupBy: e.target.value as PeriodSalesFilter['groupBy'],
              })
            }
          >
            <option value="DAY">Day</option>
            <option value="MONTH">Month</option>
            <option value="YEAR">Year</option>
          </Select>
        </Field>
      </ReportFilters>
      <ErrorBanner message={error} />
      {applied && (
        <ReportShowing
          label="Applied sales summary filters"
          parts={[
            applied.partyId
              ? (parties.find((p) => p.id === applied.partyId)?.name ??
                'Selected party')
              : 'All parties',
            datesText(applied.fromDate, applied.toDate),
            `As of ${displayDate(applied.asOfDate)}`,
            periodNames[applied.groupBy].every,
          ]}
          changed={changed}
        />
      )}
      {data && applied && (
        <>
          <ReportCards
            label="Net sales totals"
            cards={[
              { label: 'Net sale', value: money(data.netSalesPaise) },
              { label: 'Bills', value: data.invoiceCount },
              {
                label: periodNames[applied.groupBy].many,
                value: data.rows.length,
              },
            ]}
          />
          <ReportResults
            title="Sale by period"
            titleRef={heading}
            rowsLabel="Period totals records"
            actions={
              <Button
                disabled={changed || busy}
                onClick={() => void exportRows()}
              >
                Export all rows (CSV)
              </Button>
            }
            below={
              <>
                {data.invoiceCount === 0 && (
                  <p className="report-empty">No sale bills in these dates.</p>
                )}
                <ReportPages
                  offset={offset}
                  total={data.rows.length}
                  noun={periodNames[applied.groupBy].many.toLowerCase()}
                  disabled={changed || busy}
                  onOffset={(next) => {
                    heading.current?.focus();
                    setOffset(next);
                  }}
                />
              </>
            }
          >
            <ListTable name="Sale summary" className="report-table bill-table">
              <caption className="sr-only">
                Net sale for each day, month or year
              </caption>
              <thead>
                <tr>
                  <th scope="col">Period</th>
                  <th scope="col">From date</th>
                  <th scope="col">To date</th>
                  <th scope="col">Full or part</th>
                  <th scope="col" className="text-right">
                    Bills
                  </th>
                  <th scope="col" className="text-right">
                    Net sale
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.rows.slice(offset, offset + PAGE_SIZE).map((row) => (
                  <tr key={row.period}>
                    {/* 05/12/2026, 12/2026 or 2026 */}
                    <td>{displayDate(row.period)}</td>
                    <td>{displayDate(row.fromDate)}</td>
                    <td>{displayDate(row.toDate)}</td>
                    <td>{row.partial ? 'Part' : 'Full'}</td>
                    <td className="sales-money">{row.invoiceCount}</td>
                    <td className="sales-money">{money(row.netSalesPaise)}</td>
                  </tr>
                ))}
              </tbody>
              <RegisterTotalRow
                label={`Total (${countLabel(data.rows.length, periodNames[applied.groupBy].one)})`}
                cells={[
                  { key: 'from' },
                  { key: 'to' },
                  { key: 'part' },
                  { key: 'bills', numeric: true, content: data.invoiceCount },
                  {
                    key: 'net',
                    numeric: true,
                    content: money(data.netSalesPaise),
                  },
                ]}
              />
            </ListTable>
          </ReportResults>
        </>
      )}
    </ReportPage>
  );
}
