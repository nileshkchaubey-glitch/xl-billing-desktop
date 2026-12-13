import { expect, it } from 'vitest';
import { amountMatches, parseAmountRange, textMatches } from './columnFilters';

it('matches text columns by contains, ignoring case and blanks', () => {
  expect(textMatches('Synthetic Traders', 'trad')).toBe(true);
  expect(textMatches('Synthetic Traders', '  ')).toBe(true);
  expect(textMatches('Synthetic Traders', 'kirana')).toBe(false);
});

it('includes both ends of an amount range in exact paise', () => {
  const range = { min: '100000', max: '250050' };
  expect(amountMatches('100000', range)).toBe(true);
  expect(amountMatches('250050', range)).toBe(true);
  expect(amountMatches('99999', range)).toBe(false);
  expect(amountMatches('250051', range)).toBe(false);
  expect(amountMatches('9223372036854775807', { min: '1', max: '' })).toBe(
    true,
  );
  expect(amountMatches('5', undefined)).toBe(true);
});

it('reads rupee text into paise and rejects bad ranges', () => {
  expect(parseAmountRange('1000', '2500.5')).toEqual({
    range: { min: '100000', max: '250050' },
    error: null,
  });
  expect(parseAmountRange('', '')).toEqual({ range: null, error: null });
  expect(parseAmountRange('', '10')).toEqual({
    range: { min: '', max: '1000' },
    error: null,
  });
  expect(parseAmountRange('20', '10').error).toBe(
    'From must not be more than To.',
  );
  expect(parseAmountRange('1,000', '').error).toBe(
    'Use an amount like 1500 or 1500.50.',
  );
  expect(parseAmountRange('-5', '').error).not.toBeNull();
});
