//! Narrow IPC boundary. SQLite work runs off the native event loop, including
//! lock waits and snapshot operations; the Backend still serializes transactions.
use crate::pdf_export::{self, PdfExportResult, PdfExportState};
use crate::workspace::Workspace;
use crate::{
    application::{
        backups::{BackupManifest, BackupPreview, BackupResult, BackupStatus},
        cloud_backup::{CloudBackupStatus, CloudRoot, CloudSchedule, CloudService, SyncProbe},
        cloud_restore::{self, CloudRestoreRequests, Listing},
        cross_sell::{CrossSellFilter, CrossSellReport},
        customer_value::{CustomerValueFilter, CustomerValueReport},
        demand_trends::{DemandTrendsFilter, DemandTrendsReport},
        item_sales::ItemSalesRanking,
        master_batch::{MasterBatchApplied, MasterBatchPlan, MasterBatchRequest},
        period_sales::{PeriodSalesFilter, PeriodSalesReport},
        reorder::{ReorderFilter, ReorderReport},
        sales_analytics::{PartyItemSalesDetailPage, PartyItemSalesFilter, PartyItemSalesPage},
        Backend,
    },
    contracts::*,
    infrastructure::cloud_sync_windows::NativeSyncProbe,
};
use std::{path::PathBuf, sync::Arc};
use tauri::{Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;

#[cfg(windows)]
#[tauri::command]
async fn select_encrypted_backup(window: tauri::WebviewWindow) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        window
            .dialog()
            .file()
            .set_parent(&window)
            .set_title("Restore encrypted XL Billing backup")
            .add_filter("Encrypted XL Billing backup", &["xlbenc"])
            .blocking_pick_file()
            .map(|p| {
                p.into_path()
                    .map_err(|_| "Choose a local encrypted backup".to_string())
                    .and_then(|p| {
                        p.into_os_string()
                            .into_string()
                            .map_err(|_| "Backup path cannot be represented".into())
                    })
            })
            .transpose()
    })
    .await
    .map_err(|_| "Backup selection interrupted".to_string())?
}
#[cfg(windows)]
#[tauri::command]
async fn restore_encrypted_backup(
    app: tauri::AppHandle,
    db: State<'_, Arc<Workspace>>,
    archive: String,
    passphrase: String,
    confirmed: bool,
) -> Result<BackupResult, String> {
    let default_directory = app
        .path()
        .app_data_dir()
        .map_err(|_| "Private recovery cache unavailable")?;
    let cache =
        crate::profile::selection_directory(default_directory, std::env::args_os().skip(1))?
            .join("recovery-cache");
    database_task(Arc::clone(db.inner()), move |backend| {
        crate::encrypted_backup_restore::restore(
            backend,
            std::path::Path::new(&archive),
            &cache,
            &passphrase,
            confirmed,
        )
    })
    .await
}

#[tauri::command]
async fn get_invoice_numbering(
    db: State<'_, Arc<Workspace>>,
) -> Result<InvoiceNumberingConfiguration, String> {
    database_task(Arc::clone(db.inner()), move |db| db.get_invoice_numbering()).await
}

#[tauri::command]
async fn set_invoice_numbering(
    db: State<'_, Arc<Workspace>>,
    input: InvoiceNumberingConfiguration,
) -> Result<InvoiceNumberingConfiguration, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.set_invoice_numbering(input)
    })
    .await
}

#[tauri::command]
async fn preview_invoice_number(
    db: State<'_, Arc<Workspace>>,
    invoice_date: String,
    mode: Option<InvoiceNumberingMode>,
) -> Result<InvoiceNumberPreview, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.preview_invoice_number(&invoice_date, mode)
    })
    .await
}

#[tauri::command]
async fn legacy_archive(
    db: State<'_, Arc<Workspace>>,
    filter: LegacyArchiveFilter,
) -> Result<LegacyArchivePage, String> {
    database_task(Arc::clone(db.inner()), move |db| db.legacy_archive(filter)).await
}
#[tauri::command]
async fn list_opening_receivables(
    db: State<'_, Arc<Workspace>>,
    party_id: Option<String>,
) -> Result<Vec<OpeningReceivable>, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.list_opening_receivables(party_id)
    })
    .await
}
#[tauri::command]
async fn correct_opening_receivable(
    db: State<'_, Arc<Workspace>>,
    input: OpeningCorrectionInput,
) -> Result<OpeningReceivable, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.correct_opening_receivable(input)
    })
    .await
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
enum BackupFolderPurpose {
    BackupDestination,
    ExistingBackup,
    RestoreDestination,
}

#[tauri::command]
async fn select_backup_folder(
    window: tauri::WebviewWindow,
    purpose: BackupFolderPurpose,
) -> Result<Option<String>, String> {
    let title = match purpose {
        BackupFolderPurpose::BackupDestination => "Choose backup destination folder",
        BackupFolderPurpose::ExistingBackup => "Choose existing XL Billing backup",
        BackupFolderPurpose::RestoreDestination => "Choose restored test profile destination",
    };
    tauri::async_runtime::spawn_blocking(move || {
        window
            .dialog()
            .file()
            .set_parent(&window)
            .set_title(title)
            .blocking_pick_folder()
            .map(|path| {
                path.into_path()
                    .map_err(|_| "Choose a local folder, not a remote document".to_string())
                    .and_then(|path| {
                        path.into_os_string().into_string().map_err(|_| {
                            "This folder name cannot be represented; choose another folder".into()
                        })
                    })
            })
            .transpose()
    })
    .await
    .map_err(|_| {
        "Folder selection was interrupted. Try again or enter the path manually.".to_string()
    })?
}

