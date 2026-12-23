import { useRef, useState } from 'react';
import type {
  BillingApi,
  CustomerSignal,
  CustomerValueFilter,
  CustomerValuePeriod,
  CustomerValueReport,
  Party,
} from '../../../../../packages/contracts';
import { Select } from '../../components/FormControls';
import { ListTable } from '../../components/register/ListTable';
import { registerRowKeys } from '../../components/register/rowKeyboard';
import { ErrorBanner, Field } from '../../components/ui';
import {
  displayDate,
  errorMessage,
  money,
  todayInIndia,
} from '../../lib/money';
import {
  datesText,
  ReportAsOf,
  ReportFilters,
  ReportPage,
  ReportPages,
  ReportPartyField,
  ReportResults,
  ReportShowing,
} from './ReportParts';
import { ReportHeading } from './ReportTable';
import { countLabel } from './stockPurchaseReportModel';
import { oldRecordsText, RESULTS_CHANGED, TipsBill } from './TipsParts';

const PAGE_SIZE = 50;
const labels: Record<CustomerSignal, string> = {
  HIGH_VALUE: 'Big buyer',
  FREQUENT: 'Buys often',
  NEW_OBSERVED: 'New',
  DECLINING: 'Buying less',
  INACTIVE: 'Not buying now',
};

type Scope = Omit<
  CustomerValueFilter,
  'offset' | 'limit' | 'expectedDatasetToken'
>;

function periodText(period: CustomerValuePeriod) {
  return datesText(period.fromDate, period.toDate);
}

