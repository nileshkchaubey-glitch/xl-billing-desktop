import { expect, it } from 'vitest';
import type {
  InvoiceSummary,
  Payment,
  ReportRow,
} from '../../../../../packages/contracts';
import { paperReference, partyRowLabel } from './statementRows';

const code = '0e618758-aeaa-437b-992f-607ecfcd6eaf';
function row(kind: string, id: string, reference: string): ReportRow {
  return {
    id,
    date: '2026-10-19',
    kind,
    reference,
    partyId: 'party',
    partyName: 'Synthetic Party',
    debitPaise: '0',
    creditPaise: '100',
    balancePaise: '0',
    dueDate: null,
    agingBucket: '',
  };
}
const payment: Payment = {
  id: 'receipt',
  idempotencyKey: code,
  partyId: 'party',
  partyName: 'Synthetic Party',
  paymentDate: '2026-10-19',
  amountPaise: '100',
  method: 'UPI',
  reference: 'UTR-1',
  notes: '',
  status: 'ACTIVE',
  reversedAt: null,
  reversalReason: null,
  createdAt: '2026-10-19T00:00:00Z',
  allocations: [
    { invoiceId: 'b', amountPaise: '40' },
    { invoiceId: 'a', amountPaise: '50' },
  ],
  openingAllocations: [{ openingReceivableId: code, amountPaise: '10' }],
};
const bills = [
  { id: 'a', invoiceNumber: 'XL/2026-27/000002' },
  { id: 'b', invoiceNumber: 'XL/2026-27/000010' },
] as InvoiceSummary[];

it('gives a receipt and its reversal the way it was paid and its bills', () => {
  const text =
    'UPI · UTR-1 · XL/2026-27/000002, XL/2026-27/000010, Opening balance';
  expect(
    paperReference(row('RECEIPT', 'receipt', code), [payment], bills),
  ).toBe(text);
  expect(
    paperReference(row('REVERSAL', 'reversal:receipt', code), [payment], bills),
  ).toBe(text);
});

it('never puts an internal code on paper', () => {
  // The receipt list could not be read, or the bill is not in the list.
  expect(paperReference(row('RECEIPT', 'receipt', code), [], bills)).toBe('');
  expect(paperReference(row('RECEIPT', 'receipt', code), [payment], [])).toBe(
    'UPI · UTR-1 · Bill, Bill, Opening balance',
  );
});

it('keeps the number of a bill and uses simple words for the kind', () => {
  expect(paperReference(row('INVOICE', 'a', 'XL/2026-27/000002'), [], [])).toBe(
    'XL/2026-27/000002',
  );
  expect(
    paperReference(row('OPENING', 'o', 'Opening receivable'), [], []),
  ).toBe('');
  expect(
    ['INVOICE', 'REVERSAL', 'OPENING', 'NEW_KIND'].map(partyRowLabel),
  ).toEqual(['Bill', 'Receipt reversed', 'Opening balance', 'new kind']);
});
