import { ActionMenu } from '../../components/ActionMenu';

export function ItemColumns({
  columns,
  hidden,
  onChange,
}: {
  columns: readonly string[];
  hidden: string[];
  onChange: (hidden: string[]) => void;
}) {
  return (
    <ActionMenu
      label="Columns"
      text="Columns"
      icon="columns"
      showChevron
      items={columns.map((label) => ({
        label,
        checked: !hidden.includes(label),
        onSelect: () =>
          onChange(
            hidden.includes(label)
              ? hidden.filter((value) => value !== label)
              : [...hidden, label],
          ),
      }))}
      footerItems={[{ label: 'Reset columns', onSelect: () => onChange([]) }]}
    />
  );
}

export function ItemSortHeader({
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
      aria-sort={direction}
      className={numeric ? 'text-right' : undefined}
    >
      <button className="item-sort-button" type="button" onClick={onSort}>
        {label}
        {direction && (
          <span aria-hidden="true">
            {direction === 'ascending' ? '↑' : '↓'}
          </span>
        )}
      </button>
    </th>
  );
}
