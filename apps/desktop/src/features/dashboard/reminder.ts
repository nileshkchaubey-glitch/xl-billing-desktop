import { displayDate, money } from '../../lib/money';
import { countText } from './dashboardView';

export const languages = ['English', 'Hinglish'] as const;
export type Language = (typeof languages)[number];
export type OpenBill = {
  reference: string;
  dueDate: string | null;
  balancePaise: string;
};
export type DueParty = {
  id: string;
  name: string;
  phone: string;
  duePaise: string;
  latePaise: bigint;
  /** Days since the oldest due date that has passed; 0 when nothing is late. */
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
    .map(({ reference, dueDate, balancePaise }) =>
      [reference, dueDate && `due ${displayDate(dueDate)}`, money(balancePaise)]
        .filter(Boolean)
        .join(' · '),
    );
  const more = party.bills.length - bills.length;
  if (more > 0)
    bills.push(
      hinglish ? `aur ${more} bill` : `and ${countText(more, 'more bill')}`,
    );
  const late = party.latePaise > 0n && money(party.latePaise);
  const total = money(party.duePaise);
  return (
    hinglish
      ? [
          `Namaste ${party.name},`,
          '',
          `${shop} ki taraf se payment ka reminder.`,
          `Total baaki: ${total}`,
          ...(late ? [`Due date nikal chuki: ${late}`] : []),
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
          ...(late ? [`Past the due date: ${late}`] : []),
          '',
          ...bills,
          '',
          'Please send the payment. Thank you.',
        ]
  ).join('\n');
}
