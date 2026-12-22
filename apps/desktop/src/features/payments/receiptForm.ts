import type {
  PaymentInput,
  ReportRow,
} from '../../../../../packages/contracts';
import { money, parseDisplayDate, parseRupees, rupees } from '../../lib/money';

/**
 * Payment-In form helpers (#131). They only check and preview what is typed.
 * Rust checks every amount again and owns what is saved (FIN-05: no advance,
 * the full amount must match bills).
 */
export interface ReceiptProblems {
  party?: string;
  amount?: string;
  date?: string;
  /** One message for each bill, by receivableKey. */
  bills?: Record<string, string>;
  match?: string;
}

const NUMBER = 'Use numbers only, with up to 2 decimals.';

export function receivableKey(row: Pick<ReportRow, 'kind' | 'id'>) {
  return `${row.kind === 'OPENING' ? 'OPENING' : 'INVOICE'}:${row.id}`;
}

/** Paise of typed rupees; blank is 0, text that is not money is null. */
export function typedPaise(text: string): bigint | null {
  try {
    return text.trim() ? BigInt(parseRupees(text.trim())) : 0n;
  } catch {
    return null;
  }
}

/** Fills the bills in Rust's order (oldest first) until the amount is used. */
export function fillOldestFirst(bills: ReportRow[], amountPaise: bigint) {
  let left = amountPaise;
  const filled: Record<string, string> = {};
  for (const bill of bills) {
    const due = BigInt(bill.balancePaise);
    const take = left < due ? left : due;
    if (take <= 0n) continue;
    filled[receivableKey(bill)] = rupees(take);
    left -= take;
  }
  return filled;
}

/** The Save bar line; null while some text is not money. */
export function matchBills(
  amount: string,
  allocations: Record<string, string>,
) {
  let left = typedPaise(amount);
  if (left === null) return null;
  const total = left;
  for (const text of Object.values(allocations)) {
    const paise = typedPaise(text);
    if (paise === null) return null;
    left -= paise;
  }
  return {
    matched: left === 0n,
    text:
      left === 0n
        ? `${money(total)} matched ✓`
        : left > 0n
          ? `${money(left)} left to match`
          : `${money(-left)} too much`,
  };
}

export function checkReceipt({
  partyId,
  amount,
  date,
  allocations,
  bills,
  billsReady,
}: {
  partyId: string;
  amount: string;
  date: string;
  allocations: Record<string, string>;
  bills: ReportRow[];
  billsReady: boolean;
}):
  | { problems: ReceiptProblems }
  | {
      problems: null;
      receipt: Pick<
        PaymentInput,
        'paymentDate' | 'amountPaise' | 'allocations'
      > &
        Required<Pick<PaymentInput, 'openingAllocations'>>;
    } {
  const problems: ReceiptProblems = {};
  if (!partyId) problems.party = 'Choose a party.';
  else if (!billsReady)
    problems.party = 'Unpaid bills are still loading. Try again.';
  else if (!bills.length) problems.party = 'This party has no unpaid bills.';

  const paise = typedPaise(amount);
  const due = bills.reduce((sum, bill) => sum + BigInt(bill.balancePaise), 0n);
  if (paise === null) problems.amount = NUMBER;
  else if (paise === 0n) problems.amount = 'Amount must be more than 0.';
  else if (!problems.party && paise > due)
    problems.amount = `Only ${money(due)} is due.`;

  let paymentDate = '';
  try {
    paymentDate = parseDisplayDate(date.trim());
  } catch {
    problems.date = 'Enter the date as DD/MM/YYYY.';
  }

  const wrong: Record<string, string> = {};
  const used = bills.flatMap((bill) => {
    const key = receivableKey(bill);
    const take = typedPaise(allocations[key] ?? '');
    if (take === null) wrong[key] = NUMBER;
    else if (take > BigInt(bill.balancePaise))
      wrong[key] = `Only ${money(bill.balancePaise)} is due.`;
    return take ? [{ bill, amountPaise: take.toString() }] : [];
  });
  if (Object.keys(wrong).length) problems.bills = wrong;

  const match = matchBills(amount, allocations);
  if (!Object.keys(problems).length && !match?.matched)
    problems.match = `Match the full amount to bills: ${match?.text}.`;
  if (Object.keys(problems).length) return { problems };

  return {
    problems: null,
    receipt: {
      paymentDate,
      amountPaise: String(paise),
      allocations: used
        .filter(({ bill }) => bill.kind !== 'OPENING')
        .map(({ bill, amountPaise }) => ({ invoiceId: bill.id, amountPaise })),
      openingAllocations: used
        .filter(({ bill }) => bill.kind === 'OPENING')
        .map(({ bill, amountPaise }) => ({
          openingReceivableId: bill.id,
          amountPaise,
        })),
    },
  };
}
