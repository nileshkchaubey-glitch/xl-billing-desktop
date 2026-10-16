import type { Item } from '../../../../../packages/contracts';
import { EmptyState } from '../../components/EmptyState';
import { money } from '../../lib/money';

export function ItemRegister({
  items,
  search,
  onSearch,
  onAddItem,
}: {
  items: Item[];
  search: string;
  onSearch: (search: string) => void;
  onAddItem: () => void;
}) {
  const matches = (value: string) =>
    value.toLocaleLowerCase().includes(search.toLocaleLowerCase());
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
            onChange={(event) => onSearch(event.target.value)}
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
              </tr>
            </thead>
            <tbody>
              {items
                .filter((item) => matches(`${item.name} ${item.brand}`))
                .map((item) => (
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
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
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
