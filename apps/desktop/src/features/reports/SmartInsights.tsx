import { useEffect, useState } from 'react';
import type {
  BillingApi,
  DashboardProjection,
  ItemSalesRow,
  Party,
} from '../../../../../packages/contracts';
import { Button } from '../../components/FormControls';
import { ListTable } from '../../components/register/ListTable';
import { ErrorBanner } from '../../components/ui';
import {
  errorMessage,
  displayDate,
  money,
  todayInIndia,
} from '../../lib/money';
import { completeReport } from './reportExport';
import { priorityDues, type PriorityDue } from './insightMetrics';
import {
  datesText,
  ReportCards,
  ReportPage,
  ReportResults,
  ReportShowing,
} from './ReportParts';
import { ReportHeading } from './ReportTable';
import { countLabel } from './stockPurchaseReportModel';

const DUES_SHOWN = 12;
const ITEMS_SHOWN = 10;

function minusDays(date: string, days: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

function quantity(value: bigint) {
  const whole = value / 1000000n;
  const decimal = String(value % 1000000n)
    .padStart(6, '0')
    .replace(/0+$/, '');
  return decimal ? `${whole}.${decimal}` : String(whole);
}

function trend(data: DashboardProjection) {
  const before = BigInt(data.comparison?.baseline.salesPaise ?? '0');
  const now = BigInt(data.salesPaise);
  if (!data.comparison) return 'Not available';
  if (before === 0n) return now === 0n ? 'No change' : 'New sale';
  const diff = ((now - before) * 10000n) / before;
  const sign = diff > 0n ? '+' : '';
  return `${sign}${diff / 100n}%`;
}

export function SmartInsights({
  api,
  parties,
}: {
  api: BillingApi;
  parties: Party[];
}) {
  const [period, setPeriod] = useState<7 | 30>(7);
  const [showAllItems, setShowAllItems] = useState(false);
  const [result, setResult] = useState<{
    weekly: DashboardProjection;
    monthly: DashboardProjection;
    items: ItemSalesRow[];
    dues: PriorityDue[];
    excludedUnresolvedLines: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let alive = true;
    const today = todayInIndia();
    const seven = minusDays(today, 6);
    const thirty = minusDays(today, 29);
    setLoading(true);
    setResult(null);
    setShowAllItems(false);
    setError(null);
    void (async () => {
      const [weekly, monthly, receivables, ranked] = await Promise.all([
        api.dashboard(
          { fromDate: seven, toDate: today },
          { fromDate: minusDays(today, 13), toDate: minusDays(today, 7) },
        ),
        api.dashboard(
          { fromDate: thirty, toDate: today },
          { fromDate: minusDays(today, 59), toDate: minusDays(today, 30) },
        ),
        completeReport(api, {
          kind: 'RECEIVABLES',
          partyId: null,
          fromDate: null,
          toDate: null,
          asOfDate: today,
          offset: 0,
          limit: 200,
        }),
        api.topSellingItems(today),
      ]);
      if (!alive) return;
      setResult({
        weekly,
        monthly,
        items: ranked.items,
        excludedUnresolvedLines: ranked.excludedUnresolvedLines,
        dues: priorityDues(parties, receivables.rows, today),
      });
    })()
      .catch((reason) => {
        if (alive) setError(errorMessage(reason));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [api, parties, reload]);
  const data = period === 7 ? result?.weekly : result?.monthly;
  const items = result?.items ?? [];
  const dues = result?.dues ?? [];
  return (
    <ReportPage label="Smart Insights and Reports">
      <ReportHeading
        work="tips"
        chip="BUSINESS TIPS"
        title="Business Summary"
        note="Sale, money received, dues and top items from the bills saved on this computer."
      >
        <Button disabled={loading} onClick={() => setReload((n) => n + 1)}>
          Refresh
        </Button>
      </ReportHeading>
      <div className="report-filter-row" role="group" aria-label="Sales period">
        {([7, 30] as const).map((days) => (
          <Button
            key={days}
            aria-pressed={period === days}
            onClick={() => setPeriod(days)}
          >
            Last {days} days
          </Button>
        ))}
      </div>
      <ErrorBanner message={error} />
      {loading && <p role="status">Loading report…</p>}
      {result && data && (
        <>
          <ReportShowing
            label="Applied filters"
            parts={[
              'All parties',
              datesText(data.period.fromDate, data.period.toDate),
            ]}
            changed={false}
          />
          <ReportCards
            label="Business totals"
            cards={[
              {
                label: 'Sale',
                value: money(data.salesPaise),
                note: countLabel(data.invoiceCount, 'bill'),
              },
              {
                label: 'Change in sale',
                value: trend(data),
                note: `Against the ${period} days before`,
              },
              {
                label: 'Money received',
                value: money(data.paymentsReceivedPaise),
                note: 'After reversed receipts',
                tone: 'credit',
              },
              {
                label: 'To receive',
                value: money(data.outstandingPaise),
                note: `On ${displayDate(data.period.toDate)}`,
                tone: 'closing',
              },
            ]}
          />
          <ReportResults
            title="Ask these parties for payment first"
            rowsLabel="Priority collections records"
            below={
              <>
                {!dues.length && (
                  <p className="report-empty">
                    No due is late, and none is ₹10,000 or more.
                  </p>
                )}
                <p className="report-note">
                  Dues that are late, or ₹10,000 or more.
                  {dues.length > DUES_SHOWN &&
                    ` The first ${DUES_SHOWN} of ${dues.length} parties are shown.`}
                </p>
              </>
            }
          >
            {dues.length > 0 && (
              <ListTable
                name="Ask for payment"
                className="report-table bill-table"
              >
                <caption className="sr-only">
                  Parties to ask for payment first
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Party</th>
                    <th scope="col" className="text-right">
                      To receive
                    </th>
                    <th scope="col" className="text-right">
                      Late
                    </th>
                    <th scope="col">Why</th>
                  </tr>
                </thead>
                <tbody>
                  {dues
                    .slice(0, DUES_SHOWN)
                    .map(({ party, overduePaise, highBalance }) => (
                      <tr key={party.id}>
                        <td className="report-name">{party.name}</td>
                        <td className="sales-money">
                          {money(party.outstandingPaise)}
                        </td>
                        <td className="sales-money">
                          {money(overduePaise.toString())}
                        </td>
                        <td>
                          {overduePaise > 0n
                            ? 'Late bill'
                            : highBalance
                              ? 'Big due'
                              : ''}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </ListTable>
            )}
          </ReportResults>
          <ReportResults
            title="Top selling items"
            rowsLabel="Top selling items records"
            actions={
              items.length > ITEMS_SHOWN && (
                <Button onClick={() => setShowAllItems((current) => !current)}>
                  {showAllItems
                    ? `Show top ${ITEMS_SHOWN} only`
                    : `Show all ${items.length} items`}
                </Button>
              )
            }
            below={
              <>
                {!items.length && (
                  <p className="report-empty">
                    No item was sold in the last 30 days.
                  </p>
                )}
                <p className="report-note">
                  Quantity and amount before bill discount, from saved bills.
                  This is not stock and not profit.
                  {result.excludedUnresolvedLines > 0 &&
                    ` Left out: ${countLabel(result.excludedUnresolvedLines, 'old bill line')} without a matched item.`}
                </p>
              </>
            }
          >
            {items.length > 0 && (
              <ListTable name="Top items" className="report-table bill-table">
                <caption className="sr-only">
                  Items sold in the last 7 and 30 days
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Item</th>
                    <th scope="col" className="text-right">
                      Qty, 7 days
                    </th>
                    <th scope="col" className="text-right">
                      Qty, 30 days
                    </th>
                    <th scope="col" className="text-right">
                      Amount, 7 days
                    </th>
                    <th scope="col" className="text-right">
                      Amount, 30 days
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {(showAllItems ? items : items.slice(0, ITEMS_SHOWN)).map(
                    (item) => (
                      <tr key={item.id}>
                        <td className="report-name">
                          {item.name} · {item.unit}
                        </td>
                        <td className="sales-money">
                          {quantity(BigInt(item.qty7))}
                        </td>
                        <td className="sales-money">
                          {quantity(BigInt(item.qty30))}
                        </td>
                        <td className="sales-money">
                          {money(item.amount7.toString())}
                        </td>
                        <td className="sales-money">
                          {money(item.amount30.toString())}
                        </td>
                      </tr>
                    ),
                  )}
                </tbody>
              </ListTable>
            )}
          </ReportResults>
        </>
      )}
    </ReportPage>
  );
}
