import type {
  CostFillResult,
  ItemCostInput,
  ItemCostRow,
} from '../../../../../packages/contracts';
import { parseRupees, rupees } from '../../lib/money';

/** Typed text by item. Text only; Rust owns the saved numbers. */
export type TypedCosts = Readonly<Record<string, string>>;

/** 1 April of the financial year of a YYYY-MM-DD date. */
export function financialYearStart(today: string): string {
  const year = Number(today.slice(0, 4));
  return `${today.slice(5, 7) < '04' ? year - 1 : year}-04-01`;
}

/** An average from stock is only read here; Fix cost changes it. */
export function canTypeCost(row: ItemCostRow): boolean {
  return row.status !== 'AVERAGE';
}

/** Items to fill: no cost for a new bill, or no cost in stock. */
export function needsCost(row: ItemCostRow): boolean {
  return row.status === 'MISSING' || row.stockCostMissing;
}

/** The cost used now, in rupees with 2 decimals ("" when missing). */
export function costText(row: ItemCostRow): string {
  if (row.costMillipaise === null) return '';
  return rupees((BigInt(row.costMillipaise) + 500n) / 1000n);
}

/**
 * Text of the Cost box before typing. Stock without a cost starts empty, also
 * when a last buy is known: it still needs a cost, and typing one fixes stock.
 */
export function startText(row: ItemCostRow): string {
  return row.stockCostMissing ? '' : costText(row);
}

export type CostCheck =
  | { kind: 'SAME' }
  | { kind: 'ERROR'; message: string }
  | { kind: 'OK'; line: ItemCostInput };

export function checkCost(row: ItemCostRow, typed: string | undefined) {
  const text = typed?.trim().replace(/^₹\s*/, '');
  if (text === undefined || text === startText(row))
    return { kind: 'SAME' } satisfies CostCheck;
  const problem = (message: string): CostCheck => ({ kind: 'ERROR', message });
  if (/^\d+\.\d{3,}$/.test(text)) return problem('Use 2 decimals, like 12.50');
  if (!/^\d{1,13}(?:\.\d{1,2})?$/.test(text))
    return problem('Type a cost like 12 or 12.50');
  const costPaise = parseRupees(text);
  if (costPaise === '0') return problem('Cost must be more than 0');
  return {
    kind: 'OK',
    line: { itemId: row.itemId, costPaise },
  } satisfies CostCheck;
}

/** Every typed cost, in the order of the page. */
export function collectCosts(rows: readonly ItemCostRow[], typed: TypedCosts) {
  const lines: ItemCostInput[] = [];
  const errors: { row: ItemCostRow; message: string }[] = [];
  for (const row of rows) {
    if (!canTypeCost(row)) continue;
    const check = checkCost(row, typed[row.itemId]);
    if (check.kind === 'ERROR') errors.push({ row, message: check.message });
    else if (check.kind === 'OK') lines.push(check.line);
  }
  return { lines, errors };
}

export function countOf(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

/** What a save did, for the toast and the Save bar. */
export function savedCosts(costs: number, bills: CostFillResult | null) {
  return [
    costs && countOf(costs, 'cost'),
    bills?.bills && `${countOf(bills.bills, 'old bill')} with Estimated cost`,
  ]
    .filter(Boolean)
    .join(' · ');
}
