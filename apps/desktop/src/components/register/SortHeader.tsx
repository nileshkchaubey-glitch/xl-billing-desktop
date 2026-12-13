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
