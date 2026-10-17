import { createHash } from 'node:crypto';

/** Independently serialized private-v1 envelope; every record is fictional. */
export function buildLegacySyntheticBackup(): string {
  const signed = {
    format: 'xl-billing-private',
    version: 1,
    createdAt: '2026-10-10T12:00:00.000Z',
    payload: {
      records: [
        {
          key: 'shop4_settings',
          value: JSON.stringify({
            shopName: 'Synthetic Migration Shop',
            address: 'Fictional',
            phone: '',
          }),
        },
        {
          key: 'shop4_parties',
          value: JSON.stringify([
            { id: 'p1', name: 'Synthetic Legacy Customer', openingBal: 20000 },
          ]),
        },
        {
          key: 'shop4_items',
          value: JSON.stringify([
            { id: 'i1', name: 'Synthetic Item', unit: 'Pcs', saleRate: 30 },
          ]),
        },
        { key: 'shop4_invoices', value: '[]' },
        { key: 'shop4_purchases', value: '[]' },
        { key: 'shop4_retail', value: '[]' },
        { key: 'shop4_audit', value: '[]' },
      ],
    },
  };
  const checksum = {
    algorithm: 'SHA-256',
    value: createHash('sha256')
      .update(JSON.stringify(signed), 'utf8')
      .digest('hex'),
  };
  return JSON.stringify({ ...signed, checksum });
}
