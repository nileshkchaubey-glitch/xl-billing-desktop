import type {
  BillingApi,
  PartyItemSalesFilter,
  PartyItemSalesPage,
  PartyItemSalesDetailPage,
} from '../../../../../packages/contracts';
import { csvCell } from './reportExport';

export type PurchaseView = 'summary' | 'details';

// One token-pinned snapshot, with a server-enforced export bound. No partial
// CSV or repeated full-dataset scans through successive display pages.
export async function purchaseCsv(
  api: BillingApi,
  filter: PartyItemSalesFilter,
  view: PurchaseView,
  visible: Pick<
    PartyItemSalesPage | PartyItemSalesDetailPage,
    'datasetToken' | 'totalRows' | 'excludedUnresolvedLinesInWindow'
  >,
): Promise<string> {
  if (!visible.datasetToken || visible.totalRows > 10000)
    throw new Error('Narrow the report to export at most 10,000 rows.');
  const request = {
    ...filter,
    offset: 0,
    limit: 200,
    exportAll: true,
    expectedDatasetToken: visible.datasetToken,
  };
  const result =
    view === 'summary'
      ? { view: 'summary' as const, data: await api.partyItemSales(request) }
      : {
          view: 'details' as const,
          data: await api.partyItemSalesDetails(request),
        };
  const page = result.data;
  if (
    page.datasetToken !== visible.datasetToken ||
    page.totalRows !== visible.totalRows ||
    page.rows.length !== visible.totalRows ||
    page.excludedUnresolvedLinesInWindow !==
      visible.excludedUnresolvedLinesInWindow
  ) {
    throw new Error(
      'Sales data changed or export is incomplete. Run the report again.',
    );
  }
  const rows: string[][] = [
    ['XL Billing purchase report', view],
    ['Party ID', filter.partyId ?? 'All Parties'],
    ['Item ID', filter.itemId ?? 'All Items'],
    ['From date', filter.fromDate],
    ['To date', filter.toDate],
    ['Scope', 'Current-valid issued invoices; not historical status replay'],
    ['Money', 'Integer paise before invoice-level discounts'],
    ['Quantity', 'Integer micro-units (1 unit = 1000000 micro-units)'],
    [
      'Unresolved imported lines excluded across date window',
      String(page.excludedUnresolvedLinesInWindow),
    ],
    ['Dataset token', page.datasetToken],
    [],
  ];
  if (result.view === 'summary') {
    rows.push([
      'Party ID',
      'Party',
      'Item ID',
      'Item',
      'Unit',
      'Quantity (micro-units)',
      'Line value (paise)',
      'Invoices',
      'Purchase days',
      'First purchase',
      'Last purchase',
      'Latest invoice ID',
      'Latest invoice',
    ]);
    for (const row of result.data.rows)
      rows.push([
        row.partyId,
        row.partyName,
        row.itemId,
        row.itemName,
        row.unit,
        row.quantityMicroUnits,
        row.lineValuePaise,
        String(row.invoiceCount),
        String(row.purchaseDayCount),
        row.firstPurchaseDate,
        row.lastPurchaseDate,
        row.lastPurchaseInvoiceId,
        row.lastPurchaseInvoiceNumber,
      ]);
  } else {
    rows.push([
      'Date',
      'Invoice ID',
      'Invoice',
      'Position',
      'Party ID',
      'Party',
      'Item ID',
      'Item',
      'Unit',
      'Quantity (micro-units)',
      'Saved rate (paise)',
      'Line value (paise)',
      'Source',
    ]);
    for (const row of result.data.rows)
      rows.push([
        row.date,
        row.invoiceId,
        row.invoiceNumber,
        String(row.position),
        row.partyId,
        row.partyName,
        row.itemId,
        row.itemName,
        row.unit,
        row.quantityMicroUnits,
        row.ratePaise,
        row.lineValuePaise,
        row.imported ? 'Imported' : 'Native',
      ]);
  }
  return '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
}
