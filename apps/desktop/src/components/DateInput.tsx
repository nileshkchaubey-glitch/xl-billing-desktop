import { useEffect, useId, useRef, useState, type ComponentProps } from 'react';
import { displayDate, parseDisplayDate } from '../lib/money';
import { Input } from './FormControls';
import { Icon } from './Icon';
import { useFieldControl } from './ui';

const PROBLEM = 'Enter the date as DD/MM/YYYY.';

/** YYYY-MM-DD of a full, real date, else ''. A pasted 2026-12-23 counts too. */
function isoOf(typed: string): string {
  const text = typed.trim();
  try {
    return parseDisplayDate(
      /^\d{4}-\d{2}-\d{2}$/.test(text) ? displayDate(text) : text,
    );
  } catch {
    return '';
  }
}

/**
 * Date box that always shows and reads DD/MM/YYYY (#221). The browser's own
 * date box takes the order of day and month from Windows; here it is only the
 * calendar behind the small button.
 *
 * `value` and `onChange` use YYYY-MM-DD. While the typed text is not a full
 * date the value is '', so nothing goes on with an older date than the box
 * shows, and a form around it does not send.
 */
export function DateInput({
  value,
  onChange,
  min,
  max,
  disabled,
  'aria-invalid': wrong,
  'aria-describedby': describedBy,
  ...props
}: Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'type'> & {
  value: string;
  onChange: (iso: string) => void;
}) {
  const id = useId();
  const field = useFieldControl();
  const box = useRef<HTMLInputElement>(null);
  const calendar = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState('');
  const [left, setLeft] = useState(false);
  // The typed text shows as long as it means the value. A value from somewhere
  // else, such as "Today" or Clear filters, takes its place for good.
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if (isoOf(typed) !== value) setTyped('');
  }
  const text = isoOf(typed) === value ? typed : value && displayDate(value);
  const bad = text.trim() !== '' && !isoOf(text);
  const invalid = wrong || field?.['aria-invalid'];
  const problem = bad && left && !invalid;
  useEffect(() => {
    box.current?.setCustomValidity(bad ? PROBLEM : '');
  }, [bad]);

  function change(next: string) {
    const iso = isoOf(next);
    setLeft(false);
    setTyped(iso ? displayDate(iso) : next);
    if (iso !== value) onChange(iso);
  }
  return (
    <div className="date-input">
      <Input
        placeholder="DD/MM/YYYY"
        maxLength={10}
        {...props}
        ref={box}
        value={text}
        disabled={disabled}
        aria-invalid={invalid || problem || undefined}
        aria-describedby={
          [
            describedBy ?? field?.['aria-describedby'],
            problem && `${id}-problem`,
          ]
            .filter(Boolean)
            .join(' ') || undefined
        }
        onChange={(event) => change(event.target.value)}
        onBlur={() => setLeft(true)}
      />
      {/* Only for the mouse: with the keyboard the date is typed. */}
      <button
        type="button"
        className="date-input-button"
        tabIndex={-1}
        aria-label="Open calendar"
        title="Open calendar"
        disabled={disabled}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => calendar.current?.showPicker()}
      >
        <Icon name="calendar" />
      </button>
      <input
        ref={calendar}
        className="date-input-calendar"
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        disabled={disabled}
        min={min}
        max={max}
        value={value}
        onChange={(event) => {
          change(event.target.value);
          box.current?.focus();
        }}
      />
      {problem && (
        <small id={`${id}-problem`} className="date-input-problem" role="alert">
          {PROBLEM}
        </small>
      )}
    </div>
  );
}
