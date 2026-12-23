import { RateHistory } from './RateHistory';
import { unusualRateAlert } from './rateAlert';
import {
  useEffect,
  useMemo,
  useRef,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import type { Item, ItemRateHistory } from '../../../../../packages/contracts';
import { Autocomplete } from '../../components/Autocomplete';
import { money, rupees, type EditorLine } from '../../lib/money';
import type { InvoiceProblems } from './invoiceProblems';
import type { InvoicePreview } from './invoiceSnapshot';
import { createLocalItemSearch } from './localItemSearch';
import { lineStockHints, type StockNow } from './stockHint';

interface Props {
  manualRateHistory?: boolean;
  lines: EditorLine[];
  items: Item[];
  /** Stock now per Item (display only); null hides every stock hint. */
  stock?: StockNow | null;
  preview: InvoicePreview | null;
  saving: boolean;
  problems?: InvoiceProblems;
  entryColumns?: 'STANDARD' | 'DETAILS';
  rateHistory: Record<
    number,
    {
      itemId: string;
      rates: ItemRateHistory[];
      error?: string;
      loading?: boolean;
    }
  >;
  historyKey: string;
  onLoadRateHistory: (index: number, itemId: string) => Promise<void>;
  itemInputs: RefObject<(HTMLInputElement | null)[]>;
  packsInputs: RefObject<(HTMLInputElement | null)[]>;
  onChooseItem: (index: number, id: string) => Promise<void>;
  onAddItem: (index: number, initialName: string) => void;
  onUpdateLine: (index: number, change: Partial<EditorLine>) => void;
  onRateChange: (index: number, value: string) => void;
  onNextItem: (index: number) => void;
  onRemoveRow: (index: number) => void;
  onAddRow: () => void;
}

function revealRow(grid: HTMLDivElement, target: Element) {
  const row = target.closest('tr');
  if (!row || !grid.contains(row)) return;
  const rowBox = row.getBoundingClientRect();
  if (!rowBox.height) return;
  const gridBox = grid.getBoundingClientRect();
  const targetBox = target.getBoundingClientRect();
  // Details may scroll horizontally. Keyboard focus must reveal the new Item
  // without giving the browser permission to recenter the entire page.
  if (targetBox.left < gridBox.left)
    grid.scrollLeft += targetBox.left - gridBox.left - 4;
  else if (targetBox.right > gridBox.right)
    grid.scrollLeft += targetBox.right - gridBox.right + 4;
  const top = 8 + (grid.querySelector('thead')?.clientHeight ?? 0);
  // On a small screen the totals are a strip above the Save bar.
  const bottom =
    Math.min(
      window.innerHeight,
      ...['.invoice-actions', '.invoice-side']
        .map((name) => document.querySelector(name)?.getBoundingClientRect())
        .filter((bar) => bar && bar.width >= grid.clientWidth)
        .map((bar) => bar!.top),
    ) - (row.querySelector('.line-stock') ? 48 : 8);
  // Move only as far as needed in the page. The table has no vertical scroller.
  if (rowBox.top < top) window.scrollBy(0, rowBox.top - top);
  else if (rowBox.bottom > bottom)
    window.scrollBy(0, Math.min(rowBox.top - top, rowBox.bottom - bottom));
}

function advanceEntryField(
  event: KeyboardEvent<HTMLInputElement>,
  nextLabel: string,
) {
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

export function InvoiceLines({
  manualRateHistory = false,
  lines,
  items,
  stock = null,
  preview,
  saving,
  problems = {},
  entryColumns = 'STANDARD',
  rateHistory,
  historyKey,
  onLoadRateHistory,
  itemInputs,
  packsInputs,
  onChooseItem,
  onAddItem,
  onUpdateLine,
  onRateChange,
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
  const stockHints = lineStockHints(lines, itemById, stock);
  const itemOptions = useMemo(
    () =>
      items.map((candidate) => ({
        id: candidate.id,
        name: candidate.name,
        detail: `${candidate.unit} · ${money(candidate.saleRatePaise)}`,
      })),
    [items],
  );
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const reveal = () => {
      if (document.activeElement) revealRow(grid, document.activeElement);
    };
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(reveal);
    observer?.observe(grid);
    // Async Party history can move this grid without changing its own height.
    // Keep an already-focused entry row visible when the workspace grows.
    const workspace = grid.closest('.invoice-workspace');
    if (workspace) observer?.observe(workspace);
    window.addEventListener('resize', reveal);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', reveal);
    };
  }, []);
  return (
    <div className="card line-card">
      <div className="section-heading">
        <h2>
          Invoice items{' '}
          <span className="count-badge">
            {lines.filter((line) => line.itemId).length}
          </span>
        </h2>
        <span className="muted">
          Blank Packs = Open Box · Rate per final unit
        </span>
      </div>
      <div
        className="line-table-wrap"
        ref={gridRef}
        onFocusCapture={(event) => {
          revealRow(event.currentTarget, event.target);
        }}
      >
        <table
          className={`line-table ${entryColumns === 'DETAILS' ? 'line-table--details' : ''}`}
        >
          <thead>
            <tr>
              <th className="row-number">#</th>
              <th className="item-column">Item</th>
              <th>Packs</th>
              <th>Qty</th>
              <th>Final Qty</th>
              <th>Unit</th>
              <th>Rate (₹)</th>
              <th className="amount-column">Amount</th>
              {entryColumns === 'DETAILS' && (
                <th className="brand-packing-column">Brand / packing</th>
              )}
              <th>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line, index) => {
              const item = itemById.get(line.itemId);
              const stockHint = stockHints[index];
              const rateAlert =
                rateHistory[index]?.itemId === line.itemId &&
                unusualRateAlert(
                  line.rate,
                  rateHistory[index].rates[0]?.ratePaise,
                );
              const noItems = index === 0 ? problems.items : undefined;
              const bad = noItems
                ? 'item'
                : ['item', 'packs', 'qty', 'rate'].find(
                    (field) => problems[`${field}-${index}`],
                  );
              const problemId = `line-problem-${index}`;
              const stockId = stockHint ? `line-stock-${index}` : undefined;
              const problemOf = (field: string) =>
                field === bad ? problemId : undefined;
              return (
                <tr key={index}>
                  <td className="row-number">{index + 1}</td>
                  <td>
                    <div className="line-item">
                      <Autocomplete
                        label={`Item ${index + 1}`}
                        value={line.itemId}
                        options={itemOptions}
                        searchIds={itemSearch.search}
                        onChange={(id) => {
                          void onChooseItem(index, id);
                        }}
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
                      <small
                        className="line-meta"
                        title={[item?.brand, item?.packing]
                          .filter(Boolean)
                          .join(' · ')}
                      >
                        {[item?.brand, item?.packing]
                          .filter(Boolean)
                          .join(' · ') ||
                          (line.itemId
                            ? 'Open box or parcel quantity'
                            : 'Choose an item to enter quantity')}
                      </small>
                      {(stockHint || rateAlert) && (
                        // Popup under the Item while the row is in use. Text only:
                        // not focusable, no keys. It never blocks a save.
                        <small id={stockId} className="line-stock">
                          {stockHint && (
                            <span className="line-stock-now">
                              {stockHint.now}
                            </span>
                          )}
                          {rateAlert && (
                            <span className="line-stock-short" role="note">
                              {rateAlert}
                            </span>
                          )}
                          {stockHint?.short && (
                            <span className="line-stock-short">
                              {stockHint.short}
                            </span>
                          )}
                        </small>
                      )}
                      {(stockHint?.short || rateAlert) && (
                        // Stays on the Item box when the row is not in use.
                        <span
                          className={`line-stock-mark ${rateAlert ? 'line-stock-mark--rate' : ''}`}
                          aria-hidden="true"
                        >
                          {[
                            stockHint?.short && 'Short',
                            rateAlert && 'Check rate',
                          ]
                            .filter(Boolean)
                            .join(', ')}
                        </span>
                      )}
                    </div>
                  </td>
                  <td>
                    <input
                      ref={(element) => {
                        packsInputs.current[index] = element;
                      }}
                      aria-label={`Packs ${index + 1}`}
                      aria-description="Blank Packs means Open Box; positive Packs multiply Qty."
                      aria-invalid={bad === 'packs' || undefined}
                      aria-describedby={problemOf('packs') ?? stockId}
                      inputMode="numeric"
                      placeholder="—"
                      value={line.packs}
                      onChange={(event) =>
                        onUpdateLine(index, { packs: event.target.value })
                      }
                      onKeyDown={(event) =>
                        advanceEntryField(event, `Qty ${index + 1}`)
                      }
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
                      aria-describedby={problemOf('qty') ?? stockId}
                      inputMode="decimal"
                      value={line.qty}
                      onChange={(event) =>
                        onUpdateLine(index, { qty: event.target.value })
                      }
                      onKeyDown={(event) =>
                        advanceEntryField(event, `Rate ${index + 1}`)
                      }
                      disabled={saving}
                    />
                  </td>
                  <td
                    className="final-qty"
                    aria-label={`Final Qty ${index + 1}`}
                  >
                    {preview?.lines[index]?.finalQty || '—'}
                  </td>
                  <td className="unit-cell">
                    <span className="unit-badge">{item?.unit || '—'}</span>
                  </td>
                  <td className={rateAlert ? 'rate-check' : undefined}>
                    <RateHistory
                      loading={
                        manualRateHistory &&
                        rateHistory[index]?.itemId === line.itemId &&
                        rateHistory[index]?.loading
                      }
                      onRetry={
                        manualRateHistory
                          ? () => void onLoadRateHistory(index, line.itemId)
                          : undefined
                      }
                      key={`${historyKey}-${line.itemId}`}
                      row={index}
                      rates={
                        rateHistory[index]?.itemId === line.itemId
                          ? rateHistory[index].rates
                          : undefined
                      }
                      error={
                        rateHistory[index]?.itemId === line.itemId
                          ? rateHistory[index].error
                          : undefined
                      }
                      disabled={saving}
                      problemId={problemOf('rate')}
                      historyEnabled={!!historyKey && !!line.itemId}
                      value={line.rate}
                      onChange={(value) => onRateChange(index, value)}
                      onNextItem={() => onNextItem(index)}
                      onLoad={() => void onLoadRateHistory(index, line.itemId)}
                      onUse={(rate) => onRateChange(index, rupees(rate))}
                    />
                  </td>
                  <td className="amount-column">
                    {preview ? money(preview.lines[index]?.amount ?? 0n) : '—'}
                  </td>
                  {entryColumns === 'DETAILS' && (
                    <td
                      className="brand-packing-column"
                      aria-label={`Brand / packing ${index + 1}`}
                    >
                      {[item?.brand, item?.packing]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </td>
                  )}
                  <td>
                    <button
                      className="icon-button row-remove"
                      aria-label={`Remove row ${index + 1}`}
                      onClick={() => {
                        onRemoveRow(index);
                      }}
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
          className="text-button"
          onClick={() => {
            onAddRow();
          }}
          disabled={saving}
        >
          + Add row
        </button>
        <span className="muted">Enter in Rate adds the next row</span>
      </div>
    </div>
  );
}
