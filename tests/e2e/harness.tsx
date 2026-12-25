// Test-only entry point. Vite injects this file only in explicitly enabled test mode.
import React from 'react';
import { createRoot } from 'react-dom/client';
import type {
  BillingApi,
  LegacyImportInput,
  LegacyImportPreview,
  LegacyImportResult,
  LegacyPreviewInput,
} from '../../packages/contracts';
import App from '../../apps/desktop/src/app/App';
import '../../apps/desktop/src/design-system/styles.css';

async function command<T>(
  name: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  const response = await fetch('/__test/command', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ command: name, args }),
  });
  const payload: unknown = await response.json();
  if (!payload || typeof payload !== 'object')
    throw new Error('Malformed test bridge response');
  const result = payload as { error?: string; result?: T };
  if (!response.ok || result.error)
    throw new Error(result.error || 'Test bridge request failed');
  return result.result as T;
}

// Historical synthetic fixtures retain import access only through the test bridge.
// These methods are deliberately absent from the production BillingApi.
type SyntheticBillingApi = BillingApi & {
  selectLegacyBackup(): Promise<string | null>;
  previewLegacyImport(input: LegacyPreviewInput): Promise<LegacyImportPreview>;
  importLegacy(input: LegacyImportInput): Promise<LegacyImportResult>;
};

