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
  city: string;
  id: string;
  name: string;
  phone: string;
  address: string;
  outstandingPaise: Paise;
}
export interface PartyInput {
  city?: string;
  name: string;
  phone: string;
  address: string;
}
export interface PartyCityInput {
  partyId: string;
  city: string;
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
  status: 'ISSUED' | 'CANCELLED';
}
export interface InvoiceSummary {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  partyName: string;
  status: 'ISSUED' | 'CANCELLED';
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
  startupBackupStatus?: string;
}

export interface PaymentAllocation {
  invoiceId: string;
  amountPaise: Paise;
}
export interface PaymentInput {
  idempotencyKey: string;
  partyId: string;
  paymentDate: string;
  amountPaise: Paise;
  method: InvoiceInput['paymentMethod'];
  reference: string;
  notes: string;
  allocations: PaymentAllocation[];
}
export interface Payment extends PaymentInput {
  id: string;
  partyName: string;
  status: 'ACTIVE' | 'REVERSED';
  reversalReason: string | null;
  reversedAt: string | null;
  createdAt: string;
}
export interface ListFilter {
  partyId: string | null;
  fromDate: string | null;
  toDate: string | null;
  offset: number;
  limit: number;
}
export interface PaymentPage {
  rows: Payment[];
  totalRows: number;
  activeTotalPaise: Paise;
}
export interface ReversePaymentInput {
  paymentId: string;
  idempotencyKey: string;
  reason: string;
}
export interface AmendInvoiceInput {
  invoiceId: string;
  expectedRevision: number;
  input: InvoiceInput;
  reason: string;
}
export interface CancelInvoiceInput {
  invoiceId: string;
  expectedRevision: number;
  idempotencyKey: string;
  reason: string;
}
export interface InvoiceRevision {
  revision: number;
  action: string;
  reason: string;
  createdAt: string;
  invoice: Invoice;
}
export interface ReportFilter extends ListFilter {
  kind: 'SALES' | 'RECEIVABLES' | 'STATEMENT' | 'AGING';
  asOfDate: string;
}
export interface ReportRow {
  id: string;
  date: string;
  kind: string;
  reference: string;
  partyId: string;
  partyName: string;
  debitPaise: Paise;
  creditPaise: Paise;
  balancePaise: Paise;
  dueDate: string | null;
  agingBucket: string;
}
export interface FinancialReport {
  datasetToken: string;
  rows: ReportRow[];
  totalRows: number;
  debitPaise: Paise;
  creditPaise: Paise;
  balancePaise: Paise;
  openingBalancePaise: Paise;
  closingBalancePaise: Paise;
}

export interface WorkspacePreferences {
  density: 'COMFORTABLE' | 'COMPACT';
  salesColumns: 'STANDARD' | 'DETAILED';
  entryColumns?: 'STANDARD' | 'DETAILS';
}
export interface BackupManifest {
  formatVersion: number;
  schemaVersion: number;
  createdAt: string;
  databaseSha256: string;
  databaseBytes: number;
}
export type BackupFolderPurpose =
  'BACKUP_DESTINATION' | 'EXISTING_BACKUP' | 'RESTORE_DESTINATION';
export interface BackupResult {
  executablePath?: string;
  sourceManifest?: BackupManifest;
  directory: string;
  manifest: BackupManifest;
}
export interface BillingApi {
  bootstrap(): Promise<Bootstrap>;
  saveBusiness(input: BusinessInput): Promise<Business>;
  createParty(input: PartyInput): Promise<Party>;
  updatePartyCity(input: PartyCityInput): Promise<Party>;
  createItem(input: ItemInput): Promise<Item>;
  lastRate(partyId: string, itemId: string): Promise<Paise | null>;
  previewInvoice(input: InvoiceInput): Promise<Totals>;
  createInvoice(input: InvoiceInput): Promise<Invoice>;
  getInvoice(id: string): Promise<Invoice>;
  saveDraft(input: InvoiceInput): Promise<void>;
  clearDraft(): Promise<void>;
  health(): Promise<Health>;
  getPreferences(): Promise<WorkspacePreferences>;
  savePreferences(input: WorkspacePreferences): Promise<WorkspacePreferences>;
  selectBackupFolder(purpose: BackupFolderPurpose): Promise<string | null>;
  createBackupIn(parentDirectory: string): Promise<BackupResult>;
  restoreBackupIn(
    backupDirectory: string,
    parentDirectory: string,
    confirmation: string,
  ): Promise<BackupResult>;
  createBackup(destinationDirectory: string): Promise<BackupResult>;
  validateBackup(backupDirectory: string): Promise<BackupManifest>;
  restoreBackup(
    backupDirectory: string,
    destinationDirectory: string,
    confirmation: string,
  ): Promise<BackupResult>;
  createPayment(input: PaymentInput): Promise<Payment>;
  listPayments(filter: ListFilter): Promise<PaymentPage>;
  reversePayment(input: ReversePaymentInput): Promise<Payment>;
  amendInvoice(input: AmendInvoiceInput): Promise<Invoice>;
  cancelInvoice(input: CancelInvoiceInput): Promise<Invoice>;
  invoiceHistory(id: string): Promise<InvoiceRevision[]>;
  financialReport(filter: ReportFilter): Promise<FinancialReport>;
}
