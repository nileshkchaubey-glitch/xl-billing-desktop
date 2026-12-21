import type { Ref } from 'react';
import type { StockCorrectionReason } from '../../../../../packages/contracts';
import { MAX_NOTE, REASONS, type ReasonEntry } from './stockCountModel';

/** Reason (required) and note (required for Other) for a stock correction. */
export function ReasonFields({
  id,
  value,
  disabled,
  invalid,
  reasonRef,
  noteRef,
  onChange,
}: {
  id: string;
  value: ReasonEntry;
  disabled?: boolean;
  invalid?: 'reason' | 'note' | null;
  reasonRef?: Ref<HTMLSelectElement>;
  noteRef?: Ref<HTMLInputElement>;
  onChange: (next: ReasonEntry) => void;
}) {
  const other = value.reason === 'OTHER';
  return (
    <div className="stock-reason">
      <div className="field">
        <label htmlFor={`${id}-reason`}>
          <span>Reason</span>
        </label>
        <select
          id={`${id}-reason`}
          ref={reasonRef}
          required
          aria-invalid={invalid === 'reason'}
          value={value.reason}
          disabled={disabled}
          onChange={(event) =>
            onChange({
              ...value,
              reason: event.target.value as StockCorrectionReason | '',
            })
          }
        >
          <option value="">Choose a reason</option>
          {REASONS.map((reason) => (
            <option key={reason.code} value={reason.code}>
              {reason.label}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor={`${id}-note`}>
          <span>{other ? 'Note (needed for Other)' : 'Note (optional)'}</span>
        </label>
        <input
          id={`${id}-note`}
          ref={noteRef}
          autoComplete="off"
          maxLength={MAX_NOTE}
          aria-invalid={invalid === 'note'}
          value={value.note}
          disabled={disabled}
          onChange={(event) => onChange({ ...value, note: event.target.value })}
        />
      </div>
    </div>
  );
}
