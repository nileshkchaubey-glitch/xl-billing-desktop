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
import { partyTypeLabel } from '../../lib/partyType';
import { Button, Select } from '../../components/FormControls';
import { ListTable } from '../../components/register/ListTable';
import { useToast } from '../../components/SaveMessages';
import { ErrorBanner, Field } from '../../components/ui';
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
  const toast = useToast();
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
      toast.saved(
        result.updated === 1
          ? '1 change saved'
          : `${result.updated} changes saved`,
      );
      onApplied?.();
    } catch (cause) {
      setPlan(null);
      setConfirmed(false);
      setError(
        errorMessage(cause) + ' Select the CSV again to see the newest data.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="settings-box"
      id="settings-master-csv"
      aria-labelledby="settings-master-csv-heading"
      aria-busy={busy}
    >
      <h2 id="settings-master-csv-heading">Excel / CSV</h2>
      <p className="settings-note">
        Change many Items or Parties at once in Excel or Google Sheets. Invoices
        and payments stay unchanged.
      </p>
      <div className="csv-steps">
        <div className="csv-step">
          <h3>1. Download</h3>
          <p className="settings-note">Open the file in Excel and change it.</p>
          <div className="settings-actions">
            <Button disabled={busy} onClick={() => void download('ITEMS')}>
              ↓ Items CSV
            </Button>
            <Button disabled={busy} onClick={() => void download('PARTIES')}>
              ↓ Parties CSV
            </Button>
          </div>
        </div>
        <div className="csv-step">
          <h3>2. Bring the changes back</h3>
          <p className="settings-note">
            In Excel: Save as <strong>CSV UTF-8</strong>. You see every change
            before it is saved.
          </p>
          <div className="settings-actions">
            <Field label="File contains">
              <Select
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
              </Select>
            </Field>
            <label className="form-button form-button--plain csv-file">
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
        </div>
      </div>
      <details className="backup-more">
        <summary>How does this work?</summary>
        <p className="settings-note">
          Download Items or Parties, change the file and choose it here. Do not
          change the record_id column: the app finds each record by it. Prices
          in the file are in paise: 100 paise = ₹1.
        </p>
      </details>
      <ErrorBanner message={error} />
      {(busy || message) && (
        <p role="status" className="backup-feedback">
          {busy ? 'Checking the file…' : message}
        </p>
      )}
      {plan && (
        <div className="bill-list csv-review">
          <h3>Check the changes</h3>
          <p role="status">
            {updates.length} changed · {plan.entries.length - updates.length}{' '}
            same
          </p>
          <div className="list-table-card">
            <div
              className="register-scroll"
              role="region"
              aria-label="Master import preview"
              tabIndex={0}
            >
              <ListTable name="CSV check" className="bill-table">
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
                      <tr
                        key={entry.id + ':' + field}
                        data-changed={!!field || undefined}
                      >
                        <td>{after.name}</td>
                        <td>{field ? 'Changed' : 'Same'}</td>
                        <td>{labels[field] ?? field}</td>
                        <td>{displayValue(field, before[field])}</td>
                        <td>{displayValue(field, after[field])}</td>
                      </tr>
                    ));
                  })}
                </tbody>
              </ListTable>
            </div>
          </div>
          {updates.length > 0 ? (
            <>
              <label className="backup-option">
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
                {updates.length === 1
                  ? 'I checked this change.'
                  : `I checked these ${updates.length} changes.`}
              </label>
              <div className="settings-actions">
                <Button disabled={busy} onClick={reset}>
                  Cancel
                </Button>
                <Button
                  kind="main"
                  disabled={!confirmed || busy}
                  aria-label={'Apply ' + updates.length + ' changes'}
                  onClick={() => void apply()}
                >
                  Save changes
                </Button>
              </div>
            </>
          ) : (
            <p>Nothing to change.</p>
          )}
        </div>
      )}
    </section>
  );
}
