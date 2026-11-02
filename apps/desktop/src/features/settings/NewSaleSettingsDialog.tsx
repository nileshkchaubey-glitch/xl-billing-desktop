import { useState } from 'react';
import type {
  BillingApi,
  WorkspacePreferences,
} from '../../../../../packages/contracts';
import { EntryColumnPreset } from '../../components/EntryColumnPreset';
import { ErrorBanner, Modal } from '../../components/ui';
import { errorMessage } from '../../lib/money';
import { InvoiceNumberingSettings } from './InvoiceNumberingSettings';

export function NewSaleSettingsDialog({
  api,
  invoiceDate,
  preferences,
  onPreferences,
  onNumberingSaved,
  onClose,
  onBusy,
}: {
  api: BillingApi;
  invoiceDate: string;
  preferences: WorkspacePreferences;
  onPreferences: (value: WorkspacePreferences) => void;
  onNumberingSaved: () => void;
  onClose: () => void;
  onBusy: (busy: boolean) => void;
}) {
  const [entryColumns, setEntryColumns] = useState(
    preferences.entryColumns ?? 'STANDARD',
  );
  const [numberingBusy, setNumberingBusy] = useState(false);
  const [layoutBusy, setLayoutBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open && !numberingBusy && !layoutBusy) onClose();
      }}
      title="New Sale settings"
      description="Invoice numbering and entry columns. Your current draft stays open."
    >
      <h2>Invoice Numbering</h2>
      <InvoiceNumberingSettings
        api={api}
        invoiceDate={invoiceDate}
        disabled={layoutBusy}
        onSaved={onNumberingSaved}
        onBusy={(busy) => {
          setNumberingBusy(busy);
          onBusy(busy || layoutBusy);
        }}
      />
      <h2>Entry columns</h2>
      <form
        className="form-stack"
        onSubmit={async (event) => {
          event.preventDefault();
          if (layoutBusy || numberingBusy) return;
          setLayoutBusy(true);
          onBusy(true);
          setError(null);
          setMessage(null);
          try {
            const latest = await api.getPreferences();
            const saved = await api.savePreferences({
              ...latest,
              entryColumns,
            });
            onPreferences(saved);
            setMessage('Entry columns saved.');
          } catch (cause) {
            setError(errorMessage(cause));
          } finally {
            setLayoutBusy(false);
            onBusy(false);
          }
        }}
      >
        <ErrorBanner message={error} />
        <EntryColumnPreset
          value={entryColumns}
          disabled={layoutBusy || numberingBusy}
          onChange={setEntryColumns}
        />
        <button className="button" disabled={layoutBusy || numberingBusy}>
          {layoutBusy ? 'Saving columns…' : 'Save entry columns'}
        </button>
        {message && <p role="status">{message}</p>}
      </form>
    </Modal>
  );
}
