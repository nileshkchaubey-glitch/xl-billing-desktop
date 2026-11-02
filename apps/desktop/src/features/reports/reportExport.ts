import type {
  BillingApi,
  FinancialReport,
  ReportFilter,
  ReportRow,
} from '../../../../../packages/contracts';

// Neutralize spreadsheet formulas in customer-entered text as well as quoting CSV.
export function csvCell(value: string): string {
  const safe = /^[\s]*[=+@-]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

export async function completeReport(
  api: BillingApi,
  filter: ReportFilter,
  expectedDatasetToken?: string,
): Promise<{ summary: FinancialReport; rows: ReportRow[] }> {
  const rows: ReportRow[] = [];
  let summary: FinancialReport | undefined;
  let datasetToken = expectedDatasetToken;
  let offset = 0;
  while (true) {
    const result = await api.financialReport({ ...filter, offset, limit: 200 });
    if (
      !result.datasetToken ||
      (datasetToken && result.datasetToken !== datasetToken) ||
      (summary && result.totalRows !== summary.totalRows)
    ) {
      throw new Error('Report changed during export. Run it again.');
    }
    datasetToken = result.datasetToken;
    summary ??= result;
    rows.push(...result.rows);
    offset += result.rows.length;
    if (offset >= result.totalRows) break;
    if (!result.rows.length) {
      throw new Error('Report changed during export. Run it again.');
    }
  }
  if (!summary || rows.length !== summary.totalRows) {
    throw new Error('Report changed during export. Run it again.');
  }
  return { summary, rows };
}

export async function reportCsv(
  api: BillingApi,
  filter: ReportFilter,
  expectedDatasetToken?: string,
  partyName?: string,
): Promise<string> {
  const { summary, rows } = await completeReport(
    api,
    filter,
    expectedDatasetToken,
  );
  return (
    '\uFEFF' +
    [
      ['XL Billing report', filter.kind],
      [
        'Party',
        partyName ?? (filter.partyId ? 'Selected Party' : 'All Parties'),
      ],
      ['Party ID', filter.partyId ?? 'All Parties'],
      ['From date', filter.fromDate ?? 'All dates'],
      ['To date', filter.toDate ?? 'All dates'],
      ['As of date', filter.asOfDate],
      ['Money unit', 'Integer paise'],
      ['Opening balance (paise)', summary.openingBalancePaise],
      ['Debit total (paise)', summary.debitPaise],
      ['Credit total (paise)', summary.creditPaise],
      ['Closing balance (paise)', summary.closingBalancePaise],
      ['Dataset token', summary.datasetToken],
      [],
      [
        'Date',
        'Type',
        'Reference',
        'Party',
        'Debit (paise)',
        'Credit (paise)',
        'Balance (paise)',
        'Due date',
        'Aging bucket',
      ],
      ...rows.map((row) => [
        row.date,
        row.kind,
        row.reference,
        row.partyName,
        row.debitPaise,
        row.creditPaise,
        row.balancePaise,
        row.dueDate ?? '',
        row.agingBucket,
      ]),
    ]
      .map((row) => row.map(csvCell).join(','))
      .join('\r\n')
  );
}
