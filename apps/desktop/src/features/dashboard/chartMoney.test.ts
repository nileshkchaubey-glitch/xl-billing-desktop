import { expect, it } from 'vitest';
import { axisTop, shortMoney } from './chartMoney';

it.each([
  [0n, '₹0'],
  [99900n, '₹999'],
  [100000n, '₹1K'],
  [2499999n, '₹24.9K'],
  [9999999n, '₹99.9K'],
  [10000000n, '₹1L'],
  [12345678n, '₹1.2L'],
  [999999999n, '₹99.9L'],
  [1000000000n, '₹1Cr'],
  [900719925474099300n, '₹90,07,19,925.4Cr'],
])('cuts %s paise to %s and never rounds up', (paise, text) => {
  expect(shortMoney(paise)).toBe(text);
});
it.each([
  [100n, 100n, 2],
  [3164000n, 4000000n, 5],
  [10000000n, 10000000n, 3],
  [10000001n, 15000000n, 4],
])('puts round lines over a peak of %s', (peak, top, lines) => {
  const axis = axisTop(peak);
  expect(axis.top).toBe(top);
  expect(axis.top >= peak).toBe(true);
  expect(axis.lines).toHaveLength(lines);
  expect(axis.lines[0]).toBe(0n);
  expect(axis.lines[axis.lines.length - 1]).toBe(top);
});
it('has only the zero line without a sale', () => {
  expect(axisTop(0n)).toEqual({ top: 0n, lines: [0n] });
});
