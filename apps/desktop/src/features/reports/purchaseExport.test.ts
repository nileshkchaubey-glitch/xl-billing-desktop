import { expect, it, vi } from 'vitest';
import { makeApi } from '../invoice-entry/InvoiceEditor.fixtures';
import { purchaseCsv } from './purchaseExport';
import type {
  PartyItemSalesFilter,
  PartyItemSalesDetail,
} from '../../../../../packages/contracts';

const filter: PartyItemSalesFilter = {
  fromDate: '2026-12-01',
  toDate: '2026-12-06',
  partyId: 'p',
  itemId: 'i',
  offset: 50,
  limit: 50,
  expectedDatasetToken: 'token',
};
const visible = {
  datasetToken: 'token',
  totalRows: 1,
  excludedUnresolvedLinesInWindow: 2,
};
const row: PartyItemSalesDetail = {
  invoiceId: 'invoice',
  invoiceNumber: 'INV-1',
  partyId: 'p',
  partyName: '=2+2',
  itemId: 'i',
  itemName: '"Saved", item',
  unit: 'pcs',
  date: '2026-12-01',
  position: 1,
  imported: false,
  quantityMicroUnits: '1125000',
  ratePaise: '225',
  lineValuePaise: '253',
};
it('exports one pinned full snapshot with exact strings and formula-safe labels', async () => {
  const partyItemSalesDetails = vi
    .fn()
    .mockResolvedValue({ ...visible, rows: [row] });
  const csv = await purchaseCsv(
    makeApi({ partyItemSalesDetails }),
    filter,
    'details',
    visible,
  );
  expect(partyItemSalesDetails).toHaveBeenCalledOnce();
  expect(partyItemSalesDetails).toHaveBeenCalledWith({
    ...filter,
    offset: 0,
    limit: 200,
    exportAll: true,
    expectedDatasetToken: 'token',
  });
  expect(csv).toContain('"\'=2+2"');
  expect(csv).toContain('"""Saved"", item"');
  expect(csv).toContain('"1125000","225","253","Native"');
  expect(csv.charCodeAt(0)).toBe(0xfeff);
});
it('rejects stale, incomplete and over-limit exports', async () => {
  const partyItemSalesDetails = vi
    .fn()
    .mockResolvedValueOnce({ ...visible, datasetToken: 'new', rows: [row] })
    .mockResolvedValueOnce({ ...visible, rows: [] });
  const api = makeApi({ partyItemSalesDetails });
  await expect(purchaseCsv(api, filter, 'details', visible)).rejects.toThrow(
    'changed',
  );
  await expect(purchaseCsv(api, filter, 'details', visible)).rejects.toThrow(
    'incomplete',
  );
  await expect(
    purchaseCsv(api, filter, 'details', { ...visible, totalRows: 10001 }),
  ).rejects.toThrow('10,000');
  expect(partyItemSalesDetails).toHaveBeenCalledTimes(2);
});
