import { useEffect, useRef, type RefObject } from 'react';
import type { Item } from '../../../../../packages/contracts';
import { Autocomplete } from '../../components/Autocomplete';
import { money, type EditorLine } from '../../lib/money';
import type { InvoicePreview } from './invoiceSnapshot';

interface Props {
  lines: EditorLine[];
  items: Item[];
  preview: InvoicePreview | null;
  saving: boolean;
  entryColumns?: 'STANDARD' | 'DETAILS';
  lastRateStatus: Record<number, string>;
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
  const gridBox = grid.getBoundingClientRect();
  const headerHeight =
    grid.querySelector('thead')?.getBoundingClientRect().height ?? 0;
  if (rowBox.top < gridBox.top + headerHeight)
    grid.scrollTop -= gridBox.top + headerHeight - rowBox.top;
  else if (rowBox.bottom > gridBox.bottom)
    grid.scrollTop += rowBox.bottom - gridBox.bottom;
}

export function InvoiceLines({
  lines,
  items,
  preview,
  saving,
  entryColumns = 'STANDARD',
  lastRateStatus,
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
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const reveal = () => {
      if (document.activeElement) revealRow(grid, document.activeElement);
    };
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(reveal);
    observer?.observe(grid);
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
              const item = items.find(
                (candidate) => candidate.id === line.itemId,
              );
              return (
                <tr key={index}>
                  <td className="row-number">{index + 1}</td>
                  <td>
                    <Autocomplete
                      label={`Item ${index + 1}`}
                      value={line.itemId}
                      options={items.map((candidate) => ({
                        ...candidate,
                        detail: `${candidate.unit} · ${money(candidate.saleRatePaise)}`,
                      }))}
                      onChange={(id) => {
                        void onChooseItem(index, id);
                      }}
                      onChosen={() => packsInputs.current[index]?.focus()}
                      onAdd={(initialName) => onAddItem(index, initialName)}
                      inputRef={(element) => {
                        itemInputs.current[index] = element;
                      }}
                      placeholder="Search or add Item"
                      disabled={saving}
                    />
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
                  </td>
                  <td>
                    <input
                      ref={(element) => {
                        packsInputs.current[index] = element;
                      }}
                      aria-label={`Packs ${index + 1}`}
                      inputMode="numeric"
                      placeholder="—"
                      value={line.packs}
                      onChange={(event) =>
                        onUpdateLine(index, { packs: event.target.value })
                      }
                      disabled={saving}
                    />
                    <small className="cell-hint">
                      {line.packs ? 'Parcels' : 'Open Box'}
                    </small>
                  </td>
                  <td>
                    <input
                      aria-label={`Qty ${index + 1}`}
                      aria-description={
                        line.packs ? 'Quantity per pack' : 'Loose quantity'
                      }
                      inputMode="decimal"
                      value={line.qty}
                      onChange={(event) =>
                        onUpdateLine(index, { qty: event.target.value })
                      }
                      disabled={saving}
                    />
                    <small className="cell-hint">
                      {line.packs ? 'per pack' : 'loose qty'}
                    </small>
                  </td>
                  <td
                    className="final-qty"
                    aria-label={`Final Qty ${index + 1}`}
                  >
                    {preview?.lines[index]?.finalQty || '—'}
                  </td>
                  <td className="unit-cell">{item?.unit || '—'}</td>
                  <td>
                    <input
                      aria-label={`Rate ${index + 1}`}
                      inputMode="decimal"
                      value={line.rate}
                      onChange={(event) => {
                        onRateChange(index, event.target.value);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          onNextItem(index);
                        }
                      }}
                      disabled={saving}
                    />
                    <small className="cell-hint rate-hint">
                      {lastRateStatus[index] || 'Per final unit'}
                    </small>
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
