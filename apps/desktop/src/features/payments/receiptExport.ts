import type { BillingApi, Payment } from '../../../../../packages/contracts';
import { csvCell } from '../reports/reportExport';

// Receipt history is read-only. Verify pagination before producing a shareable file.
export async function receiptHistoryCsv(
  api: BillingApi,
  partyId: string | null,
): Promise<string> {
  const rows: Payment[] = [];
  const seen = new Set<string>();
  const request = { partyId, fromDate: null, toDate: null, limit: 200 };
  let totalRows: number | undefined;
  let offset = 0;
  let firstPage: Payment[] = [];
  while (true) {
    const result = await api.listPayments({ ...request, offset });
    if (totalRows === undefined) {
      totalRows = result.totalRows;
      firstPage = result.rows;
    }
    if (
      result.totalRows !== totalRows ||
      result.rows.length > request.limit ||
      (offset < totalRows && result.rows.length === 0)
    ) {
      throw new Error('Receipt history changed during export. Run it again.');
    }
    for (const payment of result.rows) {
      if (seen.has(payment.id) || (partyId && payment.partyId !== partyId)) {
        throw new Error('Receipt history changed during export. Run it again.');
      }
      seen.add(payment.id);
      rows.push(payment);
    }
    offset += result.rows.length;
    if (offset >= totalRows) break;
  }
  if (rows.length !== totalRows) {
    throw new Error('Receipt history changed during export. Run it again.');
  }
  // Check the beginning again to detect concurrent receipt entry or reversal.
  const latest = await api.listPayments({ ...request, offset: 0 });
  if (
    latest.totalRows !== totalRows ||
    JSON.stringify(latest.rows) !== JSON.stringify(firstPage)
  ) {
    throw new Error('Receipt history changed during export. Run it again.');
  }
  return (
    '\uFEFF' +
    [
      ['XL Billing receipt history'],
      ['Party filter', partyId ?? 'All Parties'],
      ['Money unit', 'Integer paise'],
      ['Total receipts', String(totalRows)],
      [],
      [
        'Receipt date',
        'Receipt ID',
        'Party',
        'Party ID',
        'Amount (paise)',
        'Method',
        'Reference',
        'Status',
        'Reversed at',
        'Reversal reason',
        'Invoice allocations (ID: paise)',
        'Opening allocations (ID: paise)',
        'Source mode',
        'Imported',
        'Notes',
      ],
      ...rows.map((payment) => [
        payment.paymentDate,
        payment.id,
        payment.partyName,
        payment.partyId,
        payment.amountPaise,
        payment.method,
        payment.reference,
        payment.status,
        payment.reversedAt ?? '',
        payment.reversalReason ?? '',
        payment.allocations
          .map((a) => `${a.invoiceId}: ${a.amountPaise}`)
          .join('; '),
        (payment.openingAllocations ?? [])
          .map((a) => `${a.openingReceivableId}: ${a.amountPaise}`)
          .join('; '),
        payment.sourceMode ?? '',
        payment.imported ? 'Yes' : 'No',
        payment.notes,
      ]),
    ]
      .map((line) => line.map(csvCell).join(','))
      .join('\r\n')
  );
}