fn recovery_instructions(mut result: BackupResult) -> BackupResult {
    result.executable_path = std::env::current_exe()
        .ok()
        .and_then(|path| path.into_os_string().into_string().ok());
    result
}

#[tauri::command]
async fn create_backup_in(
    db: State<'_, Arc<Workspace>>,
    parent_directory: String,
) -> Result<BackupResult, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.create_backup_in(parent_directory)
    })
    .await
}

#[tauri::command]
async fn restore_backup_in(
    db: State<'_, Arc<Workspace>>,
    backup_directory: String,
    parent_directory: String,
    confirmation: String,
) -> Result<BackupResult, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.restore_backup_in(backup_directory, parent_directory, confirmation)
            .map(recovery_instructions)
    })
    .await
}

async fn database_task<T: Send + 'static>(
    db: Arc<Workspace>,
    operation: impl FnOnce(&Backend) -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    let generation = db.generation();
    tauri::async_runtime::spawn_blocking(move || db.with_backend_at(generation, operation))
        .await
        .map_err(|_| {
            "Database task was interrupted. Restart the application before retrying.".to_string()
        })?
}

#[tauri::command]
async fn bootstrap(db: State<'_, Arc<Workspace>>) -> Result<Bootstrap, String> {
    database_task(Arc::clone(db.inner()), move |db| db.bootstrap()).await
}

#[tauri::command]
async fn save_business(
    db: State<'_, Arc<Workspace>>,
    input: BusinessInput,
) -> Result<Business, String> {
    database_task(Arc::clone(db.inner()), move |db| db.save_business(input)).await
}

#[tauri::command]
async fn create_party(db: State<'_, Arc<Workspace>>, input: PartyInput) -> Result<Party, String> {
    database_task(Arc::clone(db.inner()), move |db| db.create_party(input)).await
}

#[tauri::command]
async fn update_party_city(
    db: State<'_, Arc<Workspace>>,
    input: PartyCityInput,
) -> Result<Party, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.update_party_city(input)
    })
    .await
}
#[tauri::command]
async fn update_party(
    db: State<'_, Arc<Workspace>>,
    input: PartyUpdateInput,
) -> Result<Party, String> {
    database_task(Arc::clone(db.inner()), move |db| db.update_party(input)).await
}
#[tauri::command]
async fn update_item(
    db: State<'_, Arc<Workspace>>,
    input: ItemUpdateInput,
) -> Result<Item, String> {
    database_task(Arc::clone(db.inner()), move |db| db.update_item(input)).await
}
#[tauri::command]
async fn prepare_master_batch(
    db: State<'_, Arc<Workspace>>,
    input: MasterBatchRequest,
) -> Result<MasterBatchPlan, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.prepare_master_batch(input)
    })
    .await
}

#[tauri::command]
async fn apply_master_batch(
    db: State<'_, Arc<Workspace>>,
    plan: MasterBatchPlan,
    confirmed: bool,
) -> Result<MasterBatchApplied, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.apply_master_batch(plan, confirmed)
    })
    .await
}

#[tauri::command]
async fn party_item_sales_details(
    db: State<'_, Arc<Workspace>>,
    filter: PartyItemSalesFilter,
) -> Result<PartyItemSalesDetailPage, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.party_item_sales_details(filter)
    })
    .await
}

#[tauri::command]
async fn party_item_sales(
    db: State<'_, Arc<Workspace>>,
    filter: PartyItemSalesFilter,
) -> Result<PartyItemSalesPage, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.party_item_sales(filter)
    })
    .await
}

#[tauri::command]
async fn top_selling_items(
    db: State<'_, Arc<Workspace>>,
    through: String,
) -> Result<ItemSalesRanking, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.top_selling_items(through)
    })
    .await
}

#[tauri::command]
async fn create_item(db: State<'_, Arc<Workspace>>, input: ItemInput) -> Result<Item, String> {
    database_task(Arc::clone(db.inner()), move |db| db.create_item(input)).await
}

#[tauri::command]
async fn last_rate(
    db: State<'_, Arc<Workspace>>,
    party_id: String,
    item_id: String,
) -> Result<Option<String>, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.last_rate(&party_id, &item_id)
    })
    .await
}

#[tauri::command]
async fn party_invoice_history(
    db: State<'_, Arc<Workspace>>,
    party_id: String,
) -> Result<PartyInvoiceHistory, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.party_invoice_history(&party_id)
    })
    .await
}
#[tauri::command]
async fn item_rate_history(
    db: State<'_, Arc<Workspace>>,
    party_id: String,
    item_id: String,
) -> Result<Vec<ItemRateHistory>, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.item_rate_history(&party_id, &item_id)
    })
    .await
}

#[tauri::command]
async fn item_sales_trace(
    db: State<'_, Arc<Workspace>>,
    filter: ItemSalesTraceFilter,
) -> Result<ItemSalesTracePage, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.item_sales_trace(filter)
    })
    .await
}

#[tauri::command]
async fn save_opening_stock(
    db: State<'_, Arc<Workspace>>,
    input: OpeningStockInput,
) -> Result<StockCorrection, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.save_opening_stock(input)
    })
    .await
}

#[tauri::command]
async fn adjust_stock(
    db: State<'_, Arc<Workspace>>,
    input: StockAdjustInput,
) -> Result<StockCorrection, String> {
    database_task(Arc::clone(db.inner()), move |db| db.adjust_stock(input)).await
}

