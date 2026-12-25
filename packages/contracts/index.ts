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
/** Stored in `parties.party_type` (schema 12). Missing in old data means CUSTOMER. */
export type PartyType = 'CUSTOMER' | 'SUPPLIER' | 'BOTH';
export interface PartyDueTotal {
  partyCount: number;
  duePaise: Paise;
}
export interface Party {
  city: string;
  id: string;
  name: string;
  phone: string;
  address: string;
  partyType: PartyType;
  outstandingPaise: Paise;
}
export interface PartyInput {
  creation?: {
    idempotencyKey: string;
    openingBalancePaise: Paise;
    openingDate: string;
  };
  city?: string;
  /** Defaults to CUSTOMER. */
  partyType?: PartyType;
  name: string;
  phone: string;
  address: string;
}
export interface PartyCityInput {
  partyId: string;
  city: string;
}
export interface PartyUpdateInput {
  partyId: string;
  name: string;
  phone: string;
  address: string;
  city: string;
  /** Missing keeps the saved type. */
  partyType?: PartyType;
}
export interface ItemUpdateInput {
  itemId: string;
  name: string;
  brand: string;
  packing: string;
  saleRatePaise: Paise;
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
export interface ImportedInvoiceInfo {
  sourceId: string;
  batchId: string;
  sourceVersion: string;
  sourceState: string;
  sourceBalancePaise?: Paise;
  sourcePaidPaise?: Paise;
  taxPaise: Paise;
  settlementDiscountPaise: Paise;
  paymentTerms: string;
  dispatchStatus: string;
  unresolvedItemLines: number[];
}
export interface Invoice extends Totals {
  imported?: ImportedInvoiceInfo;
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
  imported?: boolean;
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate?: string | null;
  partyName: string;
  status: 'ISSUED' | 'CANCELLED';
  totalPaise: Paise;
  receivedPaise: Paise;
  balancePaise: Paise;
}
export interface Bootstrap {
  importedProfile?: ImportedProfile;
  business: Business | null;
  parties: Party[];
  items: Item[];
  invoices: InvoiceSummary[];
  draft: InvoiceInput | null;
}
export interface PartyInvoiceHistory {
  invoices: InvoiceSummary[];
  latestEligibleInvoiceId: string | null;
}
export interface ItemRateHistory {
  invoiceId: string;
  invoiceNumber: string;
  invoiceDate: string;
  imported: boolean;
  position: number;
  quantity: string;
  unit: string;
  ratePaise: Paise;
}
export interface ItemSalesTraceRow extends ItemRateHistory {
  itemName: string;
  partyName: string;
  amountPaise: Paise;
}
export type ItemSalesTraceSort = 'date' | 'item' | 'party' | 'rate';
export interface ItemSalesTraceSearch {
  itemName?: string;
  partyName?: string;
  fromDate?: string;
  toDate?: string;
  sort?: ItemSalesTraceSort;
  descending?: boolean;
}
export interface ItemSalesTraceFilter {
  itemId?: string;
  search?: ItemSalesTraceSearch;
  offset: number;
  limit: number;
}
export interface ItemSalesTracePage {
  rows: ItemSalesTraceRow[];
  hasMore: boolean;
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
  openingAllocations?: OpeningAllocation[];
}
export interface Payment extends PaymentInput {
  sourceMode?: string;
  imported?: boolean;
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
export interface MoveInvoiceToBinInput {
  invoiceId: string;
  expectedRevision: number;
  idempotencyKey: string;
  reason: string;
}
export interface MovePaymentToBinInput {
  paymentId: string;
  idempotencyKey: string;
  reason: string;
}
export interface RecycleBinEntry {
  id: string;
  transactionDate: string;
  reference: string;
  partyName: string;
  transactionType: 'Sale' | 'Payment-In';
  paymentMethod: string | null;
  amountPaise: Paise;
  deletedOn: string;
}
export interface RecycleBinFilter extends ListFilter {
  transactionType?: RecycleBinEntry['transactionType'] | null;
  search?: string | null;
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

export interface DashboardPeriod {
  fromDate: string;
  toDate: string;
}
export interface DashboardPoint {
  date: string;
  salesPaise: Paise;
  invoiceCount: number;
}
export interface DashboardSnapshot {
  period: DashboardPeriod;
  salesPaise: Paise;
  invoiceCount: number;
  receiptsPaise: Paise;
  reversalsPaise: Paise;
  paymentsReceivedPaise: Paise;
  nonCashDiscountsPaise: Paise;
  outstandingPaise: Paise;
  receivableCount: number;
  series: DashboardPoint[];
  recentInvoices: ReportRow[];
}
export interface SalesBenchmark {
  achievedPercent: string;
  remainingPercent: string;
  exceededPercent: string;
  remainingPaise: Paise;
  state: 'PROGRESS' | 'MATCHED' | 'EXCEEDED';
}
export interface DashboardComparison {
  baseline: DashboardSnapshot;
  salesDeltaPaise: Paise;
  paymentsDeltaPaise: Paise;
  outstandingDeltaPaise: Paise;
  benchmark: SalesBenchmark | null;
}
export interface DashboardProjection extends DashboardSnapshot {
  comparison: DashboardComparison | null;
  /**
   * Due now with every saved bill and receipt, whatever its date: the same as
   * Parties. `outstandingPaise` is the due on the last day of the period.
   */
  dueNowPaise: Paise;
  dueNowCount: number;
}

export type SalesColumnKey =
  | 'srNo'
  | 'invoice'
  | 'date'
  | 'party'
  | 'total'
  | 'received'
  | 'due'
  | 'status'
  | 'actions';
export type SalesColumnWidths = Partial<Record<SalesColumnKey, number>>;

export type InvoicePrintTemplate = 'classic' | 'compact-wholesale-a5';
export interface InvoicePrintOptions {
  /** Missing in older profiles means Classic. */
  defaultTemplate?: InvoicePrintTemplate;
  businessContact: boolean;
  partyContact: boolean;
  dueDate: boolean;
  packs: boolean;
  qty: boolean;
  finalQty: boolean;
  unit: boolean;
  rate: boolean;
  brandPacking: boolean;
  subtotalDiscount: boolean;
  received: boolean;
  notes: boolean;
  packingSummary: boolean;
  footer: boolean;
  signature: boolean;
}
export interface WorkspacePreferences {
  /** Omitted on save preserves the existing native A5 print setup. */
  printOptions?: InvoicePrintOptions;
  density: 'COMFORTABLE' | 'COMPACT';
  salesColumns: 'STANDARD' | 'DETAILED';
  entryColumns?: 'STANDARD' | 'DETAILS';
  /** Omitted on save preserves stored widths; {} restores column defaults. */
  salesColumnWidths?: SalesColumnWidths;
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
  profileArgument?: '--synthetic-profile' | '--imported-profile';
  executablePath?: string;
  sourceManifest?: BackupManifest;
  directory: string;
  manifest: BackupManifest;
}
export interface BackupStatus {
  destination: string | null;
  lastBackup: BackupResult | null;
  automaticStatus: string;
}
export interface BackupPreview {
  directory: string;
  manifest: BackupManifest;
  business: Business | null;
  partyCount: number;
  invoiceCount: number;
}
export type InvoiceNumberingMode = 'XL_FY' | 'INV_CONTINUOUS';
export interface InvoiceNumberingConfiguration {
  mode: InvoiceNumberingMode;
}
export interface InvoiceNumberPreview {
  mode: InvoiceNumberingMode;
  invoiceDate: string;
  nextNumber: string;
}

export type MasterBatchKind = 'ITEMS' | 'PARTIES';
export interface MasterBatchRow {
  id: string;
  name: string;
  phone?: string;
  address?: string;
  city?: string;
  /** Parties only. Missing keeps the saved type. */
  partyType?: PartyType;
  brand?: string;
  packing?: string;
  saleRatePaise?: string;
}
export interface MasterBatchRequest {
  kind: MasterBatchKind;
  rows: MasterBatchRow[];
}
export interface MasterBatchEntry {
  id: string;
  revision: number;
  before: Item | Party;
  after: Item | Party;
  changedFields: string[];
}
export interface MasterBatchPlan {
  kind: MasterBatchKind;
  entries: MasterBatchEntry[];
}
export interface MasterBatchApplied {
  updated: number;
}

export interface ItemSalesRow {
  id: string;
  name: string;
  unit: string;
  qty7: string; // 1,000,000 fixed units per whole quantity
  qty30: string;
  amount7: Paise;
  amount30: Paise;
}
export interface ItemSalesRanking {
  items: ItemSalesRow[];
  excludedUnresolvedLines: number;
}

export type PdfExportKind = 'INVOICE' | 'RECEIPT' | 'STATEMENT';
export interface PdfExportResult {
  path: string;
  fileName: string;
}
export type CloudBackupState =
  | 'notSetUp'
  | 'oneDriveMissing'
  | 'backingUp'
  | 'uploading'
  | 'safe'
  | 'savedUnconfirmed'
  | 'old'
  | 'problem';
export type CloudSchedule =
  'manual' | 'daily' | 'every7Days' | 'every15Days' | 'monthly';
export type CloudProgress = 'saving' | 'checking' | 'copying' | 'uploading';
export interface CloudRoot {
  id: string;
  folder: string;
  label: string;
}
export interface CloudGeneration {
  name: string;
  directory: string;
  createdAt: string;
  publishedAt: string;
  databaseBytes: number;
  state: CloudBackupState;
}
export interface CloudBackupStatus {
  state: CloudBackupState;
  provider: 'onedrive';
  folder: string | null;
  accountLabel: string | null;
  lastSafeAt: string | null;
  lastAttemptAt: string | null;
  newest: CloudGeneration | null;
  problem: { code: string; message: string; action: string } | null;
  schedule: CloudSchedule;
  nextDueAt: string | null;
  syncSignal: 'available' | 'unavailable';
  history: CloudGeneration[];
  totalBytes: number;
  attention: boolean;
  progress: CloudProgress | null;
  userConfirmedAt: string | null;
}

export type CloudRestoreCandidateState =
  'ready' | 'onlineOnly' | 'stillSyncing' | 'unavailable';
export interface CloudRestoreCandidate {
  name: string;
  directory: string;
  accountLabel: string;
  createdAt: string;
  databaseBytes: number | null;
  state: CloudRestoreCandidateState;
}
export interface CloudRestoreListing {
  signedIn: boolean;
  candidates: CloudRestoreCandidate[];
}

/** Current-valid issued lines; date window is not historical status replay. */
export interface PartyItemSalesFilter {
  fromDate: string;
  toDate: string;
  partyId: string | null;
  itemId: string | null;
  offset: number;
  limit: number;
  expectedDatasetToken: string | null;
  exportAll?: boolean;
}

export interface PartyItemSalesRow {
  partyId: string;
  partyName: string;
  itemId: string;
  itemName: string;
  unit: string;
  quantityMicroUnits: string;
  lineValuePaise: Paise;
  invoiceCount: number;
  purchaseDayCount: number;
  firstPurchaseDate: string;
  lastPurchaseDate: string;
  lastPurchaseInvoiceId: string;
  lastPurchaseInvoiceNumber: string;
}

export interface PartyItemSalesPage {
  datasetToken: string;
  rows: PartyItemSalesRow[];
  totalRows: number;
  excludedUnresolvedLinesInWindow: number;
}

export interface PartyItemSalesDetail {
  invoiceId: string;
  invoiceNumber: string;
  partyId: string;
  partyName: string;
  itemId: string;
  itemName: string;
  unit: string;
  date: string;
  position: number;
  imported: boolean;
  quantityMicroUnits: string;
  ratePaise: Paise;
  lineValuePaise: Paise;
}

export interface PartyItemSalesDetailPage {
  datasetToken: string;
  rows: PartyItemSalesDetail[];
  totalRows: number;
  excludedUnresolvedLinesInWindow: number;
}

export interface PeriodSalesFilter {
  partyId: string | null;
  fromDate: string;
  toDate: string;
  asOfDate: string;
  groupBy: 'DAY' | 'MONTH' | 'YEAR';
}
export interface PeriodSalesRow {
  period: string;
  fromDate: string;
  toDate: string;
  netSalesPaise: Paise;
  invoiceCount: number;
  partial: boolean;
}
export interface PeriodSalesReport {
  datasetToken: string;
  rows: PeriodSalesRow[];
  netSalesPaise: Paise;
  invoiceCount: number;
}
export type CustomerSignal =
  'HIGH_VALUE' | 'FREQUENT' | 'NEW_OBSERVED' | 'DECLINING' | 'INACTIVE';

export interface CrossSellFilter {
  through: string;
  historyDays: number;
  partyId: string;
  offset: number;
  limit: number;
  expectedDatasetToken: string | null;
}

export interface CrossSellInvoiceReference {
  date: string;
  id: string;
  number: string;
}

export interface CrossSellRow {
  anchorItemId: string;
  anchorName: string;
  suggestedItemId: string;
  suggestedName: string;
  supportingInvoices: number;
  anchorInvoices: number;
  buyingParties: number;
  targetInvoice: CrossSellInvoiceReference;
  supportingInvoice: CrossSellInvoiceReference;
}

export interface CrossSellReport {
  partyId: string;
  fromDate: string;
  through: string;
  coverage: {
    importCutoff: string | null;
    windowStartsBeforeCutoff: boolean;
    completeBaskets: number;
    excludedBaskets: number;
    unresolvedLines: number;
    unattributedGap: boolean;
    targetGap: boolean;
    targetBaskets: number;
  };
  datasetToken: string;
  totalRows: number;
  rows: CrossSellRow[];
}

export interface DemandTrendsFilter {
  through: string;
  periodDays: number;
  itemId: string | null;
  partyId: string | null;
  offset: number;
  limit: number;
  expectedDatasetToken: string | null;
}

export interface DemandTrendsWindow {
  fromDate: string;
  toDate: string;
}

export interface DemandTrendsPeriod {
  quantityMicroUnits: string;
  lineValuePaise: Paise;
  invoiceCount: number;
  purchaseDays: number;
  latestInvoice: { id: string; number: string; date: string } | null;
}

export interface DemandTrendsRow {
  itemId: string;
  itemName: string;
  unit: string;
  current: DemandTrendsPeriod;
  prior: DemandTrendsPeriod;
  quantityChange: { absolute: string; percent: string | null };
  valueChange: { absolute: Paise; percent: string | null };
  quantityTrend: 'NO_PRIOR_PURCHASES' | 'HIGHER' | 'LOWER' | 'UNCHANGED' | null;
}

export interface DemandTrendsReport {
  current: DemandTrendsWindow;
  prior: DemandTrendsWindow;
  itemId: string | null;
  partyId: string | null;
  coverage: {
    importCutoff: string | null;
    startsBeforeCutoff: boolean;
    unresolvedImportedLines: number;
    headerOnlyImports: number;
    unattributedLines: number;
  };
  datasetToken: string;
  totalRows: number;
  rows: DemandTrendsRow[];
}

export interface CustomerValueFilter {
  through: string;
  periodDays: 30 | 90 | 180;
  partyId: string | null;
  signal: CustomerSignal | null;
  offset: number;
  limit: number;
  expectedDatasetToken: string | null;
}

export interface CustomerValuePeriod {
  fromDate: string;
  toDate: string;
}

export interface CustomerValueTotals {
  netPaise: Paise;
  invoiceCount: number;
  purchaseDays: number;
}

export interface CustomerValueRow {
  partyId: string;
  partyName: string;
  current: CustomerValueTotals;
  prior: CustomerValueTotals;
  changePaise: Paise;
  changePercent: string | null;
  firstObservedDate: string;
  lastPurchaseDate: string;
  lastInvoiceId: string;
  lastInvoiceNumber: string;
  daysSince: number;
  historyPurchaseDays: number;
  gaps: {
    medianDays: number | null;
    minDays: number | null;
    maxDays: number | null;
  };
  cadenceSupported: boolean;
  signals: CustomerSignal[];
}

export interface CustomerValueReport {
  datasetToken: string;
  historyFrom: string;
  current: CustomerValuePeriod;
  prior: CustomerValuePeriod;
  importCutoff: string | null;
  comparisonMayBeIncomplete: boolean;
  highValueThresholdPaise: Paise | null;
  totalRows: number;
  rows: CustomerValueRow[];
}

export interface ReorderFilter {
  through: string;
  historyDays: number;
  partyId: string | null;
  offset: number;
  limit: number;
  expectedDatasetToken: string | null;
  followUpOnly?: boolean;
}
export interface ReorderRow {
  partyId: string;
  partyName: string;
  itemId: string | null;
  itemName: string | null;
  unit: string | null;
  purchaseDays: number;
  invoiceCount: number;
  lastPurchaseDate: string;
  lastInvoiceId: string;
  lastInvoiceNumber: string;
  daysSince: number;
  medianGapDays: number | null;
  minGapDays: number | null;
  maxGapDays: number | null;
  estimatedNextDate: string | null;
  daysLate: number | null;
  status: 'LATE' | 'DUE_SOON' | 'NOT_DUE' | 'HISTORY_ONLY';
  reason: string;
  partyBoughtSinceItem: boolean;
}
export interface FollowUpRow {
  party: ReorderRow;
  overdueItems: number;
  dueSoonItems: number;
  maxDaysLate: number;
  previewItems: ReorderRow[];
}
export interface ReorderReport {
  datasetToken: string;
  fromDate: string;
  through: string;
  rows: ReorderRow[];
  totalRows: number;
  lateParties: number;
  lateItems: number;
  dueSoon: number;
  excludedUnresolvedLines: number;
  incompleteParties: number;
  unattributedLines: number;
  scopedUnresolvedLines: number;
  followUpParties: number;
  followUps: FollowUpRow[];
}
export interface BillingApi {
  reorderOpportunities(filter: ReorderFilter): Promise<ReorderReport>;
  crossSell(filter: CrossSellFilter): Promise<CrossSellReport>;
  demandTrends(filter: DemandTrendsFilter): Promise<DemandTrendsReport>;
  customerValue(filter: CustomerValueFilter): Promise<CustomerValueReport>;
  periodSales(filter: PeriodSalesFilter): Promise<PeriodSalesReport>;
  partyItemSalesDetails(
    filter: PartyItemSalesFilter,
  ): Promise<PartyItemSalesDetailPage>;
  partyItemSales(filter: PartyItemSalesFilter): Promise<PartyItemSalesPage>;
  topSellingItems(through: string): Promise<ItemSalesRanking>;
  exportVisiblePdf(
    kind: PdfExportKind,
    fileName: string,
  ): Promise<PdfExportResult | null>;
  revealLastPdf(): Promise<void>;
  prepareMasterBatch(input: MasterBatchRequest): Promise<MasterBatchPlan>;
  applyMasterBatch(
    plan: MasterBatchPlan,
    confirmed: boolean,
  ): Promise<MasterBatchApplied>;
  getInvoiceNumbering(): Promise<InvoiceNumberingConfiguration>;
  setInvoiceNumbering(
    input: InvoiceNumberingConfiguration,
  ): Promise<InvoiceNumberingConfiguration>;
  previewInvoiceNumber(
    invoiceDate: string,
    mode?: InvoiceNumberingMode | null,
  ): Promise<InvoiceNumberPreview>;
  selectEncryptedBackup(): Promise<string | null>;
  restoreEncryptedBackup(
    archive: string,
    passphrase: string,
    confirmed: boolean,
  ): Promise<BackupResult>;
  backupStatus(): Promise<BackupStatus>;
  cloudRestoreList(): Promise<CloudRestoreListing>;
  cloudRestorePreview(
    directory: string,
    requestId: string,
  ): Promise<BackupPreview>;
  cloudRestoreCancel(requestId: string): Promise<void>;
  cloudRestoreCopy(
    directory: string,
    expectedSha256: string,
    confirmed: boolean,
  ): Promise<BackupResult>;
  cloudBackupDetect(): Promise<CloudRoot[]>;
  cloudBackupSetup(
    rootId: string,
    folder: string | null,
    acknowledged: boolean,
  ): Promise<CloudBackupStatus>;
  cloudBackupRun(requestId: string): Promise<CloudBackupStatus>;
  cloudBackupStatus(): Promise<CloudBackupStatus>;
  cloudBackupRecheck(): Promise<CloudBackupStatus>;
  cloudBackupSetSchedule(schedule: CloudSchedule): Promise<CloudBackupStatus>;
  cloudBackupOnClose(): Promise<void>;
  cloudBackupConfirm(name: string): Promise<CloudBackupStatus>;
  cloudBackupSubscribe?(
    listener: (requestId: string, stage: CloudProgress) => void,
  ): Promise<() => void>;
  createManualBackup(destination: string | null): Promise<BackupResult>;
  previewBackup(backupDirectory: string): Promise<BackupPreview>;
  restoreBackupCopy(
    backupDirectory: string,
    expectedSha256: string,
    confirmed: boolean,
  ): Promise<BackupResult>;
  openRestoredCopy(directory: string): Promise<void>;
  legacyArchive(filter: LegacyArchiveFilter): Promise<LegacyArchivePage>;
  listOpeningReceivables(partyId: string | null): Promise<OpeningReceivable[]>;
  correctOpeningReceivable(
    input: OpeningCorrectionInput,
  ): Promise<OpeningReceivable>;
  bootstrap(): Promise<Bootstrap>;
  saveBusiness(input: BusinessInput): Promise<Business>;
  createParty(input: PartyInput): Promise<Party>;
  updatePartyCity(input: PartyCityInput): Promise<Party>;
  updateParty(input: PartyUpdateInput): Promise<Party>;
  updateItem(input: ItemUpdateInput): Promise<Item>;
  createItem(input: ItemInput): Promise<Item>;
  lastRate(partyId: string, itemId: string): Promise<Paise | null>;
  partyInvoiceHistory(partyId: string): Promise<PartyInvoiceHistory>;
  itemRateHistory(partyId: string, itemId: string): Promise<ItemRateHistory[]>;
  itemSalesTrace(filter: ItemSalesTraceFilter): Promise<ItemSalesTracePage>;
  saveOpeningStock(input: OpeningStockInput): Promise<StockCorrection>;
  adjustStock(input: StockAdjustInput): Promise<StockCorrection>;
  saveStockCount(input: StockCountInput): Promise<StockCorrection>;
  fixCost(input: FixCostInput): Promise<StockCorrection>;
  /** The Item costs page: sale of the last 30 days and the cost used now. */
  itemCosts(): Promise<ItemCostList>;
  /** Costs of items without a known stock cost, and of their old bills if asked. */
  saveItemCosts(input: ItemCostsInput): Promise<ItemCostsSaved>;
  /** Bills and lines a fill would change; writes nothing. */
  previewCostFill(input: CostFillInput): Promise<CostFillResult>;
  /** Give a cost to saved bills whose line has none (Estimated). */
  fillCosts(input: SaveCostFillInput): Promise<CostFillResult>;
  listStockCorrections(
    filter: StockCorrectionFilter,
  ): Promise<StockCorrectionPage>;
  itemStock(): Promise<ItemStockList>;
  itemStockMovements(filter: StockMovementFilter): Promise<StockMovementPage>;
  invoiceStockWarnings(invoiceId: string): Promise<StockWarning[]>;
  previewPurchase(input: PurchaseInput): Promise<PurchaseTotals>;
  previewPurchaseNumber(billDate: string): Promise<string>;
  createPurchase(input: PurchaseInput): Promise<PurchaseBill>;
  amendPurchase(input: AmendPurchaseInput): Promise<PurchaseBill>;
  cancelPurchase(input: CancelPurchaseInput): Promise<PurchaseBill>;
  movePurchaseToBin(input: MovePurchaseToBinInput): Promise<PurchaseBinEntry>;
  getPurchase(id: string): Promise<PurchaseDetail>;
  listPurchases(filter: PurchaseFilter): Promise<PurchasePage>;
  itemPurchaseRates(itemId: string): Promise<ItemPurchaseRates>;
  savePurchaseDraft(input: PurchaseInput): Promise<void>;
  purchaseDraft(): Promise<PurchaseInput | null>;
  clearPurchaseDraft(): Promise<void>;
  createOpeningPayable(input: OpeningPayableInput): Promise<OpeningPayable>;
  correctOpeningPayable(
    input: OpeningPayableCorrectionInput,
  ): Promise<OpeningPayable>;
  listOpeningPayables(supplierId: string | null): Promise<OpeningPayable[]>;
  createPaymentOut(input: SupplierPaymentInput): Promise<SupplierPayment>;
  reversePaymentOut(
    input: ReversePaymentOutInput,
  ): Promise<SupplierPaymentDetail>;
  getPaymentOut(id: string): Promise<SupplierPaymentDetail>;
  listPaymentsOut(filter: SupplierPaymentFilter): Promise<SupplierPaymentPage>;
  supplierToPay(supplierId: string): Promise<SupplierToPay>;
  /** Due total of the Parties shown in the Party list, added up in Rust. */
  partyDueTotal(partyIds: string[]): Promise<PartyDueTotal>;
  supplierOpenBills(supplierId: string): Promise<SupplierDue[]>;
  supplierStatement(
    filter: SupplierStatementFilter,
  ): Promise<SupplierStatement>;
  stockSummary(filter: StockSummaryFilter): Promise<StockSummary>;
  itemStockLedger(filter: ItemStockLedgerFilter): Promise<ItemStockLedger>;
  purchaseReport(filter: PurchaseReportFilter): Promise<PurchaseReport>;
  paymentOutReport(filter: PaymentOutReportFilter): Promise<PaymentOutReport>;
  payablesReport(filter: PayablesFilter): Promise<PayablesReport>;
  stockPurchaseOverview(): Promise<StockPurchaseOverview>;
  /** Profit of a period by bill, party, item or month; the sums are the same. */
  profitReport(filter: ProfitFilter): Promise<ProfitReport>;
  /** Profit of one saved bill, line by line. */
  invoiceProfit(invoiceId: string): Promise<InvoiceProfit>;
  /** Open jobs, notes, and the jobs done in the last 7 days. */
  listPlannerLines(today: string): Promise<PlannerLine[]>;
  addPlannerLine(input: PlannerLineInput): Promise<PlannerLine>;
  changePlannerLine(id: string, text: string): Promise<PlannerLine>;
  tickPlannerLine(id: string, doneOn: string | null): Promise<PlannerLine>;
  deletePlannerLine(id: string): Promise<void>;
  previewInvoice(input: InvoiceInput): Promise<Totals>;
  createInvoice(input: InvoiceInput): Promise<Invoice>;
  getInvoice(id: string): Promise<Invoice>;
  saveDraft(input: InvoiceInput): Promise<void>;
  clearDraft(): Promise<void>;
  health(): Promise<Health>;
  getPreferences(): Promise<WorkspacePreferences>;
  savePreferences(input: WorkspacePreferences): Promise<WorkspacePreferences>;
  /** Order of the parts of Home on this PC. Empty until a part was moved. */
  homeOrder(): Promise<string[]>;
  saveHomeOrder(order: string[]): Promise<void>;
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
  moveInvoiceToBin(input: MoveInvoiceToBinInput): Promise<RecycleBinEntry>;
  movePaymentToBin(input: MovePaymentToBinInput): Promise<RecycleBinEntry>;
  listRecycleBinEntries(filter: RecycleBinFilter): Promise<RecycleBinEntry[]>;
  amendInvoice(input: AmendInvoiceInput): Promise<Invoice>;
  cancelInvoice(input: CancelInvoiceInput): Promise<Invoice>;
  invoiceHistory(id: string): Promise<InvoiceRevision[]>;
  financialReport(filter: ReportFilter): Promise<FinancialReport>;
  dashboard(
    period: DashboardPeriod,
    comparison?: DashboardPeriod | null,
  ): Promise<DashboardProjection>;
}

export interface OpeningAllocation {
  openingReceivableId: string;
  amountPaise: Paise;
}
export interface ImportedProfile {
  batchId: string;
  sourceSha256: string;
  cutoffDate: string;
  syntheticOnly: boolean;
}
export interface OpeningReceivable {
  source: 'LEGACY' | 'MANUAL';
  id: string;
  partyId: string;
  partyName: string;
  cutoffDate: string;
  amountPaise: Paise;
  paidPaise: Paise;
  balancePaise: Paise;
  revision: number;
  batchId: string | null;
  sourceReferences: string;
  updatedAt: string;
}
export interface OpeningCorrectionInput {
  id: string;
  expectedRevision: number;
  amountPaise: Paise;
  reason: string;
  idempotencyKey: string;
}
export interface LegacyPreviewInput {
  independentOpeningsApproved?: boolean;
  sourcePath: string;
  cutoffDate: string;
  partyMappings?: Record<string, string>;
}
export interface LegacyPartyResolution {
  invoiceSourceId: string;
  reference: string;
  sourcePartyId: string | null;
  partyName: string;
  outstandingPaise: Paise;
  mappedPartySourceId: string | null;
}
export interface LegacyImportInput extends LegacyPreviewInput {
  sourceSha256: string;
  destinationParent: string;
  confirmation: string;
  syntheticOnly: boolean;
}
export interface LegacyImportPreview {
  independentOpeningsApproved?: boolean;
  invoiceCount?: number;
  paymentCount?: number;
  invoiceOutstandingPaise?: Paise;
  settlementDiscountPaise?: Paise;
  sourceSha256: string;
  createdAt: string;
  cutoffDate: string;
  business: BusinessInput;
  collectionCounts: Record<string, number>;
  sourceTotalPaise: Paise;
  sourcePaidPaise: Paise;
  openingTotalPaise: Paise;
  parties: { sourceId: string; name: string; openingPaise: Paise }[];
  itemCount: number;
  archiveCount: number;
  cancelledCount: number;
  warnings: string[];
  errors: string[];
  partyMappings: Record<string, string>;
  partyResolutions: LegacyPartyResolution[];
}
export interface LegacyImportResult {
  invoiceCount?: number;
  paymentCount?: number;
  directory: string;
  batchId: string;
  sourceSha256: string;
  partyCount: number;
  itemCount: number;
  archiveCount: number;
  openingTotalPaise: Paise;
  executablePath?: string;
}
export interface LegacyArchiveFilter {
  search: string;
  collection: string | null;
  offset: number;
  limit: number;
}
export interface LegacyArchiveRecord {
  id: string;
  batchId: string;
  collection: string;
  sourceId: string;
  reference: string;
  date: string | null;
  partyName: string;
  status: string;
  totalPaise: Paise;
  paidPaise: Paise;
  bodyJson: string;
}
export interface LegacyArchivePage {
  rows: LegacyArchiveRecord[];
  totalRows: number;
}
/** A newer signed app version from the official updater. */
export interface AppUpdate {
  version: string;
  notes: string | null;
}
/** How big words and buttons are; Normal fits the screen of this PC (#207). */
export type WordSize = 'SMALL' | 'NORMAL' | 'BIG';
export interface WordSizeService {
  /** Fits the app to the screen; call it before the first render. */
  start: () => Promise<void>;
  current: () => WordSize;
  /** Keeps the size on this PC (not in a backup) and shows it at once. */
  save: (size: WordSize) => Promise<void>;
}
export interface AppUpdateService {
  /** Returns the newer signed version, or null when the app is up to date. */
  check: () => Promise<AppUpdate | null>;
  /** Saves and checks a backup first; only then downloads, verifies and installs. */
  install: (onStep: (step: string) => void) => Promise<void>;
}

// Stock ledger (#92, schema 13). Quantities are decimal strings in item units
// (negative stock allowed), money is decimal-string paise (signed on ledger rows),
// unit cost is millipaise per unit.
export type StockCostStatus = 'EXACT' | 'ESTIMATED' | 'MISSING';
export interface OpeningStockLine {
  itemId: string;
  qty: string;
  /** Paise per unit; null means "Cost missing" until Fix Cost. */
  costRatePaise?: Paise | null;
}
export interface OpeningStockInput {
  idempotencyKey: string;
  /** YYYY-MM-DD; set by the first save, never after today, never changes. */
  startDate: string;
  lines: OpeningStockLine[];
}
export interface StockCorrectionLine {
  position: number;
  itemId: string;
  itemName: string;
  unit: string;
  /** Entered qty: opening or counted qty; for Fix Cost the stock qty that was revalued. */
  qty: string;
  /** Paise per unit (up to 3 decimals) entered for this line, if any. */
  costRatePaise: string | null;
  /** Signed value change posted by this line ("0" when nothing was posted). */
  valuePaise: string;
  /** NONE: the line posted nothing (counted qty equal to stock). */
  costStatus: StockCostStatus | 'NONE';
  qtyChange: string;
  beforeQty: string;
  afterQty: string;
  /** Millipaise per unit; null when unknown or when nothing was posted. */
  beforeUnitCostMillipaise: string | null;
  afterUnitCostMillipaise: string | null;
}
export type StockCorrectionKind = 'OPENING' | 'ADJUST' | 'COUNT' | 'FIX_COST';
export interface StockCorrection {
  id: string;
  kind: StockCorrectionKind;
  /** `SC/<FY>/0001` for Stock Count; null for the other kinds. */
  number: string | null;
  businessDate: string;
  reason: string;
  createdAt: string;
  /** Sum of the lines' signed value changes (paise). */
  valueChangePaise: string;
  lines: StockCorrectionLine[];
}
/** Fixed reason list (owner, 15 Dec 2026). OTHER needs a note. */
export type StockCorrectionReason =
  'DAMAGED' | 'LOST_MISSING' | 'COUNT_DIFFERENCE' | 'OPENING_MISTAKE' | 'OTHER';
/** Adjust Stock: one Item set to the counted qty, dated today. */
export interface StockAdjustInput {
  idempotencyKey: string;
  itemId: string;
  countedQty: string;
  /** Paise per unit (up to 3 decimals) for added units only; blank uses the current average. */
  costRatePaise?: string | null;
  reason: StockCorrectionReason;
  note?: string;
}
export interface StockCountLineInput {
  itemId: string;
  countedQty: string;
  costRatePaise?: string | null;
}
/** Stock Count: 1–500 counted Items, one `SC/<FY>/0001` record; Items not listed stay unchanged. */
export interface StockCountInput {
  idempotencyKey: string;
  reason: StockCorrectionReason;
  note?: string;
  lines: StockCountLineInput[];
}
/** Fix Cost: new average cost, paise per unit with up to 3 decimals. */
export interface FixCostInput {
  idempotencyKey: string;
  itemId: string;
  costRatePaise: string;
  reason: StockCorrectionReason;
  note?: string;
}
export interface ItemCostInput {
  itemId: string;
  /** Paise per unit, more than 0. */
  costPaise: Paise;
}
export interface ItemCostsInput {
  idempotencyKey: string;
  lines: ItemCostInput[];
  /** Give the same costs to old bills, in the same save. */
  oldBills?: {
    /** First bill date (YYYY-MM-DD). */
    fromDate: string;
    /** Also bills with a typed or filled cost that is different now. */
    replaceEstimates: boolean;
  } | null;
}
export interface TypedCost {
  itemId: string;
  costPaise: Paise;
  savedAt: string;
}
export interface ItemCostsSaved {
  typed: TypedCost[];
  /** Fix Cost corrections, for items whose stock had no cost. */
  fixed: number;
  oldBills: CostFillResult | null;
}
/** AVERAGE: from stock. ESTIMATED: the last buy cost or the typed cost. */
export type ItemCostStatus = 'AVERAGE' | 'ESTIMATED' | 'MISSING';
export interface ItemCostRow {
  itemId: string;
  itemName: string;
  unit: string;
  /** Sale of the last 30 days after bill discount. */
  salePaise: Paise;
  lastBuyRatePaise: Paise | null;
  /** Cost per unit that a new bill uses now; null means Cost missing. */
  costMillipaise: string | null;
  status: ItemCostStatus;
  /** Stock itself needs a cost: units without one are in stock, or sold out at ₹0. */
  stockCostMissing: boolean;
}
export interface ItemCostList {
  fromDate: string;
  toDate: string;
  salePaise: Paise;
  /** Sale of items with a known cost, rounded down; null without a sale. */
  knownPercent: number | null;
  /** Active items, most sold first. */
  rows: ItemCostRow[];
}
export interface CostFillInput {
  /** First bill date (YYYY-MM-DD). */
  fromDate: string;
  lines: ItemCostInput[];
  /** Also correct lines with a typed or filled cost. Stock and last buy costs never change. */
  replaceEstimates?: boolean;
  /** Without lines: every item gives the cost it has now to its bills without one. */
  knownCosts?: boolean;
}
export interface SaveCostFillInput {
  idempotencyKey: string;
  fill: CostFillInput;
}
export interface CostFillResult {
  bills: number;
  lines: number;
  /** Bills with a different typed or filled cost; changed only on request. */
  oldCostBills: number;
}
export interface StockCorrectionFilter {
  kind?: StockCorrectionKind | null;
  /** Inclusive YYYY-MM-DD range; null means open. */
  fromDate?: string | null;
  toDate?: string | null;
  offset: number;
  /** 1–100 records per page. */
  limit: number;
}
export interface StockCorrectionPage {
  rows: StockCorrection[];
  totalRows: number;
}
export interface ItemStockRow {
  itemId: string;
  itemName: string;
  unit: string;
  qtyPrecision: number;
  active: boolean;
  qty: string;
  valuePaise: Paise;
  unitCostMillipaise: string | null;
  costMissing: boolean;
  hasOpening: boolean;
  hasMovements: boolean;
  purchaseRatePaise: Paise | null;
  /** The typed cost of an item without stock rows, when newer than the last buy. */
  typedCostPaise?: Paise | null;
  minStock: string | null;
}
export interface ItemStockList {
  /** Null until opening stock is saved: no stock is posted before that. */
  startDate: string | null;
  rows: ItemStockRow[];
}
export interface StockMovementFilter {
  itemId: string;
  offset: number;
  limit: number;
}
export type StockMovementKind =
  | 'OPENING'
  | 'PURCHASE'
  | 'PURCHASE_REVERSAL'
  | 'SALE'
  | 'SALE_REVERSAL'
  | 'ADJUSTMENT'
  | 'COST_ADJUSTMENT';
export interface StockMovementRow {
  id: string;
  seq: number;
  businessDate: string;
  kind: StockMovementKind;
  sourceType: 'INVOICE' | 'STOCK_CORRECTION' | 'PURCHASE';
  sourceId: string;
  sourceReference: string;
  sourceRevision: number;
  qty: string;
  valuePaise: string;
  costStatus: StockCostStatus;
  balanceQty: string;
  balanceValuePaise: string;
  balanceUnitCostMillipaise: string | null;
  balanceCostMissing: boolean;
  reversesId: string | null;
  reason: string;
  createdAt: string;
}
export interface StockMovementPage {
  rows: StockMovementRow[];
  totalRows: number;
}
/** A saved sale line that took an item below zero, e.g. "Foil roll: 8 → -4". */
export interface StockWarning {
  itemId: string;
  itemName: string;
  unit: string;
  beforeQty: string;
  afterQty: string;
  costStatus: StockCostStatus;
}

// Purchase bills (#97, schema 14, FIN-14). Money is decimal-string paise; round-off is
// signed ("-40"). Nothing is paid yet: Payment-Out comes in #100.
export type PurchaseRateKind = 'UNIT' | 'PACK';
export interface PurchaseLineInput {
  itemId: string;
  /** Blank means Open Box. Required for a PACK rate. */
  packs: string;
  qty: string;
  /** UNIT: amount = round(final qty × rate). PACK: amount = packs × rate. */
  rateKind: PurchaseRateKind;
  ratePaise: Paise;
}
export interface PurchaseInput {
  idempotencyKey: string;
  supplierId: string;
  /** Optional; a typed duplicate for the same supplier in the same FY is refused (case and spaces ignored). */
  supplierBillNo?: string;
  billDate: string;
  dueDate?: string | null;
  notes?: string;
  lines: PurchaseLineInput[];
  discount: InvoiceInput['discount'];
  otherChargesLabel?: string;
  /** Blank means 0. */
  otherChargesPaise?: Paise;
  /** Signed paise −99..99; null or missing = auto to the nearest rupee. */
  roundOffPaise?: string | null;
  /** Screen-only draft data; never part of the saved bill. */
  editorState?: unknown;
  /** "Paid now" on a new bill: an allocated Payment-Out in the same save. Not on edit. */
  paidNow?: PaidNowInput | null;
}
export interface PurchaseLine {
  itemId: string;
  itemName: string;
  unit: string;
  brand: string;
  packing: string;
  packs: string;
  qty: string;
  finalQty: string;
  rateKind: PurchaseRateKind;
  ratePaise: Paise;
  amountPaise: Paise;
  /** Rate per final unit (half-up); equals the rate for UNIT lines. */
  unitRatePaise: Paise;
  /** Amount plus its share of other charges − discount; null on a bill saved before schema 17. */
  costPaise: Paise | null;
}
export interface PurchaseTotals {
  lines: PurchaseLine[];
  subtotalPaise: Paise;
  discountPaise: Paise;
  otherChargesPaise: Paise;
  roundOffPaise: string;
  totalPaise: Paise;
}
export interface PurchaseBill {
  id: string;
  /** `PUR/<FY>/000001`, taken only on save. */
  purchaseNumber: string;
  supplierId: string;
  supplierName: string;
  supplierPhone: string;
  supplierAddress: string;
  supplierBillNo: string | null;
  billDate: string;
  dueDate: string | null;
  notes: string;
  status: 'ACTIVE' | 'CANCELLED';
  revision: number;
  lines: PurchaseLine[];
  subtotalPaise: Paise;
  discount: InvoiceInput['discount'];
  discountPaise: Paise;
  otherChargesLabel: string;
  otherChargesPaise: Paise;
  roundOffPaise: string;
  totalPaise: Paise;
  /** Active Payment-Out allocated to this bill. */
  paidPaise: Paise;
  /** Total − paid; 0 for a cancelled bill. */
  toPayPaise: Paise;
}
export interface PurchaseRevision {
  revision: number;
  action: 'SAVED' | 'AMENDED' | 'CANCELLED';
  reason: string;
  createdAt: string;
  purchase: PurchaseBill;
}
export interface PurchaseBinEntry {
  id: string;
  purchaseId: string;
  purchaseNumber: string;
  billDate: string;
  supplierName: string;
  totalPaise: Paise;
  reason: string;
  deletedAt: string;
}
export interface PurchaseDetail {
  purchase: PurchaseBill;
  /** Oldest first. */
  revisions: PurchaseRevision[];
  binEntry: PurchaseBinEntry | null;
  /** False for bills outside stock (dated before the stock start, or saved before stock started). */
  stockPosted: boolean;
}
export interface AmendPurchaseInput {
  purchaseId: string;
  expectedRevision: number;
  /** The edited bill; its idempotency key is this edit's request key. Same supplier and FY. */
  input: PurchaseInput;
  reason: string;
}
export interface CancelPurchaseInput {
  purchaseId: string;
  expectedRevision: number;
  idempotencyKey: string;
  reason: string;
}
export type MovePurchaseToBinInput = CancelPurchaseInput;
export interface PurchaseFilter {
  supplierId?: string | null;
  fromDate?: string | null;
  toDate?: string | null;
  /** CANCELLED includes bills in the Recycle Bin. */
  status?: 'ACTIVE' | 'CANCELLED' | null;
  /** Our purchase no. or the supplier's bill no. */
  search?: string | null;
  offset: number;
  /** 1–500 rows per page. */
  limit: number;
}
export interface PurchaseSummary {
  id: string;
  purchaseNumber: string;
  billDate: string;
  dueDate: string | null;
  supplierId: string;
  supplierName: string;
  supplierBillNo: string | null;
  status: 'ACTIVE' | 'CANCELLED';
  inBin: boolean;
  revision: number;
  lineCount: number;
  totalPaise: Paise;
  paidPaise: Paise;
  toPayPaise: Paise;
}
export interface PurchasePage {
  rows: PurchaseSummary[];
  totalRows: number;
  activeTotalPaise: Paise;
}
export interface PurchaseRateHistory {
  purchaseId: string;
  purchaseNumber: string;
  billDate: string;
  supplierName: string;
  finalQty: string;
  unit: string;
  rateKind: PurchaseRateKind;
  ratePaise: Paise;
  unitRatePaise: Paise;
}
export interface ItemPurchaseRates {
  itemId: string;
  /** Last buy rate per unit from the newest active purchase; null if none. */
  lastRatePaise: Paise | null;
  /** Up to 5 newest active purchase lines (Alt+Down history). */
  history: PurchaseRateHistory[];
}

// Payment-Out (#100, schema 15, FIN-15). Money is decimal-string paise.
export type PaymentOutMethod = 'CASH' | 'BANK' | 'UPI' | 'OTHER';
export interface PaidNowInput {
  /** More than 0 and at most the bill total. */
  amountPaise: Paise;
  method: PaymentOutMethod;
  reference?: string;
}
export interface OpeningPayableInput {
  idempotencyKey: string;
  supplierId: string;
  /** Not in the future. One opening To pay per supplier. */
  openingDate: string;
  amountPaise: Paise;
  notes?: string;
}
export interface OpeningPayable {
  id: string;
  supplierId: string;
  supplierName: string;
  openingDate: string;
  amountPaise: Paise;
  paidPaise: Paise;
  duePaise: Paise;
  revision: number;
  notes: string;
  updatedAt: string;
}
export interface OpeningPayableCorrectionInput {
  id: string;
  expectedRevision: number;
  amountPaise: Paise;
  reason: string;
  idempotencyKey: string;
}
export type SupplierDueKind = 'PURCHASE' | 'OPENING';
export interface SupplierPaymentAllocationInput {
  kind: SupplierDueKind;
  /** Purchase bill id or opening To pay id. */
  targetId: string;
  amountPaise: Paise;
  /** The due the screen showed; refused when the bill changed since. */
  expectedDuePaise: Paise;
}
export interface SupplierPaymentInput {
  idempotencyKey: string;
  supplierId: string;
  paymentDate: string;
  amountPaise: Paise;
  method: PaymentOutMethod;
  reference?: string;
  notes?: string;
  /** 1–500 targets; the sum must equal the amount exactly (no advance). */
  allocations: SupplierPaymentAllocationInput[];
}
export interface SupplierPaymentAllocation {
  kind: SupplierDueKind;
  targetId: string;
  /** Purchase no. or "Opening To pay". */
  reference: string;
  date: string;
  amountPaise: Paise;
}
export interface SupplierPayment {
  id: string;
  supplierId: string;
  supplierName: string;
  paymentDate: string;
  amountPaise: Paise;
  method: PaymentOutMethod;
  reference: string;
  notes: string;
  source: 'PAYMENT_OUT' | 'PAID_NOW';
  purchaseId: string | null;
  status: 'ACTIVE' | 'REVERSED';
  idempotencyKey: string;
  createdAt: string;
  reversalReason: string | null;
  reversedAt: string | null;
  allocations: SupplierPaymentAllocation[];
}
export interface SupplierPaymentBinEntry {
  id: string;
  paymentId: string;
  paymentDate: string;
  reference: string;
  supplierName: string;
  method: PaymentOutMethod;
  amountPaise: Paise;
  reason: string;
  deletedAt: string;
}
export interface SupplierPaymentDetail {
  payment: SupplierPayment;
  binEntry: SupplierPaymentBinEntry | null;
}
export interface ReversePaymentOutInput {
  paymentId: string;
  idempotencyKey: string;
  reason: string;
}
export interface SupplierPaymentFilter {
  supplierId?: string | null;
  fromDate?: string | null;
  toDate?: string | null;
  status?: 'ACTIVE' | 'REVERSED' | null;
  offset: number;
  /** 1–500 rows per page. */
  limit: number;
}
export interface SupplierPaymentPage {
  rows: SupplierPayment[];
  totalRows: number;
  activeTotalPaise: Paise;
}
export interface SupplierToPay {
  supplierId: string;
  supplierName: string;
  purchasesPaise: Paise;
  openingPaise: Paise;
  paidPaise: Paise;
  /** purchases + opening − paid. Never netted with To receive. */
  toPayPaise: Paise;
}
export interface SupplierDue {
  kind: SupplierDueKind;
  id: string;
  reference: string;
  supplierBillNo: string | null;
  date: string;
  dueDate: string | null;
  totalPaise: Paise;
  paidPaise: Paise;
  duePaise: Paise;
}
export interface SupplierStatementFilter {
  supplierId: string;
  fromDate?: string | null;
  toDate?: string | null;
}
export interface SupplierStatementRow {
  id: string;
  date: string;
  kind:
    | 'OPENING_PAYABLE'
    | 'OPENING_PAYABLE_CORRECTION'
    | 'PURCHASE'
    | 'PURCHASE_CANCELLED'
    | 'PAYMENT_OUT'
    | 'PAYMENT_OUT_REVERSED';
  reference: string;
  /** Raises To pay. */
  addedPaise: Paise;
  /** Lowers To pay. */
  paidPaise: Paise;
  /** Running To pay after this row. */
  balancePaise: Paise;
}
export interface SupplierStatement {
  supplierId: string;
  supplierName: string;
  rows: SupplierStatementRow[];
  /** To pay before the from date. */
  openingBalancePaise: Paise;
  addedPaise: Paise;
  paidPaise: Paise;
  closingBalancePaise: Paise;
}

// Stock and purchase reports (#102, spec #48 section 10). Read only; totals come from Rust.
export interface StockSummaryFilter {
  /** Stock as on this business date (rows dated on or before it); null means now. */
  asOfDate: string | null;
}
export type StockStatus = 'SHORT' | 'LOW' | 'COST_MISSING' | 'OK';
export interface StockSummaryRow {
  itemId: string;
  itemName: string;
  unit: string;
  qtyPrecision: number;
  active: boolean;
  qty: string;
  valuePaise: Paise;
  /** Average cost per unit in millipaise; null when unknown. */
  unitCostMillipaise: string | null;
  minStock: string | null;
  status: StockStatus;
  short: boolean;
  low: boolean;
  costMissing: boolean;
}
export interface StockSummary {
  /** Null before opening stock started stock; rows are then empty. */
  startDate: string | null;
  asOfDate: string | null;
  rows: StockSummaryRow[];
  /** Equals the sum of item stock when as of now. */
  totalValuePaise: Paise;
  shortCount: number;
  lowCount: number;
  costMissingCount: number;
}
export interface ItemStockLedgerFilter {
  itemId: string;
  fromDate: string | null;
  toDate: string | null;
}
export interface ItemStockLedgerRow {
  id: string;
  seq: number;
  businessDate: string;
  kind: string;
  sourceType: string;
  sourceId: string;
  sourceReference: string;
  inQty: string;
  outQty: string;
  /** Signed value change of this row. */
  valuePaise: Paise;
  costStatus: string;
  /** Running balance by business date, then posting order. */
  balanceQty: string;
  balanceValuePaise: Paise;
  reason: string;
}
export interface ItemStockLedger {
  itemId: string;
  itemName: string;
  unit: string;
  startDate: string | null;
  openingQty: string;
  openingValuePaise: Paise;
  inQty: string;
  outQty: string;
  inValuePaise: Paise;
  outValuePaise: Paise;
  closingQty: string;
  closingValuePaise: Paise;
  rows: ItemStockLedgerRow[];
}
export interface PurchaseReportFilter {
  supplierId: string | null;
  fromDate: string | null;
  toDate: string | null;
}
export interface PurchaseReportRow {
  id: string;
  purchaseNumber: string;
  billDate: string;
  dueDate: string | null;
  supplierId: string;
  supplierName: string;
  supplierBillNo: string | null;
  lineCount: number;
  subtotalPaise: Paise;
  discountPaise: Paise;
  otherChargesPaise: Paise;
  roundOffPaise: Paise;
  totalPaise: Paise;
  paidPaise: Paise;
  toPayPaise: Paise;
}
export interface PurchaseReport {
  /** Active bills only, oldest first. */
  rows: PurchaseReportRow[];
  billCount: number;
  subtotalPaise: Paise;
  discountPaise: Paise;
  otherChargesPaise: Paise;
  roundOffPaise: Paise;
  totalPaise: Paise;
  paidPaise: Paise;
  toPayPaise: Paise;
}
export interface PaymentOutReportFilter {
  supplierId: string | null;
  fromDate: string | null;
  toDate: string | null;
  method: PaymentOutMethod | null;
}
export interface PaymentOutReportRow {
  id: string;
  paymentDate: string;
  supplierId: string;
  supplierName: string;
  method: string;
  reference: string;
  source: string;
  /** Purchase nos. (and "Opening To pay") this payment is allocated to. */
  paidFor: string;
  amountPaise: Paise;
}
export interface PaymentOutMethodTotal {
  method: string;
  paymentCount: number;
  amountPaise: Paise;
}
export interface PaymentOutReport {
  /** Active payments only, oldest first. */
  rows: PaymentOutReportRow[];
  paymentCount: number;
  totalPaise: Paise;
  byMethod: PaymentOutMethodTotal[];
}
export interface PayablesFilter {
  /** Ageing is counted up to this date; null means today. Amounts are current. */
  asOfDate: string | null;
}
export interface PayablesRow {
  supplierId: string;
  supplierName: string;
  supplierPhone: string;
  openCount: number;
  oldestDate: string;
  oldestDueDate: string;
  toPayPaise: Paise;
  days0To30Paise: Paise;
  days31To60Paise: Paise;
  days61To90Paise: Paise;
  days90PlusPaise: Paise;
}
export interface PayablesReport {
  asOfDate: string;
  /** Suppliers with To pay above 0, largest first. */
  rows: PayablesRow[];
  toPayPaise: Paise;
  days0To30Paise: Paise;
  days31To60Paise: Paise;
  days61To90Paise: Paise;
  days90PlusPaise: Paise;
}
export interface StockPurchaseOverview {
  stockStarted: boolean;
  stockValuePaise: Paise;
  shortCount: number;
  lowCount: number;
  costMissingCount: number;
  toPayPaise: Paise;
  suppliersToPay: number;
}

/** Profit (#103). Signed paise; a percent is text with one decimal, of the sale. */
export type ProfitGroup = 'BILL' | 'PARTY' | 'ITEM' | 'MONTH';
export type ProfitCostStatus = 'EXACT' | 'ESTIMATED' | 'MISSING';
export interface ProfitFilter {
  /** Inclusive bill date range; null means open. */
  fromDate: string | null;
  toDate: string | null;
  group: ProfitGroup;
}
export interface BillProfit {
  invoiceId: string;
  invoiceNumber: string;
  invoiceDate: string;
  partyId: string;
  partyName: string;
  /** Imported and cancelled bills have no profit. */
  status: ProfitCostStatus | 'IMPORTED' | 'CANCELLED';
  /** Bill total after bill discount. */
  salePaise: Paise;
  /** Null unless the bill is Exact or Estimated. */
  costPaise: Paise | null;
  profitPaise: Paise | null;
  percentOfSale: string | null;
  /** Items without a cost, each once. */
  missingItems: { itemId: string; itemName: string }[];
}
export interface ProfitLine {
  itemId: string;
  itemName: string;
  unit: string;
  finalQty: string;
  amountPaise: Paise;
  discountSharePaise: Paise;
  /** Amount less its discount share. */
  salePaise: Paise;
  status: ProfitCostStatus;
  /** Where the cost comes from; null when it is missing. */
  source: 'STOCK' | 'LAST_BUY' | 'TYPED' | 'FILLED' | null;
  /** Cost per unit, for display only. */
  unitCostMillipaise: string | null;
  costPaise: Paise | null;
  profitPaise: Paise | null;
}
export interface InvoiceProfit {
  bill: BillProfit;
  /** Empty on an imported or cancelled bill. */
  lines: ProfitLine[];
}
export interface ProfitRow {
  /** Party or Item id, or the month as YYYY-MM. */
  id: string;
  name: string;
  /** Bills made in this app, and those of them in the sums. */
  billCount: number;
  countedCount: number;
  estimatedCount: number;
  salePaise: Paise;
  costPaise: Paise;
  profitPaise: Paise;
  percentOfSale: string | null;
}
export interface ProfitReport {
  /** Group BILL: every issued bill, oldest first, also the ones outside the sums. */
  bills: BillProfit[];
  /** Other groups: by name, or by month. */
  rows: ProfitRow[];
  /** Issued bills made in this app; "3 of 4 bills counted". */
  billCount: number;
  countedCount: number;
  estimatedCount: number;
  needCostCount: number;
  importedCount: number;
  salePaise: Paise;
  costPaise: Paise;
  profitPaise: Paise;
  percentOfSale: string | null;
  /** Period lines, signed by what they do to profit (a charge is below 0). */
  stockCostAdjustmentsPaise: Paise;
  stockCorrectionsPaise: Paise;
  purchaseChargesPaise: Paise;
  purchaseDiscountsPaise: Paise;
  /** Profit with the period lines. */
  profitAfterPaise: Paise;
}

/** Planner on Home (#188): a job to tick or a short note. No money. */
export interface PlannerLine {
  id: string;
  kind: 'JOB' | 'NOTE';
  text: string;
  /** The day to do the job, or null for any day. Always null for a note. */
  day: string | null;
  /** The day the job was ticked. Always null for a note. */
  doneOn: string | null;
  createdAt: string;
}
export interface PlannerLineInput extends Omit<PlannerLine, 'createdAt'> {
  /** Null for a new line. Undo sends the old time to get the old place back. */
  createdAt: string | null;
}
