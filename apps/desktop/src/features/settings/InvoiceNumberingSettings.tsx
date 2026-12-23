import { useEffect, useState } from 'react';
import type {
  BillingApi,
  InvoiceNumberingMode,
  InvoiceNumberPreview,
} from '../../../../../packages/contracts';
import { Button, Select } from '../../components/FormControls';
import { ErrorBanner, Field } from '../../components/ui';
import { errorMessage, todayInIndia } from '../../lib/money';
import { SettingsForm } from '../../components/SettingsForm';

export function InvoiceNumberingSettings({
  api,
  invoiceDate = todayInIndia(),
  onSaved,
  onBusy,
  onChanged,
  shortcut = false,
}: {
  api: BillingApi;
  invoiceDate?: string;
  onSaved?: () => void;
  onBusy?: (busy: boolean) => void;
  onChanged?: (changed: boolean) => void;
  shortcut?: boolean;
}) {
  const [mode, setMode] = useState<InvoiceNumberingMode | null>(null);
  const [savedMode, setSavedMode] = useState<InvoiceNumberingMode | null>(null);
  const [preview, setPreview] = useState<InvoiceNumberPreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let current = true;
    setError(null);
    void api
      .getInvoiceNumbering()
      .then((configuration) => {
        if (!current) return;
        setMode(configuration.mode);
        setSavedMode(configuration.mode);
      })
      .catch((cause) => {
        if (current) setError(errorMessage(cause));
      });
    return () => {
      current = false;
    };
  }, [api, retry]);
  useEffect(() => {
    let current = true;
    if (mode === null) return;
    setPreview(null);
    setPreviewError(null);
    void api
      .previewInvoiceNumber(invoiceDate, mode)
      .then((value) => {
        if (current) setPreview(value);
      })
      .catch((cause) => {
        if (current) setPreviewError(errorMessage(cause));
      });
    return () => {
      current = false;
    };
  }, [api, invoiceDate, mode, retry]);
  return (
    <SettingsForm
      changed={mode !== savedMode}
      saveLabel="Save bill numbers"
      savedText="Bill numbers saved · Old bills keep their numbers"
      shortcut={shortcut}
      disabled={mode === null}
      actions={
        <Button onClick={() => setRetry((value) => value + 1)}>
          Check next number again
        </Button>
      }
      onSave={async () => {
        if (mode === null) return;
        const saved = await api.setInvoiceNumbering({ mode });
        setSavedMode(saved.mode);
        setMode(saved.mode);
        setRetry((value) => value + 1);
        onSaved?.();
      }}
      onChanged={onChanged}
      onBusy={onBusy}
    >
      <ErrorBanner message={error} />
      <Field
        label="Bill number style"
        hint="You can change it back later. Each style remembers its own last number."
      >
        <Select
          value={mode ?? ''}
          onChange={(event) => {
            setMode(event.target.value as InvoiceNumberingMode);
            setPreview(null);
          }}
        >
          {mode === null && <option value="">Loading…</option>}
          <option value="XL_FY">
            XL/2026-27/000001: starts again every April
          </option>
          <option value="INV_CONTINUOUS">INV-1096: never starts again</option>
        </Select>
      </Field>
      <p className="settings-next-number" role="status">
        {preview ? (
          <>
            Next bill number: <strong>{preview.nextNumber}</strong>
          </>
        ) : (
          (previewError ?? 'Checking the next number…')
        )}
      </p>
      <p className="settings-note">
        A bill gets its number when you save it. INV numbers go on after the
        highest INV number in the app; old import bills and cancelled bills
        count too.
      </p>
    </SettingsForm>
  );
}
