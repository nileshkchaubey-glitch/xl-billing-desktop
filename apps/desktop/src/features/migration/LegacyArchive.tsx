import { useEffect, useRef, useState } from 'react';
import { usePageMemory } from '../../components/pageMemory';
import { ListTable } from '../../components/register/ListTable';
import type { ReactNode } from 'react';
import type {
  BillingApi,
  LegacyArchivePage,
  LegacyArchiveRecord,
} from '../../../../../packages/contracts';
import { Button, Input } from '../../components/FormControls';
import {
  ListHeading,
  ListPages,
  ListSearch,
} from '../../components/register/ListParts';
import { registerRowKeys } from '../../components/register/rowKeyboard';
import { ErrorBanner } from '../../components/ui';
import { useCoordinatedPrint } from '../../services/update-activity';
import { displayDate, errorMessage, money } from '../../lib/money';

const pageSize = 25;

function referenceStatus(record: LegacyArchiveRecord): string {
  try {
    const body: unknown = JSON.parse(record.bodyJson);
    if (
      !body ||
      typeof body !== 'object' ||
      !('importReferenceResolution' in body)
    )
      return '';
    const resolution = body.importReferenceResolution;
    if (!resolution || typeof resolution !== 'object') return '';
    const statuses: string[] = [];
    if (
      'items' in resolution &&
      Array.isArray(resolution.items) &&
      resolution.items.length
    )
      statuses.push('Unresolved Item references');
    if ('partyStatus' in resolution && resolution.partyStatus === 'unresolved')
      statuses.push('Unresolved Party reference — archive only');
    if (
      'partyStatus' in resolution &&
      resolution.partyStatus === 'explicitly mapped'
    )
      statuses.push('Party explicitly mapped for opening receivables');
    return statuses.join('; ');
  } catch {
    return '';
  }
}

/** An old app may have saved a date in another form; that one shows as it is. */
function recordDate(date: string | null) {
  if (!date) return 'Unknown date';
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? displayDate(date) : date;
}

/** Source strings remain text. Never interpret archived HTML or execute links. */
function snapshot(value: unknown, depth = 0): ReactNode {
  if (depth > 12) return <span>Nested source data omitted from preview.</span>;
  if (value === null) return <span>—</span>;
  if (Array.isArray(value))
    return (
      <ol>
        {value.map((entry, index) => (
          <li key={index}>{snapshot(entry, depth + 1)}</li>
        ))}
      </ol>
    );
  if (typeof value === 'object')
    return (
      <dl>
        {Object.entries(value).map(([key, entry]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{snapshot(entry, depth + 1)}</dd>
          </div>
        ))}
      </dl>
    );
  return <span className="preserve-lines">{String(value)}</span>;
}

function ArchivedSnapshot({ record }: { record: LegacyArchiveRecord }) {
  let body: unknown;
  try {
    body = JSON.parse(record.bodyJson);
  } catch {
    return (
      <ErrorBanner message="Archived source details cannot be displayed. The saved reference and totals remain available." />
    );
  }
  return <div className="health-details">{snapshot(body)}</div>;
}

