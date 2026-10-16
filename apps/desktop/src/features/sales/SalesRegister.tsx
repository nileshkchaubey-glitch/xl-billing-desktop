import type { InvoiceSummary } from '../../../../../packages/contracts';
import { EmptyState } from '../../components/EmptyState';
import { displayDate, money } from '../../lib/money';

export function SalesRegister({
  invoices,
  columns = 'DETAILED',
  search,
  onSearch,
  onNewSale,
  onOpenInvoice,
}: {
  invoices: InvoiceSummary[];
  columns?: 'STANDARD' | 'DETAILED';
  search: string;
  onSearch: (search: string) => void;
  onNewSale: () => void;
  onOpenInvoice: (id: string) => void;
}) {
  const matches = (value: string) =>
    value.toLocaleLowerCase().includes(search.toLocaleLowerCase());
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">SALES REGISTER</p>
          <h1>Sales</h1>
          <p className="muted">Saved invoices and their recorded totals.</p>
        </div>
        <button className="button primary" onClick={onNewSale}>
          + New Sale
        </button>
      </div>
      <div className="card register">
        <div className="register-toolbar">
          <input
            className="search-input"
            aria-label="Search invoices"
            placeholder="Search invoice number or Party…"
            value={search}
            onChange={(event) => onSearch(event.target.value)}
          />
          <span className="muted">{invoices.length} saved invoices</span>
        </div>
        <div className="register-scroll">
          <table>
            <thead>
              <tr>
                <th>Invoice</th>
                {columns === 'DETAILED' && <th>Date</th>}
                <th>Party</th>
                <th className="text-right">Total</th>
                {columns === 'DETAILED' && (
                  <th className="text-right">Received</th>
                )}
                <th className="text-right">Balance</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {invoices
                .filter((record) =>
                  matches(
                    `${record.invoiceNumber} ${record.partyName} ${record.status}`,
                  ),
                )
                .map((record) => (
                  <tr key={record.id}>
                    <td>
                      <strong>{record.invoiceNumber}</strong>
                      {record.status === 'CANCELLED' && (
                        <small className="record-subtitle">
                          CANCELLED · no amount due
                        </small>
                      )}
                    </td>
                    {columns === 'DETAILED' && (
                      <td>{displayDate(record.invoiceDate)}</td>
                    )}
                    <td>{record.partyName}</td>
                    <td className="text-right">{money(record.totalPaise)}</td>
                    {columns === 'DETAILED' && (
                      <td className="text-right">
                        {money(record.receivedPaise)}
                      </td>
                    )}
                    <td className="text-right">{money(record.balancePaise)}</td>
                    <td>
                      <button
                        className="text-button"
                        aria-label={`Open invoice ${record.invoiceNumber}`}
                        onClick={() => {
                          void onOpenInvoice(record.id);
                        }}
                      >
                        Open →
                      </button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        {!invoices.length && (
          <EmptyState
            title="Your first sale starts here"
            description="Create a Party, add Items, and save an invoice. No sample business data is added."
            action="Create New Sale"
            onAction={onNewSale}
          />
        )}
      </div>
    </>
  );
}
