import { useState, type ReactNode } from 'react';
import type { Item } from '../../../../../packages/contracts';
import { EmptyState } from '../../components/EmptyState';
import { Icon } from '../../components/Icon';
import { PageHeader } from '../../components/PageHeader';
import { money } from '../../lib/money';

export function ItemRegister({
  items,
  search,
  onSearch,
  onAddItem,
  onEdit,
  renderTrace,
}: {
  items: Item[];
  search: string;
  onSearch: (search: string) => void;
  onAddItem: () => void;
  onEdit?: (item: Item) => void;
  renderTrace?: (item: Item) => ReactNode;
}) {
  const [traceItem, setTraceItem] = useState<Item | null>(null);
  const [pagination, setPagination] = useState({ search, page: 0 });
  const normalizedSearch = search.toLocaleLowerCase();
  const matchingItems = items.filter((item) =>
    `${item.name} ${item.brand}`.toLocaleLowerCase().includes(normalizedSearch),
  );
  const pageSize = 100;
  const lastPage = Math.max(0, Math.ceil(matchingItems.length / pageSize) - 1);
  const page =
    pagination.search === search ? Math.min(pagination.page, lastPage) : 0;
  const visibleItems = matchingItems.slice(
    page * pageSize,
    (page + 1) * pageSize,
  );
  return (
    <>
      <PageHeader
        eyebrow="ITEM MASTER"
        title="Items"
        description="Search Items by name or brand. Trace saved sales across all parties."
        actions={
          <button className="button primary" onClick={onAddItem}>
            <Icon name="plus" />
            Add Item
          </button>
        }
      />
      <div className="items-workspace">
        <div className="item-search-toolbar">
          <div className="search-control">
            <Icon name="search" />
            <input
              className="search-input"
              aria-label="Search Items"
              placeholder="Search Item name or brand…"
              autoFocus
              autoComplete="off"
              value={search}
              onChange={(event) => {
                const next = event.target.value;
                setPagination({ search: next, page: 0 });
                onSearch(next);
              }}
            />
          </div>
          <span className="item-count-pill">{items.length} Items</span>
        </div>
        <div className="card register item-register">
          <div
            className="register-scroll"
            role="region"
            aria-label="Items, scroll horizontally for all columns"
            tabIndex={0}
          >
            <table className="item-table">
              <thead>
                <tr>
                  <th>Item name</th>
                  <th>Brand</th>
                  <th>Unit</th>
                  <th>Packing</th>
                  <th>Qty decimals</th>
                  <th className="text-right">Sale rate</th>
                  {(onEdit || renderTrace) && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {visibleItems.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.name}</strong>
                    </td>
                    <td>{item.brand || '—'}</td>
                    <td>
                      <span className="item-unit-pill">{item.unit}</span>
                    </td>
                    <td>{item.packing || '—'}</td>
                    <td>{item.qtyPrecision}</td>
                    <td className="text-right item-rate">
                      {money(item.saleRatePaise)}
                    </td>
                    {(onEdit || renderTrace) && (
                      <td>
                        {renderTrace && (
                          <button
                            className="button"
                            aria-label={`Trace sales for ${item.name}`}
                            onClick={() => setTraceItem(item)}
                          >
                            Trace sales
                          </button>
                        )}
                        {onEdit && (
                          <button
                            className="button item-edit-button"
                            aria-label={`Edit Item ${item.name}`}
                            onClick={() => onEdit(item)}
                          >
                            Edit
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {items.length > 0 && (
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
                    aria-label="Previous Items page"
                    disabled={page === 0}
                    onClick={() => setPagination({ search, page: page - 1 })}
                  >
                    Previous
                  </button>
                  <button
                    className="button"
                    aria-label="Next Items page"
                    disabled={page === lastPage}
                    onClick={() => setPagination({ search, page: page + 1 })}
                  >
                    Next
                  </button>
                </nav>
              )}
            </div>
          )}
          {!items.length && (
            <EmptyState
              title="Add your first Item"
              description="Add Item and sale rate"
              action="Add Item"
              onAction={onAddItem}
            />
          )}
        </div>
        {traceItem && renderTrace && (
          <div key={traceItem.id}>{renderTrace(traceItem)}</div>
        )}
      </div>
    </>
  );
}
