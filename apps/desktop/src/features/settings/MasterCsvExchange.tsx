import { useState } from 'react';
import type { BillingApi } from '../../../../../packages/contracts';
import { ErrorBanner } from '../../components/ui';
import { errorMessage, todayInIndia } from '../../lib/money';
import {
  exportMasterCsv,
  previewMasterCsv,
  type MasterKind,
  type MasterPreviewRow,
} from './masterCsv';

export function MasterCsvExchange({ api }: { api: BillingApi }) {
  const [kind, setKind] = useState<MasterKind>('ITEMS');
  const [rows, setRows] = useState<MasterPreviewRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function download() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setRows(null);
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
      link.download = `XL-Billing-${kind.toLowerCase()}-${todayInIndia()}.csv`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage(
        'Editable CSV downloaded. Import it into Google Sheets manually.',
      );
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }
  async function importPreview(file: File | null) {
    setRows(null);
    setError(null);
    setMessage(null);
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv') || file.size > 2_000_000) {
      setError('Select a CSV file smaller than 2 MB.');
      return;
    }
    setBusy(true);
    try {
      const csv = await file.text();
      const snapshot = await api.bootstrap();
      setRows(
        previewMasterCsv(
          kind,
          csv,
          kind === 'ITEMS' ? snapshot.items : snapshot.parties,
        ),
      );
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card settings-card" id="settings-master-csv">
      <h2>Items & Parties · Spreadsheet exchange</h2>
      <p className="muted">
        Download a Google Sheets-compatible CSV. Import to review changes
        locally. Invoice and payment data are never included.
      </p>
      <div className="action-buttons">
        <label htmlFor="master-csv-kind">Master</label>
        <select
          id="master-csv-kind"
          value={kind}
          disabled={busy}
          onChange={(event) => {
            setKind(event.target.value as MasterKind);
            setRows(null);
            setError(null);
            setMessage(null);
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
          Preview imported CSV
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
      {busy && <p role="status">Checking master records…</p>}
      {message && <p role="status">{message}</p>}
      {rows && (
        <>
          <p role="status">
            {rows.length} rows ·{' '}
            {rows.filter((row) => row.status === 'UPDATE').length} updates ·{' '}
            {rows.filter((row) => row.status === 'INVALID').length} invalid IDs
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
                  <th>Changed fields</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 200).map((row) => (
                  <tr key={row.id}>
                    <td>{row.name}</td>
                    <td>{row.status}</td>
                    <td>{row.changes.join(', ') || 'No changes'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length > 200 && <p>Showing first 200 rows only.</p>}
          <p className="muted">
            Review-only: bulk Apply is disabled until an atomic,
            revision-checked Rust import is available. No local masters were
            changed.
          </p>
        </>
      )}
    </section>
  );
}
