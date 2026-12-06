import { useRef, useState } from 'react';
import type {
  BillingApi,
  DemandTrendsFilter,
  DemandTrendsPeriod,
  DemandTrendsReport,
  Item,
  Party,
} from '../../../../../packages/contracts';
import { ErrorBanner, Field } from '../../components/ui';
import {
  displayDate,
  errorMessage,
  money,
  todayInIndia,
} from '../../lib/money';
import {
  matchingReportItems,
  matchingReportParties,
  savedQuantity,
} from './reportFilters';

const PAGE_SIZE = 50;
type Scope = Pick<
  DemandTrendsFilter,
  'through' | 'periodDays' | 'itemId' | 'partyId'
>;
type InvoiceAction = (id: string) => void;

const trends = {
  NO_PRIOR_PURCHASES: 'No prior purchases observed',
  HIGHER: 'Higher observed quantity',
  LOWER: 'Lower observed quantity',
  UNCHANGED: 'Unchanged observed quantity',
};

function PurchaseEvidence({
  period,
  incomplete,
  disabled,
  onOpenInvoice,
}: {
  period: DemandTrendsPeriod;
  incomplete: boolean;
  disabled: boolean;
  onOpenInvoice?: InvoiceAction;
}) {
  const invoice = period.latestInvoice;
  if (!invoice) {
    return incomplete
      ? 'History incomplete · 0 observed'
      : '0 purchases observed';
  }
  return (
    <>
      {period.invoiceCount} {period.invoiceCount === 1 ? 'invoice' : 'invoices'}{' '}
      · {period.purchaseDays} purchase{' '}
      {period.purchaseDays === 1 ? 'day' : 'days'}
      <br />
      {onOpenInvoice ? (
        <button
          className="button"
          type="button"
          disabled={disabled}
          onClick={() => onOpenInvoice(invoice.id)}
        >
          {invoice.number}
        </button>
      ) : (
        invoice.number
      )}{' '}
      {displayDate(invoice.date)}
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
  const [itemSearch, setItemSearch] = useState('');
  const [partySearch, setPartySearch] = useState('');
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
        'Selected Item')
      : 'All Items';
    const partyLabel = scope.partyId
      ? (parties.find((party) => party.id === scope.partyId)?.name ??
        'Selected Party')
      : 'All Parties';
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
        throw new Error('Demand results changed. Run report again.');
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
  const evidenceDisabled = busy || changed;
  return (
    <section
      className="party-item-workspace"
      aria-label="Demand trends and ranking"
    >
      <form
        className="card report-filters"
        onSubmit={(event) => {
          event.preventDefault();
          void run(draft);
        }}
      >
        <h2>Demand Trends &amp; Ranking</h2>
        <p className="muted report-help">
          Compare quantities and line values before invoice discounts across two
          equal periods.
        </p>
        <div className="workflow-fields report-filter-fields">
          <Field label="Find Item">
            <input
              type="search"
              placeholder="Name, brand, packing or unit"
              disabled={busy}
              value={itemSearch}
              onChange={(event) => setItemSearch(event.target.value)}
            />
          </Field>
          <Field label="Item">
            <select
              disabled={busy}
              value={draft.itemId ?? ''}
              onChange={(event) =>
                setDraft({ ...draft, itemId: event.target.value || null })
              }
            >
              <option value="">All Items</option>
              {matchingReportItems(items, itemSearch, draft.itemId ?? '').map(
                (item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} ({item.unit})
                  </option>
                ),
              )}
            </select>
          </Field>
          <Field label="Find Party">
            <input
              type="search"
              placeholder="Name, city or phone"
              disabled={busy}
              value={partySearch}
              onChange={(event) => setPartySearch(event.target.value)}
            />
          </Field>
          <Field label="Party">
            <select
              disabled={busy}
              value={draft.partyId ?? ''}
              onChange={(event) =>
                setDraft({ ...draft, partyId: event.target.value || null })
              }
            >
              <option value="">All Parties</option>
              {matchingReportParties(
                parties,
                partySearch,
                draft.partyId ?? '',
              ).map((party) => (
                <option key={party.id} value={party.id}>
                  {party.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Reference date">
            <input
              type="date"
              required
              value={draft.through}
              disabled={busy}
              onChange={(event) =>
                setDraft({ ...draft, through: event.target.value })
              }
            />
          </Field>
          <Field label="Days per period">
            <input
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
        </div>
        <button className="button primary" type="submit" disabled={busy}>
          Run report
        </button>
      </form>
      <p role="status" className="report-scope-note">
        {busy
          ? 'Running demand report…'
          : changed
            ? 'Filters changed. Run report to apply them.'
            : result
              ? `${result.data.totalRows} Item and saved unit groups.`
              : 'Run the report to compare saved purchases.'}
      </p>
      {error && <ErrorBanner message={error} />}
      {result && coverage && (
        <section
          className="card register workflow-section report-results"
          aria-busy={busy}
        >
          <div className="register-toolbar report-results-heading">
            <h2 ref={heading} tabIndex={-1}>
              Observed purchases
            </h2>
            <span className="muted">
              Ranked by current line value, highest first
            </span>
          </div>
          <p className="report-scope-note report-applied">
            <strong>Applied scope</strong> · {result.label} ·{' '}
            {result.scope.periodDays} days each, inclusive
            <br />
            Current {displayDate(result.data.current.fromDate)} to{' '}
            {displayDate(result.data.current.toDate)}
            <br />
            Prior {displayDate(result.data.prior.fromDate)} to{' '}
            {displayDate(result.data.prior.toDate)}
          </p>
          <p className="report-scope-note report-coverage muted">
            Saved history from currently valid issued invoices. Missing or
            unimported records are outside this report.{' '}
            {coverage.importCutoff
              ? `Import cutoff ${displayDate(coverage.importCutoff)}.`
              : 'No import cutoff recorded.'}{' '}
            {coverage.startsBeforeCutoff &&
              'The comparison starts before the cutoff. '}
            {coverage.unresolvedImportedLines > 0 &&
              `${coverage.unresolvedImportedLines} unresolved imported lines. `}
            {coverage.headerOnlyImports > 0 &&
              `${coverage.headerOnlyImports} imports without lines. `}
            {coverage.unattributedLines > 0 &&
              `${coverage.unattributedLines} lines without a verified Party. `}
            {incomplete &&
              'Observed totals and changes may be incomplete. Trend labels withheld.'}
          </p>
          {result.data.rows.length === 0 ? (
            <p className="report-scope-note">
              {incomplete
                ? 'No resolved purchases in the available records. History is incomplete.'
                : 'No purchases observed in either period for this scope.'}
            </p>
          ) : (
            <>
              <p className="report-scope-note muted">
                Percentage change requires a positive prior amount or quantity.
              </p>
              <div
                className="register-scroll report-scroll"
                tabIndex={0}
                role="region"
                aria-label="Demand ranking results"
              >
                <table className="party-item-sales-table demand-trends-table">
                  <thead>
                    <tr>
                      <th scope="col">Rank</th>
                      <th scope="col">Item / saved unit</th>
                      <th scope="col" className="financial-number">
                        Current quantity
                      </th>
                      <th scope="col" className="financial-number">
                        Prior quantity
                      </th>
                      <th scope="col" className="financial-number">
                        Quantity change
                      </th>
                      <th scope="col" aria-sort="descending">
                        Current line value
                      </th>
                      <th scope="col" className="financial-number">
                        Prior line value
                      </th>
                      <th scope="col" className="financial-number">
                        Line value change
                      </th>
                      <th scope="col">Current purchases</th>
                      <th scope="col">Prior purchases</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.data.rows.map((row, index) => (
                      <tr key={JSON.stringify([row.itemId, row.unit])}>
                        <td>{result.offset + index + 1}</td>
                        <th scope="row">
                          {row.itemName}
                          <br />
                          {row.unit}
                        </th>
                        <td className="amount-column">
                          {savedQuantity(row.current.quantityMicroUnits)}
                        </td>
                        <td className="amount-column">
                          {savedQuantity(row.prior.quantityMicroUnits)}
                        </td>
                        <td className="amount-column">
                          {savedQuantity(row.quantityChange.absolute)}{' '}
                          {row.quantityChange.percent !== null &&
                            `(${row.quantityChange.percent}%)`}
                          {row.quantityTrend && !incomplete && (
                            <>
                              <br />
                              <span>{trends[row.quantityTrend]}</span>
                            </>
                          )}
                        </td>
                        <td className="amount-column">
                          {money(row.current.lineValuePaise)}
                        </td>
                        <td className="amount-column">
                          {money(row.prior.lineValuePaise)}
                        </td>
                        <td className="amount-column">
                          {money(row.valueChange.absolute)}{' '}
                          {row.valueChange.percent !== null &&
                            `(${row.valueChange.percent}%)`}
                        </td>
                        <td>
                          <PurchaseEvidence
                            period={row.current}
                            incomplete={incomplete}
                            disabled={evidenceDisabled}
                            onOpenInvoice={onOpenInvoice}
                          />
                        </td>
                        <td>
                          <PurchaseEvidence
                            period={row.prior}
                            incomplete={incomplete}
                            disabled={evidenceDisabled}
                            onOpenInvoice={onOpenInvoice}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {result.data.totalRows > PAGE_SIZE && (
            <div className="register-toolbar">
              <span>
                {result.offset + 1}–{result.offset + result.data.rows.length} of{' '}
                {result.data.totalRows}
              </span>
              <button
                className="button"
                type="button"
                disabled={evidenceDisabled || result.offset === 0}
                onClick={() => goToPage(result.offset - PAGE_SIZE)}
              >
                Previous
              </button>
              <button
                className="button"
                type="button"
                disabled={
                  evidenceDisabled ||
                  result.offset + PAGE_SIZE >= result.data.totalRows
                }
                onClick={() => goToPage(result.offset + PAGE_SIZE)}
              >
                Next
              </button>
            </div>
          )}
        </section>
      )}
    </section>
  );
}