#[tauri::command]
async fn save_stock_count(
    db: State<'_, Arc<Workspace>>,
    input: StockCountInput,
) -> Result<StockCorrection, String> {
    database_task(Arc::clone(db.inner()), move |db| db.save_stock_count(input)).await
}

#[tauri::command]
async fn fix_cost(
    db: State<'_, Arc<Workspace>>,
    input: FixCostInput,
) -> Result<StockCorrection, String> {
    database_task(Arc::clone(db.inner()), move |db| db.fix_cost(input)).await
}

#[tauri::command]
async fn item_costs(db: State<'_, Arc<Workspace>>) -> Result<ItemCostList, String> {
    database_task(Arc::clone(db.inner()), move |db| db.item_costs()).await
}

#[tauri::command]
async fn save_item_costs(
    db: State<'_, Arc<Workspace>>,
    input: ItemCostsInput,
) -> Result<ItemCostsSaved, String> {
    database_task(Arc::clone(db.inner()), move |db| db.save_item_costs(input)).await
}

#[tauri::command]
async fn preview_cost_fill(
    db: State<'_, Arc<Workspace>>,
    input: CostFillInput,
) -> Result<CostFillResult, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.preview_cost_fill(input)
    })
    .await
}

#[tauri::command]
async fn fill_costs(
    db: State<'_, Arc<Workspace>>,
    input: SaveCostFillInput,
) -> Result<CostFillResult, String> {
    database_task(Arc::clone(db.inner()), move |db| db.fill_costs(input)).await
}

#[tauri::command]
async fn list_stock_corrections(
    db: State<'_, Arc<Workspace>>,
    filter: StockCorrectionFilter,
) -> Result<StockCorrectionPage, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.list_stock_corrections(filter)
    })
    .await
}

#[tauri::command]
async fn preview_purchase(
    db: State<'_, Arc<Workspace>>,
    input: PurchaseInput,
) -> Result<PurchaseTotals, String> {
    database_task(Arc::clone(db.inner()), move |db| db.preview_purchase(input)).await
}

#[tauri::command]
async fn preview_purchase_number(
    db: State<'_, Arc<Workspace>>,
    bill_date: String,
) -> Result<String, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.preview_purchase_number(&bill_date)
    })
    .await
}

#[tauri::command]
async fn create_purchase(
    db: State<'_, Arc<Workspace>>,
    input: PurchaseInput,
) -> Result<PurchaseBill, String> {
    database_task(Arc::clone(db.inner()), move |db| db.create_purchase(input)).await
}

#[tauri::command]
async fn amend_purchase(
    db: State<'_, Arc<Workspace>>,
    input: AmendPurchaseInput,
) -> Result<PurchaseBill, String> {
    database_task(Arc::clone(db.inner()), move |db| db.amend_purchase(input)).await
}

#[tauri::command]
async fn cancel_purchase(
    db: State<'_, Arc<Workspace>>,
    input: CancelPurchaseInput,
) -> Result<PurchaseBill, String> {
    database_task(Arc::clone(db.inner()), move |db| db.cancel_purchase(input)).await
}

#[tauri::command]
async fn move_purchase_to_bin(
    db: State<'_, Arc<Workspace>>,
    input: MovePurchaseToBinInput,
) -> Result<PurchaseBinEntry, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.move_purchase_to_bin(input)
    })
    .await
}

#[tauri::command]
async fn get_purchase(db: State<'_, Arc<Workspace>>, id: String) -> Result<PurchaseDetail, String> {
    database_task(Arc::clone(db.inner()), move |db| db.get_purchase(&id)).await
}

#[tauri::command]
async fn list_purchases(
    db: State<'_, Arc<Workspace>>,
    filter: PurchaseFilter,
) -> Result<PurchasePage, String> {
    database_task(Arc::clone(db.inner()), move |db| db.list_purchases(filter)).await
}

#[tauri::command]
async fn item_purchase_rates(
    db: State<'_, Arc<Workspace>>,
    item_id: String,
) -> Result<ItemPurchaseRates, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.item_purchase_rates(&item_id)
    })
    .await
}

#[tauri::command]
async fn save_purchase_draft(
    db: State<'_, Arc<Workspace>>,
    input: PurchaseInput,
) -> Result<(), String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.save_purchase_draft(input)
    })
    .await
}

#[tauri::command]
async fn purchase_draft(db: State<'_, Arc<Workspace>>) -> Result<Option<PurchaseInput>, String> {
    database_task(Arc::clone(db.inner()), move |db| db.purchase_draft()).await
}

#[tauri::command]
async fn clear_purchase_draft(db: State<'_, Arc<Workspace>>) -> Result<(), String> {
    database_task(Arc::clone(db.inner()), move |db| db.clear_purchase_draft()).await
}

#[tauri::command]
async fn create_opening_payable(
    db: State<'_, Arc<Workspace>>,
    input: OpeningPayableInput,
) -> Result<OpeningPayable, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.create_opening_payable(input)
    })
    .await
}

#[tauri::command]
async fn correct_opening_payable(
    db: State<'_, Arc<Workspace>>,
    input: OpeningPayableCorrectionInput,
) -> Result<OpeningPayable, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.correct_opening_payable(input)
    })
    .await
}

#[tauri::command]
async fn list_opening_payables(
    db: State<'_, Arc<Workspace>>,
    supplier_id: Option<String>,
) -> Result<Vec<OpeningPayable>, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.list_opening_payables(supplier_id)
    })
    .await
}

