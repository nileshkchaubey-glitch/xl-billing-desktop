import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../Icon';
import { rupees } from '../../lib/money';
import { parseAmountRange, type AmountRange } from './columnFilters';

/** Funnel button in a column heading that opens a small filter box. */
export function ColumnFilter({
  label,
  active,
  children,
}: {
  label: string;
  active: boolean;
  children: (close: () => void) => ReactNode;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [style, setStyle] = useState<CSSProperties>({});
  function close(restoreFocus = true) {
    setOpen(false);
    if (restoreFocus) trigger.current?.focus({ preventScroll: true });
  }
  useLayoutEffect(() => {
    if (!open) return;
    function position() {
      if (!trigger.current || !box.current) return;
      const anchor = trigger.current.getBoundingClientRect();
      const size = box.current.getBoundingClientRect();
      setStyle({
        left: Math.max(
          8,
          Math.min(anchor.left, window.innerWidth - size.width - 8),
        ),
        top: Math.max(
          8,
          Math.min(anchor.bottom + 6, window.innerHeight - size.height - 8),
        ),
      });
    }
    position();
    box.current
      ?.querySelector<HTMLElement>('input, button')
      ?.focus({ preventScroll: true });
    function outside(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !box.current?.contains(event.target) &&
        !trigger.current?.contains(event.target)
      )
        setOpen(false);
    }
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [open]);
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={`column-filter-trigger no-print${active ? ' is-active' : ''}`}
        aria-label={`Filter ${label}${active ? ' (on)' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        title={`Filter ${label}`}
        onClick={(event) => {
          event.stopPropagation();
          if (open) close(false);
          else setOpen(true);
        }}
      >
        <Icon name="filter" />
      </button>
      {open &&
        createPortal(
          <div
            ref={box}
            id={id}
            role="dialog"
            aria-label={`Filter ${label}`}
            className="column-filter-box"
            style={style}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                close();
              }
            }}
          >
            {children(() => close())}
          </div>,
          document.body,
        )}
    </>
  );
}

function FilterButtons({ onClear }: { onClear: () => void }) {
  return (
    <div className="column-filter-actions">
      <button type="button" className="button" onClick={onClear}>
        Clear
      </button>
      <button type="submit" className="button primary">
        Apply
      </button>
    </div>
  );
}

/** "Contains" filter for a text column such as Invoice or Party. */
export function TextColumnFilter({
  label,
  value,
  onApply,
}: {
  label: string;
  value: string;
  onApply: (value: string) => void;
}) {
  return (
    <ColumnFilter label={label} active={Boolean(value.trim())}>
      {(close) => (
        <TextFilterForm
          label={label}
          value={value}
          onApply={(next) => {
            onApply(next);
            close();
          }}
        />
      )}
    </ColumnFilter>
  );
}

function TextFilterForm({
  label,
  value,
  onApply,
}: {
  label: string;
  value: string;
  onApply: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onApply(draft.trim());
      }}
    >
      <label className="field">
        <span>{label} contains</span>
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
      </label>
      <FilterButtons onClear={() => onApply('')} />
    </form>
  );
}

/** From–To filter for a money column. Amounts are typed in rupees. */
export function AmountColumnFilter({
  label,
  value,
  onApply,
}: {
  label: string;
  value: AmountRange | undefined;
  onApply: (value: AmountRange | undefined) => void;
}) {
  return (
    <ColumnFilter label={label} active={Boolean(value)}>
      {(close) => (
        <AmountFilterForm
          label={label}
          value={value}
          onApply={(next) => {
            onApply(next);
            close();
          }}
        />
      )}
    </ColumnFilter>
  );
}

function AmountFilterForm({
  label,
  value,
  onApply,
}: {
  label: string;
  value: AmountRange | undefined;
  onApply: (value: AmountRange | undefined) => void;
}) {
  const [from, setFrom] = useState(value?.min ? rupees(value.min) : '');
  const [to, setTo] = useState(value?.max ? rupees(value.max) : '');
  const [error, setError] = useState<string | null>(null);
  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = parseAmountRange(from, to);
    if (parsed.error) {
      setError(parsed.error);
      return;
    }
    onApply(parsed.range ?? undefined);
  }
  return (
    <form onSubmit={submit}>
      <div className="column-filter-range">
        <label className="field">
          <span>{label} from ₹</span>
          <input
            inputMode="decimal"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
          />
        </label>
        <label className="field">
          <span>{label} to ₹</span>
          <input
            inputMode="decimal"
            value={to}
            onChange={(event) => setTo(event.target.value)}
          />
        </label>
      </div>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <FilterButtons onClear={() => onApply(undefined)} />
    </form>
  );
}

/** Pick-one filter, for example Status or Date presets. Applies on click. */
export function ChoiceColumnFilter({
  label,
  value,
  allValue,
  options,
  onApply,
}: {
  label: string;
  value: string;
  allValue: string;
  options: [value: string, text: string][];
  onApply: (value: string) => void;
}) {
  return (
    <ColumnFilter label={label} active={value !== allValue}>
      {(close) => (
        <div role="group" aria-label={`${label} options`}>
          {options.map(([option, text]) => (
            <button
              key={option}
              type="button"
              className="column-filter-choice"
              aria-pressed={option === value}
              onClick={() => {
                onApply(option);
                close();
              }}
            >
              {option === value && <Icon name="check" />}
              {text}
            </button>
          ))}
        </div>
      )}
    </ColumnFilter>
  );
}
