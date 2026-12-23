import { useRef, useState } from 'react';
import type {
  BillingApi,
  CrossSellFilter,
  CrossSellReport,
  Party,
} from '../../../../../packages/contracts';
import { Input } from '../../components/FormControls';
import { ListTable } from '../../components/register/ListTable';
import { registerRowKeys } from '../../components/register/rowKeyboard';
import { ErrorBanner, Field } from '../../components/ui';
import { errorMessage, todayInIndia } from '../../lib/money';
import {
  datesText,
  ReportAsOf,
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
import { oldRecordsText, RESULTS_CHANGED, TipsBill } from './TipsParts';

const PAGE_SIZE = 50;
type Scope = Pick<CrossSellFilter, 'through' | 'historyDays' | 'partyId'>;

export function CrossSell({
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
    historyDays: 90,
    partyId: '',
  }));
  const [result, setResult] = useState<{
    scope: Scope;
    offset: number;
    partyLabel: string;
    data: CrossSellReport;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [problems, setProblems] = useState<FilterProblems>({});
  const inFlight = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const table = useRef<HTMLTableElement>(null);
  const changed =
    result !== null &&
    (result.scope.through !== draft.through ||
      result.scope.historyDays !== draft.historyDays ||
      result.scope.partyId !== draft.partyId);

  async function run(
    scope: Scope,
    page?: { offset: number; data: CrossSellReport },
  ) {
    if (inFlight.current || !scope.partyId) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    const offset = page?.offset ?? 0;
    const partyLabel =
      parties.find((party) => party.id === scope.partyId)?.name ??
      'Selected party';
    try {
      const data = await api.crossSell({
        ...scope,
        offset,
        limit: PAGE_SIZE,
        expectedDatasetToken: page?.data.datasetToken ?? null,
      });
      if (
        !data.datasetToken ||
        data.partyId !== scope.partyId ||
        data.through !== scope.through ||
        (page &&
          (data.datasetToken !== page.data.datasetToken ||
            data.totalRows !== page.data.totalRows ||
            data.fromDate !== page.data.fromDate)) ||
        data.rows.length !==
          Math.min(PAGE_SIZE, Math.max(0, data.totalRows - offset))
      ) {
        throw new Error(RESULTS_CHANGED);
      }
      setResult({ scope, offset, partyLabel, data });
    } catch (cause) {
      setResult(null);
      setError(errorMessage(cause));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function goToPage(offset: number) {
    if (!result || changed) return;
    heading.current?.focus();
    void run(result.scope, { offset, data: result.data });
  }

  const data = result?.data;
  const coverage = data?.coverage;
  const incomplete =
    coverage &&
    (coverage.windowStartsBeforeCutoff ||
      coverage.unattributedGap ||
      coverage.targetGap);
  return (
    <ReportPage label="Cross-sell intelligence">
      <ReportHeading
        work="tips"
        chip="BUSINESS TIPS"
        title="Items sold together"
        note="Items that others buy on the same bill, but this party has not bought. A pair needs 5 or more bills from 3 or more parties."
      />
      <ReportFilters
        loading={busy}
        problems={problems}
        onRun={() => {
          setProblems(draft.partyId ? {} : { party: 'Choose a party.' });
          void run(draft);
        }}
      >
        <ReportPartyField
          onlyOne
          parties={parties}
          value={draft.partyId}
          disabled={busy}
          problem={problems.party}
          onChange={(partyId) => {
            setDraft({ ...draft, partyId });
            setProblems(without('party'));
          }}
        />
        <ReportAsOf
          value={draft.through}
          disabled={busy}
          onChange={(through) => setDraft({ ...draft, through })}
        />
        <Field label="Days to look back" hint="1 to 365">
          <Input
            type="number"
            required
            min={1}
            max={365}
            value={draft.historyDays || ''}
            disabled={busy}
            onChange={(event) =>
              setDraft({ ...draft, historyDays: Number(event.target.value) })
            }
          />
        </Field>
      </ReportFilters>
      <ErrorBanner message={error} />
      {result && data && coverage && (
        <>
          <ReportShowing
            label="Applied filters"
            parts={[result.partyLabel, datesText(data.fromDate, data.through)]}
            changed={changed}
          />
          <ReportResults
            title="Items to offer"
            titleRef={heading}
            status={busy ? 'Loading item pairs…' : null}
            rowsLabel="Cross-sell results"
            below={
              <>
                {!data.rows.length &&
                  (incomplete ? (
                    <div className="report-note">
                      <p>
                        No tips are shown, because the saved bills may not be
                        complete:
                      </p>
                      <ul>
                        {coverage.windowStartsBeforeCutoff && (
                          <li>
                            These dates start before the day up to which old
                            records were brought in.
                          </li>
                        )}
                        {coverage.unattributedGap && (
                          <li>
                            Some incomplete bills do not show their party.
                          </li>
                        )}
                        {coverage.targetGap && (
                          <li>This party has incomplete bills.</li>
                        )}
                      </ul>
                    </div>
                  ) : (
                    <p className="report-empty">
                      {coverage.targetBaskets === 0
                        ? 'This party has no complete bill in these dates.'
                        : 'No item to offer in these dates.'}
                    </p>
                  ))}
                <p className="report-note">
                  Most often sold together comes first. Complete saved bills
                  used: {coverage.completeBaskets} of all parties,{' '}
                  {coverage.targetBaskets} of this party. Left out:{' '}
                  {countLabel(coverage.excludedBaskets, 'incomplete bill')};{' '}
                  {countLabel(coverage.unresolvedLines, 'old bill line')}{' '}
                  without a matched item.{' '}
                  {oldRecordsText(coverage.importCutoff)}
                </p>
                <ReportPages
                  offset={result.offset}
                  total={data.totalRows}
                  noun="item pairs"
                  disabled={busy || changed}
                  onOffset={goToPage}
                />
              </>
            }
          >
            {data.rows.length > 0 && (
              <ListTable
                name="Items sold together"
                ref={table}
                className="report-table bill-table"
                onKeyDown={registerRowKeys(table)}
              >
                <caption className="sr-only">
                  Items this party buys, and items others buy with them
                </caption>
                <thead>
                  <tr>
                    <th scope="col">This party buys</th>
                    <th scope="col">Last bill with it</th>
                    <th scope="col">Item to offer</th>
                    <th scope="col">Sold together</th>
                    <th scope="col" className="text-right">
                      Parties
                    </th>
                    <th scope="col">Example bill</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row) => (
                    <tr
                      key={JSON.stringify([
                        row.anchorItemId,
                        row.suggestedItemId,
                      ])}
                    >
                      <td className="report-name">{row.anchorName}</td>
                      <td>
                        <TipsBill
                          row
                          bill={row.targetInvoice}
                          disabled={busy || changed}
                          onOpen={onOpenInvoice}
                        />
                      </td>
                      <td className="report-name">
                        {row.suggestedName}
                        <small>Not bought in these dates</small>
                      </td>
                      <td>
                        {row.supportingInvoices} of {row.anchorInvoices} bills
                      </td>
                      <td className="sales-money">{row.buyingParties}</td>
                      <td>
                        <TipsBill
                          bill={row.supportingInvoice}
                          disabled={busy || changed}
                          onOpen={onOpenInvoice}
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
