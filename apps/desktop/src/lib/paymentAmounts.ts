import { money, parseRupees } from './money';

// What is typed on Payment-In and Payment-Out (#131, #134). Only checks and
// previews: Rust checks every amount again and owns what is saved.

/** Paise of typed rupees; blank is 0, text that is not money is null. */
export function typedPaise(text: string): bigint | null {
  try {
    return text.trim() ? BigInt(parseRupees(text.trim())) : 0n;
  } catch {
    return null;
  }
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

/** The typed amounts as one text, to see if the user changed them. */
export function typedText(amount: string, allocations: Record<string, string>) {
  return JSON.stringify([
    amount.trim(),
    Object.entries(allocations)
      .filter(([, text]) => text.trim())
      .sort(([left], [right]) => left.localeCompare(right)),
  ]);
}
