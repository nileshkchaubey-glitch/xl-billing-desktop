import { useRef, useState } from 'react';
import type {
  BillingApi,
  CrossSellFilter,
  CrossSellReport,
  Party,
} from '../../../../../packages/contracts';
import { ErrorBanner, Field } from '../../components/ui';
import { displayDate, errorMessage, todayInIndia } from '../../lib/money';
import { matchingReportParties } from './reportFilters';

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
  const [search, setSearch] = useState('');
  const [result, setResult] = useState<{
    scope: Scope;
    offset: number;
    partyLabel: string;
    data: CrossSellReport;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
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
      'Selected Party';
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
        throw new Error('Cross-sell results changed. Run report again.');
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

  const coverage = result?.data.coverage;
  return (
    <section
      className="party-item-workspace"
      aria-label="Cross-sell intelligence"
    >
      <form
        className="card report-filters"
        onSubmit={(event) => {
          event.preventDefault();
          void run(draft);
        }}
      >
        <h2>Cross-sell Intelligence</h2>
        <p className="muted report-help">
          Find item pairs bought together on currently valid issued invoices.
          Each pair needs at least five invoices from at least three buying
          Parties.
        </p>
        <div className="workflow-fields report-filter-fields">
          <Field label="Find Party">
            <input
              type="search"
              placeholder="Name, city or phone"
              value={search}
              disabled={busy}
              onChange={(event) => setSearch(event.target.value)}
            />
          </Field>
          <Field label="Party">
            <select
              required
              value={draft.partyId}
              disabled={busy}
              onChange={(event) =>
                setDraft({ ...draft, partyId: event.target.value })
              }
            >
              <option value="">Select a Party</option>
              {matchingReportParties(parties, search, draft.partyId).map(
                (party) => (
                  <option value={party.id} key={party.id}>
                    {party.name}
                  </option>
                ),
              )}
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
          <Field label="History days">
            <input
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
        </div>
        <button
          className="button primary"
          type="submit"
          disabled={busy || !draft.partyId}
        >
          Run report
        </button>
      </form>

      <p role="status" className="report-scope-note">
        {busy
          ? 'Running cross-sell report…'
          : changed
            ? 'Filters changed. Run report to apply them.'
            : result
              ? `${result.data.totalRows} matching item pairs.`
              : 'Select a Party and run the report.'}
      </p>
      {error && <ErrorBanner message={error} />}
      {result && coverage && (
        <section
          className="card register workflow-section report-results"
          aria-busy={busy}
        >
          <div className="register-toolbar report-results-heading">
            <h2 ref={heading} tabIndex={-1}>
              Co-purchase suggestions
            </h2>
            <span className="muted">
              Highest observed co-purchase frequency first
            </span>
          </div>
          <p className="report-scope-note report-applied">
            <strong>Applied scope</strong> · {result.partyLabel} ·{' '}
            {displayDate(result.data.fromDate)} to{' '}
            {displayDate(result.data.through)} inclusive
          </p>
          <p className="report-scope-note report-coverage muted">
            Saved invoice history only. Latest saved revisions apply.{' '}
            {coverage.completeBaskets} complete baskets across all Parties,
            including {coverage.targetBaskets} for the selected Party.{' '}
            {coverage.excludedBaskets} incomplete baskets excluded, with{' '}
            {coverage.unresolvedLines} unresolved imported lines.{' '}
            {coverage.importCutoff
              ? `Import cutoff ${displayDate(coverage.importCutoff)}.`
              : 'No import cutoff recorded.'}
          </p>
          {result.data.rows.length === 0 ? (
            <div className="report-scope-note">
              {coverage.windowStartsBeforeCutoff ||
              coverage.unattributedGap ||
              coverage.targetGap ? (
                <>
                  <p>
                    Suggestions withheld because purchase history may be
                    incomplete.
                  </p>
                  <ul>
                    {coverage.windowStartsBeforeCutoff && (
                      <li>The window starts before the import cutoff.</li>
                    )}
                    {coverage.unattributedGap && (
                      <li>
                        Some incomplete invoices could not be attributed to a
                        Party.
                      </li>
                    )}
                    {coverage.targetGap && (
                      <li>
                        The selected Party has incomplete invoice baskets.
                      </li>
                    )}
                  </ul>
                </>
              ) : coverage.targetBaskets === 0 ? (
                <p>
                  No complete purchases were observed for this Party in the
                  applied window.
                </p>
              ) : (
                <p>
                  No supported pairs with an item unobserved for this Party in
                  the applied window.
                </p>
              )}
            </div>
          ) : (
            <div
              className="register-scroll report-scroll"
              tabIndex={0}
              role="region"
              aria-label="Cross-sell results"
            >
              <table className="party-item-sales-table">
                <thead>
                  <tr>
                    <th scope="col">Previously bought</th>
                    <th scope="col">Suggested Item</th>
                    <th scope="col">Observed co-purchases</th>
                    <th scope="col">Buying Parties</th>
                    <th scope="col">Supporting invoice example</th>
                  </tr>
                </thead>
                <tbody>
                  {result.data.rows.map((row) => (
                    <tr
                      key={JSON.stringify([
                        row.anchorItemId,
                        row.suggestedItemId,
                      ])}
                    >
                      <td>
                        {row.anchorName}
                        <br />
                        {onOpenInvoice ? (
                          <button
                            className="button"
                            type="button"
                            disabled={busy || changed}
                            onClick={() => onOpenInvoice(row.targetInvoice.id)}
                          >
                            {row.targetInvoice.number}
                          </button>
                        ) : (
                          row.targetInvoice.number
                        )}{' '}
                        {displayDate(row.targetInvoice.date)}
                      </td>
                      <td>
                        {row.suggestedName}
                        <br />
                        <span className="muted">
                          Unobserved for this Party in the applied window
                        </span>
                      </td>
                      <td>
                        {row.supportingInvoices} of {row.anchorInvoices}{' '}
                        complete invoices with the previously bought Item
                      </td>
                      <td>{row.buyingParties}</td>
                      <td>
                        {onOpenInvoice ? (
                          <button
                            className="button"
                            type="button"
                            disabled={busy || changed}
                            onClick={() =>
                              onOpenInvoice(row.supportingInvoice.id)
                            }
                          >
                            {row.supportingInvoice.number}
                          </button>
                        ) : (
                          row.supportingInvoice.number
                        )}{' '}
                        {displayDate(row.supportingInvoice.date)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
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
                disabled={busy || changed || result.offset === 0}
                onClick={() => goToPage(result.offset - PAGE_SIZE)}
              >
                Previous
              </button>
              <button
                className="button"
                type="button"
                disabled={
                  busy ||
                  changed ||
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
