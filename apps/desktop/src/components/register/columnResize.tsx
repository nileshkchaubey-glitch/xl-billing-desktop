import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

export interface ColumnSpec {
  label: string;
  min: number;
  max: number;
}

/** Extra room goes to one column, so a table never leaves its box half empty. */
export function fillWidths<K extends string>(
  keys: K[],
  widths: Record<K, number>,
  room: number,
  grow: K | undefined,
): Record<K, number> {
  const extra =
    Math.floor(room) - keys.reduce((sum, key) => sum + widths[key], 0);
  return grow && extra > 0
    ? { ...widths, [grow]: widths[grow] + extra }
    : widths;
}

/**
 * The column that takes the extra room after another one was moved: the widest
 * on its right (else on its left), so the moved line stays under the mouse.
 */
export function growColumn<K extends string>(
  keys: K[],
  widths: Record<K, number>,
  moved: K | undefined,
): K | undefined {
  const at = moved ? keys.indexOf(moved) : -1;
  const widest = (list: K[]) =>
    list.reduce<K | undefined>(
      (best, key) => (!best || widths[key] > widths[best] ? key : best),
      undefined,
    );
  return widest(keys.slice(at + 1)) ?? widest(keys.slice(0, Math.max(at, 0)));
}

/** All words of a cell with spaces between its parts. */
function cellText(cell: Element) {
  const words: string[] = [];
  const walk = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) words.push(walk.currentNode.textContent ?? '');
  return words.join(' ').replace(/\s+/g, ' ').trim();
}

const cutCells = new WeakSet<HTMLElement>();
/** A cell that ends with "…" shows its full text when the mouse rests on it. */
function showCutText(event: MouseEvent) {
  const target = event.target;
  const cell =
    target instanceof Element &&
    target.closest<HTMLElement>('tbody > tr > :is(td, th)');
  if (!cell || (cell.title && !cutCells.has(cell))) return;
  const cut = [cell, ...cell.querySelectorAll('*')].some(
    (part) =>
      part.scrollWidth > part.clientWidth + 1 &&
      getComputedStyle(part).textOverflow === 'ellipsis',
  );
  if (cut) {
    cutCells.add(cell);
    cell.title = cellText(cell);
  } else if (cutCells.delete(cell)) cell.removeAttribute('title');
}

/** Room of the box around a list table, and the full text of its cut cells. */
export function useTableRoom(table: RefObject<HTMLTableElement | null>) {
  const [shown, setShown] = useState<HTMLTableElement | null>(null);
  const [room, setRoom] = useState(0);
  // The table can appear later, after its rows were read.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => setShown(table.current));
  useLayoutEffect(() => {
    const box = shown?.parentElement;
    if (!shown || !box) return;
    const read = () => setRoom(box.clientWidth);
    read();
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(read);
    observer?.observe(box);
    shown.addEventListener('mouseover', showCutText);
    return () => {
      observer?.disconnect();
      shown.removeEventListener('mouseover', showCutText);
    };
  }, [shown]);
  return room;
}

// Widths live for this app session only (no browser storage, no database).
interface SessionWidths {
  widths: Record<string, number>;
  /** The column that was moved last. */
  moved: string;
}
const sessionWidths = new Map<string, SessionWidths>();

/**
 * Column widths for a register. Until the first resize the table keeps its
 * normal automatic layout; the first resize measures every column and then
 * switches the table to fixed widths. The table always fills its box. Reset
 * returns to the automatic layout.
 */
export function useSessionColumnWidths<K extends string>(
  register: string,
  specs: Record<K, ColumnSpec>,
  table: RefObject<HTMLTableElement | null>,
) {
  const keys = Object.keys(specs) as K[];
  const [saved, setSaved] = useState(() => sessionWidths.get(register));
  const room = useTableRoom(table);
  const sized =
    keys.length > 0 && keys.every((key) => saved?.widths[key] !== undefined);
  const widths = (saved?.widths ?? {}) as Record<K, number>;
  const moved = saved?.moved as K | undefined;
  const shown = sized
    ? fillWidths(keys, widths, room, growColumn(keys, widths, moved))
    : undefined;
  function clamp(key: K, value: number) {
    const spec = specs[key];
    return Number.isFinite(value)
      ? Math.max(
          spec.min,
          Math.min(Math.max(spec.max, shown?.[key] ?? 0), Math.round(value)),
        )
      : spec.min;
  }
  function measured(key: K) {
    // Spec keys are in column order, one header cell per column.
    const cell = table.current?.tHead?.rows[0]?.cells[keys.indexOf(key)];
    // Rounded down, so all columns together still fit in the box.
    return Math.max(
      specs[key].min,
      Math.floor(cell?.getBoundingClientRect().width ?? 0),
    );
  }
  function width(key: K) {
    return shown?.[key] ?? measured(key);
  }
  function resize(key: K, value: number) {
    const next = {} as Record<K, number>;
    // Another column than before: the widths on the screen are the new start.
    for (const column of keys)
      next[column] = sized && moved === key ? widths[column] : width(column);
    next[key] = clamp(key, value);
    const state = { widths: next, moved: key };
    sessionWidths.set(register, state);
    setSaved(state);
  }
  return {
    sized,
    width,
    resize,
    /** Table width while sized; undefined keeps the automatic layout. */
    tableWidth: shown
      ? keys.reduce((sum, key) => sum + shown[key], 0)
      : undefined,
    reset() {
      sessionWidths.delete(register);
      setSaved(undefined);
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
      aria-valuemax={Math.max(max, now)}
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
