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
  } | null>(null);
  /** The column whose right line is under the mouse. */
  function lineAt(event: { target: EventTarget; clientX: number }) {
    // The line is drawn by the heading itself, not by a button inside it.
    const index = headCells(table.current).findIndex(
      (cell) => cell === event.target,
    );
    if (index < 0) return -1;
    const { right } = headCells(table.current)[index].getBoundingClientRect();
    const left = right - event.clientX;
    return left >= -1 && left <= EDGE ? index : -1;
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
        // Not on the table: a double click must still arrive at the heading.
        (event.target as Element).setPointerCapture(event.pointerId);
        drag.current = {
          key: labels[index],
          pointerId: event.pointerId,
          startX: event.clientX,
          startWidth: columns.width(labels[index]),
        };
      }}
      onPointerMove={(event) => {
        const active = drag.current;
        if (active?.pointerId !== event.pointerId) return;
        columns.resize(
          active.key,
          active.startWidth + event.clientX - active.startX,
        );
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
