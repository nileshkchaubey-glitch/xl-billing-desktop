import { useEffect, useState } from 'react';
import type {
  BillingApi,
  Invoice,
  InvoicePrintOptions,
  WorkspacePreferences,
} from '../../../../../packages/contracts';
import { errorMessage } from '../../lib/money';
import { Button, Select } from '../../components/FormControls';
import { Field } from '../../components/ui';
import { InvoiceDocument } from '../invoices/InvoiceDocument';
import {
  defaultPrintOptions,
  printOptionLabels,
} from '../invoices/printOptions';
import { SettingsForm } from '../../components/SettingsForm';

/** Native SQLite preferences, never browser storage or editable invoice data. */
export function InvoicePrintSettings({
  api,
  preferences,
  previewInvoiceId,
  onSaved,
  onChanged,
  onBusy,
}: {
  api: BillingApi;
  preferences: WorkspacePreferences;
  previewInvoiceId?: string;
  onSaved?: (value: WorkspacePreferences) => void;
  onChanged?: (changed: boolean) => void;
  onBusy?: (busy: boolean) => void;
}) {
  const [savedOptions, setSavedOptions] = useState<InvoicePrintOptions>(() => ({
    ...defaultPrintOptions,
    ...preferences.printOptions,
    qty: false,
    finalQty: true,
  }));
  const [options, setOptions] = useState(savedOptions);
  const [preview, setPreview] = useState<Invoice | null>(null);
  const [loading, setLoading] = useState(false);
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

  return (
    <section
      id="settings-print"
      className="settings-box settings-print-options"
      aria-labelledby="settings-print-heading"
    >
      <h2 id="settings-print-heading">Bill print (A5)</h2>
      <p className="settings-note">
        Bill number, date, Party, final quantity, Grand Total and Due always
        print. Choose what else prints.
      </p>
      <SettingsForm
        changed={
          (options.defaultTemplate ?? 'classic') !==
            (savedOptions.defaultTemplate ?? 'classic') ||
          printOptionLabels.some(
            ({ key }) => options[key] !== savedOptions[key],
          )
        }
        saveLabel="Save print settings"
        savedText="Bill print settings saved"
        shortcut
        actions={
          <Button onClick={() => setOptions({ ...defaultPrintOptions })}>
            Restore defaults
          </Button>
        }
        onSave={async () => {
          // Read the newest native preferences so Settings cannot erase saved Sales widths.
          const current = await api.getPreferences();
          const saved = await api.savePreferences({
            ...current,
            printOptions: options,
          });
          setSavedOptions(options);
          onSaved?.(saved);
        }}
        onChanged={onChanged}
        onBusy={onBusy}
      >
        <Field label="Default print template">
          <Select
            value={options.defaultTemplate ?? 'classic'}
            onChange={(event) => {
              const value = event.target.value;
              if (value === 'classic' || value === 'compact-wholesale-a5')
                setOptions((current) => ({
                  ...current,
                  defaultTemplate: value,
                }));
            }}
          >
            <option value="classic">Classic</option>
            <option value="compact-wholesale-a5">Compact Wholesale A5</option>
          </Select>
        </Field>
        <div
          className="settings-checks"
          role="group"
          aria-label="What prints on the bill"
        >
          {printOptionLabels.map(({ key, label }) => (
            <label key={key}>
              <input
                type="checkbox"
                checked={options[key]}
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
      </SettingsForm>
      <div className="settings-print-preview no-print">
        <h3>How your last bill will print</h3>
        {error && <p role="alert">{error}</p>}
        {loading && <p role="status">Opening your last bill…</p>}
        {preview ? (
          <div
            className="settings-print-paper"
            role="region"
            aria-label="Bill preview"
            tabIndex={0}
          >
            <InvoiceDocument
              invoice={preview}
              options={options}
              template={options.defaultTemplate ?? 'classic'}
            />
          </div>
        ) : !loading ? (
          <p className="settings-note">Save a bill first to see it here.</p>
        ) : null}
      </div>
    </section>
  );
}