#[tauri::command]
async fn create_payment_out(
    db: State<'_, Arc<Workspace>>,
    input: SupplierPaymentInput,
) -> Result<SupplierPayment, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.create_payment_out(input)
    })
    .await
}

#[tauri::command]
async fn reverse_payment_out(
    db: State<'_, Arc<Workspace>>,
    input: ReversePaymentOutInput,
) -> Result<SupplierPaymentDetail, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.reverse_payment_out(input)
    })
    .await
}

#[tauri::command]
async fn get_payment_out(
    db: State<'_, Arc<Workspace>>,
    id: String,
) -> Result<SupplierPaymentDetail, String> {
    database_task(Arc::clone(db.inner()), move |db| db.get_payment_out(&id)).await
}

#[tauri::command]
async fn list_payments_out(
    db: State<'_, Arc<Workspace>>,
    filter: SupplierPaymentFilter,
) -> Result<SupplierPaymentPage, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.list_payments_out(filter)
    })
    .await
}

#[tauri::command]
async fn supplier_to_pay(
    db: State<'_, Arc<Workspace>>,
    supplier_id: String,
) -> Result<SupplierToPay, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.supplier_to_pay(&supplier_id)
    })
    .await
}

#[tauri::command]
async fn party_due_total(
    db: State<'_, Arc<Workspace>>,
    party_ids: Vec<String>,
) -> Result<PartyDueTotal, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.party_due_total(&party_ids)
    })
    .await
}

#[tauri::command]
async fn stock_summary(
    db: State<'_, Arc<Workspace>>,
    filter: StockSummaryFilter,
) -> Result<StockSummary, String> {
    database_task(Arc::clone(db.inner()), move |db| db.stock_summary(filter)).await
}

#[tauri::command]
async fn item_stock_ledger(
    db: State<'_, Arc<Workspace>>,
    filter: ItemStockLedgerFilter,
) -> Result<ItemStockLedger, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.item_stock_ledger(filter)
    })
    .await
}

#[tauri::command]
async fn purchase_report(
    db: State<'_, Arc<Workspace>>,
    filter: PurchaseReportFilter,
) -> Result<PurchaseReport, String> {
    database_task(Arc::clone(db.inner()), move |db| db.purchase_report(filter)).await
}

#[tauri::command]
async fn payment_out_report(
    db: State<'_, Arc<Workspace>>,
    filter: PaymentOutReportFilter,
) -> Result<PaymentOutReport, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.payment_out_report(filter)
    })
    .await
}

#[tauri::command]
async fn payables_report(
    db: State<'_, Arc<Workspace>>,
    filter: PayablesFilter,
) -> Result<PayablesReport, String> {
    database_task(Arc::clone(db.inner()), move |db| db.payables_report(filter)).await
}

#[tauri::command]
async fn stock_purchase_overview(
    db: State<'_, Arc<Workspace>>,
) -> Result<StockPurchaseOverview, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.stock_purchase_overview()
    })
    .await
}

#[tauri::command]
async fn profit_report(
    db: State<'_, Arc<Workspace>>,
    filter: ProfitFilter,
) -> Result<ProfitReport, String> {
    database_task(Arc::clone(db.inner()), move |db| db.profit_report(filter)).await
}

#[tauri::command]
async fn invoice_profit(
    db: State<'_, Arc<Workspace>>,
    invoice_id: String,
) -> Result<InvoiceProfit, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.invoice_profit(&invoice_id)
    })
    .await
}

#[tauri::command]
async fn list_planner_lines(
    db: State<'_, Arc<Workspace>>,
    today: String,
) -> Result<Vec<PlannerLine>, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.list_planner_lines(&today)
    })
    .await
}

#[tauri::command]
async fn add_planner_line(
    db: State<'_, Arc<Workspace>>,
    input: PlannerLineInput,
) -> Result<PlannerLine, String> {
    database_task(Arc::clone(db.inner()), move |db| db.add_planner_line(input)).await
}

#[tauri::command]
async fn change_planner_line(
    db: State<'_, Arc<Workspace>>,
    id: String,
    text: String,
) -> Result<PlannerLine, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.change_planner_line(&id, &text)
    })
    .await
}

#[tauri::command]
async fn tick_planner_line(
    db: State<'_, Arc<Workspace>>,
    id: String,
    done_on: Option<String>,
) -> Result<PlannerLine, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.tick_planner_line(&id, done_on)
    })
    .await
}

#[tauri::command]
async fn delete_planner_line(db: State<'_, Arc<Workspace>>, id: String) -> Result<(), String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.delete_planner_line(&id)
    })
    .await
}

#[tauri::command]
async fn supplier_open_bills(
    db: State<'_, Arc<Workspace>>,
    supplier_id: String,
) -> Result<Vec<SupplierDue>, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.supplier_open_bills(&supplier_id)
    })
    .await
}

#[tauri::command]
async fn supplier_statement(
    db: State<'_, Arc<Workspace>>,
    filter: SupplierStatementFilter,
) -> Result<SupplierStatement, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.supplier_statement(filter)
    })
    .await
}

#[tauri::command]
async fn item_stock(db: State<'_, Arc<Workspace>>) -> Result<ItemStockList, String> {
    database_task(Arc::clone(db.inner()), move |db| db.item_stock()).await
}

