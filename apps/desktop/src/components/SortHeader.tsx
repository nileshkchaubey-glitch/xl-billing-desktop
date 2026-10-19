import { Icon } from './Icon';

export function SortHeader({
  label,
  direction,
  numeric,
  onSort,
}: {
  label: string;
  direction?: 'ascending' | 'descending';
  numeric?: boolean;
  onSort: () => void;
}) {
  return (
    <th
      scope="col"
      aria-sort={direction ?? 'none'}
      className={numeric ? 'text-right' : undefined}
    >
      <button
        type="button"
        className="sort-header"
        aria-label={`Sort by ${label}`}
        onClick={onSort}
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
    </th>
  );
}
