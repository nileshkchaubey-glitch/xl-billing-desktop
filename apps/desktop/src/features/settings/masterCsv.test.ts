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