#[tauri::command]
async fn item_stock_movements(
    db: State<'_, Arc<Workspace>>,
    filter: StockMovementFilter,
) -> Result<StockMovementPage, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.item_stock_movements(filter)
    })
    .await
}

#[tauri::command]
async fn invoice_stock_warnings(
    db: State<'_, Arc<Workspace>>,
    invoice_id: String,
) -> Result<Vec<StockWarning>, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.invoice_stock_warnings(&invoice_id)
    })
    .await
}

#[tauri::command]
async fn preview_invoice(
    db: State<'_, Arc<Workspace>>,
    input: InvoiceInput,
) -> Result<Totals, String> {
    database_task(Arc::clone(db.inner()), move |db| db.preview_invoice(input)).await
}

#[tauri::command]
async fn create_invoice(
    db: State<'_, Arc<Workspace>>,
    input: InvoiceInput,
) -> Result<Invoice, String> {
    database_task(Arc::clone(db.inner()), move |db| db.create_invoice(input)).await
}

#[tauri::command]
async fn get_invoice(db: State<'_, Arc<Workspace>>, id: String) -> Result<Invoice, String> {
    database_task(Arc::clone(db.inner()), move |db| db.get_invoice(&id)).await
}

#[tauri::command]
async fn save_draft(db: State<'_, Arc<Workspace>>, input: InvoiceInput) -> Result<(), String> {
    database_task(Arc::clone(db.inner()), move |db| db.save_draft(input)).await
}

#[tauri::command]
async fn clear_draft(db: State<'_, Arc<Workspace>>) -> Result<(), String> {
    database_task(Arc::clone(db.inner()), move |db| db.clear_draft()).await
}

#[tauri::command]
async fn health(db: State<'_, Arc<Workspace>>) -> Result<Health, String> {
    database_task(Arc::clone(db.inner()), move |db| db.health()).await
}

#[tauri::command]
async fn create_payment(
    db: State<'_, Arc<Workspace>>,
    input: PaymentInput,
) -> Result<Payment, String> {
    database_task(Arc::clone(db.inner()), move |db| db.create_payment(input)).await
}

#[tauri::command]
async fn list_payments(
    db: State<'_, Arc<Workspace>>,
    filter: ListFilter,
) -> Result<PaymentPage, String> {
    database_task(Arc::clone(db.inner()), move |db| db.list_payments(filter)).await
}

#[tauri::command]
async fn move_invoice_to_bin(
    db: State<'_, Arc<Workspace>>,
    input: MoveInvoiceToBinInput,
) -> Result<RecycleBinEntry, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.move_invoice_to_bin(input)
    })
    .await
}
#[tauri::command]
async fn move_payment_to_bin(
    db: State<'_, Arc<Workspace>>,
    input: MovePaymentToBinInput,
) -> Result<RecycleBinEntry, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.move_payment_to_bin(input)
    })
    .await
}
#[tauri::command]
async fn list_recycle_bin_entries(
    db: State<'_, Arc<Workspace>>,
    filter: RecycleBinFilter,
) -> Result<Vec<RecycleBinEntry>, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.list_recycle_bin_entries(filter)
    })
    .await
}
#[tauri::command]
async fn reverse_payment(
    db: State<'_, Arc<Workspace>>,
    input: ReversePaymentInput,
) -> Result<Payment, String> {
    database_task(Arc::clone(db.inner()), move |db| db.reverse_payment(input)).await
}

#[tauri::command]
async fn amend_invoice(
    db: State<'_, Arc<Workspace>>,
    input: AmendInvoiceInput,
) -> Result<Invoice, String> {
    database_task(Arc::clone(db.inner()), move |db| db.amend_invoice(input)).await
}

#[tauri::command]
async fn cancel_invoice(
    db: State<'_, Arc<Workspace>>,
    input: CancelInvoiceInput,
) -> Result<Invoice, String> {
    database_task(Arc::clone(db.inner()), move |db| db.cancel_invoice(input)).await
}

#[tauri::command]
async fn invoice_history(
    db: State<'_, Arc<Workspace>>,
    id: String,
) -> Result<Vec<InvoiceRevision>, String> {
    database_task(Arc::clone(db.inner()), move |db| db.invoice_history(&id)).await
}

#[tauri::command]
async fn reorder_opportunities(
    db: State<'_, Arc<Workspace>>,
    filter: ReorderFilter,
) -> Result<ReorderReport, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.reorder_opportunities(filter)
    })
    .await
}

#[tauri::command]
async fn period_sales(
    db: State<'_, Arc<Workspace>>,
    filter: PeriodSalesFilter,
) -> Result<PeriodSalesReport, String> {
    database_task(Arc::clone(db.inner()), move |db| db.period_sales(filter)).await
}

#[tauri::command]
async fn cross_sell(
    db: State<'_, Arc<Workspace>>,
    filter: CrossSellFilter,
) -> Result<CrossSellReport, String> {
    database_task(Arc::clone(db.inner()), move |db| db.cross_sell(filter)).await
}

#[tauri::command]
async fn demand_trends(
    db: State<'_, Arc<Workspace>>,
    filter: DemandTrendsFilter,
) -> Result<DemandTrendsReport, String> {
    database_task(Arc::clone(db.inner()), move |db| db.demand_trends(filter)).await
}

#[tauri::command]
async fn customer_value(
    db: State<'_, Arc<Workspace>>,
    filter: CustomerValueFilter,
) -> Result<CustomerValueReport, String> {
    database_task(Arc::clone(db.inner()), move |db| db.customer_value(filter)).await
}

