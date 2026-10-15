/** IPC money fields are decimal strings of signed 64-bit integer paise. Never JSON numbers. */
export type Paise = string;
export interface Business {
  id: string;
  name: string;
  address: string;
  phone: string;
}
export interface BusinessInput {
  name: string;
  address: string;
  phone: string;
}
export interface Party {
  id: string;
  name: string;
  phone: string;
  address: string;
  outstandingPaise: Paise;
}
export interface PartyInput {
  name: string;
  phone: string;
  address: string;
}
export interface Item {
  id: string;
  name: string;
  unit: string;
  saleRatePaise: Paise;
  qtyPrecision: number;
  brand: string;
  packing: string;
}
export interface ItemInput {
  name: string;
  unit: string;
  saleRatePaise: Paise;
  qtyPrecision: number;
  brand: string;
  packing: string;
}
export interface LineInput {
  itemId: string;
  packs: string;
  qty: string;
  ratePaise: Paise;
}
/** Raw working text is for draft recovery only; it is never financial authority. */
export interface DraftEditorState {
  invoiceDate: string;
  dueDate: string;
  lines: { itemId: string; packs: string; qty: string; rate: string }[];
  discount: string;
  received: string;
}
export interface InvoiceInput {
  idempotencyKey: string;
  partyId: string;
  invoiceDate: string;
  dueDate: string | null;
  notes: string;
  lines: LineInput[];
  discount: { kind: 'AMOUNT' | 'PERCENT'; value: string };
  receivedPaise: Paise;
  paymentMethod: 'Cash' | 'Bank' | 'UPI' | 'Other';
  editorState?: DraftEditorState;
}
export interface InvoiceLine {
  itemId: string;
  itemName: string;
  unit: string;
  brand: string;
  packing: string;
  packs: string;
  qty: string;
  finalQty: string;
  ratePaise: Paise;
  amountPaise: Paise;
}
export interface Totals {
  lines: InvoiceLine[];
  subtotalPaise: Paise;
  discountPaise: Paise;
  totalPaise: Paise;
  receivedPaise: Paise;
  balancePaise: Paise;
}
export interface Invoice extends Totals {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string | null;
  notes: string;
  partyId: string;
  partyName: string;
  partyAddress: string;
  partyPhone: string;
  business: Business;
  revision: number;
  status: 'ISSUED';
}
export interface InvoiceSummary {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  partyName: string;
  totalPaise: Paise;
  receivedPaise: Paise;
  balancePaise: Paise;
}
export interface Bootstrap {
  business: Business | null;
  parties: Party[];
  items: Item[];
  invoices: InvoiceSummary[];
  draft: InvoiceInput | null;
}
export interface Health {
  integrity: string;
  foreignKeyViolations: number;
  schemaVersion: number;
  databasePath: string;
}
export interface BillingApi {
  bootstrap(): Promise<Bootstrap>;
  saveBusiness(input: BusinessInput): Promise<Business>;
  createParty(input: PartyInput): Promise<Party>;
  createItem(input: ItemInput): Promise<Item>;
  lastRate(partyId: string, itemId: string): Promise<Paise | null>;
  previewInvoice(input: InvoiceInput): Promise<Totals>;
  createInvoice(input: InvoiceInput): Promise<Invoice>;
  getInvoice(id: string): Promise<Invoice>;
  saveDraft(input: InvoiceInput): Promise<void>;
  clearDraft(): Promise<void>;
  health(): Promise<Health>;
}
