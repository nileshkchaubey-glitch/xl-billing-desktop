import type {
  BillingApi,
  Item,
  ItemStockList,
  StockWarning,
} from '../../../../../packages/contracts';
import type { EditorLine } from '../../lib/money';

/** Stock now per Item, in thousandths. Display only: Rust owns saved stock. */
export type StockNow = Map<string, { qtyMilli: bigint; unit: string }>;

export interface LineStockHint {
  /** "Stock now 8 roll" */
  now: string;
  /** "Short: will be −4 roll" when this bill takes the Item below zero. */
  short: string | null;
}

const MINUS = '−';

/** Parses a Rust stock quantity ("12.5", "-4") into thousandths. */
export function parseQtyMilli(text: string): bigint | null {
  const match = /^(-?)(\d{1,15})(?:\.(\d{1,3}))?$/.exec(text);
  if (!match) return null;
  const value =
    BigInt(match[2]) * 1000n + BigInt((match[3] ?? '').padEnd(3, '0'));
  return match[1] ? -value : value;
}

/** Thousandths to a trimmed decimal with a real minus sign ("−4", "2.5"). */
export function formatQtyMilli(milli: bigint): string {
  const negative = milli < 0n;
  const absolute = negative ? -milli : milli;
  const whole = absolute / 1000n;
  const fraction = (absolute % 1000n)
    .toString()
    .padStart(3, '0')
    .replace(/0+$/, '');
  return `${negative ? MINUS : ''}${whole}${fraction ? `.${fraction}` : ''}`;
}

/** Final Qty of one entry line in thousandths, or null while it is incomplete. */
export function lineFinalMilli(line: EditorLine, item: Item): bigint | null {
  const match = /^(\d{1,12})(?:\.(\d{1,3}))?$/.exec(line.qty);
  if (!match || (match[2] ?? '').length > item.qtyPrecision) return null;
  if (line.packs !== '' && !/^[1-9]\d{0,8}$/.test(line.packs)) return null;
  const qty =
    BigInt(match[1]) * 1000n + BigInt((match[2] ?? '').padEnd(3, '0'));
  if (qty <= 0n) return null;
  return qty * BigInt(line.packs || '1');
}

/**
 * Stock is shown only after stock started and only for Items that have stock
 * rows. A bill dated before the stock start date does not change stock, so it
 * shows nothing either.
 */
export function stockNow(
  list: ItemStockList | null | undefined,
  billDate: string | null,
): StockNow | null {
  if (!list?.startDate || !Array.isArray(list.rows)) return null;
  if (!billDate || billDate < list.startDate) return null;
  const result: StockNow = new Map();
  for (const row of list.rows) {
    if (!row.hasMovements) continue;
    const qtyMilli = parseQtyMilli(row.qty);
    if (qtyMilli !== null) result.set(row.itemId, { qtyMilli, unit: row.unit });
  }
  return result;
}

/** One hint per line; the short check adds the Item's Final Qty on all lines. */
export function lineStockHints(
  lines: EditorLine[],
  items: Map<string, Item>,
  stock: StockNow | null,
): (LineStockHint | null)[] {
  if (!stock) return lines.map(() => null);
  const used = new Map<string, bigint>();
  for (const line of lines) {
    const item = items.get(line.itemId);
    if (!item || !stock.has(line.itemId)) continue;
    const final = lineFinalMilli(line, item);
    if (final !== null)
      used.set(line.itemId, (used.get(line.itemId) ?? 0n) + final);
  }
  return lines.map((line) => {
    const current = stock.get(line.itemId);
    if (!current) return null;
    const after = current.qtyMilli - (used.get(line.itemId) ?? 0n);
    return {
      now: `Stock now ${formatQtyMilli(current.qtyMilli)} ${current.unit}`,
      short:
        after < 0n
          ? `Short: will be ${formatQtyMilli(after)} ${current.unit}`
          : null,
    };
  });
}

/** "Stock now short: Foil roll 8 → −4 roll" for the saved-bill message. */
export function stockWarningText(warnings: StockWarning[]): string | undefined {
  if (!Array.isArray(warnings) || !warnings.length) return undefined;
  const shown = warnings.slice(0, 3).map((warning) => {
    const before = parseQtyMilli(warning.beforeQty);
    const after = parseQtyMilli(warning.afterQty);
    const qty = (value: bigint | null, raw: string) =>
      value === null ? raw : formatQtyMilli(value);
    return `${warning.itemName} ${qty(before, warning.beforeQty)} → ${qty(after, warning.afterQty)} ${warning.unit}`;
  });
  const more = warnings.length - shown.length;
  return `Stock now short: ${shown.join('; ')}${more > 0 ? `; ${more} more` : ''}`;
}

/**
 * Reads the saved bill's stock warnings. Never throws and never waits long:
 * the bill is already saved, so a slow or failed read only drops the message.
 */
export async function savedStockWarning(
  api: BillingApi,
  invoiceId: string,
  timeoutMs = 2000,
): Promise<string | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve()
        .then(() => api.invoiceStockWarnings(invoiceId))
        .then(stockWarningText),
      new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), timeoutMs);
      }),
    ]);
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}