#[tauri::command]
async fn financial_report(
    db: State<'_, Arc<Workspace>>,
    filter: ReportFilter,
) -> Result<FinancialReport, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.financial_report(filter)
    })
    .await
}

#[tauri::command]
async fn dashboard(
    db: State<'_, Arc<Workspace>>,
    period: DashboardPeriod,
    comparison: Option<DashboardPeriod>,
) -> Result<DashboardProjection, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.dashboard(period, comparison)
    })
    .await
}

#[tauri::command]
async fn get_preferences(db: State<'_, Arc<Workspace>>) -> Result<WorkspacePreferences, String> {
    database_task(Arc::clone(db.inner()), move |db| db.get_preferences()).await
}

#[tauri::command]
async fn save_preferences(
    db: State<'_, Arc<Workspace>>,
    input: WorkspacePreferences,
) -> Result<WorkspacePreferences, String> {
    database_task(Arc::clone(db.inner()), move |db| db.save_preferences(input)).await
}

/// The folder of this PC; a synthetic session keeps its own beside its data.
struct ThisPcFolder(Option<std::path::PathBuf>);

#[tauri::command]
fn get_word_size(folder: State<'_, ThisPcFolder>) -> Option<String> {
    crate::word_size::read(folder.0.as_deref()?)
}

#[tauri::command]
fn save_word_size(folder: State<'_, ThisPcFolder>, size: String) -> Result<(), String> {
    let directory = folder
        .0
        .as_deref()
        .ok_or("The size could not be saved on this PC. Try again.")?;
    crate::word_size::write(directory, &size)
}

#[tauri::command]
fn get_home_order(folder: State<'_, ThisPcFolder>) -> Vec<String> {
    folder
        .0
        .as_deref()
        .map(crate::home_order::read)
        .unwrap_or_default()
}

#[tauri::command]
fn save_home_order(folder: State<'_, ThisPcFolder>, order: Vec<String>) -> Result<(), String> {
    let directory = folder
        .0
        .as_deref()
        .ok_or("The order of Home stays only until you close the app.")?;
    crate::home_order::write(directory, &order)
}

#[tauri::command]
async fn create_backup(
    db: State<'_, Arc<Workspace>>,
    destination_directory: String,
) -> Result<BackupResult, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.create_backup(destination_directory)
    })
    .await
}

#[tauri::command]
async fn validate_backup(
    db: State<'_, Arc<Workspace>>,
    backup_directory: String,
) -> Result<BackupManifest, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.validate_backup(backup_directory)
    })
    .await
}

#[tauri::command]
async fn restore_backup(
    db: State<'_, Arc<Workspace>>,
    backup_directory: String,
    destination_directory: String,
    confirmation: String,
) -> Result<BackupResult, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.restore_backup(backup_directory, destination_directory, confirmation)
            .map(recovery_instructions)
    })
    .await
}

#[cfg(all(windows, feature = "test-support"))]
#[tauri::command]
async fn acceptance_print_to_pdf(
    window: tauri::WebviewWindow,
    paper: String,
    file_name: String,
) -> Result<String, String> {
    let tracking = ();
    crate::printing_acceptance::print_to_pdf(window, paper, file_name, tracking).await
}

async fn cloud_task<T: Send + 'static>(
    workspace: Arc<Workspace>,
    action: impl FnOnce(CloudService<'_>) -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    let generation = workspace.generation();
    tauri::async_runtime::spawn_blocking(move || {
        let context = workspace.cloud_context(generation)?;
        let result = action(CloudService::new(&NativeSyncProbe, &context))?;
        if workspace.generation() != generation {
            return Err("Workspace changed. Reload before retrying this operation.".into());
        }
        Ok(result)
    })
    .await
    .map_err(|_| "Cloud backup task was interrupted.".to_string())?
}

#[tauri::command]
async fn cloud_restore_list(workspace: State<'_, Arc<Workspace>>) -> Result<Listing, String> {
    cloud_task(Arc::clone(workspace.inner()), |cloud| {
        let roots = NativeSyncProbe.roots();
        Ok(cloud_restore::list(
            &NativeSyncProbe,
            &roots,
            &cloud.restore_sources(&roots),
        ))
    })
    .await
}

#[tauri::command]
async fn cloud_restore_preview(
    workspace: State<'_, Arc<Workspace>>,
    requests: State<'_, Arc<CloudRestoreRequests>>,
    directory: PathBuf,
    request_id: String,
) -> Result<BackupPreview, String> {
    let id = uuid::Uuid::parse_str(&request_id).map_err(|_| "Invalid restore request.")?;
    let request = requests.inner().start(id)?;
    let workspace = Arc::clone(workspace.inner());
    let generation = workspace.generation();
    tauri::async_runtime::spawn_blocking(move || {
        let context = workspace.cloud_context(generation)?;
        let roots = NativeSyncProbe.roots();
        let sources = CloudService::new(&NativeSyncProbe, &context).restore_sources(&roots);
        let directory =
            cloud_restore::prepare_preview(&NativeSyncProbe, &sources, &directory, || {
                request.check()
            })?;
        let preview =
            workspace.with_backend_at(generation, |backend| backend.preview_backup(directory))?;
        request.check()?;
        Ok(preview)
    })
    .await
    .map_err(|_| "OneDrive backup verification was interrupted.".to_string())?
}

#[tauri::command]
fn cloud_restore_cancel(requests: State<'_, Arc<CloudRestoreRequests>>, request_id: String) {
    if let Ok(id) = uuid::Uuid::parse_str(&request_id) {
        requests.cancel(id);
    }
}