const api: SyntheticBillingApi = {
  selectEncryptedBackup: () => command('select_encrypted_backup'),
  restoreEncryptedBackup: (archive, passphrase, confirmed) =>
    command('restore_encrypted_backup', { archive, passphrase, confirmed }),
  topSellingItems: (through) => command('top_selling_items', { through }),
  partyItemSales: (filter) => command('party_item_sales', { filter }),
  crossSell: (filter) => command('cross_sell', { filter }),
  demandTrends: (filter) => command('demand_trends', { filter }),
  customerValue: (filter) => command('customer_value', { filter }),
  partyItemSalesDetails: (filter) =>
    command('party_item_sales_details', { filter }),
  exportVisiblePdf: (kind, fileName) =>
    command('export_visible_pdf', { kind, fileName }),
  revealLastPdf: () => command('reveal_last_pdf'),
  prepareMasterBatch: (input) => command('prepare_master_batch', { input }),
  applyMasterBatch: (plan, confirmed) =>
    command('apply_master_batch', { plan, confirmed }),
  getInvoiceNumbering: () => command('get_invoice_numbering'),
  setInvoiceNumbering: (input) => command('set_invoice_numbering', { input }),
  previewInvoiceNumber: (invoiceDate, mode = null) =>
    command('preview_invoice_number', { invoiceDate, mode }),
  backupStatus: () => command('backup_status'),
  cloudRestoreList: () => command('cloud_restore_list'),
  cloudRestorePreview: (directory, requestId) =>
    command('cloud_restore_preview', { directory, requestId }),
  cloudRestoreCancel: (requestId) =>
    command('cloud_restore_cancel', { requestId }),
  cloudRestoreCopy: (directory, expectedSha256, confirmed) =>
    command('cloud_restore_copy', { directory, expectedSha256, confirmed }),
  cloudBackupDetect: () => command('cloud_backup_detect'),
  cloudBackupSetup: (rootId, folder, acknowledged) =>
    command('cloud_backup_setup', { rootId, folder, acknowledged }),
  cloudBackupRun: (requestId) => command('cloud_backup_run', { requestId }),
  cloudBackupStatus: () => command('cloud_backup_status'),
  cloudBackupRecheck: () => command('cloud_backup_recheck'),
  cloudBackupSetSchedule: (schedule) =>
    command('cloud_backup_set_schedule', { schedule }),
  cloudBackupOnClose: () => command('cloud_backup_on_close'),
  cloudBackupConfirm: (name) => command('cloud_backup_confirm', { name }),
  createManualBackup: (destination) =>
    command('create_manual_backup', { destination }),
  previewBackup: (backupDirectory) =>
    command('preview_backup', { backupDirectory }),
  restoreBackupCopy: (backupDirectory, expectedSha256, confirmed) =>
    command('restore_backup_copy', {
      backupDirectory,
      expectedSha256,
      confirmed,
    }),
  openRestoredCopy: (directory) => command('open_restored_copy', { directory }),
  selectLegacyBackup: () => command('select_legacy_backup'),
  previewLegacyImport: (input) => command('preview_legacy_import', { input }),
  importLegacy: (input) => command('import_legacy', { input }),
  legacyArchive: (filter) => command('legacy_archive', { filter }),
  listOpeningReceivables: (partyId) =>
    command('list_opening_receivables', { partyId }),
  correctOpeningReceivable: (input) =>
    command('correct_opening_receivable', { input }),
  bootstrap: () => command('bootstrap'),
  saveBusiness: (input) => command('save_business', { input }),
  createParty: (input) => command('create_party', { input }),
  updatePartyCity: (input) => command('update_party_city', { input }),
  updateParty: (input) => command('update_party', { input }),
  updateItem: (input) => command('update_item', { input }),
  createItem: (input) => command('create_item', { input }),
  partyInvoiceHistory: (partyId) =>
    command('party_invoice_history', { partyId }),
  itemRateHistory: (partyId, itemId) =>
    command('item_rate_history', { partyId, itemId }),
  itemSalesTrace: (filter) => command('item_sales_trace', { filter }),
  saveOpeningStock: (input) => command('save_opening_stock', { input }),
  adjustStock: (input) => command('adjust_stock', { input }),
  saveStockCount: (input) => command('save_stock_count', { input }),
  fixCost: (input) => command('fix_cost', { input }),
  itemCosts: () => command('item_costs'),
  saveItemCosts: (input) => command('save_item_costs', { input }),
  previewCostFill: (input) => command('preview_cost_fill', { input }),
  fillCosts: (input) => command('fill_costs', { input }),
  listStockCorrections: (filter) =>
    command('list_stock_corrections', { filter }),
  itemStock: () => command('item_stock'),
  itemStockMovements: (filter) => command('item_stock_movements', { filter }),
  invoiceStockWarnings: (invoiceId) =>
    command('invoice_stock_warnings', { invoiceId }),
  previewPurchase: (input) => command('preview_purchase', { input }),
  previewPurchaseNumber: (billDate) =>
    command('preview_purchase_number', { billDate }),
  createPurchase: (input) => command('create_purchase', { input }),
  amendPurchase: (input) => command('amend_purchase', { input }),
  cancelPurchase: (input) => command('cancel_purchase', { input }),
  movePurchaseToBin: (input) => command('move_purchase_to_bin', { input }),
  getPurchase: (id) => command('get_purchase', { id }),
  listPurchases: (filter) => command('list_purchases', { filter }),
  itemPurchaseRates: (itemId) => command('item_purchase_rates', { itemId }),
  savePurchaseDraft: (input) => command('save_purchase_draft', { input }),
  purchaseDraft: () => command('purchase_draft'),
  clearPurchaseDraft: () => command('clear_purchase_draft'),
  createOpeningPayable: (input) => command('create_opening_payable', { input }),
  correctOpeningPayable: (input) =>
    command('correct_opening_payable', { input }),
  listOpeningPayables: (supplierId) =>
    command('list_opening_payables', { supplierId }),
  createPaymentOut: (input) => command('create_payment_out', { input }),
  reversePaymentOut: (input) => command('reverse_payment_out', { input }),
  getPaymentOut: (id) => command('get_payment_out', { id }),
  listPaymentsOut: (filter) => command('list_payments_out', { filter }),
  supplierToPay: (supplierId) => command('supplier_to_pay', { supplierId }),
  partyDueTotal: (partyIds) => command('party_due_total', { partyIds }),
  supplierOpenBills: (supplierId) =>
    command('supplier_open_bills', { supplierId }),
  supplierStatement: (filter) => command('supplier_statement', { filter }),
  stockSummary: (filter) => command('stock_summary', { filter }),
  itemStockLedger: (filter) => command('item_stock_ledger', { filter }),
  purchaseReport: (filter) => command('purchase_report', { filter }),
  paymentOutReport: (filter) => command('payment_out_report', { filter }),
  payablesReport: (filter) => command('payables_report', { filter }),
  stockPurchaseOverview: () => command('stock_purchase_overview'),
  profitReport: (filter) => command('profit_report', { filter }),
  invoiceProfit: (invoiceId) => command('invoice_profit', { invoiceId }),
  listPlannerLines: (today) => command('list_planner_lines', { today }),
  addPlannerLine: (input) => command('add_planner_line', { input }),
  changePlannerLine: (id, text) => command('change_planner_line', { id, text }),
  tickPlannerLine: (id, doneOn) => command('tick_planner_line', { id, doneOn }),
  deletePlannerLine: (id) => command('delete_planner_line', { id }),
  lastRate: (partyId, itemId) => command('last_rate', { partyId, itemId }),
  previewInvoice: (input) => command('preview_invoice', { input }),
  createInvoice: (input) => command('create_invoice', { input }),
  getInvoice: (id) => command('get_invoice', { id }),
  saveDraft: (input) => command('save_draft', { input }),
  clearDraft: () => command('clear_draft'),
  health: () => command('health'),
  createPayment: (input) => command('create_payment', { input }),
  listPayments: (filter) => command('list_payments', { filter }),
  reversePayment: (input) => command('reverse_payment', { input }),
  moveInvoiceToBin: (input) => command('move_invoice_to_bin', { input }),
  movePaymentToBin: (input) => command('move_payment_to_bin', { input }),
  listRecycleBinEntries: (filter) =>
    command('list_recycle_bin_entries', { filter }),
  amendInvoice: (input) => command('amend_invoice', { input }),
  cancelInvoice: (input) => command('cancel_invoice', { input }),
  invoiceHistory: (id) => command('invoice_history', { id }),
  financialReport: (filter) => command('financial_report', { filter }),
  periodSales: (filter) => command('period_sales', { filter }),
  reorderOpportunities: (filter) =>
    command('reorder_opportunities', { filter }),
  dashboard: (period, comparison = null) =>
    command('dashboard', { period, comparison }),
  getPreferences: () => command('get_preferences'),
  savePreferences: (input) => command('save_preferences', { input }),
  homeOrder: () => command('get_home_order'),
  saveHomeOrder: (order) => command('save_home_order', { order }),
  selectBackupFolder: (purpose) => command('select_backup_folder', { purpose }),
  createBackupIn: (parentDirectory) =>
    command('create_backup_in', { parentDirectory }),
  restoreBackupIn: (backupDirectory, parentDirectory, confirmation) =>
    command('restore_backup_in', {
      backupDirectory,
      parentDirectory,
      confirmation,
    }),
  createBackup: (destinationDirectory) =>
    command('create_backup', { destinationDirectory }),
  validateBackup: (backupDirectory) =>
    command('validate_backup', { backupDirectory }),
  restoreBackup: (backupDirectory, destinationDirectory, confirmation) =>
    command('restore_backup', {
      backupDirectory,
      destinationDirectory,
      confirmation,
    }),
};

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App api={api} />
  </React.StrictMode>,
);
