import { useRef, useState } from 'react';
import type {
  BillingApi,
  WorkspacePreferences,
} from '../../../../../packages/contracts';
import { DiscardDialog } from '../../components/DiscardDialog';
import { EntryColumnPreset } from '../../components/EntryColumnPreset';
import { Modal } from '../../components/ui';
import { InvoiceNumberingSettings } from './InvoiceNumberingSettings';
import { SettingsForm } from '../../components/SettingsForm';

/** Two small settings over New Sale; the bill behind it stays as it is. */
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
  const [savedColumns, setSavedColumns] = useState(
    preferences.entryColumns ?? 'STANDARD',
  );
  const [entryColumns, setEntryColumns] = useState(savedColumns);
  const [numberChanged, setNumberChanged] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const saves = useRef(0);
  function busy(started: boolean) {
    saves.current += started ? 1 : -1;
    onBusy(saves.current > 0);
  }
  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (open || saves.current) return;
        if (discarding) setDiscarding(false);
        else if (numberChanged || entryColumns !== savedColumns)
          setDiscarding(true);
        else onClose();
      }}
      title="New Sale settings"
      description="The bill you are making stays open behind this."
      contentClassName="form-dialog settings-dialog"
    >
      <section>
        <h3>Bill numbers</h3>
        <InvoiceNumberingSettings
          api={api}
          invoiceDate={invoiceDate}
          onSaved={onNumberingSaved}
          onChanged={setNumberChanged}
          onBusy={busy}
        />
      </section>
      <section>
        <h3>Columns</h3>
        <SettingsForm
          changed={entryColumns !== savedColumns}
          saveLabel="Save columns"
          savedText="New Sale columns saved"
          onSave={async () => {
            const latest = await api.getPreferences();
            const saved = await api.savePreferences({
              ...latest,
              entryColumns,
            });
            setSavedColumns(entryColumns);
            onPreferences(saved);
          }}
          onBusy={busy}
        >
          <EntryColumnPreset value={entryColumns} onChange={setEntryColumns} />
        </SettingsForm>
      </section>
      <DiscardDialog
        open={discarding}
        onKeepEditing={() => setDiscarding(false)}
        onDiscard={onClose}
      />
    </Modal>
  );
}
