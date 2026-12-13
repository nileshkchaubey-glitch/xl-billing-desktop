import { parseRupees } from '../../lib/money';

/** Amount range in paise; '' means open on that side. */
export interface AmountRange {
  min: string;
  max: string;
}

/** Case-insensitive "contains" match for a text column filter. */
export function textMatches(value: string, query: string) {
  const needle = query.trim().toLocaleLowerCase();
  return !needle || value.toLocaleLowerCase().includes(needle);
}

/** True when the paise amount lies inside the range (both ends included). */
export function amountMatches(paise: string, range: AmountRange | undefined) {
  if (!range) return true;
  const value = BigInt(paise);
  return (
    (!range.min || value >= BigInt(range.min)) &&
    (!range.max || value <= BigInt(range.max))
  );
}

/**
 * Turns the rupee text typed in a filter into a paise range. Display filter
 * only; it never changes saved money.
 */
export function parseAmountRange(
  from: string,
  to: string,
): { range: AmountRange | null; error: string | null } {
  try {
    const min = from.trim() ? parseRupees(from.trim()) : '';
    const max = to.trim() ? parseRupees(to.trim()) : '';
    if (min && max && BigInt(min) > BigInt(max))
      return { range: null, error: 'From must not be more than To.' };
    return { range: min || max ? { min, max } : null, error: null };
  } catch {
    return {
      range: null,
      error: 'Use an amount like 1500 or 1500.50.',
    };
  }
}
