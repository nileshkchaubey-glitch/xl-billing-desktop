import { useState, useRef } from 'react';
import type {
  BillingApi,
  Party,
  ReorderFilter,
  ReorderReport,
} from '../../../../../packages/contracts';
import { Select } from '../../components/FormControls';
import { ListTable } from '../../components/register/ListTable';
import {
  registerRowKeys,
  ROW_FOCUS,
} from '../../components/register/rowKeyboard';
import { StatusBadge } from '../../components/StatusBadge';
import { ErrorBanner, Field } from '../../components/ui';
import { displayDate, errorMessage, todayInIndia } from '../../lib/money';
import {
  datesText,
  ReportAsOf,
  ReportCards,
  ReportFilters,
  ReportPage,
  ReportPages,
  ReportPartyField,
  ReportResults,
  ReportShowing,
} from './ReportParts';
import { ReportHeading } from './ReportTable';
import { countLabel } from './stockPurchaseReportModel';
import { RESULTS_CHANGED, TipsBill } from './TipsParts';

const LIMIT = 50;
const statuses = {
  LATE: ['Late', 'due'],
  DUE_SOON: ['Due soon', 'part'],
  NOT_DUE: ['Not due', 'off'],
  HISTORY_ONLY: ['No pattern', 'off'],
} as const;

// Rust sends one of these; the screen says it in simple words.
const reasons: Record<string, string> = {
  'Unresolved imported lines affect this Party; alerts withheld.':
    'Some old bill lines of this party have no matched item.',
  'At least four distinct purchase dates are needed.':
    'It needs 4 or more buying days.',
  'Observed purchase intervals are irregular.': 'The gaps are not regular.',
  'Based on median gap between distinct observed purchase days.':
    'From the usual gap between buying days.',
};

function StatusText({ status }: { status: keyof typeof statuses }) {
  const [text, tone] = statuses[status];
  return <StatusBadge tone={tone}>{text}</StatusBadge>;
}

