import { expect, it } from 'vitest';
import type { ReportRow } from '../../../../../packages/contracts';
import { matchBills } from '../../lib/paymentAmounts';
import { checkReceipt, fillOldestFirst } from './receiptForm';

const row = (id: string, balancePaise: string, kind = 'INVOICE') =>
  ({ id, kind, balancePaise, reference: `BILL-${id}` }) as ReportRow;
// Rust gives the oldest bill first.
const bills = [
  row('old', '10000'),
  row('o', '5000', 'OPENING'),
  row('new', '20050'),
];
const typed = {
  partyId: 'party',
  amount: '150',
  date: '22/12/2026',
  allocations: {},
  bills,
  billsReady: true,
};

it('fills the oldest bill first and never more than its due or the amount', () => {
  expect(fillOldestFirst(bills, 12000n)).toEqual({
    'INVOICE:old': '100.00',
    'OPENING:o': '20.00',
  });
  expect(fillOldestFirst(bills, 99999n)).toEqual({
    'INVOICE:old': '100.00',
    'OPENING:o': '50.00',
    'INVOICE:new': '200.50',
  });
  expect(fillOldestFirst(bills, 0n)).toEqual({});
});

it('says how much is left to match or too much, in exact paise', () => {
  const amount = '90071992547409.93';
  expect(matchBills(amount, { a: '90071992547409.92' })).toEqual({
    matched: false,
    text: '₹0.01 left to match',
  });
  expect(matchBills(amount, { a: '90071992547409.94' })?.text).toBe(
    '₹0.01 too much',
  );
  expect(matchBills(amount, { a: amount, b: '' })).toEqual({
    matched: true,
    text: '₹9,00,71,99,25,47,409.93 matched ✓',
  });
  expect(matchBills('12.345', {})).toBeNull();
});

it('sends the exact amounts for bills and the opening balance', () => {
  expect(
    checkReceipt({
      ...typed,
      allocations: { 'OPENING:o': '50', 'INVOICE:old': '100.00', x: '0.00' },
    }),
  ).toEqual({
    problems: null,
    receipt: {
      paymentDate: '2026-12-22',
      amountPaise: '15000',
      allocations: [{ invoiceId: 'old', amountPaise: '10000' }],
      openingAllocations: [{ openingReceivableId: 'o', amountPaise: '5000' }],
    },
  });
});

it.each([
  [{ partyId: '' }, { party: 'Choose a party.' }],
  [{ bills: [] }, { party: 'This party has no unpaid bills.' }],
  [{ billsReady: false }, { party: 'Unpaid bills are not loaded yet.' }],
  [{ amount: '' }, { amount: 'Amount must be more than 0.' }],
  [{ amount: '0.00' }, { amount: 'Amount must be more than 0.' }],
  [{ amount: '1,000' }, { amount: 'Use numbers only, with up to 2 decimals.' }],
  [{ amount: '350.51' }, { amount: 'Only ₹350.50 is due.' }],
  [{ date: '31/02/2026' }, { date: 'Enter the date as DD/MM/YYYY.' }],
  [
    { allocations: { 'INVOICE:old': '100.01' } },
    { bills: { 'INVOICE:old': 'Only ₹100.00 is due.' } },
  ],
  [
    { allocations: { 'INVOICE:old': 'x' } },
    { bills: { 'INVOICE:old': 'Use numbers only, with up to 2 decimals.' } },
  ],
  [
    { allocations: { 'INVOICE:old': '90' } },
    { match: 'Match the full amount to bills: ₹60.00 left to match.' },
  ],
  [
    { allocations: { 'INVOICE:new': '200.50' } },
    { match: 'Match the full amount to bills: ₹50.50 too much.' },
  ],
])('does not save %o', (change, problems) => {
  expect(checkReceipt({ ...typed, ...change })).toEqual({ problems });
});

it('names the bill when the receipt date is before it', () => {
  const later = { ...row('later', '10000'), date: '2030-01-01' };
  const check = (date: string, bill = later) =>
    checkReceipt({
      ...typed,
      date,
      amount: '100',
      bills: [bill],
      allocations: { [`${bill.kind}:later`]: '100' },
    });
  expect(check('31/12/2029').problems).toEqual({
    date: 'This is before BILL-later (01/01/2030).',
  });
  expect(check('31/12/2029', { ...later, kind: 'OPENING' }).problems).toEqual({
    date: 'This is before the old balance (01/01/2030).',
  });
  expect(check('01/01/2030').problems).toBeNull();
});
