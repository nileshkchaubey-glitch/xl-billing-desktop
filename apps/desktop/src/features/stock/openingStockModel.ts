import type {
  ItemStockRow,
  OpeningStockLine,
} from '../../../../../packages/contracts';
import { parseCsvRecords, toCsv } from '../../lib/csv';
import { parseRupees, rupees } from '../../lib/money';

/** Same limit as `save_opening_stock` in Rust. */
export const MAX_OPENING_LINES = 5000;

/** What the user typed for one Item. Text only; Rust owns the saved numbers. */
export interface OpeningEntry {
  qty: string;
  rate: string;
}

export type LineCheck =
  | { kind: 'EMPTY' }
  | { kind: 'ERROR'; field: 'qty' | 'rate'; message: string }
  | {
      kind: 'OK';
      line: OpeningStockLine;
      /** Display only: qty × rate rounded half-up, the way Rust rounds. */
      valuePaise: bigint | null;
    };

/** Items that can still get opening stock: active and with no stock rows yet. */
export function canEnterOpening(row: ItemStockRow): boolean {
  return row.active && !row.hasMovements;
}

/**
 * Cost rate shown at first: the cost typed on Item costs when it is newer than
 * the last buy (Rust decides), else the last buy rate.
 */
export function prefillRate(row: ItemStockRow): string {
  const rate = row.typedCostPaise ?? row.purchaseRatePaise;
  return rate ? rupees(rate) : '';
}

/** Qty in thousandths, by the Item's qty precision (same rule as Rust). */
export function parseOpeningQty(text: string, precision: number): bigint {
  const value = text.trim();
  if (!/^\d{1,15}(?:\.\d+)?$/.test(value))
    throw new Error('Qty must be a plain number like 12 or 2.5');
  const [whole, fraction = ''] = value.split('.');
  const places = Math.min(Math.max(precision, 0), 3);
  if (fraction.length > places)
    throw new Error(
      places
        ? `Qty allows ${places} decimal place${places > 1 ? 's' : ''}`
        : 'Qty must be a whole number',
    );
  return BigInt(whole) * 1000n + BigInt(fraction.padEnd(3, '0') || '0');
}

/** Cost rate in rupees (up to 2 decimals) to paise. */
export function parseCostRate(text: string): string {
  const value = text.trim().replace(/^₹\s*/, '');
  if (!/^\d{1,17}(?:\.\d{1,2})?$/.test(value))
    throw new Error('Cost rate must be rupees like 12 or 12.50');
  return parseRupees(value);
}

/** Display-only preview of qty × rate, rounded half-up like `rounded_product`. */
export function valuePreview(qtyMilli: bigint, ratePaise: string): bigint {
  return (qtyMilli * BigInt(ratePaise) + 500n) / 1000n;
}

/** Checks one Item's typed values. A line counts only when Qty is filled. */
export function checkEntry(
  row: ItemStockRow,
  entry: OpeningEntry | undefined,
): LineCheck {
  if (!entry || entry.qty.trim() === '') return { kind: 'EMPTY' };
  let qtyMilli: bigint;
  try {
    qtyMilli = parseOpeningQty(entry.qty, row.qtyPrecision);
  } catch (cause) {
    return { kind: 'ERROR', field: 'qty', message: (cause as Error).message };
  }
  let ratePaise: string | null = null;
  if (entry.rate.trim() !== '') {
    try {
      ratePaise = parseCostRate(entry.rate);
    } catch (cause) {
      return {
        kind: 'ERROR',
        field: 'rate',
        message: (cause as Error).message,
      };
    }
  }
  if (qtyMilli === 0n && ratePaise === null)
    return {
      kind: 'ERROR',
      field: 'qty',
      message: 'Enter a Qty above 0, or a Cost rate',
    };
  return {
    kind: 'OK',
    line: {
      itemId: row.itemId,
      qty: entry.qty.trim(),
      costRatePaise: ratePaise,
    },
    valuePaise: ratePaise === null ? null : valuePreview(qtyMilli, ratePaise),
  };
}

export interface OpeningLines {
  lines: OpeningStockLine[];
  errors: { row: ItemStockRow; field: 'qty' | 'rate'; message: string }[];
  valuePaise: bigint;
  costMissing: number;
}

/** All filled lines, in grid order, for one `save_opening_stock` request. */
export function collectOpeningLines(
  rows: readonly ItemStockRow[],
  entries: Readonly<Record<string, OpeningEntry>>,
): OpeningLines {
  const result: OpeningLines = {
    lines: [],
    errors: [],
    valuePaise: 0n,
    costMissing: 0,
  };
  for (const row of rows) {
    if (!canEnterOpening(row)) continue;
    const check = checkEntry(row, entries[row.itemId]);
    if (check.kind === 'ERROR')
      result.errors.push({ row, field: check.field, message: check.message });
    else if (check.kind === 'OK') {
      result.lines.push(check.line);
      if (check.valuePaise === null) result.costMissing += 1;
      else result.valuePaise += check.valuePaise;
    }
  }
  return result;
}

