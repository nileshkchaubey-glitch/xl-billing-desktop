import { useEffect, useState } from 'react';
import type { BillingApi, Party } from '../../../../../packages/contracts';
import { RegisterTotalRow } from '../../components/register/RegisterTotalRow';
import { ListTable } from '../../components/register/ListTable';
import { ErrorBanner } from '../../components/ui';
import {
  displayDate,
  errorMessage,
  money,
  todayInIndia,
} from '../../lib/money';
import { dailyCollection, type CollectionSummary } from './dailyCollection';
import {
  datesText,
  ReportCards,
  ReportDates,
  ReportFilters,
  ReportPage,
  ReportPartyField,
  ReportResults,
  ReportShowing,
  without,
  type FilterProblems,
} from './ReportParts';
import { ReportHeading } from './ReportTable';
import { countLabel } from './stockPurchaseReportModel';

const methods = ['Cash', 'UPI', 'Bank', 'Other'] as const;

interface AppliedDates {
  fromDate: string;
  toDate: string;
  partyId: string | null;
}

export function DailyCollections({
  api,
  parties,
}: {
  api: BillingApi;
  parties: Party[];
}) {
  const today = todayInIndia();
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [partyId, setPartyId] = useState('');
  const [applied, setApplied] = useState<AppliedDates>(() => ({
    fromDate: today,
    toDate: today,
    partyId: null,
  }));
  const [summary, setSummary] = useState<CollectionSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [problems, setProblems] = useState<FilterProblems>({});

  const filtersChanged =
    fromDate !== applied.fromDate ||
    toDate !== applied.toDate ||
    (partyId || null) !== applied.partyId;
  const appliedParty = applied.partyId
    ? (parties.find((party) => party.id === applied.partyId)?.name ??
      'Selected party')
    : 'All parties';

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setSummary(null);
    void dailyCollection(api, applied)
      .then((result) => {
        if (active) setSummary(result);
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
  }, [api, applied]);

  return (
    <ReportPage label="Daily collection summary">
      <ReportHeading
        work="payment-in"
        chip="PAYMENT-IN"
        title="Daily Cash Collection"
        note="Money received, by receipt date. Reversed receipts are left out."
      />
      <ReportFilters
        loading={loading}
        problems={problems}
        onRun={() => {
          if (!fromDate || !toDate || fromDate > toDate) {
            setProblems({ dates: 'From date must be on or before To date.' });
            return;
          }
          setProblems({});
          setApplied({ fromDate, toDate, partyId: partyId || null });
        }}
      >
        <ReportPartyField
          parties={parties}
          value={partyId}
          onChange={setPartyId}
        />
        <ReportDates
          from={fromDate}
          to={toDate}
          needed
          problem={problems.dates}
          onChange={(range) => {
            setFromDate(range.fromDate);
            setToDate(range.toDate);
            setProblems(without('dates'));
          }}
        />
      </ReportFilters>
      <ErrorBanner message={error} />
      <ReportShowing
        label="Applied collection filters"
        parts={[appliedParty, datesText(applied.fromDate, applied.toDate)]}
        changed={filtersChanged}
      />
      {summary && (
        <ReportCards
          label="Collections by payment method"
          cards={[
            {
              label: 'Total received',
              value: money(summary.totals.total.toString()),
              tone: 'credit',
            },
            ...methods.map((method) => ({
              label: method,
              value: money(summary.totals[method].toString()),
            })),
          ]}
        />
      )}
      <ReportResults
        title="Day by day"
        status={loading ? 'Loading daily collection…' : null}
        rowsLabel="Daily collection table"
        below={
          summary && (
            <>
              {!summary.days.length && (
                <p className="report-empty">No receipts in these dates.</p>
              )}
              <p className="report-note">
                {countLabel(summary.totals.activeCount, 'receipt')} counted.{' '}
                {countLabel(summary.totals.reversedCount, 'reversed receipt')}{' '}
                left out ({money(summary.totals.reversed.toString())}). A
                reversed receipt shows on its own receipt date; it is not cash
                given back. This is a list of receipts, not a bank check.
              </p>
            </>
          )
        }
      >
        {summary && summary.days.length > 0 && (
          <ListTable
            name="Daily collection"
            className="report-table bill-table"
          >
            <caption className="sr-only">
              Money received each day by method
            </caption>
            <thead>
              <tr>
                <th scope="col">Date</th>
                {methods.map((method) => (
                  <th scope="col" className="text-right" key={method}>
                    {method}
                  </th>
                ))}
                <th scope="col" className="text-right">
                  Total received
                </th>
                <th scope="col" className="text-right">
                  Reversed (left out)
                </th>
              </tr>
            </thead>
            <tbody>
              {summary.days.map((day) => (
                <tr key={day.date}>
                  <td>{displayDate(day.date)}</td>
                  {methods.map((method) => (
                    <td className="sales-money" key={method}>
                      {money(day[method].toString())}
                    </td>
                  ))}
                  <td className="sales-money report-balance">
                    {money(day.total.toString())}
                  </td>
                  <td className="sales-money">
                    {money(day.reversed.toString())}
                  </td>
                </tr>
              ))}
            </tbody>
            <RegisterTotalRow
              label={`Total (${countLabel(summary.days.length, 'day')})`}
              cells={[
                ...methods.map((method) => ({
                  key: method,
                  numeric: true,
                  content: money(summary.totals[method].toString()),
                })),
                {
                  key: 'total',
                  numeric: true,
                  content: money(summary.totals.total.toString()),
                },
                {
                  key: 'reversed',
                  numeric: true,
                  content: money(summary.totals.reversed.toString()),
                },
              ]}
            />
          </ListTable>
        )}
      </ReportResults>
    </ReportPage>
  );
}
