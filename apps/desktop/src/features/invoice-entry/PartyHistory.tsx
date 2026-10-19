import { useEffect, useState } from 'react';
import type {
  BillingApi,
  Invoice,
  PartyInvoiceHistory,
} from '../../../../../packages/contracts';
import { StatusBadge } from '../../components/StatusBadge';
import { ErrorBanner, Modal } from '../../components/ui';
import { displayDate, money } from '../../lib/money';
import { InvoiceDocument } from '../invoices/InvoiceDocument';

/** Mount by Party identity so responses and dialogs cannot follow another Party. */
export function PartyHistory({
  api,
  partyId,
}: {
  api: BillingApi;
  partyId: string;
}) {
  const [data, setData] = useState<{
    history: PartyInvoiceHistory;
    latest: Invoice | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Invoice | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    api
      .partyInvoiceHistory(partyId)
      .then(async (history) => {
        if (!active) return;
        const latest = history.latestEligibleInvoiceId
          ? await api.getInvoice(history.latestEligibleInvoiceId)
          : null;
        if (active) {
          setData({ history, latest });
          setError(null);
        }
      })
      .catch(() => {
        if (active)
          setError(
            'Party history unavailable. Your draft is unchanged. Retry history to continue.',
          );
      });
    return () => {
      active = false;
    };
  }, [api, partyId, attempt]);
  useEffect(() => {
    if (!detailId) return;
    let active = true;
    api
      .getInvoice(detailId)
      .then((invoice) => {
        if (active) setDetail(invoice);
      })
      .catch(() => {
        if (active)
          setError(
            'Saved invoice unavailable. Close and retry. Your draft is unchanged.',
          );
      });
    return () => {
      active = false;
    };
  }, [api, detailId]);
  return (
    <section className="card party-history" aria-label="Party recent invoices">
      <div className="section-heading">
        <h2>Recent Party invoices</h2>
        <span className="muted">
          Latest 5 · Cancelled invoices excluded from rates
        </span>
      </div>
      <ErrorBanner message={error} />
      {error && (
        <button
          className="button"
          onClick={() => setAttempt((value) => value + 1)}
        >
          Retry history
        </button>
      )}
      {!data && !error && <p role="status">Loading Party history…</p>}
      {data &&
        (data.history.invoices.length ? (
          <div className="party-history-columns">
            <div className="history-table-wrap">
              <table className="history-table">
                <thead>
                  <tr>
                    <th>Invoice / Date</th>
                    <th>Total</th>
                    <th>Balance</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.history.invoices.map((invoice) => (
                    <tr key={invoice.id}>
                      <td>
                        <button
                          className="text-button"
                          onClick={() => {
                            setDetail(null);
                            setDetailId(invoice.id);
                          }}
                        >
                          {invoice.invoiceNumber}
                        </button>
                        <small>
                          {displayDate(invoice.invoiceDate)}
                          {invoice.imported ? ' · Imported' : ''}
                        </small>
                      </td>
                      <td className="history-money">
                        {money(invoice.totalPaise)}
                      </td>
                      <td className="history-money">
                        {money(invoice.balancePaise)}
                      </td>
                      <td>
                        <StatusBadge
                          tone={
                            invoice.status === 'CANCELLED'
                              ? 'neutral'
                              : BigInt(invoice.balancePaise) === 0n
                                ? 'success'
                                : 'warning'
                          }
                        >
                          {invoice.status === 'CANCELLED'
                            ? 'Cancelled'
                            : BigInt(invoice.balancePaise) === 0n
                              ? 'Paid'
                              : BigInt(invoice.balancePaise) <
                                  BigInt(invoice.totalPaise)
                                ? 'Partially paid'
                                : 'Unpaid'}
                        </StatusBadge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="history-snapshots">
              <h3>Latest active invoice · saved Items / Rates</h3>
              {data.latest ? (
                <>
                  <p className="muted">
                    {data.latest.invoiceNumber} ·{' '}
                    {displayDate(data.latest.invoiceDate)}
                  </p>
                  {data.latest.lines.slice(0, 5).map((line, index) => (
                    <div className="history-snapshot" key={index}>
                      <span>
                        {line.itemName}
                        <small>
                          {line.finalQty} {line.unit}
                          {data.latest?.imported?.unresolvedItemLines.includes(
                            index + 1,
                          )
                            ? ' · Unresolved Item (saved description only)'
                            : ''}
                        </small>
                      </span>
                      <strong>{money(line.ratePaise)}</strong>
                    </div>
                  ))}
                  {!data.latest.lines.length && (
                    <p className="muted">No saved Item lines.</p>
                  )}
                  {data.latest.lines.length > 5 && (
                    <button
                      className="text-button"
                      onClick={() => {
                        setDetail(null);
                        setDetailId(data.latest?.id ?? null);
                      }}
                    >
                      View all {data.latest.lines.length} saved lines
                    </button>
                  )}
                </>
              ) : (
                <p className="muted">
                  No active invoices for rate recommendations.
                </p>
              )}
            </div>
          </div>
        ) : (
          <p className="muted">
            No invoice history for this Party. Item master rates apply until a
            sale is saved.
          </p>
        ))}
      <Modal
        open={!!detailId}
        onOpenChange={(open) => {
          if (!open) setDetailId(null);
        }}
        title={
          detailId && detail
            ? `Saved invoice ${detail.invoiceNumber}`
            : 'Saved invoice'
        }
        description="Read-only saved invoice. Close to continue your current draft. Changes and printing remain available from Sales."
        wide
      >
        {detail ? (
          <div className="history-document">
            <InvoiceDocument invoice={detail} paper="A4" />
          </div>
        ) : (
          <p role="status">{error || 'Loading saved invoice…'}</p>
        )}
      </Modal>
    </section>
  );
}
