import { useState, useRef } from 'react';
import type {
  BillingApi,
  Party,
  ReorderFilter,
  ReorderReport,
} from '../../../../../packages/contracts';
import { ErrorBanner, Field } from '../../components/ui';
import { errorMessage, todayInIndia } from '../../lib/money';
import { matchingReportParties } from './reportFilters';
const LIMIT = 50;
const labels = {
  LATE: 'Overdue',
  DUE_SOON: 'Due soon',
  NOT_DUE: 'Not due',
  HISTORY_ONLY: 'History only',
};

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
  const [search, setSearch] = useState('');
  const [followUpOnly, setFollowUpOnly] = useState(false);
  const [applied, setApplied] = useState<ReorderFilter | null>(null);
  const [report, setReport] = useState<ReorderReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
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
        throw new Error('Purchase signals changed. Run report again.');
      setReport(result);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <section
      className="party-item-workspace"
      aria-label="Smart reorder opportunities"
    >
      <form
        className="card report-filters"
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
      >
        <h2>Smart reorder opportunities</h2>
        <p className="muted report-help">
          Local purchase-history signals, not confirmed orders or stock
          predictions. Uses currently valid issued invoices, not historical
          status replay. At least four distinct purchase dates and reasonably
          regular gaps are required.
        </p>
        <div className="workflow-fields report-filter-fields">
          <Field label="Find Party">
            <input
              type="search"
              disabled={busy}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </Field>
          <Field label="Party">
            <select
              disabled={busy}
              value={partyId}
              onChange={(e) => setPartyId(e.target.value)}
            >
              <option value="">All Parties</option>
              {partyId && !parties.some((p) => p.id === partyId) && (
                <option value={partyId}>Selected historical Party</option>
              )}
              {matchingReportParties(parties, search, partyId).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Reference date">
            <input
              required
              type="date"
              disabled={busy}
              value={through}
              onChange={(e) => setThrough(e.target.value)}
            />
          </Field>
          <Field label="View">
            <select
              disabled={busy}
              value={followUpOnly ? 'follow-up' : 'signals'}
              onChange={(e) => setFollowUpOnly(e.target.value === 'follow-up')}
            >
              <option value="signals">Purchase signals</option>
              <option value="follow-up">Daily Party follow-up</option>
            </select>
          </Field>
          <Field label="History">
            <select
              disabled={busy}
              value={historyDays}
              onChange={(e) => setHistoryDays(Number(e.target.value))}
            >
              <option value={90}>90 days</option>
              <option value={180}>180 days</option>
              <option value={365}>365 days</option>
            </select>
          </Field>
        </div>
        <button
          type="submit"
          className="button primary report-run"
          disabled={busy}
        >
          Find opportunities
        </button>
      </form>
      <ErrorBanner message={error} />
      {busy && <p role="status">Analysing purchase history…</p>}
      {report && applied && (
        <>
          <div className="report-scope-note report-applied">
            <p>
              <strong>Applied:</strong> {report.fromDate} to {report.through} ·{' '}
              {parties.find((p) => p.id === applied.partyId)?.name ??
                (applied.partyId ? 'Selected Party' : 'All Parties')}
              {' · '}
              {applied.followUpOnly
                ? 'Daily Party follow-up'
                : 'Purchase cadence'}
            </p>
            {changed && <p role="status">Filters changed. Run report again.</p>}
            {report.excludedUnresolvedLines > 0 && (
              <p>
                Unresolved imported lines: {report.excludedUnresolvedLines} in
                the full date window; {report.incompleteParties} affected
                Parties, {report.unattributedLines} unattributed lines. Selected
                scope: {report.scopedUnresolvedLines} unresolved lines. Alerts
                are withheld for affected Parties (all Parties if any line is
                unattributed).
              </p>
            )}
          </div>
          <section className="report-kpi-grid" aria-label="Reorder totals">
            <div className="report-kpi-card">
              <span>Parties to follow up</span>
              <strong>{report.followUpParties}</strong>
            </div>
            <div className="report-kpi-card">
              <span>Overdue Parties</span>
              <strong>{report.lateParties}</strong>
            </div>
            <div className="report-kpi-card">
              <span>Overdue Party / Item combinations</span>
              <strong>{report.lateItems}</strong>
            </div>
            <div className="report-kpi-card">
              <span>Due soon signals</span>
              <strong>{report.dueSoon}</strong>
            </div>
          </section>
          <section className="card register workflow-section report-results">
            <div className="register-toolbar report-results-heading">
              <h2 ref={heading} tabIndex={-1}>
                {applied.followUpOnly
                  ? 'Daily Party follow-up'
                  : 'Purchase signals'}
              </h2>
              <span className="muted">Overdue first · estimates only</span>
            </div>
            <div
              className="register-scroll report-scroll"
              tabIndex={0}
              role="region"
              aria-label="Purchase signals"
            >
              {applied.followUpOnly ? (
                <table className="party-item-sales-table">
                  <thead>
                    <tr>
                      <th>Party</th>
                      <th>Party purchase signal</th>
                      <th>Last observed purchase</th>
                      <th className="financial-number">Overdue item groups</th>
                      <th className="financial-number">Due soon item groups</th>
                      <th className="financial-number">Max days late</th>
                      <th>Items to discuss (first 3)</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.followUps.map((g) => (
                      <tr key={g.party.partyId}>
                        <td>{g.party.partyName}</td>
                        <td>{labels[g.party.status]}</td>
                        <td>
                          {g.party.lastPurchaseDate} ({g.party.daysSince} days
                          ago)
                        </td>
                        <td className="financial-number">{g.overdueItems}</td>
                        <td className="financial-number">{g.dueSoonItems}</td>
                        <td className="financial-number">{g.maxDaysLate}</td>
                        <td className="report-evidence">
                          {g.previewItems.map((row) => (
                            <div key={JSON.stringify([row.itemId, row.unit])}>
                              {row.itemName} / {row.unit} · {labels[row.status]}
                              {row.status === 'LATE'
                                ? ' (' + row.daysLate + ' days)'
                                : ''}
                            </div>
                          ))}
                          {g.overdueItems + g.dueSoonItems >
                            g.previewItems.length && (
                            <div className="muted">
                              +
                              {g.overdueItems +
                                g.dueSoonItems -
                                g.previewItems.length}{' '}
                              more in Party signals
                            </div>
                          )}
                          {!g.previewItems.length &&
                            'Party-level follow-up only'}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="button"
                            disabled={changed || busy}
                            onClick={() => {
                              setPartyId(g.party.partyId);
                              setFollowUpOnly(false);
                              void run(0, null, {
                                partyId: g.party.partyId,
                                followUpOnly: false,
                              });
                            }}
                          >
                            View Party signals
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <table className="party-item-sales-table">
                  <thead>
                    <tr>
                      <th>Signal</th>
                      <th>Party</th>
                      <th>Item / unit</th>
                      <th>Last purchase</th>
                      <th className="financial-number">Days since</th>
                      <th className="financial-number">
                        Purchase days / invoices
                      </th>
                      <th className="financial-number">Typical gap (range)</th>
                      <th>Estimated next</th>
                      <th className="financial-number">Days late</th>
                      <th>Reason</th>
                      <th>Source invoice</th>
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
                        <td>{labels[row.status]}</td>
                        <td>{row.partyName}</td>
                        <td className="report-evidence">
                          {row.itemName
                            ? row.itemName + ' / ' + row.unit
                            : 'All observed items'}
                        </td>
                        <td>{row.lastPurchaseDate}</td>
                        <td className="financial-number">{row.daysSince}</td>
                        <td className="financial-number">
                          {row.purchaseDays} / {row.invoiceCount}
                        </td>
                        <td className="financial-number">
                          {row.medianGapDays === null
                            ? '—'
                            : row.medianGapDays +
                              ' days (' +
                              row.minGapDays +
                              '–' +
                              row.maxGapDays +
                              ')'}
                        </td>
                        <td>{row.estimatedNextDate ?? '—'}</td>
                        <td className="financial-number">
                          {row.daysLate ?? '—'}
                        </td>
                        <td className="report-evidence">
                          {row.reason}
                          {row.partyBoughtSinceItem
                            ? ' Party has a later observed purchase.'
                            : ''}
                        </td>
                        <td>
                          {onOpenInvoice ? (
                            <button
                              type="button"
                              className="button"
                              disabled={changed || busy}
                              onClick={() => onOpenInvoice(row.lastInvoiceId)}
                            >
                              {row.lastInvoiceNumber}
                            </button>
                          ) : (
                            row.lastInvoiceNumber
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            {report.totalRows === 0 && (
              <p className="muted">
                {applied.followUpOnly
                  ? 'No supported due or overdue follow-up signals in this scope.'
                  : 'No resolved purchase history in this date range.'}
              </p>
            )}
            <div className="register-toolbar report-pagination">
              <button
                type="button"
                className="button"
                disabled={busy || changed || applied.offset === 0}
                onClick={() => {
                  heading.current?.focus();
                  void run(
                    Math.max(0, applied.offset - LIMIT),
                    report.datasetToken,
                  );
                }}
              >
                Previous
              </button>
              <span>
                {report.totalRows}{' '}
                {applied.followUpOnly ? 'Parties' : 'signals'} · Page{' '}
                {Math.floor(applied.offset / LIMIT) + 1}
              </span>
              <button
                type="button"
                className="button"
                disabled={
                  busy || changed || applied.offset + LIMIT >= report.totalRows
                }
                onClick={() => {
                  heading.current?.focus();
                  void run(applied.offset + LIMIT, report.datasetToken);
                }}
              >
                Next
              </button>
            </div>
          </section>
        </>
      )}
    </section>
  );
}
