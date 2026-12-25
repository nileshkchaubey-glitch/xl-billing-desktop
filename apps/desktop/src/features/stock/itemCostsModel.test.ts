import { describe, expect, it } from 'vitest';
import type { ItemCostRow } from '../../../../../packages/contracts';
import {
  checkCost,
  collectCosts,
  financialYearStart,
  savedCosts,
  startText,
} from './itemCostsModel';

const row = (over: Partial<ItemCostRow>): ItemCostRow => ({
  itemId: 'i1',
  itemName: 'Synthetic Foil',
  unit: 'pcs',
  salePaise: '0',
  lastBuyRatePaise: null,
  costMillipaise: null,
  status: 'MISSING',
  stockCostMissing: false,
  ...over,
});
const estimated = row({ costMillipaise: '1085454', status: 'ESTIMATED' });

describe('item costs', () => {
  it('starts Bills from on 1 April of this financial year', () => {
    expect(financialYearStart('2026-12-25')).toBe('2026-04-01');
    expect(financialYearStart('2027-03-31')).toBe('2026-04-01');
    expect(financialYearStart('2027-04-01')).toBe('2027-04-01');
  });

  it('reads a typed cost in rupees and refuses anything else', () => {
    expect(checkCost(row({}), undefined)).toEqual({ kind: 'SAME' });
    expect(checkCost(row({}), ' ')).toEqual({ kind: 'SAME' });
    expect(checkCost(row({}), '₹ 12.5')).toEqual({
      kind: 'OK',
      line: { itemId: 'i1', costPaise: '1250' },
    });
    for (const [text, message] of [
      ['0.00', 'Cost must be more than 0'],
      ['0.335', 'Use 2 decimals, like 12.50'],
      ['-1', 'Type a cost like 12 or 12.50'],
      ['1,000', 'Type a cost like 12 or 12.50'],
    ])
      expect(checkCost(row({}), text)).toEqual({ kind: 'ERROR', message });
    // A cost cannot be taken away, only changed.
    expect(checkCost(estimated, '').kind).toBe('ERROR');
  });

  it('the cost of now is not a change, but stock without a cost needs one', () => {
    expect(startText(estimated)).toBe('10.85');
    expect(checkCost(estimated, '10.85')).toEqual({ kind: 'SAME' });
    const noStockCost = { ...estimated, stockCostMissing: true };
    expect(startText(noStockCost)).toBe('');
    expect(checkCost(noStockCost, '10.85').kind).toBe('OK');
  });

  it('collects typed costs in page order and never an average', () => {
    const rows = [
      row({ itemId: 'a' }),
      row({ itemId: 'b', status: 'AVERAGE', costMillipaise: '100' }),
      row({ itemId: 'c' }),
    ];
    const typed = { c: '2', b: '3', a: 'x' };
    const result = collectCosts(rows, typed);
    expect(result.lines).toEqual([{ itemId: 'c', costPaise: '200' }]);
    expect(result.errors.map((error) => error.row.itemId)).toEqual(['a']);
  });

  it('says what was saved', () => {
    const bills = { bills: 1, lines: 2, oldCostBills: 0 };
    expect(savedCosts(2, bills)).toBe(
      '2 costs · 1 old bill with Estimated cost',
    );
    expect(savedCosts(1, null)).toBe('1 cost');
    expect(savedCosts(1, { ...bills, bills: 0 })).toBe('1 cost');
  });
});
