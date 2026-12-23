import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type PointerEvent,
} from 'react';
import { useSessionColumnWidths, type ColumnSpec } from './columnResize';

const EDGE = 10; // the line between two headings, as wide as in register.css

function headCells(table: HTMLTableElement | null) {
  return Array.from(table?.tHead?.rows[0]?.cells ?? []);
}

/** An amount is never cut, so a money column keeps room for its longest one. */
function smallestWidth(table: HTMLTableElement, column: number) {
  const heads = headCells(table);
  if (!heads[column].matches('.text-right, .numeric')) return 0;
  const range = document.createRange();
  let widest = 0;
  for (const row of table.rows) {
    if (row.parentElement === table.tHead || row.cells.length !== heads.length)
      continue;
    range.selectNodeContents(row.cells[column]);
    widest = Math.max(widest, range.getBoundingClientRect().width);
  }
  return Math.ceil(widest) + 26;
}

/**
 * The table of every list and report: it fills its box, each row is one line
 * (list-table in register.css), and the line between two headings can be
 * dragged to make a column wider. A double click on the line sets all columns
 * back. Widths stay until the app closes. The lines are for the mouse only, so
 * Tab still goes from field to field.
 */
export function ListTable({
  name,
  ref,
  className = '',
  children,
  ...props
}: Omit<ComponentProps<'table'>, 'style'> & {
  /** Its widths are kept under this name. */
  name: string;
}) {
  const table = useRef<HTMLTableElement | null>(null);
  const [labels, setLabels] = useState<string[]>([]);
  // Columns can be hidden or change with a filter, so this looks every time.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const now = headCells(table.current).map(
      (cell, index) => `${index} ${cell.textContent}`,
    );
    setLabels((before) =>
      before.join('\n') === now.join('\n') ? before : now,
    );
  });
  const specs = useMemo(
    () =>
      Object.fromEntries(
        labels.map((label): [string, ColumnSpec] => [
          label,
          { label, min: 48, max: 1600 },
        ]),
      ),
    [labels],
  );
  const columns = useSessionColumnWidths(name, specs, table);
  const drag = useRef<{
    key: string;
    pointerId: number;
    startX: number;
    startWidth: number;
    smallest: number;
  } | null>(null);
  /** The column whose right line is under the mouse. */
  function lineAt(event: { target: EventTarget; clientX: number }) {
    // The line is drawn by the heading itself, not by a button inside it.
    const index = headCells(table.current).findIndex(
      (cell) => cell === event.target,
    );
    if (index < 0) return -1;
    const { right } = headCells(table.current)[index].getBoundingClientRect();
    return right - event.clientX <= EDGE ? index : -1;
  }
  function end(event: PointerEvent) {
    if (drag.current?.pointerId === event.pointerId) drag.current = null;
  }
  return (
    <table
      {...props}
      ref={(element) => {
        table.current = element;
        if (typeof ref === 'function') return ref(element);
        if (ref) ref.current = element;
      }}
      className={`list-table ${className}${columns.sized ? ' register-table--sized' : ''}`}
      style={columns.sized ? { width: columns.tableWidth } : undefined}
      onPointerDown={(event) => {
        const index = lineAt(event);
        if (event.button !== 0 || index < 0 || drag.current) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = {
          key: labels[index],
          pointerId: event.pointerId,
          startX: event.clientX,
          startWidth: columns.width(labels[index]),
          smallest: smallestWidth(event.currentTarget, index),
        };
      }}
      onPointerMove={(event) => {
        const active = drag.current;
        if (active?.pointerId !== event.pointerId) return;
        const width = active.startWidth + event.clientX - active.startX;
        columns.resize(active.key, Math.max(active.smallest, width));
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onDoubleClick={(event) => {
        if (lineAt(event) >= 0) columns.reset();
      }}
    >
      {columns.sized && (
        <colgroup>
          {labels.map((label) => (
            <col key={label} style={{ width: columns.width(label) }} />
          ))}
        </colgroup>
      )}
      {children}
    </table>
  );
}
