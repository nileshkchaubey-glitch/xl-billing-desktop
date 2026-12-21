import type {
  ItemStockRow,
  StockCorrectionKind,
  StockCorrectionReason,
  StockCountLineInput,
} from '../../../../../packages/contracts';
import { money } from '../../lib/money';
import { parseOpeningQty } from './openingStockModel';

// Display-only helpers for Stock Count, Adjust Stock and Fix Cost (#95).
// Rust (`domain::stock`) computes and saves the real numbers; these previews
// copy its rules so the screen shows the same value before saving.

/** Same limits as `save_stock_count` and the reason note in Rust. */
export const MAX_COUNT_LINES = 500;
export const MAX_NOTE = 200;

/** Fixed reason list (owner, 15 Dec 2026). Other needs a short note. */
export const REASONS: readonly {
  code: StockCorrectionReason;
  label: string;
}[] = [
  { code: 'DAMAGED', label: 'Damaged' },
  { code: 'LOST_MISSING', label: 'Lost/Missing' },
  { code: 'COUNT_DIFFERENCE', label: 'Count difference' },
  { code: 'OPENING_MISTAKE', label: 'Opening mistake' },
  { code: 'OTHER', label: 'Other' },
];

export const KIND_LABELS: Record<StockCorrectionKind, string> = {
  OPENING: 'Opening stock',
  ADJUST: 'Adjust stock',
  COUNT: 'Stock count',
  FIX_COST: 'Fix cost',
};

export interface ReasonEntry {
  reason: StockCorrectionReason | '';
  note: string;
}

/** Null when the reason can be sent; otherwise the message to show. */
export function checkReason(entry: ReasonEntry): string | null {
  if (!entry.reason) return 'Choose a reason';
  const note = entry.note.trim();
  if (entry.reason === 'OTHER' && !note)
    return 'Reason Other needs a short note';
  if ([...note].length > MAX_NOTE)
    return `Reason note must be at most ${MAX_NOTE} characters`;
  return null;
}

/** A stock qty from Rust ("-4", "2.4") in thousandths. */
export function stockQtyMilli(text: string): bigint {
  const match = /^(-?)(\d+)(?:\.(\d{1,3}))?$/.exec(text.trim());
  if (!match) throw new Error(`Unexpected stock qty ${text}`);
  const value =
    BigInt(match[2]) * 1000n + BigInt((match[3] ?? '').padEnd(3, '0'));
  return match[1] ? -value : value;
}

/** Thousandths as a short qty text: 2400 → "2.4", -4000 → "-4". */
export function qtyText(milli: bigint): string {
  const negative = milli < 0n;
  const absolute = negative ? -milli : milli;
  const fraction = (absolute % 1000n)
    .toString()
    .padStart(3, '0')
    .replace(/0+$/, '');
  return `${negative ? '-' : ''}${absolute / 1000n}${fraction ? `.${fraction}` : ''}`;
}

/** Signed qty change: "+2", "-3.5". */
export function signedQty(milli: bigint): string {
  return milli > 0n ? `+${qtyText(milli)}` : qtyText(milli);
}

/** Signed money: "+₹19.20", "-₹2.60", "₹0.00". */
export function signedMoney(paise: bigint): string {
  return paise > 0n ? `+${money(paise)}` : money(paise);
}

/** num / den rounded half-up on the absolute value (Rust `div_round`). */
function divRound(num: bigint, den: bigint): bigint {
  const absolute = num < 0n ? -num : num;
  const magnitude = (absolute * 2n + den) / (2n * den);
  return num < 0n ? -magnitude : magnitude;
}

/** Value of a qty at a unit cost (millipaise per unit), half-up. */
export function valueAt(unitMillipaise: bigint, qtyMilli: bigint): bigint {
  return divRound(unitMillipaise * qtyMilli, 1_000_000n);
}

/** Average cost per unit for display, up to 3 decimals: "₹1.30", "₹1.235". */
export function unitCostText(unitMillipaise: string | bigint | null): string {
  if (unitMillipaise === null) return 'Cost missing';
  // Units of ₹0.001 (0.1 paise), half-up.
  const value = divRound(BigInt(unitMillipaise), 100n);
  const absolute = value < 0n ? -value : value;
  const fraction = (absolute % 1000n).toString().padStart(3, '0');
  return `${value < 0n ? '-' : ''}₹${(absolute / 1000n).toLocaleString('en-IN')}.${fraction.endsWith('0') ? fraction.slice(0, 2) : fraction}`;
}

/** Cost rate in ₹ per unit with up to 3 decimals, for Rust and the preview. */
export function parseCostRate(text: string): {
  /** Paise per unit with up to 1 decimal ("123.5"), as Rust expects. */
  paise: string;
  millipaise: bigint;
} {
  const value = text.trim().replace(/^₹\s*/, '');
  const match = /^(\d{1,13})(?:\.(\d{1,3}))?$/.exec(value);
  if (!match)
    throw new Error('Cost rate must be rupees like 12, 12.5 or 0.335');
  const millipaise =
    BigInt(match[1]) * 100_000n +
    BigInt((match[2] ?? '').padEnd(3, '0')) * 100n;
  const whole = millipaise / 1000n;
  const fraction = (millipaise % 1000n)
    .toString()
    .padStart(3, '0')
    .replace(/0+$/, '');
  return {
    paise: fraction ? `${whole}.${fraction}` : whole.toString(),
    millipaise,
  };
}

