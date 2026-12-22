import {
  useEffect,
  useMemo,
  useRef,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import type {
  Item,
  ItemPurchaseRates,
  ItemStockList,
  PurchaseLine,
  PurchaseRateHistory,
} from '../../../../../packages/contracts';
import { Autocomplete } from '../../components/Autocomplete';
import { money } from '../../lib/money';
import { createLocalItemSearch } from '../invoice-entry/localItemSearch';
import { formatQtyMilli, parseQtyMilli } from '../invoice-entry/stockHint';
import { BuyRateInput } from './BuyRateInput';
import {
  currentUnitRate,
  lastBuyHint,
  type PurchaseEditorLine,
} from './purchaseModel';
import type { PurchaseProblems } from './purchaseProblems';

interface Props {
  lines: PurchaseEditorLine[];
  items: Item[];
  stock: ItemStockList | null;
  lineByRow: Map<number, PurchaseLine>;
  rates: Record<string, ItemPurchaseRates>;
  rateErrors: Record<string, string>;
  saving: boolean;
  problems: PurchaseProblems;
  itemInputs: RefObject<(HTMLInputElement | null)[]>;
  packsInputs: RefObject<(HTMLInputElement | null)[]>;
  onChooseItem: (row: number, itemId: string) => void;
  onAddItem: (row: number, initialName: string) => void;
  onLoadRates: (itemId: string) => void;
  onUpdateLine: (row: number, change: Partial<PurchaseEditorLine>) => void;
  onUseRate: (row: number, rate: PurchaseRateHistory) => void;
  onNextItem: (row: number) => void;
  onRemoveRow: (row: number) => void;
  onAddRow: () => void;
}

/**
 * Keeps the focused row above the sticky Save bar (WCAG 2.2, 2.4.11), the
 * same way as New Sale. Moves only as far as needed.
 */
export function revealAboveFooter(grid: HTMLElement, target: Element) {
  const row = target.closest('tr');
  if (!row || !grid.contains(row)) return;
  const rowBox = row.getBoundingClientRect();
  if (!rowBox.height) return;
  const gridBox = grid.getBoundingClientRect();
  const targetBox = target.getBoundingClientRect();
  if (targetBox.left < gridBox.left)
    grid.scrollLeft += targetBox.left - gridBox.left - 4;
  else if (targetBox.right > gridBox.right)
    grid.scrollLeft += targetBox.right - gridBox.right + 4;
  const top = 8;
  const bottom =
    Math.min(
      window.innerHeight,
      document.querySelector('.purchase-actions')?.getBoundingClientRect()
        .top ?? window.innerHeight,
    ) - 8;
  if (rowBox.top < top) window.scrollBy(0, rowBox.top - top);
  else if (rowBox.bottom > bottom)
    window.scrollBy(0, Math.min(rowBox.top - top, rowBox.bottom - bottom));
}

function advance(event: KeyboardEvent<HTMLInputElement>, nextLabel: string) {
  if (
    event.key !== 'Enter' ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    event.nativeEvent.isComposing
  )
    return;
  const next = event.currentTarget
    .closest('tr')
    ?.querySelector<HTMLInputElement>(`input[aria-label="${nextLabel}"]`);
  if (next && !next.disabled) {
    event.preventDefault();
    next.focus({ preventScroll: true });
  }
}

/** Stock now per Item (display only; Rust owns stock). */
function stockByItem(stock: ItemStockList | null) {
  const result = new Map<string, string>();
  if (!stock?.startDate || !Array.isArray(stock.rows)) return result;
  for (const row of stock.rows) {
    if (!row.hasMovements) continue;
    const qty = parseQtyMilli(row.qty);
    if (qty !== null)
      result.set(row.itemId, `${formatQtyMilli(qty)} ${row.unit}`);
  }
  return result;
}

export function PurchaseLines({
  lines,
  items,
  stock,
  lineByRow,
  rates,
  rateErrors,
  saving,
  problems,
  itemInputs,
  packsInputs,
  onChooseItem,
  onAddItem,
  onLoadRates,
  onUpdateLine,
  onUseRate,
  onNextItem,
  onRemoveRow,
  onAddRow,
}: Props) {
  const gridRef = useRef<HTMLDivElement>(null);
  const itemSearch = useMemo(() => createLocalItemSearch(items), [items]);
  const itemById = useMemo(
    () => new Map(items.map((candidate) => [candidate.id, candidate])),
    [items],
  );
  const itemOptions = useMemo(
    () =>
      items.map((candidate) => ({
        id: candidate.id,
        name: candidate.name,
        detail: [candidate.unit, candidate.brand, candidate.packing]
          .filter(Boolean)
          .join(' · '),
      })),
    [items],
  );
  const stockNow = useMemo(() => stockByItem(stock), [stock]);
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const reveal = () => {
      if (document.activeElement)
        revealAboveFooter(grid, document.activeElement);
    };
    window.addEventListener('resize', reveal);
    return () => window.removeEventListener('resize', reveal);
  }, []);
  return (
    <div className="card line-card purchase-lines">
      <div className="section-heading">
        <h2>
          Purchase items{' '}
          <span className="count-badge">
            {lines.filter((line) => line.itemId).length}
          </span>
        </h2>
        <span className="muted">
          Blank Packs = Open Box · Rate per unit or per pack
        </span>
      </div>
      <div
        className="line-table-wrap"
        ref={gridRef}
        onFocusCapture={(event) =>
          revealAboveFooter(event.currentTarget, event.target)
        }
      >
        <table className="line-table purchase-line-table">
          <thead>
            <tr>
              <th className="row-number">#</th>
              <th className="item-column">Item</th>
              <th className="stock-column">Stock now</th>
              <th>Packs</th>
              <th>Qty</th>
              <th>Final Qty</th>
              <th>Rate kind</th>
              <th>Rate (₹)</th>
              <th className="amount-column">Amount</th>
              <th>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line, index) => {
              const item = itemById.get(line.itemId);
              const previewed = lineByRow.get(index);
              const preview =
                previewed && previewed.itemId === line.itemId
                  ? previewed
                  : undefined;
              const itemRates = line.itemId ? rates[line.itemId] : undefined;
              const hint = line.itemId
                ? lastBuyHint(itemRates, currentUnitRate(line, preview))
                : null;
              const noItems = index === 0 ? problems.items : undefined;
              const bad = noItems
                ? 'item'
                : ['item', 'packs', 'qty', 'rate'].find(
                    (field) => problems[`${field}-${index}`],
                  );
              const problemId = `line-problem-${index}`;
              const problemOf = (field: string) =>
                field === bad ? problemId : undefined;
              return (
                <tr key={index}>
                  <td className="row-number">{index + 1}</td>
                  <td>
                    <Autocomplete
                      label={`Item ${index + 1}`}
                      value={line.itemId}
                      options={itemOptions}
                      searchIds={itemSearch.search}
                      onChange={(id) => onChooseItem(index, id)}
                      onChosen={() =>
                        packsInputs.current[index]?.focus({
                          preventScroll: true,
                        })
                      }
                      onAdd={(initialName) => onAddItem(index, initialName)}
                      inputRef={(element) => {
                        itemInputs.current[index] = element;
                      }}
                      placeholder="Search or add Item"
                      disabled={saving}
                      problemId={problemOf('item')}
                    />
                    {bad && (
                      <small id={problemId} className="line-problem">
                        {noItems ?? problems[`${bad}-${index}`]}
                      </small>
                    )}
                    {/* Text only: not focusable, never blocks Save. */}
                    <small className="line-buy">
                      {!line.itemId ? (
                        <span className="line-meta">
                          Choose an item to enter quantity
                        </span>
                      ) : hint ? (
                        <>
                          <span className="line-buy-last">{hint.last}</span>
                          {hint.change && (
                            <span className="line-buy-change">
                              {hint.change}
                            </span>
                          )}
                        </>
                      ) : itemRates ? (
                        <span className="line-meta">No earlier purchase</span>
                      ) : null}
                    </small>
                    {hint?.warning && (
                      <small className="rate-inline-alert" role="note">
                        {hint.warning}
                      </small>
                    )}
                  </td>
                  <td
                    className="stock-column"
                    aria-label={`Stock now ${index + 1}`}
                  >
                    {(line.itemId && stockNow.get(line.itemId)) || '—'}
                  </td>
                  <td>
                    <input
                      ref={(element) => {
                        packsInputs.current[index] = element;
                      }}
                      aria-label={`Packs ${index + 1}`}
                      aria-description="Blank Packs means Open Box; positive Packs multiply Qty."
                      aria-invalid={bad === 'packs' || undefined}
                      aria-describedby={problemOf('packs')}
                      inputMode="numeric"
                      placeholder="—"
                      value={line.packs}
                      onChange={(event) =>
                        onUpdateLine(index, { packs: event.target.value })
                      }
                      onKeyDown={(event) => advance(event, `Qty ${index + 1}`)}
                      disabled={saving}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`Qty ${index + 1}`}
                      aria-description={
                        line.packs ? 'Quantity per pack' : 'Loose quantity'
                      }
                      aria-invalid={bad === 'qty' || undefined}
                      aria-describedby={problemOf('qty')}
                      inputMode="decimal"
                      value={line.qty}
                      onChange={(event) =>
                        onUpdateLine(index, { qty: event.target.value })
                      }
                      onKeyDown={(event) => advance(event, `Rate ${index + 1}`)}
                      disabled={saving}
                    />
                  </td>
                  <td
                    className="final-qty"
                    aria-label={`Final Qty ${index + 1}`}
                  >
                    {preview
                      ? `${preview.finalQty} ${preview.unit}`
                      : item
                        ? '—'
                        : ''}
                  </td>
                  <td>
                    <select
                      aria-label={`Rate kind ${index + 1}`}
                      value={line.rateKind}
                      onChange={(event) =>
                        onUpdateLine(index, {
                          rateKind: event.target.value as 'UNIT' | 'PACK',
                        })
                      }
                      disabled={saving}
                    >
                      <option value="UNIT">per unit</option>
                      <option value="PACK">per pack</option>
                    </select>
                  </td>
                  <td>
                    <BuyRateInput
                      row={index}
                      value={line.rate}
                      disabled={saving}
                      itemChosen={!!line.itemId}
                      rates={itemRates}
                      error={line.itemId ? rateErrors[line.itemId] : undefined}
                      problemId={problemOf('rate')}
                      onChange={(value) => onUpdateLine(index, { rate: value })}
                      onEnter={() => onNextItem(index)}
                      onOpen={() => onLoadRates(line.itemId)}
                      onUse={(rate) => onUseRate(index, rate)}
                    />
                  </td>
                  <td
                    className="amount-column"
                    aria-label={`Amount ${index + 1}`}
                  >
                    {preview ? money(preview.amountPaise) : '—'}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="icon-button row-remove"
                      aria-label={`Remove row ${index + 1}`}
                      onClick={() => onRemoveRow(index)}
                      disabled={saving}
                    >
                      ×
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="table-footer">
        <button
          type="button"
          className="text-button"
          onClick={onAddRow}
          disabled={saving}
        >
          + Add row
        </button>
        <span className="muted">Enter in Rate adds the next row</span>
      </div>
    </div>
  );
}