export function CustomerValue({
  api,
  parties,
  onOpenInvoice,
}: {
  api: BillingApi;
  parties: Party[];
  onOpenInvoice?: (id: string) => void;
}) {
  const [draft, setDraft] = useState<Scope>(() => ({
    through: todayInIndia(),
    periodDays: 90,
    partyId: null,
    signal: null,
  }));
  const [result, setResult] = useState<{
    filter: CustomerValueFilter;
    partyLabel: string;
    data: CustomerValueReport;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const table = useRef<HTMLTableElement>(null);
  const applied = result?.filter;
  const changed =
    applied !== undefined &&
    (applied.through !== draft.through ||
      applied.periodDays !== draft.periodDays ||
      applied.partyId !== draft.partyId ||
      applied.signal !== draft.signal);

  async function run(scope: Scope, offset = 0, token: string | null = null) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    const filter: CustomerValueFilter = {
      ...scope,
      offset,
      limit: PAGE_SIZE,
      expectedDatasetToken: token,
    };
    const partyLabel = scope.partyId
      ? (parties.find((party) => party.id === scope.partyId)?.name ??
        'Selected party')
      : 'All parties';
    try {
      const data = await api.customerValue(filter);
      if (
        !data.datasetToken ||
        data.current.toDate !== scope.through ||
        (token && data.datasetToken !== token) ||
        data.rows.length !==
          Math.min(PAGE_SIZE, Math.max(0, data.totalRows - offset))
      ) {
        throw new Error(RESULTS_CHANGED);
      }
      setResult({ filter, data, partyLabel });
    } catch (cause) {
      setResult(null);
      setError(errorMessage(cause));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function page(offset: number) {
    if (!result || changed) return;
    heading.current?.focus();
    void run(result.filter, offset, result.data.datasetToken);
  }

  const report = result?.data;
  return (
    <ReportPage label="Customer value and decline analysis">
      <ReportHeading
        work="tips"
        chip="BUSINESS TIPS"
        title="Best Customers / Buying less"
        note="Sale to each party in two periods of the same length. Amounts are after bill discount; this is not money received and not profit."
      />
      <ReportFilters loading={busy} onRun={() => void run(draft)}>
        <ReportPartyField
          parties={parties}
          value={draft.partyId ?? ''}
          disabled={busy}
          onChange={(id) => setDraft({ ...draft, partyId: id || null })}
        />
        <ReportAsOf
          value={draft.through}
          disabled={busy}
          onChange={(through) => setDraft({ ...draft, through })}
        />
        <Field label="Days in each period">
          <Select
            value={draft.periodDays}
            disabled={busy}
            onChange={(event) =>
              setDraft({
                ...draft,
                periodDays: Number(event.target.value) as Scope['periodDays'],
              })
            }
          >
            <option value={30}>30 days</option>
            <option value={90}>90 days</option>
            <option value={180}>180 days</option>
          </Select>
        </Field>
        <Field label="Customer type">
          <Select
            value={draft.signal ?? ''}
            disabled={busy}
            onChange={(event) =>
              setDraft({
                ...draft,
                signal: (event.target.value || null) as Scope['signal'],
              })
            }
          >
            <option value="">All types</option>
            {Object.entries(labels).map(([signal, label]) => (
              <option key={signal} value={signal}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
      </ReportFilters>
      <ErrorBanner message={error} />
      {report && applied && result && (
        <>
          <ReportShowing
            label="Applied filters"
            parts={[
              result.partyLabel,
              applied.signal ? labels[applied.signal] : 'All types',
              `This period ${periodText(report.current)}`,
              `Period before ${periodText(report.prior)}`,
            ]}
            changed={changed}
          />
          <ReportResults
            title="Sale by party"
            titleRef={heading}
            status={busy ? 'Loading parties…' : null}
            rowsLabel="Customer value results"
            below={
              <>
                {!report.rows.length && (
                  <p className="report-empty">
                    No party matches these filters.
                  </p>
                )}
                <p className="report-note">
                  Biggest sale in this period comes first. Only bills saved from{' '}
                  {displayDate(report.historyFrom)} to{' '}
                  {displayDate(report.current.toDate)} are used; a party with no
                  bill in these dates is not listed.{' '}
                  {oldRecordsText(report.importCutoff)}
                  {report.comparisonMayBeIncomplete &&
                    ' The period before starts earlier than that day, so its sale may not be complete. “Buying less” and “Not buying now” are not shown.'}
                </p>
                <details className="report-note">
                  <summary>What the customer types mean</summary>
                  <ul>
                    <li>
                      <strong>Big buyer:</strong> in the top 20% of parties by
                      sale in this period. At least 5 parties must have a sale.{' '}
                      {report.highValueThresholdPaise === null
                        ? 'No party is a big buyer in these dates.'
                        : `Here it starts at ${money(report.highValueThresholdPaise)}.`}
                    </li>
                    <li>
                      <strong>Buys often:</strong> bought on 4 or more days in
                      this period.
                    </li>
                    <li>
                      <strong>New:</strong> the first saved bill is in this
                      period.
                    </li>
                    <li>
                      <strong>Buying less:</strong> sale is lower by 20% or more
                      than in the period before, when the party bought on 2 or
                      more days.
                    </li>
                    <li>
                      <strong>Not buying now:</strong> nothing bought in this
                      period, for longer than the party ever waited before. It
                      needs 4 or more buying days with regular gaps.
                    </li>
                  </ul>
                </details>
                <ReportPages
                  offset={applied.offset}
                  total={report.totalRows}
                  noun="parties"
                  disabled={busy || changed}
                  onOffset={page}
                />
              </>
            }
          >
            {report.rows.length > 0 && (
              <ListTable
                name="Best customers"
                ref={table}
                className="report-table report-table--wide bill-table"
                onKeyDown={registerRowKeys(table)}
              >
                <caption className="sr-only">
                  Sale to each party in this period and in the period before
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Party</th>
                    <th scope="col">Last bill</th>
                    <th scope="col">Type</th>
                    <th scope="col" className="text-right">
                      Sale, this period
                    </th>
                    <th scope="col" className="text-right">
                      Sale, period before
                    </th>
                    <th scope="col" className="text-right">
                      Change
                    </th>
                    <th scope="col" className="text-right">
                      Bills, now / before
                    </th>
                    <th scope="col" className="text-right">
                      Buying days, now / before
                    </th>
                    <th scope="col">First bill</th>
                    <th scope="col">Usual gap</th>
                  </tr>
                </thead>
                <tbody>
                  {report.rows.map((row) => (
                    <tr key={row.partyId}>
                      <td className="report-name">{row.partyName}</td>
                      <td>
                        <TipsBill
                          row
                          bill={{
                            id: row.lastInvoiceId,
                            number: row.lastInvoiceNumber,
                          }}
                          disabled={busy || changed}
                          onOpen={onOpenInvoice}
                        />
                        <small>
                          {displayDate(row.lastPurchaseDate)} ·{' '}
                          {countLabel(row.daysSince, 'day')} ago
                        </small>
                      </td>
                      <td className="report-name">
                        {row.signals
                          .map((signal) => labels[signal])
                          .join(', ') || '—'}
                      </td>
                      <td className="sales-money">
                        {money(row.current.netPaise)}
                      </td>
                      <td className="sales-money">
                        {money(row.prior.netPaise)}
                      </td>
                      <td className="sales-money">
                        <small>
                          {row.changePercent === null
                            ? 'No sale before'
                            : `${row.changePercent}%`}
                        </small>
                        {money(row.changePaise)}
                      </td>
                      <td className="sales-money">
                        {row.current.invoiceCount} / {row.prior.invoiceCount}
                      </td>
                      <td className="sales-money">
                        {row.current.purchaseDays} / {row.prior.purchaseDays}
                      </td>
                      <td>{displayDate(row.firstObservedDate)}</td>
                      <td>
                        {row.cadenceSupported
                          ? `${row.gaps.medianDays} days (${row.gaps.minDays} to ${row.gaps.maxDays})`
                          : row.gaps.medianDays === null
                            ? 'Too few bills'
                            : 'Not regular'}
                        <small>
                          {countLabel(row.historyPurchaseDays, 'buying day')}
                        </small>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </ListTable>
            )}
          </ReportResults>
        </>
      )}
    </ReportPage>
  );
}
