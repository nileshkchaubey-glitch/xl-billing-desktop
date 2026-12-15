import { useEffect, useState } from 'react';
import { usePageMemory } from '../../components/pageMemory';
import type { ReactNode } from 'react';
import type {
  BillingApi,
  LegacyArchivePage,
  LegacyArchiveRecord,
} from '../../../../../packages/contracts';
import { ErrorBanner, Field } from '../../components/ui';
import { useCoordinatedPrint } from '../../services/update-activity';
import { errorMessage, money } from '../../lib/money';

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
        limit: 25,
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
  return (
    <div className="invoice-detail">
      <div className="page-heading no-print">
        <div>
          <p className="eyebrow">LEGACY HISTORY</p>
          <h1>Old Import Records</h1>
          <p className="muted">Read-only archive</p>
        </div>
      </div>
      <section className="card settings-card form-stack no-print legacy-archive-register">
        <ErrorBanner message={error} />
        <div className="workflow-fields">
          <Field label="Search historical records">
            <input
              type="search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setOffset(0);
                setSelected(null);
              }}
            />
          </Field>
          <Field
            label="Source collection"
            hint="Leave blank to search every imported collection."
          >
            <input
              value={collection}
              onChange={(event) => {
                setCollection(event.target.value);
                setOffset(0);
                setSelected(null);
              }}
            />
          </Field>
        </div>
        <button
          className="button"
          disabled={loading}
          onClick={() => setRefresh((value) => value + 1)}
        >
          Refresh archive
        </button>
        {loading && <p role="status">Loading historical records…</p>}
        <p>
          <span className="archive-count-pill">
            {page?.totalRows ?? 0} archived records
          </span>
        </p>
        <div className="register-scroll">
          <table>
            <thead>
              <tr>
                <th>Date / reference</th>
                <th>Party</th>
                <th>Collection / status</th>
                <th>Source total</th>
                <th>Historical paid</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {page?.rows.map((record) => (
                <tr key={record.id}>
                  <td>
                    {record.date ?? 'Unknown date'}
                    <small className="record-subtitle">
                      {record.reference || record.sourceId}
                    </small>
                  </td>
                  <td className="legacy-party-name">{record.partyName}</td>
                  <td>
                    {record.collection}
                    <small className="legacy-status-pill">
                      {record.status}
                    </small>
                    <small className="record-subtitle">
                      {referenceStatus(record)}
                    </small>
                  </td>
                  <td className="legacy-amount">{money(record.totalPaise)}</td>
                  <td className="legacy-amount legacy-amount--paid">
                    {money(record.paidPaise)}
                  </td>
                  <td>
                    <button
                      className="text-button"
                      onClick={() => setSelected(record)}
                    >
                      View {record.reference || record.sourceId}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {page && !page.rows.length && (
          <p className="muted">No historical records found.</p>
        )}
        <div className="register-toolbar">
          <button
            className="button"
            disabled={loading || offset === 0}
            onClick={() => setOffset((value) => Math.max(0, value - 25))}
          >
            Previous
          </button>
          <span>Page {Math.floor(offset / 25) + 1}</span>
          <button
            className="button"
            disabled={
              loading || !page || offset + page.rows.length >= page.totalRows
            }
            onClick={() => setOffset((value) => value + 25)}
          >
            Next
          </button>
        </div>
      </section>
      {selected && (
        <>
          <div className="print-toolbar card no-print">
            <button className="button" onClick={print}>
              Print historical snapshot
            </button>
            <button className="button" onClick={() => setSelected(null)}>
              Close snapshot
            </button>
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
        </>
      )}
    </div>
  );
}
