import { useEffect, useId, useRef, useState } from 'react';
import type {
  BillingApi,
  Item,
  ItemSalesTracePage,
} from '../../../../../packages/contracts';
import { ErrorBanner } from '../../components/ui';
import { displayDate, errorMessage, money } from '../../lib/money';

const pageSize = 25;

export function ItemSalesTrace({
  api,
  item,
  onOpenInvoice,
}: {
  api: BillingApi;
  item: Item;
  onOpenInvoice: (id: string) => void;
}) {
  const heading = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);
  const [offset, setOffset] = useState(0);
  const [retry, setRetry] = useState(0);
  const [response, setResponse] = useState<{
    identity: string;
    api: BillingApi;
    page: ItemSalesTracePage | null;
    error: string | null;
  } | null>(null);
  const identity = JSON.stringify([item.id, offset, retry]);
  const current =
    response?.identity === identity && response.api === api ? response : null;
  useEffect(() => {
    let active = true;
    api
      .itemSalesTrace({ itemId: item.id, offset, limit: pageSize })
      .then((page) => {
        if (active) setResponse({ identity, api, page, error: null });
      })
      .catch((cause) => {
        if (active)
          setResponse({
            identity,
            api,
            page: null,
            error: errorMessage(cause),
          });
      });
    return () => {
      active = false;
    };
  }, [api, item.id, offset, identity]);

  return (
    <section className="card register" aria-labelledby={heading}>
      <div className="register-toolbar">
        <div>
          <h2 id={heading} tabIndex={-1} ref={headingRef}>
            Item Search &amp; Trace — {item.name}
          </h2>
          <p className="muted">
            Sales across all parties. Issued invoices only; cancelled excluded.
            Purchases unavailable. Saved line amounts before invoice discount.
          </p>
          <p className="muted">
            Imported lines require a verified Item link; unresolved lines are
            excluded.
          </p>
        </div>
      </div>
      {!current && <p role="status">Loading sales history…</p>}
      {current?.error && (
        <div>
          <ErrorBanner message={current.error} />
          <button className="button" onClick={() => setRetry((n) => n + 1)}>
            Retry sales history
          </button>
        </div>
      )}
      {current?.page && (
        <>
          <div
            className="register-scroll"
            role="region"
            aria-label="Item sales history, scroll horizontally for all columns"
            tabIndex={0}
          >
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Invoice number</th>
                  <th>Party</th>
                  <th>Saved quantity + unit</th>
                  <th className="text-right">Rate</th>
                  <th className="text-right">Saved line amount</th>
                  <th>Source</th>
                </tr>
              </thead>
              <tbody>
                {current.page.rows.map((row) => (
                  <tr key={`${row.invoiceId}:${row.imported}:${row.position}`}>
                    <td>{displayDate(row.invoiceDate)}</td>
                    <td>
                      <button
                        className="button"
                        aria-label={`Open invoice ${row.invoiceNumber}, line ${row.position + 1}`}
                        onClick={() => onOpenInvoice(row.invoiceId)}
                      >
                        {row.invoiceNumber}
                      </button>
                    </td>
                    <td>{row.partyName}</td>
                    <td>
                      {row.quantity} {row.unit}
                    </td>
                    <td className="text-right item-rate">
                      {money(row.ratePaise)}
                    </td>
                    <td className="text-right item-rate">
                      {money(row.amountPaise)}
                    </td>
                    <td>{row.imported ? 'Imported' : 'Native'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="register-toolbar">
            <span role="status">
              {current.page.rows.length
                ? `Showing ${offset + 1}–${offset + current.page.rows.length} sales lines`
                : 'No issued sales lines for this Item.'}
            </span>
            <nav aria-label="Item sales history pages">
              <button
                className="button"
                disabled={offset === 0}
                onClick={() => setOffset((n) => Math.max(0, n - pageSize))}
              >
                Previous sales
              </button>
              <button
                className="button"
                disabled={!current.page.hasMore}
                onClick={() => setOffset((n) => n + pageSize)}
              >
                Next sales
              </button>
            </nav>
          </div>
        </>
      )}
    </section>
  );
}
