import { useEffect, useState } from 'react';
import type {
  BillingApi,
  Invoice,
  InvoiceProfit,
  Item,
  ProfitLine,
} from '../../../../../packages/contracts';
import { Button } from '../../components/FormControls';
import { Icon } from '../../components/Icon';
import { StatusBadge } from '../../components/StatusBadge';
import { ListTable } from '../../components/register/ListTable';
import { errorMessage, money } from '../../lib/money';
import { unitCostText } from '../stock/stockCountModel';
import { profitReason } from './profitWords';

/** Red only below 0; the minus sign says it too. */
export function Profit({ paise }: { paise: string }) {
  return (
    <span className={BigInt(paise) < 0n ? 'profit-loss' : undefined}>
      {money(paise)}
    </span>
  );
}

const minus = (paise: string) =>
  BigInt(paise) === 0n ? '—' : money((-BigInt(paise)).toString());

function ProfitRow({ line }: { line: ProfitLine }) {
  return (
    <tr>
      <th scope="row" title={line.itemName}>
        {line.itemName}
        {line.status === 'ESTIMATED' && (
          <small>
            <StatusBadge tone="off">Estimated</StatusBadge>
          </small>
        )}
      </th>
      <td className="numeric">{money(line.amountPaise)}</td>
      <td className="numeric">{minus(line.discountSharePaise)}</td>
      <td className="numeric">
        {line.costPaise === null ? (
          <StatusBadge tone="part">Cost missing</StatusBadge>
        ) : (
          <>
            {line.finalQty} × {unitCostText(line.unitCostMillipaise)} ={' '}
            {money(line.costPaise)}
          </>
        )}
      </td>
      <td className="numeric">
        {line.profitPaise === null ? '—' : <Profit paise={line.profitPaise} />}
      </td>
    </tr>
  );
}

/** What a saved bill earned, and why (#104). For the owner; never printed. */
export function ProfitPanel({
  api,
  invoice,
  items,
  oldVersion = false,
  onSetCost,
}: {
  api: BillingApi;
  /** The latest version; give a new `key` with every version. */
  invoice: Invoice;
  /** Active items: only these are in Item costs. */
  items: Item[];
  /** The page shows an older version of the bill. */
  oldVersion?: boolean;
  /** Opens Item costs with the first item without a cost in view. */
  onSetCost?: (itemName: string) => void;
}) {
  const [profit, setProfit] = useState<InvoiceProfit | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [explained, setExplained] = useState(false);
  useEffect(() => {
    let current = true;
    api.invoiceProfit(invoice.id).then(
      (result) => current && setProfit(result),
      (cause) => current && setError(errorMessage(cause)),
    );
    return () => {
      current = false;
    };
  }, [api, invoice.id]);
  const bill = profit?.bill;
  const withoutCost = items.find((item) =>
    bill?.missingItems.some((missing) => missing.itemId === item.id),
  );
  return (
    <section
      className="profit-panel no-print"
      aria-label="Profit"
      aria-busy={!profit && !error}
    >
      <div className="profit-line">
        <h2>Profit</h2>
        {error && <p role="alert">{error}</p>}
        {!profit && !error && <p role="status">Working out the profit…</p>}
        {bill?.status === 'CANCELLED' && <p>A cancelled bill has no profit.</p>}
        {bill?.status === 'IMPORTED' && (
          <p>
            This bill came from your old app without costs, so it has no profit.
          </p>
        )}
        {bill?.profitPaise && (
          <>
            <strong className="profit-amount">
              <Profit paise={bill.profitPaise} />
            </strong>
            {bill.percentOfSale !== null && (
              <span>{bill.percentOfSale}% of sale</span>
            )}
          </>
        )}
        {bill?.status === 'ESTIMATED' && (
          <StatusBadge tone="off">Estimated</StatusBadge>
        )}
        {bill?.status === 'MISSING' && (
          <StatusBadge tone="part">Cost missing</StatusBadge>
        )}
        {profit && <p>{profitReason(profit)}</p>}
        {oldVersion && bill?.profitPaise && (
          <p>This is the profit of the latest version.</p>
        )}
        {bill && profit.lines.length > 0 && (
          <div className="profit-actions">
            {withoutCost && onSetCost && (
              <Button onClick={() => onSetCost(withoutCost.name)}>
                Set cost
              </Button>
            )}
            <Button
              aria-expanded={explained}
              aria-controls="explain-profit"
              onClick={() => setExplained(!explained)}
            >
              Explain profit
              <Icon name="chevron-down" />
            </Button>
          </div>
        )}
      </div>
      {bill && explained && (
        <div
          id="explain-profit"
          className="profit-table"
          role="region"
          aria-label="Explain profit"
          tabIndex={0}
        >
          <ListTable name="Explain profit">
            <thead>
              <tr>
                <th scope="col">Item</th>
                <th scope="col" className="numeric">
                  Sale
                </th>
                <th scope="col" className="numeric">
                  Discount share
                </th>
                <th scope="col" className="numeric">
                  Qty × cost
                </th>
                <th scope="col" className="numeric">
                  Profit
                </th>
              </tr>
            </thead>
            <tbody>
              {profit.lines.map((line, index) => (
                <ProfitRow key={index} line={line} />
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total</th>
                <td className="numeric">{money(invoice.subtotalPaise)}</td>
                <td className="numeric">{minus(invoice.discountPaise)}</td>
                <td className="numeric">
                  {bill.costPaise === null ? '—' : money(bill.costPaise)}
                </td>
                <td className="numeric">
                  {bill.profitPaise === null ? (
                    '—'
                  ) : (
                    <Profit paise={bill.profitPaise} />
                  )}
                </td>
              </tr>
            </tfoot>
          </ListTable>
        </div>
      )}
    </section>
  );
}
