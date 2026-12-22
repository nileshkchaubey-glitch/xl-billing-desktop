import { useRef, useState, type RefObject } from 'react';

export interface ColumnSpec {
  label: string;
  min: number;
  max: number;
}

// Widths live for this app session only (no browser storage, no database).
const sessionWidths = new Map<string, Record<string, number>>();

/**
 * Column widths for a register. Until the first resize the table keeps its
 * normal automatic layout; the first resize measures every column and then
 * switches the table to fixed widths. Reset returns to the automatic layout.
 */
export function useSessionColumnWidths<K extends string>(
  register: string,
  specs: Record<K, ColumnSpec>,
  table: RefObject<HTMLTableElement | null>,
) {
  const keys = Object.keys(specs) as K[];
  const [widths, setWidths] = useState<Partial<Record<K, number>>>(
    () => (sessionWidths.get(register) ?? {}) as Partial<Record<K, number>>,
  );
  const sized = keys.every((key) => widths[key] !== undefined);
  function clamp(key: K, value: number) {
    const spec = specs[key];
    return Number.isFinite(value)
      ? Math.max(spec.min, Math.min(spec.max, Math.round(value)))
      : spec.min;
  }
  function measured(key: K) {
    // Spec keys are in column order, one header cell per column.
    const cell = table.current?.tHead?.rows[0]?.cells[keys.indexOf(key)];
    return clamp(key, cell?.getBoundingClientRect().width ?? 0);
  }
  function width(key: K) {
    return widths[key] ?? measured(key);
  }
  function resize(key: K, value: number) {
    const next = {} as Record<K, number>;
    for (const column of keys) next[column] = width(column);
    next[key] = clamp(key, value);
    sessionWidths.set(register, next);
    setWidths(next);
  }
  return {
    sized,
    width,
    resize,
    /** Table width while sized; undefined keeps the automatic layout. */
    tableWidth: sized
      ? keys.reduce((sum, key) => sum + (widths[key] ?? 0), 0)
      : undefined,
    reset() {
      sessionWidths.delete(register);
      setWidths({});
    },
  };
}

/** Drag or ← → (Shift for bigger steps), Home and End to resize one column. */
export function ColumnResizeHandle({
  label,
  min,
  max,
  value,
  tableId,
  onResize,
}: {
  label: string;
  min: number;
  max: number;
  /** Current width in pixels. */
  value: () => number;
  tableId: string;
  onResize: (width: number) => void;
}) {
  const drag = useRef<{
    pointerId: number;
    startX: number;
    startWidth: number;
  } | null>(null);
  const now = value();
  function cancel() {
    const active = drag.current;
    drag.current = null;
    if (active) onResize(active.startWidth);
  }
  return (
    <span
      className="register-column-resizer no-print"
      role="separator"
      aria-label={`Resize ${label} column`}
      aria-orientation="vertical"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={now}
      aria-valuetext={`${now} pixels`}
      aria-controls={tableId}
      tabIndex={0}
      title={`Resize ${label}: drag or use Left/Right arrows`}
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => {
        if (event.button !== 0 || drag.current) return;
        event.preventDefault();
        event.stopPropagation();
        event.currentTarget.focus();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startWidth: value(),
        };
      }}
      onPointerMove={(event) => {
        const active = drag.current;
        if (!active || active.pointerId !== event.pointerId) return;
        onResize(active.startWidth + event.clientX - active.startX);
      }}
      onPointerUp={(event) => {
        const active = drag.current;
        if (!active || active.pointerId !== event.pointerId) return;
        drag.current = null;
        onResize(active.startWidth + event.clientX - active.startX);
        if (event.currentTarget.hasPointerCapture(event.pointerId))
          event.currentTarget.releasePointerCapture(event.pointerId);
      }}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          // This Esc only stops the drag; the page must not go back too.
          if (drag.current) event.preventDefault();
          cancel();
          return;
        }
        const step = event.shiftKey ? 40 : 16;
        const width =
          event.key === 'ArrowLeft'
            ? value() - step
            : event.key === 'ArrowRight'
              ? value() + step
              : event.key === 'Home'
                ? min
                : event.key === 'End'
                  ? max
                  : undefined;
        if (width === undefined) return;
        event.preventDefault();
        event.stopPropagation();
        onResize(width);
      }}
    />
  );
}
