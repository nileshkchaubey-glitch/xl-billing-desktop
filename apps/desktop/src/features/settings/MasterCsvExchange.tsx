import {
  useCsvDownload,
  useUpdateActivity,
} from '../../services/update-activity';
import { useState } from 'react';
import type {
  BillingApi,
  MasterBatchKind,
  MasterBatchPlan,
  MasterBatchRow,
  PartyType,
} from '../../../../../packages/contracts';
import { partyTypeLabel } from '../masters/partyType';
import { ErrorBanner } from '../../components/ui';
import { errorMessage, todayInIndia } from '../../lib/money';
import { exportMasterCsv, parseMasterCsv, previewMasterCsv } from './masterCsv';

const labels: Record<string, string> = {
  name: 'Name',
  phone: 'Phone',
  address: 'Address',
  city: 'City',
  partyType: 'Type',
  brand: 'Brand',
  packing: 'Packing',
  saleRatePaise: 'Sale price',
};
function displayValue(field: string, value: string | undefined): string {
  if (!field || value === undefined) return '—';
  if (field === 'partyType') return partyTypeLabel(value as PartyType);
  if (field !== 'saleRatePaise' || !/^\d+$/.test(value)) return value || '—';
  const amount = BigInt(value);
  return (
    '₹' +
    (amount / 100n).toLocaleString('en-IN') +
    '.' +
    (amount % 100n).toString().padStart(2, '0')
  );
}

