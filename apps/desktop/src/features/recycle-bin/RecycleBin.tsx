import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { PageHeader } from '../../components/PageHeader';
import { Field } from '../../components/ui';
import { displayDate, money } from '../../lib/money';

// Presentation data only. Historical cancellations/reversals are not bin entries.
export type RecycleBinEntry = Readonly<{
  id: string;
  transactionDate: string; // yyyy-mm-dd
  reference: string;
  partyName: string;
  transactionType: 'Sale' | 'Payment-In';
  paymentMethod: string | null;
  amountPaise: string;
  deletedOn: string; // yyyy-mm-dd
}>;

export function RecycleBin({
  entries,
}: {
  entries: readonly RecycleBinEntry[];
}) {
  const id = useId();
  const radios = useRef(new Map<string, HTMLInputElement>());
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [type, setType] = useState('ALL');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const invalidRange = Boolean(fromDate && toDate && fromDate > toDate);
  const query = search.trim().toLowerCase();
  const visible = entries.filter(
    (entry) =>
      !invalidRange &&
      (!fromDate || entry.deletedOn >= fromDate) &&
      (!toDate || entry.deletedOn <= toDate) &&
      (type === 'ALL' || entry.transactionType === type) &&
      (!query ||
        entry.partyName.toLowerCase().includes(query) ||
        entry.reference.toLowerCase().includes(query)),
  );
  const selected = visible.find((entry) => entry.id === selectedId);
  const hasFilters = Boolean(fromDate || toDate || type !== 'ALL' || search);

  function clearFilters() {
    setFromDate('');
    setToDate('');
    setType('ALL');
    setSearch('');
    setSelectedId(null);
  }

  function selectRow(entry: RecycleBinEntry) {
    setSelectedId(entry.id);
    radios.current.get(entry.id)?.focus();
  }

  function selectWithKeyboard(
    event: KeyboardEvent<HTMLInputElement>,
    index: number,
  ) {
    if (event.key === 'Escape') {
      event.preventDefault();
      setSelectedId(null);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      selectRow(visible[index]);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = Math.max(
        0,
        Math.min(
          visible.length - 1,
          index + (event.key === 'ArrowDown' ? 1 : -1),
        ),
      );
      selectRow(visible[next]);
    }
  }

  return (
    <section className="recycle-bin" aria-label="Recycle Bin">
      <PageHeader
        eyebrow="Utilities"
        title="Recycle Bin"
        description="Move to Recycle Bin is not enabled. Restore is on hold; permanent deletion is not permitted."
      />
      <div className="recycle-bin-filters">
        <fieldset className="recycle-bin-dates">
          <legend>Deleted-on date range</legend>
          <Field label="From">
            <input
              type="date"
              value={fromDate}
              aria-invalid={invalidRange || undefined}
              aria-describedby={invalidRange ? `${id}-date-error` : undefined}
              onChange={(event) => {
                setFromDate(event.target.value);
                setSelectedId(null);
              }}
            />
          </Field>
          <Field label="To">
            <input
              type="date"
              value={toDate}
              aria-invalid={invalidRange || undefined}
              aria-describedby={invalidRange ? `${id}-date-error` : undefined}
              onChange={(event) => {
                setToDate(event.target.value);
                setSelectedId(null);
              }}
            />
          </Field>
        </fieldset>
        <Field label="Transaction type">
          <select
            value={type}
            onChange={(event) => {
              setType(event.target.value);
              setSelectedId(null);
            }}
          >
            <option value="ALL">All Transactions</option>
            <option value="Sale">Sale</option>
            <option value="Payment-In">Payment-In</option>
          </select>
        </Field>
        <Field label="Search party or reference">
          <input
            type="text"
            placeholder="Party name or reference"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setSelectedId(null);
            }}
          />
        </Field>
        <button
          className="button"
          disabled={!hasFilters}
          onClick={clearFilters}
        >
          Clear filters
        </button>
      </div>
      {invalidRange && (
        <p
          className="recycle-bin-date-error"
          id={`${id}-date-error`}
          role="alert"
        >
          From date must be on or before To date.
        </p>
      )}
      <div className="recycle-bin-register">
        <div
          className="recycle-bin-scroll"
          role="region"
          aria-label="Deleted transactions table"
          tabIndex={0}
        >
          <table>
            <caption className="sr-only">Deleted transactions</caption>
            <thead>
              <tr>
                <th scope="col">Select</th>
                <th scope="col">Transaction date</th>
                <th scope="col">Reference</th>
                <th scope="col">Party</th>
                <th scope="col">Transaction type</th>
                <th scope="col">Payment method</th>
                <th scope="col" className="recycle-bin-amount">
                  Amount
                </th>
                <th scope="col">Deleted-on date</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((entry, index) => (
                <tr
                  key={entry.id}
                  data-selected={selected?.id === entry.id}
                  onClick={() => selectRow(entry)}
                >
                  <td>
                    <input
                      type="radio"
                      name={`${id}-selection`}
                      aria-label={`Select ${entry.transactionType} ${entry.reference} for ${entry.partyName}`}
                      aria-describedby={`${id}-keyboard`}
                      checked={selected?.id === entry.id}
                      ref={(node) => {
                        if (node) radios.current.set(entry.id, node);
                        else radios.current.delete(entry.id);
                      }}
                      onChange={() => setSelectedId(entry.id)}
                      onKeyDown={(event) => selectWithKeyboard(event, index)}
                    />
                  </td>
                  <td>{displayDate(entry.transactionDate)}</td>
                  <td className="recycle-bin-reference">{entry.reference}</td>
                  <td className="recycle-bin-party">{entry.partyName}</td>
                  <td>{entry.transactionType}</td>
                  <td>{entry.paymentMethod ?? '—'}</td>
                  <td className="recycle-bin-amount">
                    {money(entry.amountPaise)}
                  </td>
                  <td>{displayDate(entry.deletedOn)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {visible.length === 0 && (
            <div className="recycle-bin-empty" role="status">
              <h2>
                {entries.length === 0
                  ? 'No deleted transactions yet'
                  : 'No matching transactions'}
              </h2>
              <p className="muted">
                {entries.length === 0
                  ? 'Move to Recycle Bin is not enabled. Existing cancelled sales and reversed receipts remain in their original history.'
                  : 'Change or clear the filters to see deleted transactions.'}
              </p>
            </div>
          )}
        </div>
        <div className="recycle-bin-actions">
          <p className="muted" id={`${id}-keyboard`}>
            {visible.length > 0
              ? 'Select a row. Use ↑ / ↓ to move, Enter to select, Esc to clear.'
              : 'Restore is on hold. Permanent deletion is not permitted.'}
          </p>
          <div>
            <button
              className="button"
              disabled
              title="Delete Permanently is not permitted for financial transactions."
            >
              Delete Permanently
            </button>
            <button
              className="button primary"
              disabled
              title="Restore execution is on HOLD."
            >
              Restore
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
