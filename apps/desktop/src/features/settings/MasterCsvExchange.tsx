import { useState } from 'react';
import type {
  BillingApi,
  MasterBatchPlan,
  MasterBatchKind,
  MasterBatchRow,
} from '../../../../../packages/contracts';
import { ErrorBanner } from '../../components/ui';
import { errorMessage, todayInIndia } from '../../lib/money';
import { exportMasterCsv, parseMasterCsv, previewMasterCsv } from './masterCsv';

const fieldNames: Record<string, string> = {
  name: 'Name',
  phone: 'Phone',
  address: 'Address',
  city: 'City',
  brand: 'Brand',
  packing: 'Packing',
  saleRatePaise: 'Sale rate (paise)',
};

export function MasterCsvExchange({
  api,
  onApplied,
}: {
  api: BillingApi;
  onApplied?: () => void;
}) {
  const [kind, setKind] = useState<MasterBatchKind>('ITEMS');
  const [plan, setPlan] = useState<MasterBatchPlan | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const updates =
    plan?.entries.filter((entry) => entry.changedFields.length) ?? [];

  function reset() {
    setPlan(null);
    setConfirmed(false);
    setError(null);
    setMessage(null);
  }

  async function download() {
    if (busy) return;
    setBusy(true);
    reset();
    try {
      const snapshot = await api.bootstrap();
      const csv = exportMasterCsv(
        kind,
        kind === 'ITEMS' ? snapshot.items : snapshot.parties,
      );
      const url = URL.createObjectURL(
        new Blob([csv], { type: 'text/csv;charset=utf-8' }),
      );
      const link = document.createElement('a');
      link.href = url;
      link.download =
        'XL-Billing-' + kind.toLowerCase() + '-' + todayInIndia() + '.csv';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage(
        'CSV exported. You can edit it using Google Sheets and import it for review.',
      );
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function importPreview(file: File | null) {
    reset();
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv') || file.size > 2_000_000) {
      setError('Select a CSV file smaller than 2 MB.');
      return;
    }
    setBusy(true);
    try {
      const csv = await file.text();
      const snapshot = await api.bootstrap();
      const master = kind === 'ITEMS' ? snapshot.items : snapshot.parties;
      const rows = parseMasterCsv(csv, kind);
      const localPreview = previewMasterCsv(kind, csv, master);
      if (localPreview.some((row) => row.status === 'INVALID'))
        throw new Error(
          'Unknown master IDs. No records changed; fix the CSV first.',
        );
      if (!rows.length) throw new Error('CSV contains no rows to review.');
      const inputRows: MasterBatchRow[] = rows.map((row) => ({
        id: row.record_id,
        name: row.name,
        phone: row.phone ?? '',
        address: row.address ?? '',
        city: row.city ?? '',
        brand: row.brand ?? '',
        packing: row.packing ?? '',
        saleRatePaise: row.sale_rate_paise ?? '',
      }));
      // Native preview captures current saved values and immutable audit revisions.
      const nativePlan = await api.prepareMasterBatch({
        kind,
        rows: inputRows,
      });
      if (nativePlan.kind !== kind || nativePlan.entries.length !== rows.length)
        throw new Error(
          'Master preview changed. Re-import CSV before applying.',
        );
      setPlan(nativePlan);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function apply() {
    if (!plan || !confirmed || busy || !updates.length) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result = await api.applyMasterBatch(plan, true);
      setPlan(null);
      setConfirmed(false);
      setMessage(
        String(result.updated) +
          ' master record(s) saved atomically with audit history.',
      );
      onApplied?.();
    } catch (cause) {
      // Never automatically retry a stale plan.
      setPlan(null);
      setConfirmed(false);
      setError(
        errorMessage(cause) + ' Re-import CSV to review current values.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="card settings-card master-import-card"
      id="settings-master-csv"
      aria-busy={busy}
    >
      <h2>Items &amp; Parties · Spreadsheet exchange</h2>
      <p className="muted">
        Download a CSV for Google Sheets, edit it, then import for full
        before/after preview. Nothing is saved until you explicitly approve the
        changes.
      </p>
      <div className="action-buttons">
        <label htmlFor="master-csv-kind">Master</label>
        <select
          id="master-csv-kind"
          value={kind}
          disabled={busy}
          onChange={(event) => {
            setKind(event.target.value as MasterBatchKind);
            reset();
          }}
        >
          <option value="ITEMS">Items</option>
          <option value="PARTIES">Parties</option>
        </select>
        <button
          type="button"
          className="button"
          onClick={() => void download()}
          disabled={busy}
        >
          Export CSV
        </button>
        <label>
          Import CSV for preview
          <input
            type="file"
            accept=".csv,text/csv"
            disabled={busy}
            onChange={(event) => {
              void importPreview(event.target.files?.[0] ?? null);
              event.currentTarget.value = '';
            }}
          />
        </label>
      </div>
      <ErrorBanner message={error} />
      {busy && <p role="status">Checking saved master records…</p>}
      {message && <p role="status">{message}</p>}
      {plan && (
        <div className="master-import-review">
          <p role="status">
            {plan.entries.length} records reviewed · {updates.length} changed ·{' '}
            {plan.entries.length - updates.length} unchanged
          </p>
          <div
            className="register-scroll"
            role="region"
            aria-label="Master import preview"
            tabIndex={0}
          >
            <table>
              <thead>
                <tr>
                  <th>Record</th>
                  <th>Status</th>
                  <th>Field</th>
                  <th>Saved value</th>
                  <th>CSV value</th>
                </tr>
              </thead>
              <tbody>
                {plan.entries.map((entry) => {
                  const before = entry.before as unknown as Record<
                    string,
                    string
                  >;
                  const after = entry.after as unknown as Record<
                    string,
                    string
                  >;
                  const fields = entry.changedFields.length
                    ? entry.changedFields
                    : [''];
                  return fields.map((field) => (
                    <tr key={entry.id + ':' + field}>
                      <td>{after.name}</td>
                      <td>{field ? 'UPDATE' : 'UNCHANGED'}</td>
                      <td>{fieldNames[field] ?? field}</td>
                      <td>{field ? before[field] : '—'}</td>
                      <td>{field ? after[field] : '—'}</td>
                    </tr>
                  ));
                })}
              </tbody>
            </table>
          </div>
          <p className="muted">
            IDs are preserved. Invoices, payments, balances, Item units and
            quantity precision cannot change here. The whole batch is checked
            against native audit revisions.
          </p>
          {updates.length > 0 && (
            <div className="master-import-approve">
              <label>
                <input
                  type="checkbox"
                  checked={confirmed}
                  disabled={busy}
                  onChange={(event) => setConfirmed(event.target.checked)}
                />
                I reviewed all changes and approve applying {updates.length}{' '}
                updated record(s).
              </label>
              <button
                type="button"
                className="button primary"
                disabled={!confirmed || busy}
                onClick={() => void apply()}
              >
                Apply {updates.length} changes
              </button>
              <button
                type="button"
                className="button"
                disabled={busy}
                onClick={reset}
              >
                Discard preview
              </button>
            </div>
          )}
          {!updates.length && <p>No changes to apply.</p>}
        </div>
      )}
    </section>
  );
}
