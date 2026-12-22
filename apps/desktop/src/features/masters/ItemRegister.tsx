import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { usePageMemory } from '../../components/pageMemory';
import type { Item } from '../../../../../packages/contracts';
import { EmptyState } from '../../components/EmptyState';
import { Button, Select } from '../../components/FormControls';
import { Icon } from '../../components/Icon';
import { filterRegisterRows } from '../../components/RegisterSearch';
import {
  ListHeading,
  ListMatches,
  ListPages,
  ListSearch,
  NoMatches,
} from '../../components/register/ListParts';
import {
  registerRowKeys,
  ROW_FOCUS,
} from '../../components/register/rowKeyboard';
import {
  nextSort,
  SortHeader,
  type RegisterSort,
} from '../../components/register/SortHeader';
import { money } from '../../lib/money';
import { ItemColumns } from './ItemColumns';

const pageSize = 100;
const optionalColumns = ['Brand', 'Unit', 'Packing', 'Qty decimals'];
const collator = new Intl.Collator('en-IN', {
  numeric: true,
  sensitivity: 'base',
});

const longText = (text: string) => (
  <span className="item-text" title={text || '—'}>
    {text || '—'}
  </span>
);

const columns = [
  { key: 'name', label: 'Item', content: (item: Item) => item.name },
  {
    key: 'brand',
    label: 'Brand',
    content: (item: Item) => longText(item.brand),
  },
  { key: 'unit', label: 'Unit', content: (item: Item) => item.unit },
  {
    key: 'packing',
    label: 'Packing',
    content: (item: Item) => longText(item.packing),
  },
  {
    key: 'qtyPrecision',
    label: 'Qty decimals',
    numeric: true,
    content: (item: Item) => item.qtyPrecision,
  },
  {
    key: 'saleRatePaise',
    label: 'Sale rate',
    numeric: true,
    content: (item: Item) => money(item.saleRatePaise),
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
  const [sort, setSort] = usePageMemory<RegisterSort<SortKey>>(
    'items',
    'sort',
    { field: 'name', descending: false },
  );
  const [hidden, setHidden] = usePageMemory<string[]>('items', 'hidden', []);
  const searchInput = useRef<HTMLInputElement>(null);
  const table = useRef<HTMLTableElement>(null);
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
        compareItems(left, right, sort.field) * (sort.descending ? -1 : 1) ||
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

  // Back from the sales history of one Item: its row has the focus again.
  const returnTo = useRef<string | null>(null);
  function closeHistory() {
    returnTo.current = trace?.item?.id ?? null;
    setTrace(null);
  }
  useEffect(() => {
    if (trace || !returnTo.current) return;
    table.current
      ?.querySelector<HTMLElement>(
        `tr[data-item-id="${CSS.escape(returnTo.current)}"] [${ROW_FOCUS}]`,
      )
      ?.focus();
    returnTo.current = null;
  }, [trace]);

  const toFirstPage = (query = search) =>
    setPagination({ search: query, page: 0 });
  function updateSearch(next: string) {
    toFirstPage(next);
    onSearch(next);
  }
  function clearFilters() {
    updateSearch('');
    setUnit('');
    searchInput.current?.focus();
  }
  function changeSort(next: RegisterSort<SortKey>) {
    setSort(next);
    toFirstPage();
  }
  const hasActions = Boolean(onEdit || renderTrace || rowActions);

  return (
    <>
      <ListHeading title="Items" chip="Items & Stock">
        {renderTrace && (
          <div className="item-views" role="group" aria-label="Items view">
            <button
              type="button"
              aria-pressed={!trace}
              onClick={() => trace && closeHistory()}
            >
              Item list
            </button>
            <button
              type="button"
              aria-pressed={!!trace}
              onClick={() => {
                if (!trace) setTrace({ item: null });
              }}
            >
              Sales history
            </button>
          </div>
        )}
        <Button kind="main" onClick={onAddItem}>
          <Icon name="plus" />
          Add Item
        </Button>
      </ListHeading>
      {notice}
      {trace && renderTrace ? (
        <div
          key={trace.item?.id ?? 'all-rates'}
          onKeyDown={(event) => {
            // A menu, a search with text and a row use the first Esc.
            if (
              event.key !== 'Escape' ||
              event.defaultPrevented ||
              event.nativeEvent.isComposing
            )
              return;
            event.preventDefault();
            closeHistory();
          }}
        >
          {renderTrace(trace.item)}
        </div>
      ) : (
        <section className="bill-list item-list" aria-label="Item list">
          <div className="list-tools">
            <ListSearch
              label="Search Items"
              placeholder="Search name, brand, unit or packing"
              value={search}
              onChange={updateSearch}
              inputRef={searchInput}
              tableRef={table}
            />
            <Select
              aria-label="Unit filter"
              value={unit}
              onChange={(event) => {
                setUnit(event.target.value);
                toFirstPage();
              }}
            >
              <option value="">All units</option>
              {units.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </Select>
            <ItemColumns
              columns={optionalColumns}
              hidden={hidden}
              onChange={(next) => {
                setHidden(next);
                if (
                  columns.some(
                    (column) =>
                      column.key === sort.field && next.includes(column.label),
                  )
                )
                  changeSort({ field: 'name', descending: false });
              }}
            />
          </div>
          <ListMatches
            text={`${matchingItems.length} matching / ${items.length} saved Items`}
            onClear={search || unit ? clearFilters : undefined}
          />
          <div className="card register list-table-card">
            {items.length === 0 ? (
              <EmptyState
                title="Add your first Item"
                description="Add its name and sale rate."
                action="Add Item"
                onAction={onAddItem}
              />
            ) : matchingItems.length === 0 ? (
              <NoMatches
                text="No Items match these filters."
                onReset={clearFilters}
              />
            ) : (
              <>
                <div
                  className="register-scroll"
                  role="region"
                  aria-label="Items, scroll horizontally for all columns"
                  tabIndex={0}
                >
                  <table
                    ref={table}
                    className="bill-table item-table"
                    onKeyDown={registerRowKeys(table, searchInput)}
                  >
                    <thead>
                      <tr>
                        {visibleColumns.map((column) => (
                          <SortHeader
                            key={column.key}
                            label={column.label}
                            field={column.key}
                            sort={sort}
                            onSort={(field) =>
                              changeSort(nextSort(sort, field))
                            }
                            numeric={'numeric' in column}
                          />
                        ))}
                        {hasActions && <th scope="col">Actions</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {visibleItems.map((item) => (
                        <tr key={item.id} data-item-id={item.id}>
                          {visibleColumns.map((column) => (
                            <td
                              key={column.key}
                              className={
                                'numeric' in column
                                  ? 'text-right sales-money'
                                  : undefined
                              }
                            >
                              {column.key === 'name' ? (
                                <button
                                  type="button"
                                  className="invoice-link"
                                  {...{ [ROW_FOCUS]: '' }}
                                  title={item.name}
                                  onClick={() => onEdit?.(item)}
                                >
                                  {item.name}
                                </button>
                              ) : (
                                column.content(item)
                              )}
                            </td>
                          ))}
                          {hasActions && (
                            <td className="item-row-actions">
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
                              {renderTrace && (
                                <button
                                  type="button"
                                  className="button"
                                  aria-label={`Sales history of ${item.name}`}
                                  onClick={() => setTrace({ item })}
                                >
                                  Sales history
                                </button>
                              )}
                              {rowActions?.(item)}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <ListPages
                  page={page}
                  pageSize={pageSize}
                  total={matchingItems.length}
                  noun="Items"
                  onPage={(next) => setPagination({ search, page: next })}
                />
              </>
            )}
          </div>
        </section>
      )}
    </>
  );
}