export function LegacyArchive({ api }: { api: BillingApi }) {
  // Search, record type and page stay while the app is open (#77).
  const [search, setSearch] = usePageMemory('archive', 'search', '');
  const [collection, setCollection] = usePageMemory(
    'archive',
    'collection',
    '',
  );
  const [offset, setOffset] = usePageMemory('archive', 'offset', 0);
  const [page, setPage] = useState<LegacyArchivePage | null>(null);
  const [selected, setSelected] = useState<LegacyArchiveRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const print = useCoordinatedPrint(setError);
  const [refresh, setRefresh] = useState(0);
  const searchInput = useRef<HTMLInputElement>(null);
  const table = useRef<HTMLTableElement>(null);
  const openedFrom = useRef<HTMLElement | null>(null);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setPage(null);
    api
      .legacyArchive({
        search,
        collection: collection || null,
        offset,
        limit: pageSize,
      })
      .then((result) => {
        if (active) setPage(result);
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
  }, [api, search, collection, offset, refresh]);
  function closeSnapshot() {
    setSelected(null);
    openedFrom.current?.focus();
  }
  return (
    <div className="invoice-detail bill-list">
      <div className="no-print">
        <ListHeading title="Old Import Records" chip="Old records">
          <Button
            disabled={loading}
            onClick={() => setRefresh((value) => value + 1)}
          >
            Refresh
          </Button>
        </ListHeading>
        <p className="old-note">
          Read-only archive of the bills and receipts brought in from your old
          app.
        </p>
        <ErrorBanner message={error} />
        <div className="list-tools">
          <ListSearch
            label="Search historical records"
            placeholder="Party name or reference"
            value={search}
            inputRef={searchInput}
            tableRef={table}
            onChange={(value) => {
              setSearch(value);
              setOffset(0);
              setSelected(null);
            }}
          />
          <label className="list-date">
            <span>Kind</span>
            <Input
              aria-label="Source collection"
              placeholder="All, or for example invoices"
              value={collection}
              onChange={(event) => {
                setCollection(event.target.value);
                setOffset(0);
                setSelected(null);
              }}
            />
          </label>
        </div>
        {loading && (
          <p className="old-note" role="status">
            Loading historical records…
          </p>
        )}
        <div className="list-table-card old-table">
          <div
            className="register-scroll"
            onKeyDown={registerRowKeys(table, searchInput)}
          >
            <ListTable
              name="Old import records"
              className="bill-table"
              ref={table}
            >
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Party</th>
                  <th>Kind</th>
                  <th>Status</th>
                  <th className="text-right">Total</th>
                  <th className="text-right">Paid then</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {page?.rows.map((record) => (
                  <tr key={record.id}>
                    <td>{recordDate(record.date)}</td>
                    <td>{record.partyName}</td>
                    <td>{record.collection}</td>
                    <td>
                      <span className="status-label status-label--off">
                        {record.status}
                      </span>
                      <small>{referenceStatus(record)}</small>
                    </td>
                    <td className="sales-money">{money(record.totalPaise)}</td>
                    <td className="sales-money">{money(record.paidPaise)}</td>
                    <td>
                      <button
                        type="button"
                        className="invoice-link"
                        data-row-focus
                        onClick={(event) => {
                          openedFrom.current = event.currentTarget;
                          setSelected(record);
                        }}
                      >
                        View {record.reference || record.sourceId}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </ListTable>
            {page && !page.rows.length && (
              <div className="list-no-matches">
                <h2>No historical records found</h2>
              </div>
            )}
          </div>
          {!!page?.rows.length && (
            <ListPages
              page={Math.floor(offset / pageSize)}
              pageSize={pageSize}
              total={page.totalRows}
              noun="old records"
              disabled={loading}
              onPage={(next) => setOffset(next * pageSize)}
            />
          )}
        </div>
      </div>
      {selected && (
        // Esc closes the snapshot and goes back to its row.
        <div
          key={selected.id}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            closeSnapshot();
          }}
        >
          <div className="old-actions no-print">
            <Button onClick={print}>Print historical snapshot</Button>
            <Button autoFocus shortcut="Esc" onClick={closeSnapshot}>
              Close snapshot
            </Button>
          </div>
          <article
            className="print-document"
            aria-label="Historical source snapshot"
          >
            <header className="print-header">
              <div>
                <h2>Historical source snapshot</h2>
                <p>
                  {selected.collection} · {selected.status}
                </p>
              </div>
              <div>
                <h3>{selected.reference || selected.sourceId}</h3>
                <p>{selected.date ?? 'Unknown date'}</p>
              </div>
            </header>
            <p>Party: {selected.partyName || 'Not specified in source'}</p>
            {referenceStatus(selected) && <p>{referenceStatus(selected)}</p>}
            <p>
              Source total: {money(selected.totalPaise)} · Historical paid:{' '}
              {money(selected.paidPaise)}
            </p>
            <p className="print-scope">
              Read-only legacy record. This is not a new XL Billing Sales
              invoice. Current debt is tracked separately in opening
              receivables.
            </p>
            <ArchivedSnapshot record={selected} />
            <footer className="print-footer path-text">
              Source ID: {selected.sourceId} · Import batch: {selected.batchId}
            </footer>
          </article>
        </div>
      )}
    </div>
  );
}
