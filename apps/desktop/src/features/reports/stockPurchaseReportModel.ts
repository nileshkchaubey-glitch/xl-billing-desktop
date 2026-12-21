import { money } from '../../lib/money';
import type {
  BillingApi,
  StockCorrection,
  StockCorrectionFilter,
  StockStatus,
  StockSummaryRow,
} from '../../../../../packages/contracts';

/** Report choices of the Stock and Purchase groups (#102). */
export type StockPurchaseView =
  | 'STOCK_SUMMARY'
  | 'STOCK_LEDGER'
  | 'STOCK_ATTENTION'
  | 'STOCK_CORRECTIONS'
  | 'PURCHASE_REPORT'
  | 'PAYMENT_OUT_REPORT'
  | 'PAYABLES';

export const STATUS_LABELS: Record<StockStatus, string> = {
  SHORT: 'Short',
  LOW: 'Low',
  COST_MISSING: 'Cost missing',
  OK: 'OK',
};

export const METHOD_LABELS: Record<string, string> = {
  CASH: 'Cash',
  BANK: 'Bank',
  UPI: 'UPI',
  OTHER: 'Other',
};

export const MOVEMENT_LABELS: Record<string, string> = {
  OPENING: 'Opening',
  PURCHASE: 'Purchase',
  PURCHASE_REVERSAL: 'Purchase reversed',
  SALE: 'Sale',
  SALE_REVERSAL: 'Sale reversed',
  ADJUSTMENT: 'Adjust stock',
  COST_ADJUSTMENT: 'Cost adjustment',
};

/** Every status a row has, as text (a row can be Low and Cost missing). */
export function stockFlags(row: StockSummaryRow): string[] {
  const flags: string[] = [];
  if (row.short) flags.push(STATUS_LABELS.SHORT);
  if (row.low) flags.push(STATUS_LABELS.LOW);
  if (row.costMissing) flags.push(STATUS_LABELS.COST_MISSING);
  return flags.length ? flags : [STATUS_LABELS.OK];
}

/** Rows that need attention: Short, Low or Cost missing. */
export function needsAttention(row: StockSummaryRow): boolean {
  return row.short || row.low || row.costMissing;
}

/** Exact sum of decimal-string paise (display of a filtered list only). */
export function sumPaise(values: string[]): string {
  return values.reduce((sum, value) => sum + BigInt(value), 0n).toString();
}

/** Exact order of two decimal-string numbers ("-20", "1.5", "500"). */
export function compareDecimal(left: string, right: string): number {
  const scale = (text: string) => {
    const negative = text.startsWith('-');
    const [whole, fraction = ''] = (negative ? text.slice(1) : text).split('.');
    const value =
      BigInt(whole || '0') * 1000n +
      BigInt(fraction.padEnd(3, '0').slice(0, 3) || '0');
    return negative ? -value : value;
  };
  const a = scale(left),
    b = scale(right);
  return a < b ? -1 : a > b ? 1 : 0;
}

const CORRECTION_PAGE = 100;

/** Every stock correction in a date range, newest first (pages of 100). */
export async function loadAllCorrections(
  api: Pick<BillingApi, 'listStockCorrections'>,
  filter: Omit<StockCorrectionFilter, 'offset' | 'limit'>,
): Promise<StockCorrection[]> {
  const rows: StockCorrection[] = [];
  for (let offset = 0; ; offset += CORRECTION_PAGE) {
    const page = await api.listStockCorrections({
      ...filter,
      offset,
      limit: CORRECTION_PAGE,
    });
    rows.push(...page.rows);
    if (!page.rows.length || rows.length >= page.totalRows) return rows;
  }
}

/** Same names as Stock Count's correction kinds. */
export const CORRECTION_KINDS: Record<string, string> = {
  OPENING: 'Opening stock',
  ADJUST: 'Adjust stock',
  COUNT: 'Stock count',
  FIX_COST: 'Fix cost',
};

/** Average cost per unit for display, up to 3 decimals: "₹1.35", "₹1.235". */
export function unitCostText(unitMillipaise: string | null): string {
  if (unitMillipaise === null) return '—';
  // Units of ₹0.001 (0.1 paise), half-up like Rust.
  const raw = BigInt(unitMillipaise);
  const absoluteRaw = raw < 0n ? -raw : raw;
  const rounded = (absoluteRaw * 2n + 100n) / 200n;
  const fraction = (rounded % 1000n).toString().padStart(3, '0');
  return `${raw < 0n ? '-' : ''}₹${(rounded / 1000n).toLocaleString('en-IN')}.${fraction.endsWith('0') ? fraction.slice(0, 2) : fraction}`;
}

/** Signed value change: "+₹10.00", "-₹2.60", "₹0.00". */
export function signedMoney(paise: string): string {
  const value = BigInt(paise);
  return value > 0n ? `+${money(value)}` : money(value);
}

/** "1 item", "3 items". */
export function countLabel(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}
