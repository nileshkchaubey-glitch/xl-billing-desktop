import type { Party, PartyType } from '../../../../packages/contracts';

/** Party type choices in the order the form and CSV show them (#90). */
export const PARTY_TYPES: readonly { value: PartyType; label: string }[] = [
  { value: 'CUSTOMER', label: 'Customer' },
  { value: 'SUPPLIER', label: 'Supplier' },
  { value: 'BOTH', label: 'Both' },
];

/** New Sale quick-create can only make a Party you sell to. */
export const SALE_PARTY_TYPES: readonly PartyType[] = ['CUSTOMER', 'BOTH'];

/** New Purchase quick-create makes a Supplier (or Both); Supplier first. */
export const PURCHASE_PARTY_TYPES: readonly PartyType[] = ['SUPPLIER', 'BOTH'];

/** Data saved before schema 12 has no type: those Parties are customers. */
export function partyTypeOf(party: { partyType?: PartyType }): PartyType {
  return party.partyType ?? 'CUSTOMER';
}

export function partyTypeLabel(type: PartyType): string {
  return PARTY_TYPES.find((choice) => choice.value === type)?.label ?? type;
}

/** New Sale lists only Parties you sell to (Customer or Both). */
export function isSaleParty(party: Pick<Party, 'partyType'>): boolean {
  return partyTypeOf(party) !== 'SUPPLIER';
}

export type PartyTypeFilter = 'ALL' | 'CUSTOMERS' | 'SUPPLIERS';
export const PARTY_TYPE_FILTERS: readonly {
  value: PartyTypeFilter;
  label: string;
}[] = [
  { value: 'ALL', label: 'All types' },
  { value: 'CUSTOMERS', label: 'Customers' },
  { value: 'SUPPLIERS', label: 'Suppliers' },
];

/** "Both" Parties appear under Customers and under Suppliers. */
export function matchesPartyTypeFilter(
  party: Pick<Party, 'partyType'>,
  filter: PartyTypeFilter,
): boolean {
  const type = partyTypeOf(party);
  if (filter === 'CUSTOMERS') return type !== 'SUPPLIER';
  if (filter === 'SUPPLIERS') return type !== 'CUSTOMER';
  return true;
}

/** CSV Type cell: blank means Customer; Customer, Supplier or Both in any case. */
export function parsePartyTypeText(text: string): PartyType {
  const value = text.trim().toUpperCase();
  if (!value) return 'CUSTOMER';
  const match = PARTY_TYPES.find(
    (choice) => choice.value === value || choice.label.toUpperCase() === value,
  );
  if (!match) throw new Error('Type must be Customer, Supplier or Both');
  return match.value;
}
