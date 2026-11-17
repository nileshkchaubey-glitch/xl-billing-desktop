import type { InvoicePrintOptions } from '../../../../../packages/contracts';

export type PrintTemplate = NonNullable<InvoicePrintOptions['defaultTemplate']>;

/** A5 Portrait is fixed; mandatory invoice identity, Party, Grand Total and Due never hide. */
export const defaultPrintOptions: InvoicePrintOptions = {
  defaultTemplate: 'classic',
  businessContact: true,
  partyContact: true,
  dueDate: true,
  packs: true,
  qty: false,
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
  key: Exclude<keyof InvoicePrintOptions, 'defaultTemplate'>;
  label: string;
}[] = [
  { key: 'businessContact', label: 'Business address & phone' },
  { key: 'partyContact', label: 'Party address & phone' },
  { key: 'dueDate', label: 'Due date' },
  { key: 'packs', label: 'Packs column' },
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
