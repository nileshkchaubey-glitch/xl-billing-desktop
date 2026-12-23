import { expect, it } from 'vitest';
import { reminderText, type DueParty } from './reminder';

const bill = (index: number, dueDate: string | null = '2026-10-05') => ({
  reference: `SYNTHETIC-${index}`,
  billDate: '2026-10-01',
  dueDate,
  balancePaise: '150050',
});
const party: DueParty = {
  id: 'a',
  name: 'Sample Party',
  phone: '',
  // With a bill of a later day; the customer reads askPaise.
  duePaise: '99999999',
  askPaise: '12345678',
  latePaise: 300100n,
  lateDays: 20,
  bills: [bill(1), bill(2)],
};

it('writes the exact amounts and the late bills', () => {
  expect(reminderText('Demo Shop', party, 'English')).toBe(
    [
      'Hello Sample Party,',
      '',
      'This is a payment reminder from Demo Shop.',
      'Total due: ₹1,23,456.78',
      'Past the due date: ₹3,001.00',
      '',
      'SYNTHETIC-1 · due 05/10/2026 · ₹1,500.50',
      'SYNTHETIC-2 · due 05/10/2026 · ₹1,500.50',
      '',
      'Please send the payment. Thank you.',
    ].join('\n'),
  );
});
it('says the same in Hinglish', () => {
  const text = reminderText('Demo Shop', party, 'Hinglish');
  expect(text).toContain('Namaste Sample Party,');
  expect(text).toContain('Total baaki: ₹1,23,456.78');
  expect(text).toContain('Due date nikal chuki: ₹3,001.00');
});
it('never says that something is late when it is not', () => {
  const text = reminderText(
    'Demo Shop',
    { ...party, latePaise: 0n, lateDays: 0, bills: [bill(1, null)] },
    'English',
  );
  expect(text).not.toContain('Past the due date');
  expect(text).toContain('\nSYNTHETIC-1 · bill date 01/10/2026 · ₹1,500.50\n');
});
it('never tells the customer about a due date that the bill does not have', () => {
  const cash = { ...party, bills: [bill(1, null), bill(2)] };
  const english = reminderText('Demo Shop', cash, 'English');
  expect(english).toContain('\nLate: ₹3,001.00\n');
  expect(english).not.toContain('Past the due date');
  expect(english).toContain(
    '\nSYNTHETIC-1 · bill date 01/10/2026 · ₹1,500.50\n',
  );
  expect(english).toContain('\nSYNTHETIC-2 · due 05/10/2026 · ₹1,500.50\n');
  const hinglish = reminderText('Demo Shop', cash, 'Hinglish');
  expect(hinglish).toContain('\nLate: ₹3,001.00\n');
  expect(hinglish).not.toContain('Due date nikal chuki');
});
it('writes the old balance without a date', () => {
  const old = { ...bill(1, null), reference: 'Old balance', billDate: null };
  expect(
    reminderText(
      'Demo Shop',
      { ...party, latePaise: 0n, lateDays: 0, bills: [old] },
      'English',
    ),
  ).toContain('\nOld balance · ₹1,500.50\n');
});
it('lists five bills and counts the rest', () => {
  const bills = [1, 2, 3, 4, 5, 6].map((index) => bill(index));
  const text = reminderText('Demo Shop', { ...party, bills }, 'English');
  expect(text).toContain('SYNTHETIC-5');
  expect(text).not.toContain('SYNTHETIC-6');
  expect(text).toContain('and 1 more bill\n');
  expect(
    reminderText(
      'Demo Shop',
      { ...party, bills: [...bills, bill(7)] },
      'Hinglish',
    ),
  ).toContain('aur 2 bill\n');
});
