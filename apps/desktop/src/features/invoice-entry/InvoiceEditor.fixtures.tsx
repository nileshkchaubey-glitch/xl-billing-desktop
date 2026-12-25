import { createRef } from 'react';
import { render } from '@testing-library/react';
import { vi } from 'vitest';
import type {
  BillingApi,
  Bootstrap,
  DashboardPeriod,
  DashboardSnapshot,
  Invoice,
  InvoiceInput,
  Totals,
} from '../../../../../packages/contracts';
import { InvoiceEditor, type EditorHandle } from './InvoiceEditor';

export const party = {
  id: 'p1',
  name: 'Synthetic Party',
  address: '',
  city: '',
  phone: '',
  partyType: 'CUSTOMER' as const,
  outstandingPaise: '0',
};
export const item = {
  id: 'i1',
  name: 'Synthetic Item',
  unit: 'pcs',
  saleRatePaise: '420',
  qtyPrecision: 0,
  brand: '',
  packing: '',
};
export const business = {
  id: 'b1',
  name: 'Synthetic Business',
  address: '',
  phone: '',
};
export const totals: Totals = {
  lines: [
    {
      itemId: 'i1',
      itemName: item.name,
      unit: 'pcs',
      brand: '',
      packing: '',
      packs: '',
      qty: '25',
      finalQty: '25',
      ratePaise: '420',
      amountPaise: '10500',
    },
  ],
  subtotalPaise: '10500',
  discountPaise: '0',
  totalPaise: '10500',
  receivedPaise: '0',
  balancePaise: '10500',
};
export const record: Invoice = {
  ...totals,
  id: 'inv1',
  invoiceNumber: 'XL/2026-27/0001',
  invoiceDate: '2026-10-15',
  dueDate: null,
  notes: '',
  partyId: party.id,
  partyName: party.name,
  partyPhone: '',
  partyAddress: '',
  business,
  revision: 1,
  status: 'ISSUED',
};
export const draft: InvoiceInput = {
  idempotencyKey: 'same-key-after-retry',
  partyId: party.id,
  invoiceDate: '2026-10-15',
  dueDate: null,
  notes: '',
  lines: [{ itemId: item.id, packs: '', qty: '25', ratePaise: '420' }],
  discount: { kind: 'AMOUNT', value: '0' },
  receivedPaise: '0',
  paymentMethod: 'Cash',
};
export function makeApi(overrides: Partial<BillingApi> = {}): BillingApi {
  const bootstrap: Bootstrap = {
    business,
    parties: [party],
    items: [item],
    invoices: [],
    draft: null,
  };
  return {
    partyItemSalesDetails: vi.fn().mockResolvedValue({
      datasetToken: 'synthetic-party-items',
      rows: [],
      totalRows: 0,
      excludedUnresolvedLinesInWindow: 0,
    }),
    partyItemSales: vi.fn().mockResolvedValue({
      datasetToken: 'synthetic-party-items',
      rows: [],
      totalRows: 0,
      excludedUnresolvedLinesInWindow: 0,
    }),
    topSellingItems: vi
      .fn()
      .mockResolvedValue({ items: [], excludedUnresolvedLines: 0 }),
    exportVisiblePdf: vi.fn().mockResolvedValue(null),
    revealLastPdf: vi.fn().mockResolvedValue(undefined),
    prepareMasterBatch: vi.fn(),
    applyMasterBatch: vi.fn(),
    getInvoiceNumbering: vi.fn().mockResolvedValue({ mode: 'XL_FY' }),
    setInvoiceNumbering: vi.fn().mockImplementation(async (input) => input),
    previewInvoiceNumber: vi
      .fn()
      .mockImplementation(async (invoiceDate, mode = 'XL_FY') => ({
        mode: mode ?? 'XL_FY',
        invoiceDate,
        nextNumber:
          mode === 'INV_CONTINUOUS' ? 'INV-1096' : 'XL/2026-27/000001',
      })),
    legacyArchive: vi.fn().mockResolvedValue({ rows: [], totalRows: 0 }),
    listOpeningReceivables: vi.fn().mockResolvedValue([]),
    correctOpeningReceivable: vi.fn(),
    bootstrap: vi.fn().mockResolvedValue(bootstrap),
    saveBusiness: vi.fn().mockResolvedValue(business),
    createParty: vi.fn().mockResolvedValue(party),
    updatePartyCity: vi.fn().mockResolvedValue(party),
    updateParty: vi.fn().mockResolvedValue(party),
    updateItem: vi.fn().mockResolvedValue(item),
    createItem: vi.fn().mockResolvedValue(item),
    partyInvoiceHistory: vi
      .fn()
      .mockResolvedValue({ invoices: [], latestEligibleInvoiceId: null }),
    itemRateHistory: vi.fn().mockResolvedValue([]),
    itemSalesTrace: vi.fn().mockResolvedValue({ rows: [], hasMore: false }),
    saveOpeningStock: vi.fn(),
    adjustStock: vi.fn(),
    saveStockCount: vi.fn(),
    fixCost: vi.fn(),
    itemCosts: vi.fn(),
    saveItemCosts: vi.fn(),
    previewCostFill: vi.fn(),
    fillCosts: vi.fn(),
    listStockCorrections: vi.fn().mockResolvedValue({ rows: [], totalRows: 0 }),
    itemStock: vi.fn().mockResolvedValue({ startDate: null, rows: [] }),
    itemStockMovements: vi.fn().mockResolvedValue({ rows: [], totalRows: 0 }),
    invoiceStockWarnings: vi.fn().mockResolvedValue([]),
    previewPurchase: vi.fn(),
    previewPurchaseNumber: vi.fn().mockResolvedValue('PUR/2026-27/000001'),
    createPurchase: vi.fn(),
    amendPurchase: vi.fn(),
    cancelPurchase: vi.fn(),
    movePurchaseToBin: vi.fn(),
    getPurchase: vi.fn(),
    listPurchases: vi
      .fn()
      .mockResolvedValue({ rows: [], totalRows: 0, activeTotalPaise: '0' }),
    itemPurchaseRates: vi.fn(),
    savePurchaseDraft: vi.fn(),
    purchaseDraft: vi.fn().mockResolvedValue(null),
    clearPurchaseDraft: vi.fn(),
    createOpeningPayable: vi.fn(),
    correctOpeningPayable: vi.fn(),
    listOpeningPayables: vi.fn().mockResolvedValue([]),
    createPaymentOut: vi.fn(),
    reversePaymentOut: vi.fn(),
    getPaymentOut: vi.fn(),
    listPaymentsOut: vi
      .fn()
      .mockResolvedValue({ rows: [], totalRows: 0, activeTotalPaise: '0' }),
    supplierToPay: vi.fn(),
    partyDueTotal: vi.fn(async (partyIds: string[]) => ({
      partyCount: partyIds.length,
      duePaise: '0',
    })),
    supplierOpenBills: vi.fn().mockResolvedValue([]),
    supplierStatement: vi.fn(),
    stockSummary: vi.fn().mockResolvedValue({
      startDate: null,
      asOfDate: null,
      rows: [],
      totalValuePaise: '0',
      shortCount: 0,
      lowCount: 0,
      costMissingCount: 0,
    }),
    itemStockLedger: vi.fn(),
    purchaseReport: vi.fn(),
    profitReport: vi.fn(),
    invoiceProfit: vi.fn(),
    paymentOutReport: vi.fn(),
    payablesReport: vi.fn(),
    stockPurchaseOverview: vi.fn().mockResolvedValue({
      stockStarted: false,
      stockValuePaise: '0',
      shortCount: 0,
      lowCount: 0,
      costMissingCount: 0,
      toPayPaise: '0',
      suppliersToPay: 0,
    }),
    listPlannerLines: vi.fn().mockResolvedValue([]),
    addPlannerLine: vi.fn(),
    changePlannerLine: vi.fn(),
    tickPlannerLine: vi.fn(),
    deletePlannerLine: vi.fn(),
    lastRate: vi.fn().mockResolvedValue(null),
    previewInvoice: vi.fn().mockResolvedValue(totals),
    createInvoice: vi.fn().mockResolvedValue(record),
    getInvoice: vi.fn().mockResolvedValue(record),
    saveDraft: vi.fn().mockResolvedValue(undefined),
    clearDraft: vi.fn().mockResolvedValue(undefined),
    health: vi.fn().mockResolvedValue({
      integrity: 'ok',
      foreignKeyViolations: 0,
      schemaVersion: 1,
      databasePath: 'synthetic-only.db',
    }),
    getPreferences: vi
      .fn()
      .mockResolvedValue({ density: 'COMFORTABLE', salesColumns: 'DETAILED' }),
    savePreferences: vi.fn().mockImplementation(async (input) => input),
    homeOrder: vi.fn().mockResolvedValue([]),
    saveHomeOrder: vi.fn().mockResolvedValue(undefined),
    selectEncryptedBackup: vi.fn().mockResolvedValue(null),
    restoreEncryptedBackup: vi.fn(),
    selectBackupFolder: vi.fn().mockResolvedValue(null),
    cloudRestoreList: vi
      .fn()
      .mockResolvedValue({ signedIn: false, candidates: [] }),
    cloudRestorePreview: vi.fn(),
    cloudRestoreCancel: vi.fn().mockResolvedValue(undefined),
    cloudRestoreCopy: vi.fn(),
    cloudBackupDetect: vi.fn(),
    cloudBackupSetup: vi.fn(),
    cloudBackupRun: vi.fn(),
    cloudBackupStatus: vi.fn(),
    cloudBackupRecheck: vi.fn(),
    cloudBackupSetSchedule: vi.fn(),
    cloudBackupOnClose: vi.fn().mockResolvedValue(undefined),
    cloudBackupConfirm: vi.fn(),
    backupStatus: vi.fn().mockResolvedValue({
      destination: null,
      lastBackup: null,
      automaticStatus: 'No automatic backup yet',
    }),
    createManualBackup: vi.fn(),
    previewBackup: vi.fn(),
    restoreBackupCopy: vi.fn(),
    openRestoredCopy: vi.fn(),
    createBackupIn: vi.fn(),
    restoreBackupIn: vi.fn(),
    createBackup: vi.fn(),
    validateBackup: vi.fn(),
    restoreBackup: vi.fn(),
    createPayment: vi.fn(),
    listPayments: vi
      .fn()
      .mockResolvedValue({ rows: [], totalRows: 0, activeTotalPaise: '0' }),
    reversePayment: vi.fn(),
    moveInvoiceToBin: vi.fn(),
    movePaymentToBin: vi.fn(),
    listRecycleBinEntries: vi.fn().mockResolvedValue([]),
    amendInvoice: vi.fn(),
    cancelInvoice: vi.fn(),
    invoiceHistory: vi.fn().mockResolvedValue([]),
    crossSell: vi.fn(),
    demandTrends: vi.fn(),
    customerValue: vi.fn(),
    reorderOpportunities: vi.fn().mockResolvedValue({
      datasetToken: 'synthetic-reorder',
      fromDate: '2026-01-01',
      through: '2026-12-06',
      rows: [],
      totalRows: 0,
      lateParties: 0,
      lateItems: 0,
      dueSoon: 0,
      excludedUnresolvedLines: 0,
      incompleteParties: 0,
      unattributedLines: 0,
      scopedUnresolvedLines: 0,
      followUpParties: 0,
      followUps: [],
    }),
    periodSales: vi.fn().mockResolvedValue({
      datasetToken: 'synthetic-period',
      rows: [],
      netSalesPaise: '0',
      invoiceCount: 0,
    }),
    financialReport: vi.fn().mockResolvedValue({
      rows: [],
      totalRows: 0,
      debitPaise: '0',
      creditPaise: '0',
      balancePaise: '0',
      datasetToken: 'synthetic-snapshot',
      openingBalancePaise: '0',
      closingBalancePaise: '0',
    }),
    dashboard: vi
      .fn()
      .mockImplementation(
        async (
          period: DashboardPeriod,
          comparison: DashboardPeriod | null = null,
        ) => {
          const empty = (scope: DashboardPeriod): DashboardSnapshot => ({
            period: scope,
            salesPaise: '0',
            invoiceCount: 0,
            receiptsPaise: '0',
            reversalsPaise: '0',
            paymentsReceivedPaise: '0',
            nonCashDiscountsPaise: '0',
            outstandingPaise: '0',
            receivableCount: 0,
            series: [],
            recentInvoices: [],
          });
          return {
            ...empty(period),
            dueNowPaise: '0',
            dueNowCount: 0,
            comparison: comparison
              ? {
                  baseline: empty(comparison),
                  salesDeltaPaise: '0',
                  paymentsDeltaPaise: '0',
                  outstandingDeltaPaise: '0',
                  benchmark: null,
                }
              : null,
          };
        },
      ),
    ...overrides,
  };
}
export function renderEditor(
  api: BillingApi,
  initialDraft: InvoiceInput | null = draft,
  editingInvoice?: Invoice,
) {
  const saved = vi.fn();
  const editor = createRef<EditorHandle>();
  const onDirty = vi.fn();
  const onBusy = vi.fn();
  const onCancel = vi.fn();
  const view = render(
    <InvoiceEditor
      ref={editor}
      api={api}
      parties={[party, { ...party, id: 'p2', name: 'Second Synthetic Party' }]}
      items={[item]}
      initialDraft={initialDraft}
      editingInvoice={editingInvoice}
      onParty={vi.fn()}
      onItem={vi.fn()}
      onDirty={onDirty}
      onBusy={onBusy}
      onSaved={saved}
      onCancel={onCancel}
    />,
  );
  return { saved, editor, onDirty, onBusy, onCancel, ...view };
}
