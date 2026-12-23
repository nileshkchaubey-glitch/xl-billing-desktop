import { useRef, useState } from 'react';
import type {
  BillingApi,
  DemandTrendsFilter,
  DemandTrendsPeriod,
  DemandTrendsReport,
  Item,
  Party,
} from '../../../../../packages/contracts';
import { Input } from '../../components/FormControls';
import { ListTable } from '../../components/register/ListTable';
import { registerRowKeys } from '../../components/register/rowKeyboard';
import { ErrorBanner, Field } from '../../components/ui';
import { errorMessage, money, todayInIndia } from '../../lib/money';
import { savedQuantity } from './reportFilters';
import {
  datesText,
  ReportAsOf,
  ReportFilters,
  ReportItemField,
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
type Scope = Pick<
  DemandTrendsFilter,
  'through' | 'periodDays' | 'itemId' | 'partyId'
>;
type InvoiceAction = (id: string) => void;

const trends = {
  NO_PRIOR_PURCHASES: 'Not sold before',
  HIGHER: 'More than before',
  LOWER: 'Less than before',
  UNCHANGED: 'Same as before',
};

/** How many bills and days one period has, with its last bill. */
function PeriodBills({
  period,
  incomplete,
  row,
  disabled,
  onOpenInvoice,
}: {
  period: DemandTrendsPeriod;
  incomplete: boolean;
  row?: boolean;
  disabled: boolean;
  onOpenInvoice?: InvoiceAction;
}) {
  if (!period.latestInvoice)
    return incomplete ? 'No bill found, may be missing' : 'No bills';
  return (
    <>
      <TipsBill
        row={row}
        bill={period.latestInvoice}
        disabled={disabled}
        onOpen={onOpenInvoice}
      />
      <small>
        {countLabel(period.invoiceCount, 'bill')} on{' '}
        {countLabel(period.purchaseDays, 'day')}
      </small>
    </>
  );
}

export function DemandTrends({
  api,
  items,
  parties,
  onOpenInvoice,
}: {
  api: BillingApi;
  items: Item[];
  parties: Party[];
  onOpenInvoice?: InvoiceAction;
}) {
  const [draft, setDraft] = useState<Scope>(() => ({
    through: todayInIndia(),
    periodDays: 90,
    itemId: null,
    partyId: null,
  }));
  const [result, setResult] = useState<{
    scope: Scope;
    label: string;
    offset: number;
    data: DemandTrendsReport;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const table = useRef<HTMLTableElement>(null);
  const changed =
    result !== null &&
    (draft.through !== result.scope.through ||
      draft.periodDays !== result.scope.periodDays ||
      draft.itemId !== result.scope.itemId ||
      draft.partyId !== result.scope.partyId);

  async function run(
    scope: Scope,
    offset = 0,
    applied?: NonNullable<typeof result>,
  ) {
    if (request.current) return;
    request.current = true;
    setBusy(true);
    setError(null);
    const itemLabel = scope.itemId
      ? (items.find((item) => item.id === scope.itemId)?.name ??
        'Selected item')
      : 'All items';
    const partyLabel = scope.partyId
      ? (parties.find((party) => party.id === scope.partyId)?.name ??
        'Selected party')
      : 'All parties';
    try {
      const data = await api.demandTrends({
        ...scope,
        offset,
        limit: PAGE_SIZE,
        expectedDatasetToken: applied?.data.datasetToken ?? null,
      });
      if (
        !data.datasetToken ||
        data.current.toDate !== scope.through ||
        data.itemId !== scope.itemId ||
        data.partyId !== scope.partyId ||
        data.rows.length !== Math.min(PAGE_SIZE, data.totalRows - offset) ||
        (applied &&
          (data.datasetToken !== applied.data.datasetToken ||
            data.totalRows !== applied.data.totalRows ||
            data.current.fromDate !== applied.data.current.fromDate ||
            data.prior.fromDate !== applied.data.prior.fromDate ||
            data.prior.toDate !== applied.data.prior.toDate))
      ) {
        throw new Error(RESULTS_CHANGED);
      }
      setResult({
        scope,
        offset,
        label: applied?.label ?? itemLabel + ' · ' + partyLabel,
        data,
      });
    } catch (cause) {
      setResult(null);
      setError(errorMessage(cause));
    } finally {
      request.current = false;
      setBusy(false);
    }
  }

  function goToPage(offset: number) {
    if (!result || changed) return;
    heading.current?.focus();
    void run(result.scope, offset, result);
  }

  const coverage = result?.data.coverage;
  const incomplete = Boolean(
    coverage &&
    (coverage.startsBeforeCutoff ||
      coverage.unresolvedImportedLines ||
      coverage.headerOnlyImports ||
      coverage.unattributedLines),
  );
  const locked = busy || changed;
  const data = result?.data;
  return (
    <ReportPage label="Demand trends and ranking">
      <ReportHeading
        work="tips"
        chip="BUSINESS TIPS"
        title="Top Selling Items"
        note="Quantity and amount of each item in two periods of the same length. Amounts are before bill discount; this is not stock and not profit."
      />
      <ReportFilters loading={busy} onRun={() => void run(draft)}>
        <ReportItemField
          items={items}
          value={draft.itemId ?? ''}
          disabled={busy}
          onChange={(id) => setDraft({ ...draft, itemId: id || null })}
        />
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
        <Field label="Days in each period" hint="1 to 183">
          <Input
            type="number"
            required
            min={1}
            max={183}
            value={draft.periodDays || ''}
            disabled={busy}
            onChange={(event) =>
              setDraft({ ...draft, periodDays: Number(event.target.value) })
            }
          />
        </Field>
      </ReportFilters>
      <ErrorBanner message={error} />
      {result && data && coverage && (
        <>
          <ReportShowing
            label="Applied filters"
            parts={[
              result.label,
              `This period ${datesText(data.current.fromDate, data.current.toDate)}`,
              `Period before ${datesText(data.prior.fromDate, data.prior.toDate)}`,
            ]}
            changed={changed}
          />
          <ReportResults
            title="Sale by item"
            titleRef={heading}
            status={busy ? 'Loading items…' : null}
            rowsLabel="Demand ranking results"
            below={
              <>
                {!data.rows.length && (
                  <p className="report-empty">
                    {incomplete
                      ? 'No matched sale found. Some old bills may be missing.'
                      : 'Nothing was sold in these two periods.'}
                  </p>
                )}
                <p className="report-note">
                  Biggest amount in this period comes first. A % shows only when
                  there was a sale before.{' '}
                  {oldRecordsText(coverage.importCutoff)}
                  {coverage.startsBeforeCutoff &&
                    ' The period before starts earlier than that day.'}
                  {coverage.unresolvedImportedLines > 0 &&
                    ` ${countLabel(coverage.unresolvedImportedLines, 'old bill line')} without a matched item.`}
                  {coverage.headerOnlyImports > 0 &&
                    ` ${countLabel(coverage.headerOnlyImports, 'old bill')} without lines.`}
                  {coverage.unattributedLines > 0 &&
                    ` ${countLabel(coverage.unattributedLines, 'line')} without a party.`}
                  {incomplete &&
                    ' So these numbers may not be complete, and “More than before” or “Less than before” is not shown.'}
                </p>
                <ReportPages
                  offset={result.offset}
                  total={data.totalRows}
                  noun="items"
                  disabled={locked}
                  onOffset={goToPage}
                />
              </>
            }
          >
            {data.rows.length > 0 && (
              <ListTable
                name="Top selling items"
                ref={table}
                className="report-table report-table--wide bill-table"
                onKeyDown={registerRowKeys(table)}
              >
                <caption className="sr-only">
                  Quantity and amount of each item in this period and before
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Item</th>
                    <th scope="col" className="text-right">
                      Rank
                    </th>
                    <th scope="col">Unit</th>
                    <th scope="col" className="text-right">
                      Qty, this period
                    </th>
                    <th scope="col" className="text-right">
                      Qty, before
                    </th>
                    <th scope="col" className="text-right">
                      Qty change
                    </th>
                    <th scope="col" className="text-right">
                      Amount, this period
                    </th>
                    <th scope="col" className="text-right">
                      Amount, before
                    </th>
                    <th scope="col" className="text-right">
                      Amount change
                    </th>
                    <th scope="col">Last bill, this period</th>
                    <th scope="col">Last bill, before</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row, index) => (
                    <tr key={JSON.stringify([row.itemId, row.unit])}>
                      <td className="report-name">{row.itemName}</td>
                      <td className="sales-money">
                        {result.offset + index + 1}
                      </td>
                      <td>{row.unit}</td>
                      <td className="sales-money">
                        {savedQuantity(row.current.quantityMicroUnits)}
                      </td>
                      <td className="sales-money">
                        {savedQuantity(row.prior.quantityMicroUnits)}
                      </td>
                      <td className="sales-money">
                        {row.quantityTrend && !incomplete && (
                          <small>{trends[row.quantityTrend]}</small>
                        )}
                        {savedQuantity(row.quantityChange.absolute)}
                        {row.quantityChange.percent !== null &&
                          ` (${row.quantityChange.percent}%)`}
                      </td>
                      <td className="sales-money">
                        {money(row.current.lineValuePaise)}
                      </td>
                      <td className="sales-money">
                        {money(row.prior.lineValuePaise)}
                      </td>
                      <td className="sales-money">
                        {money(row.valueChange.absolute)}
                        {row.valueChange.percent !== null &&
                          ` (${row.valueChange.percent}%)`}
                      </td>
                      <td>
                        <PeriodBills
                          row
                          period={row.current}
                          incomplete={incomplete}
                          disabled={locked}
                          onOpenInvoice={onOpenInvoice}
                        />
                      </td>
                      <td>
                        <PeriodBills
                          period={row.prior}
                          incomplete={incomplete}
                          disabled={locked}
                          onOpenInvoice={onOpenInvoice}
                        />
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
