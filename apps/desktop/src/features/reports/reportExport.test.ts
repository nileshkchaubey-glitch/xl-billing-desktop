import { expect, it, vi } from 'vitest';
import { makeApi } from '../invoice-entry/InvoiceEditor.fixtures';
import { csvCell, reportCsv } from './reportExport';

it('exports every page with exact money strings and spreadsheet-safe Unicode text', async () => {
  const financialReport = vi
    .fn()
    .mockResolvedValueOnce({
      rows: [
        {
          id: '1',
          date: '2026-10-16',
          kind: 'INVOICE',
          reference: 'SYN,"1"',
          partyName: '=SYNTHETIC()',
          debitPaise: '9223372036854775807',
          creditPaise: '0',
          balancePaise: '9223372036854775807',
          dueDate: null,
          agingBucket: 'CURRENT',
        },
      ],
      totalRows: 2,
      datasetToken: 'synthetic-snapshot',
      openingBalancePaise: '100',
      debitPaise: '200',
      creditPaise: '50',
      closingBalancePaise: '250',
    })
    .mockResolvedValueOnce({
      rows: [
        {
          id: '2',
          date: '2026-10-16',
          kind: 'PAYMENT',
          reference: 'SYN/2',
          partyName: 'Synthetic café',
          debitPaise: '0',
          creditPaise: '100',
          balancePaise: '9223372036854775707',
          dueDate: null,
          agingBucket: '',
        },
      ],
      totalRows: 2,
      datasetToken: 'synthetic-snapshot',
      openingBalancePaise: '100',
      debitPaise: '200',
      creditPaise: '50',
      closingBalancePaise: '250',
    });
  const csv = await reportCsv(makeApi({ financialReport }), {
    kind: 'STATEMENT',
    partyId: 'synthetic',
    fromDate: null,
    toDate: null,
    asOfDate: '2026-10-16',
    offset: 50,
    limit: 50,
  });
  expect(financialReport).toHaveBeenNthCalledWith(
    1,
    expect.objectContaining({ offset: 0, limit: 200 }),
  );
  expect(financialReport).toHaveBeenNthCalledWith(
    2,
    expect.objectContaining({ offset: 1, limit: 200 }),
  );
  expect(csv).toContain('"SYN,""1"""');
  expect(csv).toContain('"\'=SYNTHETIC()"');
  expect(csv).toContain('"9223372036854775807"');
  expect(csv).toContain('Synthetic café');
  expect(csv).toContain('"Opening balance (paise)","100"');
  expect(csv).toContain('"Closing balance (paise)","250"');
  expect(csv).toContain('"Party ID","synthetic"');
  expect(csvCell('  +SUM(1,1)')).toBe('"\'  +SUM(1,1)"');
});

it('fails an incomplete export rather than silently emitting missing records', async () => {
  const api = makeApi({
    financialReport: vi.fn().mockResolvedValue({ rows: [], totalRows: 1 }),
  });
  await expect(
    reportCsv(api, {
      kind: 'SALES',
      partyId: null,
      fromDate: null,
      toDate: null,
      asOfDate: '2026-10-16',
      offset: 0,
      limit: 50,
    }),
  ).rejects.toThrow('Report changed during export');
});

it('rejects changed datasets between export pages', async () => {
  const financialReport = vi
    .fn()
    .mockResolvedValueOnce({
      rows: [{ id: 'synthetic' }],
      totalRows: 2,
      datasetToken: 'first-snapshot',
    })
    .mockResolvedValueOnce({
      rows: [],
      totalRows: 1,
      datasetToken: 'changed-snapshot',
    });
  await expect(
    reportCsv(makeApi({ financialReport }), {
      kind: 'SALES',
      partyId: null,
      fromDate: null,
      toDate: null,
      asOfDate: '2026-10-16',
      offset: 0,
      limit: 50,
    }),
  ).rejects.toThrow('Report changed during export');
});
