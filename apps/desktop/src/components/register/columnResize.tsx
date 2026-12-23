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

/** In a small box the columns in `give` get narrower first, one after another. */
export function shrinkWidths<K extends string>(
  keys: K[],
  widths: Record<K, number>,
  smallest: Record<K, number>,
  room: number,
  give: K[],
): Record<K, number> {
  const next = { ...widths };
  let over = room ? keys.reduce((sum, key) => sum + widths[key], -room) : 0;
  for (const key of give) {
    const cut = Math.min(over, next[key] - smallest[key]);
    if (cut <= 0) continue;
    next[key] -= Math.ceil(cut);
    over -= Math.ceil(cut);
  }
  return next;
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

/** The width that the cells of one column need, or 0 without a layout. */
function contentWidth(table: HTMLTableElement, column: number) {
  const columns = table.tHead?.rows[0]?.cells.length;
  const range = document.createRange();
  let widest = 0;
  for (const row of table.rows) {
    const cell = row.cells[column];
    if (row.parentElement === table.tHead || row.cells.length !== columns)
      continue;
    range.selectNodeContents(cell);
    // jsdom has no layout.
    const { width = 0 } = range.getBoundingClientRect?.() ?? {};
    const { paddingLeft, paddingRight } = getComputedStyle(cell);
    widest = Math.max(
      widest,
      width + (parseFloat(paddingLeft) || 0) + (parseFloat(paddingRight) || 0),
    );
  }
  return Math.ceil(widest);
}

/** An amount is never cut: money columns keep room for their longest one. */
function moneyWidths(table: HTMLTableElement) {
  return Array.from(table.tHead?.rows[0]?.cells ?? []).map((head, column) =>
    head.matches('.text-right, .numeric, .sales-money')
      ? contentWidth(table, column)
      : 0,
  );
}

// Widths live for this app session only (no browser storage, no database).
interface SessionWidths {
  widths: Record<string, number>;
  /** The column that was moved last. */
  moved: string;
  /** The column that takes the extra room. */
  grow: string | undefined;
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
  // Other rows can bring a longer amount, so this looks after every change.
  const [money, setMoney] = useState<number[]>([]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    if (!sized || !table.current) return;
    const now = moneyWidths(table.current);
    setMoney((before) => (before.join() === now.join() ? before : now));
  });
  const smallest = (key: K) =>
    Math.max(specs[key].min, money[keys.indexOf(key)] ?? 0);
  const widths = Object.fromEntries(
    keys.map((key) => [key, Math.max(saved?.widths[key] ?? 0, smallest(key))]),
  ) as Record<K, number>;
  const moved = saved?.moved as K | undefined;
  const shown = sized
    ? fillWidths(keys, widths, room, saved?.grow as K | undefined)
    : undefined;
  function clamp(key: K, value: number) {
    const spec = specs[key];
    return Number.isFinite(value)
      ? Math.max(
          smallest(key),
          Math.min(Math.max(spec.max, shown?.[key] ?? 0), Math.round(value)),
        )
      : smallest(key);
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
    let grow = saved?.grow as K | undefined;
    if (!sized || moved !== key) {
      // Texts take the extra room, amounts only when there is no text.
      const money = table.current ? moneyWidths(table.current) : [];
      grow =
        growColumn(
          keys.filter((column, at) => column === key || !money[at]),
          next,
          key,
        ) ?? growColumn(keys, next, key);
      // It gives its empty part first.
      const content =
        grow && table.current
          ? contentWidth(table.current, keys.indexOf(grow))
          : 0;
      if (grow && content)
        next[grow] = Math.min(next[grow], Math.max(smallest(grow), content));
    }
    next[key] = clamp(key, value);
    const state = { widths: next, moved: key, grow };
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