#[tauri::command]
async fn cloud_restore_copy(
    app: tauri::AppHandle,
    workspace: State<'_, Arc<Workspace>>,
    directory: PathBuf,
    expected_sha256: String,
    confirmed: bool,
) -> Result<BackupResult, String> {
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|_| "The local AppData folder is unavailable.")?;
    database_task(Arc::clone(workspace.inner()), move |backend| {
        let context = crate::application::cloud_backup::CloudContext::capture(backend)?;
        let roots = NativeSyncProbe.roots();
        let sources = CloudService::new(&NativeSyncProbe, &context).restore_sources(&roots);
        cloud_restore::create_copy(
            backend,
            &NativeSyncProbe,
            &sources,
            &directory,
            &app_data,
            expected_sha256,
            confirmed,
        )
    })
    .await
}

#[tauri::command]
async fn cloud_backup_detect() -> Result<Vec<CloudRoot>, String> {
    tauri::async_runtime::spawn_blocking(|| NativeSyncProbe.roots())
        .await
        .map_err(|_| "OneDrive detection was interrupted.".to_string())
}

#[tauri::command]
async fn cloud_backup_setup(
    workspace: State<'_, Arc<Workspace>>,
    root_id: String,
    folder: Option<PathBuf>,
    acknowledged: bool,
) -> Result<CloudBackupStatus, String> {
    cloud_task(Arc::clone(workspace.inner()), move |cloud| {
        cloud.setup(&root_id, folder, acknowledged)
    })
    .await
}

#[tauri::command]
async fn cloud_backup_run(
    workspace: State<'_, Arc<Workspace>>,
    request_id: String,
    window: tauri::WebviewWindow,
) -> Result<CloudBackupStatus, String> {
    cloud_task(Arc::clone(workspace.inner()), move |cloud| {
        cloud.run_with(&request_id, |stage| {
            let _ = window.emit("cloud-backup-progress", (&request_id, stage));
        })
    })
    .await
}

#[tauri::command]
async fn cloud_backup_confirm(
    workspace: State<'_, Arc<Workspace>>,
    name: String,
) -> Result<CloudBackupStatus, String> {
    cloud_task(Arc::clone(workspace.inner()), move |cloud| {
        cloud.confirm_seen(&name)
    })
    .await
}

#[tauri::command]
async fn cloud_backup_status(
    workspace: State<'_, Arc<Workspace>>,
) -> Result<CloudBackupStatus, String> {
    cloud_task(Arc::clone(workspace.inner()), |cloud| cloud.status()).await
}

#[tauri::command]
async fn cloud_backup_recheck(
    workspace: State<'_, Arc<Workspace>>,
) -> Result<CloudBackupStatus, String> {
    cloud_backup_status(workspace).await
}

#[tauri::command]
async fn cloud_backup_set_schedule(
    workspace: State<'_, Arc<Workspace>>,
    schedule: CloudSchedule,
) -> Result<CloudBackupStatus, String> {
    cloud_task(Arc::clone(workspace.inner()), move |cloud| {
        cloud.set_schedule(schedule)
    })
    .await
}

#[tauri::command]
async fn cloud_backup_on_close(workspace: State<'_, Arc<Workspace>>) -> Result<(), String> {
    cloud_task(Arc::clone(workspace.inner()), |cloud| {
        cloud.run_due(chrono::Utc::now().timestamp())
    })
    .await
}

#[cfg(windows)]
fn check_cloud_schedule(workspace: &Workspace) {
    if let Ok(context) = workspace.cloud_context(workspace.generation()) {
        let cloud = CloudService::new(&NativeSyncProbe, &context);
        let _ = cloud.run_due(chrono::Utc::now().timestamp());
        let _ = cloud.status();
    }
}

#[tauri::command]
async fn backup_status(db: State<'_, Arc<Workspace>>) -> Result<BackupStatus, String> {
    database_task(Arc::clone(db.inner()), |db| db.backup_status()).await
}
#[tauri::command]
async fn create_manual_backup(
    db: State<'_, Arc<Workspace>>,
    destination: Option<String>,
) -> Result<BackupResult, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.create_manual_backup(destination)
    })
    .await
}
#[tauri::command]
async fn preview_backup(
    db: State<'_, Arc<Workspace>>,
    backup_directory: String,
) -> Result<BackupPreview, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.preview_backup(backup_directory)
    })
    .await
}
#[tauri::command]
async fn restore_backup_copy(
    db: State<'_, Arc<Workspace>>,
    backup_directory: String,
    expected_sha256: String,
    confirmed: bool,
) -> Result<BackupResult, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.restore_backup_copy(backup_directory, expected_sha256, confirmed)
    })
    .await
}
#[tauri::command]
async fn open_restored_copy(
    db: State<'_, Arc<Workspace>>,
    directory: String,
) -> Result<(), String> {
    let workspace = Arc::clone(db.inner());
    tauri::async_runtime::spawn_blocking(move || {
        workspace.open_restored_copy(std::path::Path::new(&directory))
    })
    .await
    .map_err(|_| "Workspace selection interrupted. Restart the app.".to_string())?
}

#[tauri::command]
async fn export_visible_pdf(
    window: tauri::WebviewWindow,
    kind: String,
    file_name: String,
) -> Result<Option<PdfExportResult>, String> {
    let app = window.app_handle().clone();
    pdf_export::export(
        window,
        app.state::<PdfExportState>().inner(),
        kind,
        file_name,
        (),
    )
    .await
}

