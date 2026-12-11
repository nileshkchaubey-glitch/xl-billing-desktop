import type { Item, Party } from '../../../../../packages/contracts';

export const reportDatePresets = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'this-month', label: 'This month' },
  { value: 'last-month', label: 'Last month' },
  { value: 'financial-year', label: 'Financial year' },
  { value: 'all', label: 'All dates' },
] as const;

type DatePreset = (typeof reportDatePresets)[number]['value'];

// Calendar arithmetic starts from the India-local business date.
// The independent report As of date remains unchanged.
export function dateRange(preset: DatePreset, today: string) {
  const [year, month, day] = today.split('-').map(Number);
  const iso = (y: number, m: number, d: number) =>
    new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
  switch (preset) {
    case 'today':
      return { fromDate: today, toDate: today };
    case 'yesterday': {
      const date = iso(year, month, day - 1);
      return { fromDate: date, toDate: date };
    }
    case 'this-month':
      return { fromDate: iso(year, month, 1), toDate: today };
    case 'last-month':
      return { fromDate: iso(year, month - 1, 1), toDate: iso(year, month, 0) };
    case 'financial-year':
      return {
        fromDate: iso(month < 4 ? year - 1 : year, 4, 1),
        toDate: today,
      };
    case 'all':
      return { fromDate: '', toDate: '' };
  }
}

export function matchingReportParties(
  parties: Party[],
  query: string,
  selectedPartyId: string,
): Party[] {
  const terms = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return parties;
  return parties.filter((party) => {
    if (party.id === selectedPartyId) return true;
    const searchable = [party.name, party.city, party.phone]
      .join(' ')
      .toLocaleLowerCase();
    return terms.every((term) => searchable.includes(term));
  });
}

export function matchingReportItems(
  items: Item[],
  query: string,
  selectedId: string,
) {
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return items;
  return items.filter((item) => {
    if (item.id === selectedId) return true;
    const searchable = [item.name, item.brand, item.packing, item.unit]
      .join(' ')
      .toLowerCase();
    return terms.every((term) => searchable.includes(term));
  });
}

// Saved quantities use six decimal places. Preserve the sign of sub-unit changes.
export function savedQuantity(value: string) {
  const scaled = BigInt(value);
  const absolute = scaled < 0n ? -scaled : scaled;
  const whole = (absolute / 1_000_000n).toLocaleString('en-IN');
  const fraction = (absolute % 1_000_000n)
    .toString()
    .padStart(6, '0')
    .replace(/0+$/, '');
  return (scaled < 0n ? '-' : '') + whole + (fraction ? '.' + fraction : '');
}
