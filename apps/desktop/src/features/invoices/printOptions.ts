import type { InvoicePrintOptions } from '../../../../../packages/contracts';

export type PrintTemplate = 'classic' | 'compact-wholesale-a5';

/** A5 Portrait is fixed; mandatory invoice identity, Party, Grand Total and Due never hide. */
export const defaultPrintOptions: InvoicePrintOptions = {
  businessContact: true,
  partyContact: true,
  dueDate: true,
  packs: true,
  qty: true,
  finalQty: true,
  unit: true,
  rate: true,
  brandPacking: true,
  subtotalDiscount: true,
  received: true,
  notes: true,
  packingSummary: false,
  footer: true,
  signature: true,
};

export const printOptionLabels: {
  key: keyof InvoicePrintOptions;
  label: string;
}[] = [
  { key: 'businessContact', label: 'Business address & phone' },
  { key: 'partyContact', label: 'Party address & phone' },
  { key: 'dueDate', label: 'Due date' },
  { key: 'packs', label: 'Packs column' },
  { key: 'qty', label: 'Qty column' },
  { key: 'finalQty', label: 'Final Qty column' },
  { key: 'unit', label: 'Unit column' },
  { key: 'rate', label: 'Rate column' },
  { key: 'brandPacking', label: 'Brand & packing details' },
  { key: 'subtotalDiscount', label: 'Subtotal & discount' },
  { key: 'received', label: 'Cash received' },
  { key: 'notes', label: 'Notes & terms' },
  { key: 'packingSummary', label: 'Packing Summary' },
  { key: 'footer', label: 'Thank-you footer' },
  { key: 'signature', label: 'Signature' },
];
