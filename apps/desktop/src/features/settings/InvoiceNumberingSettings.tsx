import { useEffect, useState } from 'react';
import type {
  BillingApi,
  InvoiceNumberingMode,
  InvoiceNumberPreview,
} from '../../../../../packages/contracts';
import { ErrorBanner, Field } from '../../components/ui';
import { errorMessage, todayInIndia } from '../../lib/money';

export function InvoiceNumberingSettings({
  api,
  invoiceDate = todayInIndia(),
  onSaved,
  onBusy,
  disabled = false,
}: {
  api: BillingApi;
  invoiceDate?: string;
  onSaved?: () => void;
  onBusy?: (busy: boolean) => void;
  disabled?: boolean;
}) {
  const [mode, setMode] = useState<InvoiceNumberingMode | null>(null);
  const [savedMode, setSavedMode] = useState<InvoiceNumberingMode | null>(null);
  const [preview, setPreview] = useState<InvoiceNumberPreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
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
    <form
      className="form-stack"
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy || disabled || mode === null || mode === savedMode) return;
        setBusy(true);
        onBusy?.(true);
        setError(null);
        setMessage(null);
        try {
          const saved = await api.setInvoiceNumbering({ mode });
          setSavedMode(saved.mode);
          setMode(saved.mode);
          setMessage(
            'Invoice numbering saved. Existing invoice numbers stay unchanged.',
          );
          setRetry((value) => value + 1);
          onSaved?.();
        } catch (cause) {
          setError(errorMessage(cause));
        } finally {
          setBusy(false);
          onBusy?.(false);
        }
      }}
    >
      <ErrorBanner message={error} />
      <Field label="Invoice number format">
        <select
          disabled={busy || disabled || mode === null}
          value={mode ?? ''}
          onChange={(event) => {
            const value = event.target.value;
            if (value === 'XL_FY' || value === 'INV_CONTINUOUS') {
              setMode(value);
              setPreview(null);
              setMessage(null);
            }
          }}
        >
          {mode === null && <option value="">Loading formats…</option>}
          <option value="XL_FY">XL/YYYY-YY/000001 · Financial year</option>
          <option value="INV_CONTINUOUS">INV-1096 · Continuous</option>
        </select>
      </Field>
      <p className="muted">
        Financial year restarts each April. Continuous resumes above all saved
        and imported INV numbers, including cancelled invoices.
      </p>
      <p role="status">
        {preview
          ? `Indicative next number: ${preview.nextNumber}`
          : (previewError ?? 'Loading next number…')}
      </p>
      <p className="muted">
        Number assigned on Save. Switching formats preserves both counters.
      </p>
      <div className="action-buttons">
        <button
          className="button primary"
          disabled={busy || disabled || mode === null || mode === savedMode}
        >
          {busy ? 'Saving numbering…' : 'Save invoice numbering'}
        </button>
        <button
          type="button"
          className="button"
          disabled={busy || disabled}
          onClick={() => setRetry((value) => value + 1)}
        >
          Refresh numbering
        </button>
      </div>
      {message && <p role="status">{message}</p>}
    </form>
  );
}
