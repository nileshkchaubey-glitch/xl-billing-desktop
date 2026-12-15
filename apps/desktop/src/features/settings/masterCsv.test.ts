import { describe, expect, it } from 'vitest';
import { item, party } from '../invoice-entry/InvoiceEditor.fixtures';
import { exportMasterCsv, parseMasterCsv, previewMasterCsv } from './masterCsv';

describe('CSV master exchange safety', () => {
  it('exports Unicode Items and previews changes', () => {
    const original = { ...item, name: 'प्लास्टिक કપ' };
    const csv = exportMasterCsv('ITEMS', [original]);
    expect(csv).toContain(original.name);
    expect(previewMasterCsv('ITEMS', csv, [original])).toMatchObject([
      { status: 'UNCHANGED' },
    ]);
    expect(
      previewMasterCsv('ITEMS', csv.replace('"420"', '"540"'), [original]),
    ).toMatchObject([{ status: 'UPDATE', changes: ['sale_rate_paise'] }]);
  });
  it('preserves multiline quotes and protects formula-like names', () => {
    const original = {
      ...party,
      name: '=SUM(1,2)',
      address: 'Floor "2"\nOffice',
    };
    const csv = exportMasterCsv('PARTIES', [original]);
    expect(csv).toContain('"\'=SUM(1,2)"');
    expect(csv).toContain('"Floor ""2""\nOffice"');
    expect(parseMasterCsv(csv, 'PARTIES')).toHaveLength(1);
  });
  it('rejects duplicate IDs, bad rates and wrong templates', () => {
    const csv = exportMasterCsv('ITEMS', [item]);
    expect(() =>
      parseMasterCsv(csv + '\r\n' + csv.split('\r\n')[1], 'ITEMS'),
    ).toThrow(/duplicate/);
    expect(() =>
      parseMasterCsv(csv.replace('"420"', '"12.3"'), 'ITEMS'),
    ).toThrow(/integer paise/);
    expect(() => parseMasterCsv(csv, 'PARTIES')).toThrow(/template/);
  });
  it('never creates records from an unknown ID', () => {
    const csv = exportMasterCsv('PARTIES', [{ ...party, id: 'unknown' }]);
    expect(previewMasterCsv('PARTIES', csv, [party])[0].status).toBe('INVALID');
  });
});

it('round-trips an exported spreadsheet-formula-safe Party name without phantom edits', () => {
  const original = { ...party, name: '=SUM(1,2)' };
  expect(
    previewMasterCsv('PARTIES', exportMasterCsv('PARTIES', [original]), [
      original,
    ]),
  ).toMatchObject([{ status: 'UNCHANGED' }]);
  const literal = { ...party, name: "'=SUM(1,2)" };
  expect(
    previewMasterCsv('PARTIES', exportMasterCsv('PARTIES', [literal]), [
      literal,
    ]),
  ).toMatchObject([{ status: 'UNCHANGED' }]);
});
it('supports exact 64-bit paise and rejects overflow with no float conversion', () => {
  const big = { ...item, saleRatePaise: '9007199254740993' };
  expect(
    parseMasterCsv(exportMasterCsv('ITEMS', [big]), 'ITEMS')[0].sale_rate_paise,
  ).toBe('9007199254740993');
  expect(() =>
    parseMasterCsv(
      exportMasterCsv('ITEMS', [
        { ...item, saleRatePaise: '9223372036854775808' },
      ]),
      'ITEMS',
    ),
  ).toThrow(/64-bit/);
});

it('round-trips the Party Type column; blank Type means Customer (#90)', () => {
  const supplier = { ...party, partyType: 'SUPPLIER' as const };
  const csv = exportMasterCsv('PARTIES', [supplier]);
  expect(csv.split('\r\n')[0]).toBe('﻿record_id,name,phone,address,city,type');
  expect(csv).toContain('"Supplier"');
  expect(parseMasterCsv(csv, 'PARTIES')[0].type).toBe('SUPPLIER');
  expect(previewMasterCsv('PARTIES', csv, [supplier])).toMatchObject([
    { status: 'UNCHANGED' },
  ]);
  const blank = csv.replace('"Supplier"', '""');
  expect(parseMasterCsv(blank, 'PARTIES')[0].type).toBe('CUSTOMER');
  expect(previewMasterCsv('PARTIES', blank, [supplier])).toMatchObject([
    { status: 'UPDATE', changes: ['type'] },
  ]);
  expect(
    parseMasterCsv(csv.replace('"Supplier"', '"both"'), 'PARTIES')[0].type,
  ).toBe('BOTH');
  expect(() =>
    parseMasterCsv(csv.replace('"Supplier"', '"Vendor"'), 'PARTIES'),
  ).toThrow(/Customer, Supplier or Both/);
});

it('accepts a Party file from before the Type column and keeps the saved type', () => {
  const supplier = { ...party, partyType: 'SUPPLIER' as const };
  const old = exportMasterCsv('PARTIES', [supplier])
    .split('\r\n')
    .map((line) => line.replace(/,[^,]*$/, ''))
    .join('\r\n');
  expect(old.split('\r\n')[0]).toBe('﻿record_id,name,phone,address,city');
  const rows = parseMasterCsv(old, 'PARTIES');
  expect(rows[0]).not.toHaveProperty('type');
  expect(previewMasterCsv('PARTIES', old, [supplier])).toMatchObject([
    { status: 'UNCHANGED' },
  ]);
});
