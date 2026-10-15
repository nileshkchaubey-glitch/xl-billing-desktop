/** Fictional test-only data. Never replace these names with business/customer data. */
export const SYNTHETIC_BUSINESS = {
  name: 'XL Demo Wholesale — Synthetic',
  address: '42 Example Market, Sample City',
  phone: '0000000000',
};

export const SYNTHETIC_PARTY = {
  name: 'Demo Traders — नमूना વેપારી',
  address: '17 Fictional Road, Sample City',
  phone: '0000000001',
};

export const SYNTHETIC_ITEMS = [
  {
    name: 'Demo Loose Biscuits',
    unit: 'pcs',
    saleRatePaise: '420',
    qtyPrecision: 0,
    brand: 'Sample',
    packing: 'Open box',
  },
  {
    name: 'Demo Parcel Biscuits',
    unit: 'pcs',
    saleRatePaise: '420',
    qtyPrecision: 0,
    brand: 'Sample',
    packing: '25 per parcel',
  },
  {
    name: 'Demo Rice',
    unit: 'kg',
    saleRatePaise: '8000',
    qtyPrecision: 3,
    brand: '',
    packing: '',
  },
  {
    name: 'Demo Oil',
    unit: 'litre',
    saleRatePaise: '12000',
    qtyPrecision: 3,
    brand: '',
    packing: '',
  },
  {
    name: 'Demo Soap',
    unit: 'pcs',
    saleRatePaise: '1500',
    qtyPrecision: 0,
    brand: '',
    packing: '',
  },
] as const;

export const FIVE_LINE_ENTRY = [
  { packs: '', qty: '25', rate: '4.20', finalQty: '25', amountPaise: '10500' },
  { packs: '3', qty: '25', rate: '4.20', finalQty: '75', amountPaise: '31500' },
  {
    packs: '',
    qty: '1.25',
    rate: '80.00',
    finalQty: '1.25',
    amountPaise: '10000',
  },
  {
    packs: '',
    qty: '2.5',
    rate: '120.00',
    finalQty: '2.5',
    amountPaise: '30000',
  },
  { packs: '2', qty: '6', rate: '15.00', finalQty: '12', amountPaise: '18000' },
] as const;

// Independent expected arithmetic: 105 + 315 + 100 + 300 + 180 = INR 1,000.
export const FIVE_LINE_SUBTOTAL_PAISE = '100000';
export const HOSTILE_PARTY_NAME =
  '<img src=x onerror="window.__xssExecuted=true"> Demo';
export const HOSTILE_ITEM_NAME =
  '<script>window.__xssExecuted=true</script> Fictional item';
