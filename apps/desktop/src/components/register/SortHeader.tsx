import type { ReactNode } from 'react';
import { Icon } from '../Icon';

export interface RegisterSort<F extends string> {
  field: F;
  descending: boolean;
}

/** Next sort after a heading is activated: same field flips, a new field starts ascending. */
export function nextSort<F extends string>(
  current: RegisterSort<F>,
  field: F,
): RegisterSort<F> {
  return {
    field,
    descending: current.field === field ? !current.descending : false,
  };
}

/**
 * Sorted copy of bills that Rust gives newest first. Rows with the same value
 * keep that order, so the newest saved bill of a day is on top. By date with
 * the oldest first it is the last one of its day.
 */
export function sortBills<T, F extends string>(
  rows: readonly T[],
  sort: RegisterSort<F>,
  compare: (left: T, right: T, field: F) => number,
): T[] {
  const copy = [...rows];
  if (sort.field === 'DATE' && !sort.descending) copy.reverse();
  return copy.sort(
    (left, right) =>
      (sort.descending ? -1 : 1) * compare(left, right, sort.field),
  );
}

/** A sortable column heading used by every register. */
export function SortHeader<F extends string>({
  label,
  field,
  sort,
  onSort,
  numeric = false,
  children,
}: {
  label: string;
  field: F;
  sort: RegisterSort<F>;
  onSort: (field: F) => void;
  numeric?: boolean;
  children?: ReactNode;
}) {
  const direction =
    sort.field === field
      ? sort.descending
        ? 'descending'
        : 'ascending'
      : 'none';
  return (
    <th
      scope="col"
      aria-label={label}
      aria-sort={direction}
      className={numeric ? 'text-right' : undefined}
    >
      <button
        type="button"
        className="sort-header"
        aria-label={`Sort by ${label}`}
        onClick={() => onSort(field)}
      >
        {label}
        <Icon
          name={
            direction === 'ascending'
              ? 'arrow-up'
              : direction === 'descending'
                ? 'arrow-down'
                : 'sort'
          }
        />
      </button>
      {children}
    </th>
  );
}
