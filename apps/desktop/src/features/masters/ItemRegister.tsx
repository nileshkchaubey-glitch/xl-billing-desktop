import { useMemo, useRef, type ReactNode } from 'react';
import { usePageMemory } from '../../components/pageMemory';
import type { Item } from '../../../../../packages/contracts';
import { EmptyState } from '../../components/EmptyState';
import { Icon } from '../../components/Icon';
import { PageHeader } from '../../components/PageHeader';
import {
  filterRegisterRows,
  RegisterSearch,
} from '../../components/RegisterSearch';
import { money } from '../../lib/money';
import { ItemColumns, ItemSortHeader } from './ItemRegisterColumns';

const pageSize = 100;
const optionalColumns = ['Brand', 'Unit', 'Packing', 'Qty decimals'];
const collator = new Intl.Collator('en-IN', {
  numeric: true,
  sensitivity: 'base',
});

const nameCell = (text: string) => (
  <span className="item-cell-text" title={text || '—'}>
    {text || '—'}
  </span>
);

const columns = [
  {
    key: 'name',
    label: 'Item name',
    content: (item: Item) => (
      <strong className="item-cell-text" title={item.name}>
        {item.name}
      </strong>
    ),
  },
  {
    key: 'brand',
    label: 'Brand',
    content: (item: Item) => nameCell(item.brand),
  },
  {
    key: 'unit',
    label: 'Unit',
    content: (item: Item) => (
      <span className="item-unit-pill">{item.unit}</span>
    ),
  },
  {
    key: 'packing',
    label: 'Packing',
    content: (item: Item) => nameCell(item.packing),
  },
  {
    key: 'qtyPrecision',
    label: 'Qty decimals',
    numeric: true,
    content: (item: Item) => item.qtyPrecision,
  },
  {
    key: 'saleRatePaise',
    label: 'Master sale rate',
    numeric: true,
    content: (item: Item) => (
      <span className="item-rate">{money(item.saleRatePaise)}</span>
    ),
  },
] as const;

type SortKey = (typeof columns)[number]['key'];

function compareItems(left: Item, right: Item, key: SortKey) {
  if (key === 'saleRatePaise') {
    const difference = BigInt(left.saleRatePaise) - BigInt(right.saleRatePaise);
    return difference < 0n ? -1 : difference > 0n ? 1 : 0;
  }
  if (key === 'qtyPrecision') return left.qtyPrecision - right.qtyPrecision;
  return collator.compare(left[key], right[key]);
}

