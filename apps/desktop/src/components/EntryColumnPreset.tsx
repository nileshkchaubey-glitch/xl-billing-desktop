import { Field } from './ui';

export function EntryColumnPreset({
  value,
  disabled,
  onChange,
}: {
  value: 'STANDARD' | 'DETAILS';
  disabled?: boolean;
  onChange: (value: 'STANDARD' | 'DETAILS') => void;
}) {
  return (
    <Field label="Entry column preset">
      <select
        disabled={disabled}
        value={value}
        onChange={(event) => {
          if (
            event.target.value === 'STANDARD' ||
            event.target.value === 'DETAILS'
          )
            onChange(event.target.value);
        }}
      >
        <option value="STANDARD">Standard: billing fields</option>
        <option value="DETAILS">Details: include Brand / packing</option>
      </select>
    </Field>
  );
}