export interface CountPreview {
  qtyChange: bigint;
  afterQty: bigint;
  /** Signed value change; 0 when added units have no cost. */
  valueChange: bigint;
  /** True when units with no known cost stay in stock after this change. */
  costMissing: boolean;
}

/**
 * Display-only copy of Rust `adjust_to_count`: removed units leave at the
 * current average (proportional share, so count 0 takes all value); added
 * units use the given rate, else the current average, else Cost missing.
 */
export function previewCount(
  row: ItemStockRow,
  countedMilli: bigint,
  rateMillipaise: bigint | null = null,
): CountPreview {
  const qty = stockQtyMilli(row.qty);
  const value = BigInt(row.valuePaise);
  const unit =
    row.unitCostMillipaise === null ? null : BigInt(row.unitCostMillipaise);
  const diff = countedMilli - qty;
  if (diff === 0n)
    return {
      qtyChange: 0n,
      afterQty: qty,
      valueChange: 0n,
      costMissing: row.costMissing,
    };
  const rate = rateMillipaise ?? unit;
  if (diff < 0n)
    return {
      qtyChange: diff,
      afterQty: countedMilli,
      valueChange: -divRound(value * -diff, qty),
      costMissing: row.costMissing && countedMilli > 0n,
    };
  if (qty <= 0n)
    return rate === null
      ? {
          qtyChange: diff,
          afterQty: countedMilli,
          valueChange: -value,
          costMissing: countedMilli > 0n,
        }
      : {
          qtyChange: diff,
          afterQty: countedMilli,
          valueChange: valueAt(rate, countedMilli) - value,
          costMissing: false,
        };
  return rate === null
    ? {
        qtyChange: diff,
        afterQty: countedMilli,
        valueChange: 0n,
        costMissing: true,
      }
    : {
        qtyChange: diff,
        afterQty: countedMilli,
        valueChange: valueAt(rate, diff),
        costMissing: row.costMissing,
      };
}

/** Display-only copy of Rust `fix_cost`. */
export function previewFixCost(
  row: ItemStockRow,
  unitMillipaise: bigint,
): { revalued: boolean; newValue: bigint; valueChange: bigint } {
  const qty = stockQtyMilli(row.qty);
  const value = BigInt(row.valuePaise);
  if (qty <= 0n) return { revalued: false, newValue: value, valueChange: 0n };
  const newValue = valueAt(unitMillipaise, qty);
  return { revalued: true, newValue, valueChange: newValue - value };
}

/** Items on the count sheet: active and with stock rows. */
export function countable(row: ItemStockRow): boolean {
  return row.active && row.hasMovements;
}

export type CountCheck =
  | { kind: 'EMPTY' }
  | { kind: 'ERROR'; message: string }
  | { kind: 'OK'; line: StockCountLineInput; preview: CountPreview };

/** One count sheet line. Blank = not counted: the Item stays as it is (8a). */
export function checkCount(row: ItemStockRow, text: string): CountCheck {
  const value = text.trim();
  if (value === '') return { kind: 'EMPTY' };
  let counted: bigint;
  try {
    counted = parseOpeningQty(value, row.qtyPrecision);
  } catch (cause) {
    return {
      kind: 'ERROR',
      message: (cause as Error).message.replace(/^Qty/, 'Counted qty'),
    };
  }
  return {
    kind: 'OK',
    line: { itemId: row.itemId, countedQty: value },
    preview: previewCount(row, counted),
  };
}

export interface CountSheet {
  lines: StockCountLineInput[];
  errors: { row: ItemStockRow; message: string }[];
  changed: number;
  valueChange: bigint;
  costMissing: number;
}

/** All counted lines, in sheet order, for one `save_stock_count` request. */
export function collectCount(
  rows: readonly ItemStockRow[],
  counted: Readonly<Record<string, string>>,
): CountSheet {
  const sheet: CountSheet = {
    lines: [],
    errors: [],
    changed: 0,
    valueChange: 0n,
    costMissing: 0,
  };
  for (const row of rows) {
    if (!countable(row)) continue;
    const check = checkCount(row, counted[row.itemId] ?? '');
    if (check.kind === 'ERROR')
      sheet.errors.push({ row, message: check.message });
    else if (check.kind === 'OK') {
      sheet.lines.push(check.line);
      if (check.preview.qtyChange !== 0n) {
        sheet.changed += 1;
        sheet.valueChange += check.preview.valueChange;
        if (check.preview.qtyChange > 0n && check.preview.costMissing)
          sheet.costMissing += 1;
      }
    }
  }
  return sheet;
}