export function MasterCsvExchange({
  api,
  onApplied,
}: {
  api: BillingApi;
  onApplied?: () => void;
}) {
  const runActivity = useUpdateActivity();
  const downloadCsv = useCsvDownload();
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
  async function download(selected: MasterBatchKind) {
    if (busy) return;
    setBusy(true);
    reset();
    try {
      await runActivity('print', async () => {
        const snapshot = await api.bootstrap();
        const csv = exportMasterCsv(
          selected,
          selected === 'ITEMS' ? snapshot.items : snapshot.parties,
        );
        await downloadCsv(
          csv,
          'XL-Billing-' +
            selected.toLowerCase() +
            '-' +
            todayInIndia() +
            '.csv',
        );
      });
      setMessage(
        (selected === 'ITEMS' ? 'Items' : 'Parties') + ' file downloaded.',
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
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setError('Choose a CSV file. In Excel, use Save As → CSV UTF-8.');
      return;
    }
    if (file.size > 2_000_000) {
      setError('File is too large. Choose a CSV under 2 MB.');
      return;
    }
    setBusy(true);
    try {
      const csv = await file.text();
      const snapshot = await api.bootstrap();
      const saved = kind === 'ITEMS' ? snapshot.items : snapshot.parties;
      const rows = parseMasterCsv(csv, kind);
      if (
        previewMasterCsv(kind, csv, saved).some(
          (row) => row.status === 'INVALID',
        )
      )
        throw new Error(
          'Some IDs do not match. Download a fresh CSV and try again.',
        );
      if (!rows.length) throw new Error('No records found in the CSV.');
      const inputRows: MasterBatchRow[] = rows.map((row) => ({
        id: row.record_id,
        name: row.name,
        phone: row.phone ?? '',
        address: row.address ?? '',
        city: row.city ?? '',
        ...(row.type ? { partyType: row.type as PartyType } : {}),
        brand: row.brand ?? '',
        packing: row.packing ?? '',
        saleRatePaise: row.sale_rate_paise ?? '',
      }));
      const next = await api.prepareMasterBatch({ kind, rows: inputRows });
      if (next.kind !== kind || next.entries.length !== rows.length)
        throw new Error('The file changed. Select your CSV again.');
      setPlan(next);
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
      setMessage(String(result.updated) + ' saved ✓');
      onApplied?.();
    } catch (cause) {
      setPlan(null);
      setConfirmed(false);
      setError(
        errorMessage(cause) +
          ' Select the CSV again to review the latest data.',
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
      <header className="csv-head">
        <div>
          <h2>Excel / CSV</h2>
          <p>Download · Edit · Review · Save</p>
        </div>
        <span className="csv-safe-pill">✓ Offline &amp; safe</span>
      </header>
      <div className="csv-panels">
        <div className="csv-panel csv-panel-download">
          <span className="csv-panel-icon" aria-hidden="true">
            ↓
          </span>
          <h3>Download</h3>
          <p>Open in Excel or Google Sheets.</p>
          <div className="csv-file-actions">
            <button
              className="button csv-download-button"
              type="button"
              disabled={busy}
              onClick={() => void download('ITEMS')}
            >
              ↓ Items CSV
            </button>
            <button
              className="button csv-download-button secondary"
              type="button"
              disabled={busy}
              onClick={() => void download('PARTIES')}
            >
              ↓ Parties CSV
            </button>
          </div>
        </div>
        <div className="csv-panel csv-panel-import">
          <span className="csv-panel-icon" aria-hidden="true">
            ↑
          </span>
          <h3>Import changes</h3>
          <p>Check before saving.</p>
          <div className="csv-upload-controls">
            <label htmlFor="master-csv-kind">File contains</label>
            <select
              id="master-csv-kind"
              aria-label="Master"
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
            <label className="csv-file-picker">
              <span>↑ Choose CSV file</span>
              <input
                type="file"
                aria-label="Import CSV for preview"
                accept=".csv,text/csv"
                disabled={busy}
                onChange={(event) => {
                  void importPreview(event.target.files?.[0] ?? null);
                  event.currentTarget.value = '';
                }}
              />
            </label>
          </div>
          <p className="csv-hint">
            Excel file? Save as <strong>CSV UTF-8</strong> first.
          </p>
        </div>
      </div>
      <div className="csv-footnote">
        <span>✓ Invoices and payments stay unchanged.</span>
        <span>
          Sales: <strong>Reports</strong>
        </span>
      </div>
      <details className="csv-help">
        <summary>How does this work?</summary>
        <p>
          Download Items or Parties, edit the file and upload it. Review changes
          before saving. Keep record IDs unchanged.
        </p>
        <p>Prices in CSV use paise: 100 paise = ₹1.</p>
      </details>
      <ErrorBanner message={error} />
      {busy && (
        <p role="status" className="csv-feedback">
          Checking file…
        </p>
      )}
      {message && (
        <p role="status" className="csv-feedback">
          {message}
        </p>
      )}
      {plan && (
        <div className="master-import-review">
          <div className="csv-review-header">
            <h3>✓ Review changes</h3>
            <p role="status">
              {updates.length} changed · {plan.entries.length - updates.length}{' '}
              same
            </p>
          </div>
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
                  <th>Result</th>
                  <th>Field</th>
                  <th>Before</th>
                  <th>After</th>
                </tr>
              </thead>
              <tbody>
                {plan.entries.flatMap((entry) => {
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
                      <td>{field ? 'Changed' : 'Same'}</td>
                      <td>{labels[field] ?? field}</td>
                      <td>{displayValue(field, before[field])}</td>
                      <td>{displayValue(field, after[field])}</td>
                    </tr>
                  ));
                })}
              </tbody>
            </table>
          </div>
          {updates.length > 0 ? (
            <div className="master-import-approve">
              <label>
                <input
                  type="checkbox"
                  checked={confirmed}
                  disabled={busy}
                  aria-label={
                    'I reviewed all changes and approve applying ' +
                    updates.length +
                    ' updated record(s).'
                  }
                  onChange={(event) => setConfirmed(event.target.checked)}
                />
                <span>I checked these {updates.length} changes.</span>
              </label>
              <button
                className="button primary"
                type="button"
                disabled={!confirmed || busy}
                aria-label={'Apply ' + updates.length + ' changes'}
                onClick={() => void apply()}
              >
                ✓ Save changes
              </button>
              <button
                className="button"
                type="button"
                disabled={busy}
                onClick={reset}
              >
                Cancel
              </button>
            </div>
          ) : (
            <p className="csv-feedback">✓ Nothing to change.</p>
          )}
        </div>
      )}
    </section>
  );
}
