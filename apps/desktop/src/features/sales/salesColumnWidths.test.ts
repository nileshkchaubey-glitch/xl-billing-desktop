import { expect, it } from 'vitest';
import {
  clampSalesColumnWidth,
  resolveSalesColumnWidths,
  salesColumnKeys,
  salesColumnSpecs,
} from './salesColumnWidths';

it('uses defaults and clamps each column to its bounds', () => {
  const defaults = resolveSalesColumnWidths();
  expect(resolveSalesColumnWidths({})).toEqual(defaults);
  for (const key of salesColumnKeys) {
    const spec = salesColumnSpecs[key];
    expect(defaults[key]).toBe(spec.default);
    expect(clampSalesColumnWidth(key, -500)).toBe(spec.min);
    expect(clampSalesColumnWidth(key, 10000)).toBe(spec.max);
    expect(clampSalesColumnWidth(key, Number.NaN)).toBe(spec.default);
    expect(clampSalesColumnWidth(key, Number.POSITIVE_INFINITY)).toBe(
      spec.default,
    );
  }
  expect(resolveSalesColumnWidths({ party: 300.4, date: 1 })).toMatchObject({
    party: 300,
    date: 120,
    invoice: salesColumnSpecs.invoice.default,
  });
});
