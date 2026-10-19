import { useState } from 'react';
import type { Item } from '../../../../../packages/contracts';
import { EmptyState } from '../../components/EmptyState';
import { money } from '../../lib/money';

export function ItemRegister({
  items,
  search,
  onSearch,
  onAddItem,
  onEdit,
}: {
  items: Item[];
  search: string;
  onSearch: (search: string) => void;
  onAddItem: () => void;
  onEdit?: (item: Item) => void;
}) {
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
      <div className="page-heading">
        <div>
          <p className="eyebrow">ITEM MASTER</p>
          <h1>Items</h1>
          <p className="muted">
            Rates, units and quantity precision. No stock management.
          </p>
        </div>
        <button className="button primary" onClick={onAddItem}>
          + Add Item
        </button>
      </div>
      <div className="card register">
        <div className="register-toolbar">
          <input
            className="search-input"
            aria-label="Search Items"
            placeholder="Search Item name or brand…"
            value={search}
            onChange={(event) => {
              const next = event.target.value;
              setPagination({ search: next, page: 0 });
              onSearch(next);
            }}
          />
          <span className="muted">{items.length} Items</span>
        </div>
        <div className="register-scroll">
          <table>
            <thead>
              <tr>
                <th>Item name</th>
                <th>Brand / Packing</th>
                <th>Unit</th>
                <th>Qty decimals</th>
                <th className="text-right">Sale rate</th>
                {onEdit && <th>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {visibleItems.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>{item.name}</strong>
                  </td>
                  <td>
                    {[item.brand, item.packing].filter(Boolean).join(' · ') ||
                      '—'}
                  </td>
                  <td>{item.unit}</td>
                  <td>{item.qtyPrecision}</td>
                  <td className="text-right">{money(item.saleRatePaise)}</td>
                  {onEdit && (
                    <td>
                      <button
                        className="text-button"
                        aria-label={`Edit Item ${item.name}`}
                        onClick={() => onEdit(item)}
                      >
                        Edit
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {items.length > 0 && (
          <div className="register-toolbar">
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
            description="Set a sale rate and unit. The invoice can use a different rate when needed."
            action="Add Item"
            onAction={onAddItem}
          />
        )}
      </div>
    </>
  );
}
