import type {
  InvoiceProfit,
  ProfitLine,
} from '../../../../../packages/contracts';

const countOf = (count: number, noun: string) =>
  `${count} ${noun}${count === 1 ? '' : 's'}`;

const SOURCES: Record<NonNullable<ProfitLine['source']>, string> = {
  STOCK: 'sold more than its stock',
  LAST_BUY: 'used the last buy cost',
  TYPED: 'used the cost typed in Item costs',
  FILLED: 'got its cost after the sale',
};

/** Why a profit is Estimated, or which items have no cost. "" when Exact. */
export function profitReason({ bill, lines }: InvoiceProfit): string {
  if (bill.status === 'MISSING') {
    const names = bill.missingItems.map((item) => item.itemName);
    return `${countOf(names.length, 'item')} ${names.length === 1 ? 'has' : 'have'} no cost: ${names.join(', ')}.`;
  }
  if (bill.status !== 'ESTIMATED') return '';
  const items = new Map<string, Set<string>>();
  for (const line of lines)
    if (line.status === 'ESTIMATED' && line.source)
      items.set(
        line.source,
        (items.get(line.source) ?? new Set()).add(line.itemId),
      );
  return `${[...items]
    .map(
      ([source, ids]) =>
        `${countOf(ids.size, 'item')} ${SOURCES[source as keyof typeof SOURCES]}`,
    )
    .join(', ')}.`;
}
