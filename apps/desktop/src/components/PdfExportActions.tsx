import { useState } from 'react';
import type {
  BillingApi,
  PdfExportKind,
  PdfExportResult,
} from '../../../../packages/contracts';
import { errorMessage } from '../lib/money';

export function pdfFileName(kind: PdfExportKind, identity: string): string {
  const slug = identity
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 65)
    .replace(/-+$/g, '');
  return (
    'XL-' +
    kind.charAt(0) +
    kind.slice(1).toLowerCase() +
    '-' +
    (slug || 'Document') +
    '.pdf'
  );
}

export function PdfExportActions({
  api,
  kind,
  fileName,
  disabled = false,
  onBusyChange,
}: {
  api: BillingApi;
  kind: PdfExportKind;
  fileName: string;
  disabled?: boolean;
  onBusyChange?: (busy: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<PdfExportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function exportPdf() {
    if (busy || disabled) return;
    setBusy(true);
    onBusyChange?.(true);
    setError(null);
    setSaved(null);
    try {
      const result = await api.exportVisiblePdf(kind, fileName);
      if (result) setSaved(result);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  }
  async function showSavedPdf() {
    if (!saved) return;
    setError(null);
    try {
      await api.revealLastPdf();
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }
  return (
    <div className="pdf-export-actions no-print" aria-busy={busy}>
      <button
        type="button"
        className="button pdf-save-button"
        disabled={busy || disabled}
        onClick={() => void exportPdf()}
      >
        {busy ? 'Creating PDF…' : 'Save PDF…'}
      </button>
      {saved && (
        <>
          <span className="pdf-export-saved" role="status" title={saved.path}>
            PDF saved: {saved.fileName}
          </span>
          <button
            type="button"
            className="button"
            disabled={busy}
            onClick={() => void showSavedPdf()}
          >
            Show PDF for sharing
          </button>
        </>
      )}
      {error && (
        <span role="alert" className="pdf-export-error">
          {error}
        </span>
      )}
    </div>
  );
}
