import { useState } from 'react';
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
  const [status, setStatus] = useState('ALL');
  const [source, setSource] = useState('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sort, setSort] = useState('DATE_DESC');
  const [page, setPage] = useState(0);
  const paymentStatus = (record: InvoiceSummary) =>
    record.status === 'CANCELLED'
      ? 'Cancelled'
      : BigInt(record.balancePaise) === 0n
        ? 'Paid'
        : BigInt(record.balancePaise) < BigInt(record.totalPaise)
          ? 'Partially paid'
          : 'Unpaid';
  const matches = (value: string) =>
    value.toLocaleLowerCase().includes(search.toLocaleLowerCase());
  const filtered = invoices
    .filter(
      (record) =>
        matches(
          `${record.invoiceNumber} ${record.partyName} ${record.status} ${paymentStatus(record)}`,
        ) &&
        (status === 'ALL' || paymentStatus(record) === status) &&
        (source === 'ALL' ||
          Boolean(record.imported) === (source === 'IMPORTED')) &&
        (!fromDate || record.invoiceDate >= fromDate) &&
        (!toDate || record.invoiceDate <= toDate),
    )
    .sort((left, right) => {
      const compared =
        sort === 'NUMBER'
          ? left.invoiceNumber.localeCompare(right.invoiceNumber, undefined, {
              numeric: true,
            })
          : left.invoiceDate.localeCompare(right.invoiceDate);
      return (
        (sort === 'DATE_DESC' ? -compared : compared) ||
        left.id.localeCompare(right.id)
      );
    });
  const currentPage = Math.min(
    page,
    Math.max(0, Math.ceil(filtered.length / 25) - 1),
  );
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
        <div className="register-toolbar sales-filter-toolbar">
          <input
            className="search-input"
            aria-label="Search invoices"
            placeholder="Search invoice number or Party…"
            value={search}
            onChange={(event) => {
              onSearch(event.target.value);
              setPage(0);
            }}
          />
          <span className="muted">
            {filtered.length} matching / {invoices.length} saved invoices
          </span>
          <label>
            Status{' '}
            <select
              aria-label="Invoice status"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(0);
              }}
            >
              <option value="ALL">All statuses</option>
              {['Paid', 'Partially paid', 'Unpaid', 'Cancelled'].map(
                (value) => (
                  <option key={value}>{value}</option>
                ),
              )}
            </select>
          </label>
          <label>
            Source{' '}
            <select
              aria-label="Invoice source"
              value={source}
              onChange={(event) => {
                setSource(event.target.value);
                setPage(0);
              }}
            >
              <option value="ALL">All sources</option>
              <option value="IMPORTED">Imported</option>
              <option value="DESKTOP">Desktop</option>
            </select>
          </label>
          <label>
            From{' '}
            <input
              aria-label="Invoice from date"
              type="date"
              value={fromDate}
              onChange={(event) => {
                setFromDate(event.target.value);
                setPage(0);
              }}
            />
          </label>
          <label>
            To{' '}
            <input
              aria-label="Invoice to date"
              type="date"
              value={toDate}
              onChange={(event) => {
                setToDate(event.target.value);
                setPage(0);
              }}
            />
          </label>
          <label>
            Sort{' '}
            <select
              aria-label="Invoice sort"
              value={sort}
              onChange={(event) => {
                setSort(event.target.value);
                setPage(0);
              }}
            >
              <option value="DATE_DESC">Newest first</option>
              <option value="DATE_ASC">Oldest first</option>
              <option value="NUMBER">Invoice number</option>
            </select>
          </label>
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
              {filtered
                .slice(currentPage * 25, (currentPage + 1) * 25)
                .map((record) => (
                  <tr key={record.id}>
                    <td>
                      <strong>{record.invoiceNumber}</strong>
                      {record.imported && (
                        <small className="record-subtitle">Imported</small>
                      )}
                      <small className="record-subtitle">
                        {paymentStatus(record)}
                      </small>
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
        {invoices.length > 0 && !filtered.length && (
          <p className="muted">No invoices match these filters.</p>
        )}
        {filtered.length > 0 && (
          <div className="register-toolbar">
            <button
              className="button"
              disabled={currentPage === 0}
              onClick={() => setPage(currentPage - 1)}
            >
              Previous
            </button>
            <span>
              Page {currentPage + 1} of {Math.ceil(filtered.length / 25)}
            </span>
            <button
              className="button"
              disabled={(currentPage + 1) * 25 >= filtered.length}
              onClick={() => setPage(currentPage + 1)}
            >
              Next
            </button>
          </div>
        )}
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