export function ReorderOpportunities({
  api,
  parties,
  onOpenInvoice,
}: {
  api: BillingApi;
  parties: Party[];
  onOpenInvoice?: (id: string) => void;
}) {
  const [through, setThrough] = useState(todayInIndia);
  const [historyDays, setHistoryDays] = useState(365);
  const [partyId, setPartyId] = useState('');
  const [followUpOnly, setFollowUpOnly] = useState(false);
  const [applied, setApplied] = useState<ReorderFilter | null>(null);
  const [report, setReport] = useState<ReorderReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const table = useRef<HTMLTableElement>(null);
  const changed =
    applied !== null &&
    (applied.through !== through ||
      applied.historyDays !== historyDays ||
      (applied.partyId ?? '') !== partyId ||
      !!applied.followUpOnly !== followUpOnly);
  async function run(
    offset = 0,
    token: string | null = null,
    scope = { partyId, followUpOnly },
  ) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    setReport(null);
    const f: ReorderFilter = {
      through,
      historyDays,
      partyId: scope.partyId || null,
      followUpOnly: scope.followUpOnly,
      offset,
      limit: LIMIT,
      expectedDatasetToken: token,
    };
    setApplied(f);
    try {
      const result = await api.reorderOpportunities(f);
      if (
        result.through !== f.through ||
        !result.datasetToken ||
        (token && result.datasetToken !== token) ||
        (f.followUpOnly ? result.followUps.length : result.rows.length) !==
          Math.min(f.limit, Math.max(0, result.totalRows - f.offset))
      )
        throw new Error(RESULTS_CHANGED);
      setReport(result);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const locked = busy || changed;
  function goToPage(offset: number) {
    if (!report || locked) return;
    heading.current?.focus();
    void run(offset, report.datasetToken);
  }
  return (
    <ReportPage label="Smart reorder opportunities">
      <ReportHeading
        work="tips"
        chip="BUSINESS TIPS"
        title="Items to order again"
        note="Parties that usually buy again by now, from saved bills. This is a guess, not an order. It needs 4 or more buying days with regular gaps."
      />
      <ReportFilters loading={busy} onRun={() => void run()}>
        <ReportPartyField
          parties={parties}
          value={partyId}
          disabled={busy}
          onChange={setPartyId}
        />
        <Field label="Show">
          <Select
            disabled={busy}
            value={followUpOnly ? 'follow-up' : 'signals'}
            onChange={(e) => setFollowUpOnly(e.target.value === 'follow-up')}
          >
            <option value="signals">Each item</option>
            <option value="follow-up">Parties to call</option>
          </Select>
        </Field>
        <ReportAsOf value={through} disabled={busy} onChange={setThrough} />
        <Field label="Days to look back">
          <Select
            disabled={busy}
            value={historyDays}
            onChange={(e) => setHistoryDays(Number(e.target.value))}
          >
            <option value={90}>90 days</option>
            <option value={180}>180 days</option>
            <option value={365}>365 days</option>
          </Select>
        </Field>
      </ReportFilters>
      <ErrorBanner message={error} />
      {report && applied && (
        <>
          <ReportShowing
            label="Applied filters"
            parts={[
              applied.partyId
                ? (parties.find((p) => p.id === applied.partyId)?.name ??
                  'Selected party')
                : 'All parties',
              applied.followUpOnly ? 'Parties to call' : 'Each item',
              datesText(report.fromDate, report.through),
            ]}
            changed={changed}
          />
          <ReportCards
            label="Reorder totals"
            cards={[
              { label: 'Parties to call', value: report.followUpParties },
              { label: 'Late parties', value: report.lateParties },
              { label: 'Late items', value: report.lateItems },
              { label: 'Due soon', value: report.dueSoon },
            ]}
          />
          <ReportResults
            title={applied.followUpOnly ? 'Parties to call' : 'Items'}
            titleRef={heading}
            rowsLabel="Purchase signals"
            below={
              <>
                {report.totalRows === 0 && (
                  <p className="report-empty">
                    {applied.followUpOnly
                      ? 'No party is late or due soon.'
                      : 'No matched sale in these dates.'}
                  </p>
                )}
                <p className="report-note">
                  Late ones come first.
                  {report.excludedUnresolvedLines > 0 &&
                    ` Old bill lines without a matched item in these dates: ${report.excludedUnresolvedLines} (${report.scopedUnresolvedLines} for this choice). Parties with such lines: ${report.incompleteParties}. Lines without a party: ${report.unattributedLines}. These parties are not marked late or due soon; if a line has no party, no party is marked.`}
                </p>
                <ReportPages
                  offset={applied.offset}
                  total={report.totalRows}
                  noun={applied.followUpOnly ? 'parties' : 'rows'}
                  disabled={locked}
                  onOffset={goToPage}
                />
              </>
            }
          >
            {report.totalRows > 0 && (
              <ListTable
                key={applied.followUpOnly ? 'parties' : 'items'}
                name={`Items to order again, ${applied.followUpOnly ? 'parties' : 'items'}`}
                ref={table}
                className="report-table report-table--wide bill-table"
                onKeyDown={registerRowKeys(table)}
              >
                <caption className="sr-only">
                  {applied.followUpOnly
                    ? 'Parties that are late or due soon to buy again'
                    : 'Items and when each party usually buys them again'}
                </caption>
                {applied.followUpOnly ? (
                  <>
                    <thead>
                      <tr>
                        <th scope="col">Party</th>
                        <th scope="col">Status</th>
                        <th scope="col">Last bill</th>
                        <th scope="col" className="text-right">
                          Late items
                        </th>
                        <th scope="col" className="text-right">
                          Due soon items
                        </th>
                        <th scope="col" className="text-right">
                          Most days late
                        </th>
                        <th scope="col">Items to ask about</th>
                        <th scope="col">
                          <span className="sr-only">Open</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.followUps.map((group) => {
                        const more =
                          group.overdueItems +
                          group.dueSoonItems -
                          group.previewItems.length;
                        return (
                          <tr key={group.party.partyId}>
                            <td className="report-name">
                              {group.party.partyName}
                            </td>
                            <td>
                              <StatusText status={group.party.status} />
                            </td>
                            <td>
                              {displayDate(group.party.lastPurchaseDate)}
                              <small>
                                {countLabel(group.party.daysSince, 'day')} ago
                              </small>
                            </td>
                            <td className="sales-money">
                              {group.overdueItems}
                            </td>
                            <td className="sales-money">
                              {group.dueSoonItems}
                            </td>
                            <td className="sales-money">{group.maxDaysLate}</td>
                            <td className="report-name">
                              {group.previewItems.map((row, index) => (
                                <span
                                  key={JSON.stringify([row.itemId, row.unit])}
                                >
                                  {index > 0 && ', '}
                                  {row.itemName} / {row.unit} ·{' '}
                                  {statuses[row.status][0]}
                                  {row.status === 'LATE' &&
                                    ` (${countLabel(row.daysLate ?? 0, 'day')})`}
                                </span>
                              ))}
                              {more > 0 && <small>+{more} more</small>}
                              {!group.previewItems.length &&
                                'No single item is due'}
                            </td>
                            <td>
                              <button
                                type="button"
                                className="invoice-link"
                                {...{ [ROW_FOCUS]: '' }}
                                aria-label={`See items of ${group.party.partyName}`}
                                disabled={locked}
                                onClick={() => {
                                  setPartyId(group.party.partyId);
                                  setFollowUpOnly(false);
                                  void run(0, null, {
                                    partyId: group.party.partyId,
                                    followUpOnly: false,
                                  });
                                }}
                              >
                                See items
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </>
                ) : (
                  <>
                    <thead>
                      <tr>
                        <th scope="col">Party</th>
                        <th scope="col">Item / unit</th>
                        <th scope="col">Status</th>
                        <th scope="col">Last bill</th>
                        <th scope="col" className="text-right">
                          Buying days / bills
                        </th>
                        <th scope="col">Usual gap</th>
                        <th scope="col">May buy on</th>
                        <th scope="col" className="text-right">
                          Days late
                        </th>
                        <th scope="col">Why</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.rows.map((row) => (
                        <tr
                          key={JSON.stringify([
                            row.partyId,
                            row.itemId,
                            row.unit,
                          ])}
                        >
                          <td className="report-name">{row.partyName}</td>
                          <td className="report-name">
                            {row.itemName
                              ? `${row.itemName} / ${row.unit}`
                              : 'All items'}
                          </td>
                          <td>
                            <StatusText status={row.status} />
                          </td>
                          <td>
                            <TipsBill
                              row
                              bill={{
                                id: row.lastInvoiceId,
                                number: row.lastInvoiceNumber,
                                date: row.lastPurchaseDate,
                              }}
                              disabled={locked}
                              onOpen={onOpenInvoice}
                            />
                            <small>
                              {countLabel(row.daysSince, 'day')} ago
                            </small>
                          </td>
                          <td className="sales-money">
                            {row.purchaseDays} / {row.invoiceCount}
                          </td>
                          <td>
                            {row.medianGapDays === null
                              ? '—'
                              : `${row.medianGapDays} days (${row.minGapDays} to ${row.maxGapDays})`}
                          </td>
                          <td>
                            {row.estimatedNextDate
                              ? displayDate(row.estimatedNextDate)
                              : '—'}
                          </td>
                          <td className="sales-money">{row.daysLate ?? '—'}</td>
                          <td className="report-name">
                            {reasons[row.reason] ?? row.reason}
                            {row.partyBoughtSinceItem &&
                              ' The party bought other items after this.'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </>
                )}
              </ListTable>
            )}
          </ReportResults>
        </>
      )}
    </ReportPage>
  );
}