#[tauri::command]
async fn reveal_last_pdf(state: State<'_, PdfExportState>) -> Result<(), String> {
    pdf_export::reveal_last_saved(state.inner())
}

pub fn run() {
    // Refuse unsupported or malformed profile arguments before Tauri can
    // initialize app data, WebView2, the backend or credential cleanup.
    let explicit = match crate::profile::explicit_profile(std::env::args_os().skip(1)) {
        Ok(explicit) => explicit,
        Err(error) => {
            eprintln!("{error}");
            std::process::exit(2);
        }
    };
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        // Signed app updates; the public key and URL are in tauri.conf.json.
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(move |app| {
            app.manage(PdfExportState::default());
            app.manage(Arc::new(CloudRestoreRequests::default()));
            let (path, selection, _synthetic) =
                crate::profile::startup_profile(app.path().app_data_dir()?, explicit)
                    .map_err(std::io::Error::other)?;
            app.manage(ThisPcFolder(if _synthetic {
                path.parent().map(Into::into)
            } else {
                app.path().app_local_data_dir().ok()
            }));
            let db = Backend::open(path).map_err(std::io::Error::other)?;
            let db = Arc::new(Workspace::new(db, selection));
            let startup_db = Arc::clone(&db);
            app.manage(db);
            // Synthetic sessions must not change the Windows user's credentials
            // or write a migration marker in the normal app-data directory.
            #[cfg(windows)]
            if let Some(local_data) = app.path().app_local_data_dir().ok().filter(|_| !_synthetic) {
                std::thread::spawn(move || crate::legacy_credential_cleanup::run(&local_data));
            }
            // Startup snapshots can wait for SQLite or disk; keep the event loop free.
            // The service records its outcome for the Settings health display.
            std::thread::spawn(move || {
                let _ = startup_db.with_backend(|db| db.create_startup_backup());
                #[cfg(windows)]
                loop {
                    check_cloud_schedule(&startup_db);
                    std::thread::sleep(std::time::Duration::from_secs(60 * 60));
                }
            });
            Ok(())
        });
    let builder = builder.invoke_handler(tauri::generate_handler![
        #[cfg(windows)]
        select_encrypted_backup,
        #[cfg(windows)]
        restore_encrypted_backup,
        export_visible_pdf,
        reveal_last_pdf,
        get_invoice_numbering,
        set_invoice_numbering,
        preview_invoice_number,
        legacy_archive,
        list_opening_receivables,
        correct_opening_receivable,
        bootstrap,
        save_business,
        create_party,
        update_party_city,
        update_party,
        update_item,
        prepare_master_batch,
        apply_master_batch,
        top_selling_items,
        party_item_sales,
        party_item_sales_details,
        create_item,
        last_rate,
        party_invoice_history,
        item_rate_history,
        item_sales_trace,
        save_opening_stock,
        adjust_stock,
        save_stock_count,
        fix_cost,
        item_costs,
        save_item_costs,
        preview_cost_fill,
        fill_costs,
        list_stock_corrections,
        item_stock,
        item_stock_movements,
        invoice_stock_warnings,
        preview_purchase,
        preview_purchase_number,
        create_purchase,
        amend_purchase,
        cancel_purchase,
        move_purchase_to_bin,
        get_purchase,
        list_purchases,
        item_purchase_rates,
        save_purchase_draft,
        purchase_draft,
        clear_purchase_draft,
        create_opening_payable,
        correct_opening_payable,
        list_opening_payables,
        create_payment_out,
        reverse_payment_out,
        get_payment_out,
        list_payments_out,
        supplier_to_pay,
        party_due_total,
        supplier_open_bills,
        supplier_statement,
        stock_summary,
        item_stock_ledger,
        purchase_report,
        payment_out_report,
        payables_report,
        stock_purchase_overview,
        profit_report,
        invoice_profit,
        list_planner_lines,
        add_planner_line,
        change_planner_line,
        tick_planner_line,
        delete_planner_line,
        preview_invoice,
        create_invoice,
        get_invoice,
        save_draft,
        clear_draft,
        health,
        create_payment,
        list_payments,
        reverse_payment,
        move_invoice_to_bin,
        move_payment_to_bin,
        list_recycle_bin_entries,
        amend_invoice,
        cancel_invoice,
        invoice_history,
        financial_report,
        period_sales,
        cross_sell,
        demand_trends,
        customer_value,
        reorder_opportunities,
        dashboard,
        get_preferences,
        save_preferences,
        get_word_size,
        save_word_size,
        get_home_order,
        save_home_order,
        select_backup_folder,
        backup_status,
        cloud_restore_list,
        cloud_restore_preview,
        cloud_restore_cancel,
        cloud_restore_copy,
        cloud_backup_detect,
        cloud_backup_setup,
        cloud_backup_run,
        cloud_backup_confirm,
        cloud_backup_status,
        cloud_backup_recheck,
        cloud_backup_set_schedule,
        cloud_backup_on_close,
        create_manual_backup,
        preview_backup,
        restore_backup_copy,
        open_restored_copy,
        create_backup_in,
        restore_backup_in,
        create_backup,
        validate_backup,
        restore_backup,
        #[cfg(all(windows, feature = "test-support"))]
        acceptance_print_to_pdf
    ]);
    builder
        .run(tauri::generate_context!())
        .expect("XL Billing could not start; check app-data permissions and database health");
}
