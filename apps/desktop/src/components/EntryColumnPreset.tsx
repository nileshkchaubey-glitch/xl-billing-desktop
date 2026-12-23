import { Select } from './FormControls';
import { Field } from './ui';

export function EntryColumnPreset({
  value,
  onChange,
}: {
  value: 'STANDARD' | 'DETAILS';
  onChange: (value: 'STANDARD' | 'DETAILS') => void;
}) {
  return (
    <Field label="Columns in New Sale">
      <Select
        value={value}
        onChange={(event) =>
          onChange(event.target.value as 'STANDARD' | 'DETAILS')
        }
      >
        <option value="STANDARD">Without Brand and Packing</option>
        <option value="DETAILS">With Brand and Packing</option>
      </Select>
    </Field>
  );
}
