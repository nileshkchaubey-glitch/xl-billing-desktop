import { useEffect, useState } from 'react';
import type { BillingApi, Party } from '../../../../../packages/contracts';
import { ErrorBanner, Field } from '../../components/ui';
import { errorMessage, money, todayInIndia } from '../../lib/money';
import { dailyCollection, type CollectionSummary } from './dailyCollection';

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

  const filtersChanged =
    fromDate !== applied.fromDate ||
    toDate !== applied.toDate ||
    (partyId || null) !== applied.partyId;
  const appliedParty = applied.partyId
    ? (parties.find((party) => party.id === applied.partyId)?.name ??
      'Selected Party')
    : 'All Parties';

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
    <section
      className="daily-collections"
      aria-label="Daily collection summary"
    >
      <div className="card daily-collection-filters">
        <div>
          <h2>Daily collection</h2>
          <p className="muted">Receipt date · Currently active payments</p>
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!fromDate || !toDate || fromDate > toDate) {
              setError('From date must be on or before To date.');
              return;
            }
            setApplied({ fromDate, toDate, partyId: partyId || null });
          }}
        >
          <Field label="From date">
            <input
              type="date"
              required
              value={fromDate}
              onChange={(event) => setFromDate(event.target.value)}
            />
          </Field>
          <Field label="To date">
            <input
              type="date"
              required
              value={toDate}
              onChange={(event) => setToDate(event.target.value)}
            />
          </Field>
          <Field label="Party">
            <select
              value={partyId}
              onChange={(event) => setPartyId(event.target.value)}
            >
              <option value="">All Parties</option>
              {parties.map((party) => (
                <option key={party.id} value={party.id}>
                  {party.name}
                </option>
              ))}
            </select>
          </Field>
          <button type="submit" className="button primary" disabled={loading}>
            {loading ? 'Loading…' : 'Run summary'}
          </button>
        </form>
      </div>
      <section
        className="report-scope-note report-applied"
        aria-label="Applied collection filters"
      >
        <p>
          <strong>Applied scope</strong> · {appliedParty} · Receipt dates{' '}
          {applied.fromDate} to {applied.toDate}
        </p>
        {filtersChanged && (
          <p role="status">Filters changed. Run summary to update.</p>
        )}
      </section>
      <ErrorBanner message={error} />
      {loading && <p role="status">Loading daily collections…</p>}
      {summary && (
        <>
          <div className="daily-collection-topline">
            <strong>
              Active collection: {money(summary.totals.total.toString())}
            </strong>
          </div>
          <div
            className="daily-collection-cards"
            aria-label="Collections by payment method"
          >
            {(['Cash', 'UPI', 'Bank', 'Other'] as const).map((method) => (
              <div className="daily-collection-card" key={method}>
                <span>{method}</span>
                <strong>{money(summary.totals[method].toString())}</strong>
              </div>
            ))}
          </div>
          <section className="card daily-collection-table">
            <div className="register-toolbar">
              <h3>Daily breakdown</h3>
              <span>{summary.totals.activeCount} active receipts</span>
            </div>
            <div
              className="register-scroll report-scroll"
              role="region"
              aria-label="Daily collection table"
              tabIndex={0}
            >
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th className="text-right">Cash</th>
                    <th className="text-right">UPI</th>
                    <th className="text-right">Bank</th>
                    <th className="text-right">Other</th>
                    <th className="text-right">Active total</th>
                    <th className="text-right">Reversed (excluded)</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.days.map((day) => (
                    <tr key={day.date}>
                      <th scope="row">{day.date}</th>
                      {(['Cash', 'UPI', 'Bank', 'Other'] as const).map(
                        (method) => (
                          <td className="text-right" key={method}>
                            {money(day[method].toString())}
                          </td>
                        ),
                      )}
                      <td className="text-right daily-collection-total">
                        {money(day.total.toString())}
                      </td>
                      <td className="text-right">
                        {money(day.reversed.toString())}
                      </td>
                    </tr>
                  ))}
                  {summary.days.length > 0 && (
                    <tr className="daily-collection-grand-total">
                      <th scope="row">Total</th>
                      {(['Cash', 'UPI', 'Bank', 'Other'] as const).map(
                        (method) => (
                          <td className="text-right" key={method}>
                            {money(summary.totals[method].toString())}
                          </td>
                        ),
                      )}
                      <td className="text-right">
                        {money(summary.totals.total.toString())}
                      </td>
                      <td className="text-right">
                        {money(summary.totals.reversed.toString())}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {!summary.days.length && (
              <p className="muted">No receipts in this period.</p>
            )}
            <p className="daily-collection-note">
              {summary.totals.reversedCount} reversed receipts excluded (
              {money(summary.totals.reversed.toString())}). Reversals are shown
              under their original receipt dates, not treated as cash refunds.
              This is receipt history, not bank reconciliation.
            </p>
          </section>
        </>
      )}
    </section>
  );
}