export function ItemRegister({
  items,
  search,
  onSearch,
  onAddItem,
  onEdit,
  renderTrace,
  rowActions,
  notice,
}: {
  items: Item[];
  search: string;
  onSearch: (search: string) => void;
  onAddItem: () => void;
  onEdit?: (item: Item) => void;
  renderTrace?: (item: Item | null) => ReactNode;
  /** Extra row buttons (Adjust stock, Fix cost once stock has started). */
  rowActions?: (item: Item) => ReactNode;
  /** Short status line shown under the header, e.g. a saved correction. */
  notice?: ReactNode;
}) {
  // Filters, sort, page, columns and the open item history stay while the
  // app is open, so Back from an invoice returns to the same place (#77).
  const [trace, setTrace] = usePageMemory<{ item: Item | null } | null>(
    'items',
    'trace',
    null,
  );
  const [pagination, setPagination] = usePageMemory('items', 'pagination', {
    search,
    page: 0,
  });
  const [unit, setUnit] = usePageMemory('items', 'unit', '');
  const [sort, setSort] = usePageMemory<{ key: SortKey; descending: boolean }>(
    'items',
    'sort',
    { key: 'name', descending: false },
  );
  const [hidden, setHidden] = usePageMemory<string[]>('items', 'hidden', []);
  const searchInput = useRef<HTMLInputElement>(null);
  const visibleColumns = columns.filter(
    (column) => !hidden.includes(column.label),
  );
  const units = useMemo(
    () => [...new Set(items.map((item) => item.unit))].sort(collator.compare),
    [items],
  );
  const matchingItems = useMemo(() => {
    const filtered = filterRegisterRows(items, search, (item) => [
      item.name,
      item.brand,
      item.unit,
      item.packing,
    ]).filter((item) => !unit || item.unit === unit);
    return filtered.sort(
      (left, right) =>
        compareItems(left, right, sort.key) * (sort.descending ? -1 : 1) ||
        collator.compare(left.name, right.name) ||
        (left.id < right.id ? -1 : left.id === right.id ? 0 : 1),
    );
  }, [items, search, sort, unit]);
  const lastPage = Math.max(0, Math.ceil(matchingItems.length / pageSize) - 1);
  const page =
    pagination.search === search ? Math.min(pagination.page, lastPage) : 0;
  const visibleItems = matchingItems.slice(
    page * pageSize,
    (page + 1) * pageSize,
  );

  function updateSearch(next: string) {
    setPagination({ search: next, page: 0 });
    onSearch(next);
  }

  return (
    <>
      <PageHeader
        eyebrow="ITEM REGISTER"
        title="Items"
        description="Manage master sale rates and look up rates from saved invoices."
        actions={
          <button className="button primary" onClick={onAddItem}>
            <Icon name="plus" />
            Add Item
          </button>
        }
      />
      {notice}
      <div className="items-workspace">
        {renderTrace && (
          <div
            className="item-register-views"
            role="group"
            aria-label="Item Register view"
          >
            <button
              type="button"
              className="button"
              aria-pressed={!trace}
              onClick={() => setTrace(null)}
            >
              Item Master
            </button>
            <button
              type="button"
              className="button"
              aria-pressed={!!trace}
              onClick={() => {
                if (!trace) setTrace({ item: null });
              }}
            >
              Sales Rate History
            </button>
          </div>
        )}
        {trace && renderTrace ? (
          <div key={trace.item?.id ?? 'all-rates'}>
            {renderTrace(trace.item)}
          </div>
        ) : (
          <section
            className="card register item-register"
            aria-label="Item Master"
          >
            <div className="item-search-toolbar">
              <RegisterSearch
                inputRef={searchInput}
                label="Search Items"
                placeholder="Search name, brand, unit or packing"
                clearLabel="Clear Item search"
                value={search}
                onChange={updateSearch}
              />
              <label className="item-register-field">
                <span>Unit</span>
                <select
                  value={unit}
                  onChange={(event) => {
                    setUnit(event.target.value);
                    setPagination({ search, page: 0 });
                  }}
                >
                  <option value="">All units</option>
                  {units.map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </label>
              <ItemColumns
                columns={optionalColumns}
                hidden={hidden}
                onChange={(next) => {
                  setHidden(next);
                  if (
                    columns.some(
                      (column) =>
                        column.key === sort.key && next.includes(column.label),
                    )
                  ) {
                    setSort({ key: 'name', descending: false });
                    setPagination({ search, page: 0 });
                  }
                }}
              />
            </div>
            <div
              className="register-scroll"
              role="region"
              aria-label="Items, scroll horizontally for all columns"
              tabIndex={0}
            >
              <table className="item-table">
                <thead>
                  <tr>
                    {visibleColumns.map((column) => (
                      <ItemSortHeader
                        key={column.key}
                        label={column.label}
                        numeric={'numeric' in column}
                        direction={
                          sort.key === column.key
                            ? sort.descending
                              ? 'descending'
                              : 'ascending'
                            : undefined
                        }
                        onSort={() => {
                          setSort({
                            key: column.key,
                            descending:
                              sort.key === column.key && !sort.descending,
                          });
                          setPagination({ search, page: 0 });
                        }}
                      />
                    ))}
                    {(onEdit || renderTrace || rowActions) && (
                      <th scope="col">Actions</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {visibleItems.map((item) => (
                    <tr key={item.id}>
                      {visibleColumns.map((column) => (
                        <td
                          key={column.key}
                          className={
                            'numeric' in column ? 'text-right' : undefined
                          }
                        >
                          {column.content(item)}
                        </td>
                      ))}
                      {(onEdit || renderTrace || rowActions) && (
                        <td>
                          <div className="item-row-actions">
                            {renderTrace && (
                              <button
                                type="button"
                                className="button"
                                aria-label={`Trace sales for ${item.name}`}
                                onClick={() => setTrace({ item })}
                              >
                                Trace sales
                              </button>
                            )}
                            {onEdit && (
                              <button
                                type="button"
                                className="button"
                                aria-label={`Edit Item ${item.name}`}
                                onClick={() => onEdit(item)}
                              >
                                Edit
                              </button>
                            )}
                            {rowActions?.(item)}
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {items.length > 0 ? (
              <div className="register-toolbar item-register-footer">
                <span className="muted" role="status">
                  {matchingItems.length > 0
                    ? `Showing ${page * pageSize + 1}–${Math.min((page + 1) * pageSize, matchingItems.length)} of ${matchingItems.length} matching Items`
                    : 'No matching Items'}
                </span>
                {matchingItems.length > pageSize && (
                  <nav aria-label="Item pages">
                    <button
                      className="button"
                      type="button"
                      aria-label="Previous Items page"
                      disabled={page === 0}
                      onClick={() => setPagination({ search, page: page - 1 })}
                    >
                      Previous
                    </button>
                    <button
                      className="button"
                      type="button"
                      aria-label="Next Items page"
                      disabled={page === lastPage}
                      onClick={() => setPagination({ search, page: page + 1 })}
                    >
                      Next
                    </button>
                  </nav>
                )}
              </div>
            ) : (
              <EmptyState
                title="Add your first Item"
                description="Add Item and sale rate"
                action="Add Item"
                onAction={onAddItem}
              />
            )}
          </section>
        )}
      </div>
    </>
  );
}
