import { useEffect, useState } from 'react';
import type {
  BillingApi,
  Invoice,
  InvoicePrintOptions,
  WorkspacePreferences,
} from '../../../../../packages/contracts';
import { errorMessage } from '../../lib/money';
import { Field } from '../../components/ui';
import { InvoiceDocument } from '../invoices/InvoiceDocument';
import {
  defaultPrintOptions,
  printOptionLabels,
} from '../invoices/printOptions';

/** Native SQLite preferences, never browser storage or editable invoice data. */
export function InvoicePrintSettings({
  api,
  preferences,
  previewInvoiceId,
  onSaved,
}: {
  api: BillingApi;
  preferences: WorkspacePreferences;
  previewInvoiceId?: string;
  onSaved?: (value: WorkspacePreferences) => void;
}) {
  const [options, setOptions] = useState<InvoicePrintOptions>(() => ({
    ...defaultPrintOptions,
    ...preferences.printOptions,
    qty: false,
    finalQty: true,
  }));
  const [preview, setPreview] = useState<Invoice | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!previewInvoiceId) return;
    let active = true;
    setLoading(true);
    api
      .getInvoice(previewInvoiceId)
      .then((invoice) => {
        if (active) setPreview(invoice);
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
  }, [api, previewInvoiceId]);

  async function save() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setStatus('');
    try {
      // Read the newest native preferences so Settings cannot erase saved Sales widths.
      const current = await api.getPreferences();
      const saved = await api.savePreferences({
        ...current,
        printOptions: options,
      });
      onSaved?.(saved);
      setStatus('A5 print settings saved.');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      id="settings-print"
      className="card settings-card settings-print-options"
    >
      <h2>Invoice Print · A5</h2>
      <p className="muted">A5 Portrait · 148 × 210 mm · 10 mm margins</p>
      <p className="muted">
        Invoice number, date, Party, final quantity, Grand Total and Due are
        always printed.
      </p>
      <Field label="Default print template">
        <select
          value={options.defaultTemplate ?? 'classic'}
          disabled={busy}
          onChange={(event) => {
            const value = event.target.value;
            if (value === 'classic' || value === 'compact-wholesale-a5') {
              setOptions((current) => ({ ...current, defaultTemplate: value }));
              setStatus('');
            }
          }}
        >
          <option value="classic">Classic</option>
          <option value="compact-wholesale-a5">Compact Wholesale A5</option>
        </select>
      </Field>
      <div
        className="print-option-grid"
        role="group"
        aria-label="Invoice print fields"
      >
        {printOptionLabels.map(({ key, label }) => (
          <label className="print-option-control" key={key}>
            <input
              type="checkbox"
              checked={options[key]}
              disabled={busy}
              onChange={(event) =>
                setOptions((current) => ({
                  ...current,
                  [key]: event.target.checked,
                }))
              }
            />
            <span>{label}</span>
          </label>
        ))}
      </div>
      <div className="action-buttons">
        <button
          className="button primary"
          type="button"
          disabled={busy}
          onClick={() => void save()}
        >
          {busy ? 'Saving…' : 'Save print settings'}
        </button>
        <button
          className="button"
          type="button"
          disabled={busy}
          onClick={() => {
            setOptions({ ...defaultPrintOptions });
            setStatus('');
          }}
        >
          Restore defaults
        </button>
      </div>
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      {status && <p role="status">{status}</p>}
      <div className="settings-print-preview no-print">
        <h3>Live A5 Preview</h3>
        {loading && <p role="status">Loading saved invoice…</p>}
        {preview ? (
          <div className="settings-print-paper">
            <InvoiceDocument
              invoice={preview}
              options={options}
              template={options.defaultTemplate ?? 'classic'}
            />
          </div>
        ) : !loading ? (
          <p className="muted">
            Save an invoice to preview its recorded details.
          </p>
        ) : null}
      </div>
    </section>
  );
}
