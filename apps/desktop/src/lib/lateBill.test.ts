import { expect, it } from 'vitest';
import { isLateBill, payBy } from './lateBill';

const bill = (date: string, dueDate: string | null = null, paise = '100') => ({
  kind: 'INVOICE',
  date,
  dueDate,
  balancePaise: paise,
});
const today = '2026-12-23';

it('takes the Bill date when the bill has no Due date', () => {
  expect(payBy(null, '2026-12-22')).toBe('2026-12-22');
  expect(payBy('2026-12-31', '2026-12-22')).toBe('2026-12-31');
});
it.each([
  ['bill of today without a Due date', bill(today), false],
  ['bill of yesterday without a Due date', bill('2026-12-22'), true],
  ['paid bill without a Due date', bill('2026-12-01', null, '0'), false],
  ['old bill, Due date to come', bill('2026-11-01', '2026-12-24'), false],
  ['old bill, Due date today', bill('2026-11-01', today), false],
  ['Due date yesterday', bill('2026-12-01', '2026-12-22'), true],
  [
    'Old balance, which has no date to pay by',
    { ...bill('2026-01-01'), kind: 'OPENING' },
    false,
  ],
])('%s', (_name, row, late) => {
  expect(isLateBill(row, today)).toBe(late);
});
