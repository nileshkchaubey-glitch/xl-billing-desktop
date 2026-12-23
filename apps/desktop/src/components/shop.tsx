import { createContext, useContext } from 'react';
import type { Business } from '../../../../packages/contracts';

/** The shop as saved in Settings. App gives it to every page. */
export const ShopContext = createContext<Business | null>(null);

/** Name, address and phone of the shop on top of a statement or a receipt. */
export function ShopHeading() {
  const shop = useContext(ShopContext);
  if (!shop) return null;
  return (
    <div className="statement-print-shop">
      <strong>{shop.name}</strong>
      {shop.address && <p className="preserve-lines">{shop.address}</p>}
      {shop.phone && <p>Phone: {shop.phone}</p>}
    </div>
  );
}
