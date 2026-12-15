import { describe, expect, it } from 'vitest';
import type {
  InvoiceSummary,
  Item,
  Party,
} from '../../../../packages/contracts';
import { searchAnything } from './openAnything';

const pages = [
  { view: 'dashboard', label: 'Home', keywords: ['dashboard'] },
  { view: 'sales', label: 'Sale', keywords: ['sales'] },
  { view: 'parties', label: 'Parties' },
] as const;
const party = (id: string, name: string, city = ''): Party => ({
  id,
  name,
  city,
  phone: '',
  address: '',
  partyType: 'CUSTOMER',
  outstandingPaise: '0',
});
const item = (id: string, name: string, brand = ''): Item => ({
  id,
  name,
  brand,
  unit: 'pcs',
  saleRatePaise: '100',
  qtyPrecision: 0,
  packing: '',
});
const invoice = (id: string, number: string, partyName: string) =>
  ({
    id,
    invoiceNumber: number,
    invoiceDate: '2026-10-15',
    partyName,
    status: 'ISSUED',
    totalPaise: '100',
    receivedPaise: '0',
    balancePaise: '100',
  }) satisfies InvoiceSummary;

describe('searchAnything', () => {
  it('returns nothing for an empty query', () => {
    expect(
      searchAnything('   ', { pages, parties: [], items: [], invoices: [] }),
    ).toEqual([]);
  });

  it('finds pages by name or keyword, ignoring case', () => {
    const results = searchAnything('DASH', {
      pages,
      parties: [],
      items: [],
      invoices: [],
    });
    expect(results.map((result) => result.label)).toEqual(['Home']);
    expect(results[0]).toMatchObject({ kind: 'page', view: 'dashboard' });
  });

  it('lists pages, then parties, items and invoices, at most 5 records each', () => {
    const results = searchAnything('synthetic', {
      pages: [...pages, { view: 'items', label: 'Synthetic page' }],
      parties: Array.from({ length: 7 }, (_, index) =>
        party(`p${index}`, `Synthetic Party ${index}`),
      ),
      items: [item('i1', 'Bolt', 'Synthetic Brand')],
      invoices: [invoice('v1', 'SYN/1', 'Synthetic Party 0')],
    });
    expect(results.map((result) => result.kind)).toEqual([
      'page',
      'party',
      'party',
      'party',
      'party',
      'party',
      'item',
      'invoice',
    ]);
    expect(results.find((result) => result.kind === 'item')?.detail).toBe(
      'Item · Synthetic Brand',
    );
  });

  it('finds a party by city and an invoice by number', () => {
    const sources = {
      pages,
      parties: [party('p1', 'Asha Traders', 'Synthetic Town')],
      items: [],
      invoices: [invoice('v1', 'XL/2026-27/0042', 'Asha Traders')],
    };
    expect(searchAnything('synthetic town', sources)[0]).toMatchObject({
      kind: 'party',
      label: 'Asha Traders',
      detail: 'Party · Synthetic Town',
    });
    expect(searchAnything('0042', sources)).toEqual([
      expect.objectContaining({
        kind: 'invoice',
        label: 'XL/2026-27/0042',
        detail: 'Invoice · Asha Traders · 2026-10-15',
      }),
    ]);
  });
});
