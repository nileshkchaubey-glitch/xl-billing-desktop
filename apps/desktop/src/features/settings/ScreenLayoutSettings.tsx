import { useState } from 'react';
import type {
  BillingApi,
  WordSize,
  WordSizeService,
  WorkspacePreferences,
} from '../../../../../packages/contracts';
import { EntryColumnPreset } from '../../components/EntryColumnPreset';
import { Select } from '../../components/FormControls';
import { Field } from '../../components/ui';
import { SettingsForm } from '../../components/SettingsForm';

/** Size of words, row height and columns of this PC. */
export function ScreenLayoutSettings({
  api,
  preferences,
  wordSize,
  onSaved,
  onChanged,
  onBusy,
}: {
  api: BillingApi;
  preferences: WorkspacePreferences;
  wordSize?: WordSizeService;
  onSaved?: (value: WorkspacePreferences) => void;
  onChanged?: (changed: boolean) => void;
  onBusy?: (busy: boolean) => void;
}) {
  const [saved, setSaved] = useState({
    density: preferences.density,
    salesColumns: preferences.salesColumns,
    entryColumns: preferences.entryColumns ?? 'STANDARD',
  });
  const [savedSize, setSavedSize] = useState(
    () => wordSize?.current() ?? 'NORMAL',
  );
  const [size, setSize] = useState(savedSize);
  const [density, setDensity] = useState(saved.density);
  const [salesColumns, setSalesColumns] = useState(saved.salesColumns);
  const [entryColumns, setEntryColumns] = useState(saved.entryColumns);
  return (
    <SettingsForm
      changed={
        size !== savedSize ||
        density !== saved.density ||
        salesColumns !== saved.salesColumns ||
        entryColumns !== saved.entryColumns
      }
      saveLabel="Save screen layout"
      savedText="Screen layout saved"
      shortcut
      onSave={async () => {
        const chosen = { density, salesColumns, entryColumns };
        const result = await api.savePreferences(chosen);
        setSaved(chosen);
        onSaved?.(result);
        if (size !== savedSize) {
          await wordSize?.save(size);
          setSavedSize(size);
        }
      }}
      onChanged={onChanged}
      onBusy={onBusy}
    >
      {wordSize && (
        <Field
          label="Size of words and buttons"
          hint="Normal fits the screen of this PC."
        >
          <Select
            value={size}
            onChange={(event) => setSize(event.target.value as WordSize)}
          >
            <option value="SMALL">Small: more fits on the screen</option>
            <option value="NORMAL">Normal</option>
            <option value="BIG">Big</option>
          </Select>
        </Field>
      )}
      <Field label="Row height in lists">
        <Select
          value={density}
          onChange={(event) =>
            setDensity(event.target.value as WorkspacePreferences['density'])
          }
        >
          <option value="COMFORTABLE">Normal</option>
          <option value="COMPACT">Small: more rows fit on the screen</option>
        </Select>
      </Field>
      <Field label="Columns in the Sale list">
        <Select
          value={salesColumns}
          onChange={(event) =>
            setSalesColumns(
              event.target.value as WorkspacePreferences['salesColumns'],
            )
          }
        >
          <option value="STANDARD">Without Received</option>
          <option value="DETAILED">With Received</option>
        </Select>
      </Field>
      <EntryColumnPreset value={entryColumns} onChange={setEntryColumns} />
    </SettingsForm>
  );
}