// ---- CSV: download a template, read it back for a preview --------------

const TEMPLATE_HEADERS = ['item_id', 'item_name', 'unit', 'qty', 'cost_rate'];

/** Template with every Item that can still get opening stock. */
export function openingStockTemplate(
  rows: readonly ItemStockRow[],
  entries: Readonly<Record<string, OpeningEntry>>,
): string {
  return toCsv([
    TEMPLATE_HEADERS,
    ...rows
      .filter(canEnterOpening)
      .map((row) => [
        row.itemId,
        row.itemName,
        row.unit,
        entries[row.itemId]?.qty ?? '',
        entries[row.itemId]?.rate ?? prefillRate(row),
      ]),
  ]);
}

export interface CsvPreviewLine {
  /** Line number in the file (header is line 1). */
  fileLine: number;
  itemId: string | null;
  itemName: string;
  unit: string;
  qty: string;
  rate: string;
  valuePaise: bigint | null;
  errors: string[];
}
export interface CsvPreview {
  lines: CsvPreviewLine[];
  /** Rows without a Qty; they are left out, like blank rows in the grid. */
  skipped: number;
}

// Strip only the spreadsheet-formula guard that our CSV export adds.
function unguard(value: string): string {
  return /^'+[ \t]*[=+@-]/.test(value) ? value.slice(1) : value;
}

/**
 * Reads an opening stock CSV and checks every row. Nothing is saved: the
 * caller shows the preview and only a confirmed preview fills the grid.
 */
export function previewOpeningCsv(
  text: string,
  rows: readonly ItemStockRow[],
): CsvPreview {
  const records = parseCsvRecords(text);
  const headers = (records[0] ?? []).map((cell) => cell.trim().toLowerCase());
  const column = (name: string) => headers.indexOf(name);
  const idColumn = column('item_id');
  const nameColumn = column('item_name');
  const qtyColumn = column('qty');
  const rateColumn = column('cost_rate');
  if ((idColumn < 0 && nameColumn < 0) || qtyColumn < 0 || rateColumn < 0)
    throw new Error(
      'Wrong opening stock file. Columns needed: item_id or item_name, qty, cost_rate. Download the template to start.',
    );
  const byId = new Map(rows.map((row) => [row.itemId, row]));
  const byName = new Map<string, ItemStockRow[]>();
  for (const row of rows) {
    if (!row.active) continue;
    const key = row.itemName.trim();
    byName.set(key, [...(byName.get(key) ?? []), row]);
  }
  const seen = new Map<string, number>();
  const preview: CsvPreview = { lines: [], skipped: 0 };
  records.slice(1).forEach((record, index) => {
    const fileLine = index + 2;
    const cell = (position: number) =>
      position < 0 ? '' : unguard(record[position] ?? '').trim();
    if (record.every((value) => value.trim() === '')) return;
    const qty = cell(qtyColumn);
    const rate = cell(rateColumn);
    const typedId = cell(idColumn);
    const typedName = cell(nameColumn);
    if (qty === '') {
      preview.skipped += 1;
      return;
    }
    const errors: string[] = [];
    let row: ItemStockRow | undefined;
    if (typedId) {
      row = byId.get(typedId);
      if (!row) errors.push('Unknown item ID');
    } else if (typedName) {
      const matches = byName.get(typedName) ?? [];
      if (matches.length === 1) row = matches[0];
      else if (matches.length > 1)
        errors.push('Two items have this name; use item_id');
      else errors.push('Unknown item name');
    } else errors.push('Item ID or name missing');
    if (row && !row.active) errors.push('Item is inactive');
    else if (row && row.hasMovements)
      errors.push('Already started — use Adjust Stock');
    if (row) {
      const first = seen.get(row.itemId);
      if (first !== undefined)
        errors.push(`Listed twice in the file (also line ${first})`);
      else seen.set(row.itemId, fileLine);
    }
    let valuePaise: bigint | null = null;
    if (row) {
      const check = checkEntry(row, { qty, rate });
      if (check.kind === 'ERROR') errors.push(check.message);
      else if (check.kind === 'OK') valuePaise = check.valuePaise;
    } else {
      // Still flag bad numbers on rows with an unknown Item.
      try {
        parseOpeningQty(qty, 3);
      } catch (cause) {
        errors.push((cause as Error).message);
      }
      if (rate) {
        try {
          parseCostRate(rate);
        } catch (cause) {
          errors.push((cause as Error).message);
        }
      }
    }
    preview.lines.push({
      fileLine,
      itemId: row?.itemId ?? null,
      itemName: row?.itemName ?? (typedName || typedId),
      unit: row?.unit ?? '',
      qty,
      rate,
      valuePaise,
      errors,
    });
  });
  return preview;
}
