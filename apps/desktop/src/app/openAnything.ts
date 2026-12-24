import type {
  InvoiceSummary,
  Item,
  Party,
} from '../../../../packages/contracts';
import { displayDate } from '../lib/money';

/** A page the sidebar can open. Keywords are extra words that also find it. */
export type OpenPage<View extends string> = {
  view: View;
  label: string;
  keywords?: readonly string[];
};

export type OpenResult<View extends string> =
  | { kind: 'page'; id: string; label: string; detail: string; view: View }
  | { kind: 'party'; id: string; label: string; detail: string; party: Party }
  | { kind: 'item'; id: string; label: string; detail: string; item: Item }
  | {
      kind: 'invoice';
      id: string;
      label: string;
      detail: string;
      invoice: InvoiceSummary;
    };

export const OPEN_GROUP_LABELS = {
  page: 'Pages',
  party: 'Parties',
  item: 'Items',
  invoice: 'Invoices',
} as const;

const RECORD_LIMIT = 5;

function matches(query: string, values: readonly (string | undefined)[]) {
  return values.some((value) => value?.toLocaleLowerCase().includes(query));
}

/**
 * Finds pages, parties, items and invoices that contain the typed text.
 * Uses only data the app has already loaded; it never calls the backend.
 * Pages come first, then parties, items and invoices (at most 5 of each).
 */
export function searchAnything<View extends string>(
  rawQuery: string,
  sources: {
    pages: readonly OpenPage<View>[];
    parties: readonly Party[];
    items: readonly Item[];
    invoices: readonly InvoiceSummary[];
  },
): OpenResult<View>[] {
  const query = rawQuery.trim().toLocaleLowerCase();
  if (!query) return [];
  const results: OpenResult<View>[] = [];
  for (const page of sources.pages) {
    if (matches(query, [page.label, ...(page.keywords ?? [])]))
      results.push({
        kind: 'page',
        id: `page-${page.view}`,
        label: page.label,
        detail: 'Page',
        view: page.view,
      });
  }
  for (const party of sources.parties
    .filter((party) => matches(query, [party.name, party.city, party.phone]))
    .slice(0, RECORD_LIMIT))
    results.push({
      kind: 'party',
      id: `party-${party.id}`,
      label: party.name,
      detail: party.city ? `Party · ${party.city}` : 'Party',
      party,
    });
  for (const item of sources.items
    .filter((item) => matches(query, [item.name, item.brand]))
    .slice(0, RECORD_LIMIT))
    results.push({
      kind: 'item',
      id: `item-${item.id}`,
      label: item.name,
      detail: item.brand ? `Item · ${item.brand}` : 'Item',
      item,
    });
  for (const invoice of sources.invoices
    .filter((invoice) =>
      matches(query, [invoice.invoiceNumber, invoice.partyName]),
    )
    .slice(0, RECORD_LIMIT))
    results.push({
      kind: 'invoice',
      id: `invoice-${invoice.id}`,
      label: invoice.invoiceNumber,
      detail: `Invoice · ${invoice.partyName} · ${displayDate(invoice.invoiceDate)}`,
      invoice,
    });
  return results;
}
