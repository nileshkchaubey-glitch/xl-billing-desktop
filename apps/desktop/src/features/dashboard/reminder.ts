import { displayDate, money } from '../../lib/money';
import { countText } from './dashboardView';

export const languages = ['English', 'Hinglish'] as const;
export type Language = (typeof languages)[number];
export type OpenBill = {
  reference: string;
  /** Null for the old balance, which is not a bill. */
  billDate: string | null;
  dueDate: string | null;
  balancePaise: string;
};
export type DueParty = {
  id: string;
  name: string;
  phone: string;
  /** Every saved bill counts, as on Parties. */
  duePaise: string;
  /** The same without bills dated after today: what the reminder asks for. */
  askPaise: string;
  latePaise: bigint;
  /** Days since the oldest late bill had to be paid; 0 when nothing is late. */
  lateDays: number;
  /** The late bills, or every open one when none is late. Oldest first. */
  bills: OpenBill[];
};
const BILLS_SHOWN = 5;

/** Only writes the text. The app sends nothing; the owner pastes it himself. */
export function reminderText(
  shop: string,
  party: DueParty,
  language: Language,
): string {
  const hinglish = language === 'Hinglish';
  const bills = party.bills
    .slice(0, BILLS_SHOWN)
    .map(({ reference, billDate, dueDate, balancePaise }) =>
      [
        reference,
        dueDate
          ? `due ${displayDate(dueDate)}`
          : billDate && `bill date ${displayDate(billDate)}`,
        money(balancePaise),
      ]
        .filter(Boolean)
        .join(' · '),
    );
  const more = party.bills.length - bills.length;
  if (more > 0)
    bills.push(
      hinglish ? `aur ${more} bill` : `and ${countText(more, 'more bill')}`,
    );
  const late = party.latePaise > 0n && money(party.latePaise);
  // The customer never agreed a due date for a bill that has none.
  const dueDatesPassed = party.bills.every((bill) => bill.dueDate);
  const total = money(party.askPaise);
  return (
    hinglish
      ? [
          `Namaste ${party.name},`,
          '',
          `${shop} ki taraf se payment ka reminder.`,
          `Total baaki: ${total}`,
          ...(late
            ? [`${dueDatesPassed ? 'Due date nikal chuki' : 'Late'}: ${late}`]
            : []),
          '',
          ...bills,
          '',
          'Kripya payment bhej dein. Dhanyavaad.',
        ]
      : [
          `Hello ${party.name},`,
          '',
          `This is a payment reminder from ${shop}.`,
          `Total due: ${total}`,
          ...(late
            ? [`${dueDatesPassed ? 'Past the due date' : 'Late'}: ${late}`]
            : []),
          '',
          ...bills,
          '',
          'Please send the payment. Thank you.',
        ]
  ).join('\n');
}
