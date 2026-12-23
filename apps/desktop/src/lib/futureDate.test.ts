import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { futureDateWarning } from './futureDate';

beforeEach(() => {
  vi.useFakeTimers();
  // 23 December 2026, 11:59 PM in India.
  vi.setSystemTime(new Date('2026-12-23T18:29:00Z'));
});
afterEach(() => vi.useRealTimers());

it('warns only for a real date after today in India', () => {
  const warning = 'This date is in the future. Check it.';
  expect(futureDateWarning('01/01/2030')).toBe(warning);
  expect(futureDateWarning('24/12/2026')).toBe(warning);
  expect(futureDateWarning(' 24/12/2026 ')).toBe(warning);
  for (const typed of [
    '23/12/2026',
    '22/12/2026',
    '',
    '24/12/20',
    '31/02/2030',
  ])
    expect(futureDateWarning(typed)).toBeUndefined();
  vi.setSystemTime(new Date('2026-12-23T18:30:00Z'));
  expect(futureDateWarning('24/12/2026')).toBeUndefined();
});
