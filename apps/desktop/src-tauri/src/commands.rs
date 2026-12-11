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
    #[cfg(all(windows, feature = "test-support", feature = "update-transport"))]
    let job = db.update_jobs.enter()?;
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(all(windows, feature = "test-support", feature = "update-transport"))]
        let _job = job;
        db.with_backend_at(generation, operation)
    })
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
    #[cfg(feature = "update-transport")]
    let tracking = window.state::<Arc<Workspace>>().update_jobs.enter_print()?;
    #[cfg(not(feature = "update-transport"))]
    let tracking = ();
    crate::printing_acceptance::print_to_pdf(window, paper, file_name, tracking).await
}

async fn cloud_task<T: Send + 'static>(
    workspace: Arc<Workspace>,
    action: impl FnOnce(CloudService<'_>) -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    let generation = workspace.generation();
    #[cfg(all(windows, feature = "test-support", feature = "update-transport"))]
    let job = workspace.update_jobs.enter()?;
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(all(windows, feature = "test-support", feature = "update-transport"))]
        let _job = job;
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
    #[cfg(all(windows, feature = "test-support", feature = "update-transport"))]
    let job = workspace.update_jobs.enter()?;
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(all(windows, feature = "test-support", feature = "update-transport"))]
        let _job = job;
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
    #[cfg(all(windows, feature = "test-support", feature = "update-transport"))]
    let Ok(_job) = workspace.update_jobs.enter() else {
        return;
    };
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
    #[cfg(all(windows, feature = "test-support", feature = "update-transport"))]
    let job = workspace.update_jobs.enter()?;
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(all(windows, feature = "test-support", feature = "update-transport"))]
        let _job = job;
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
    #[cfg(all(windows, feature = "test-support", feature = "update-transport"))]
    {
        let app = window.app_handle().clone();
        let tracking = Arc::new(app.state::<Arc<Workspace>>().update_jobs.enter_print()?);
        tauri::async_runtime::spawn(async move {
            pdf_export::export(
                window,
                app.state::<PdfExportState>().inner(),
                kind,
                file_name,
                tracking,
            )
            .await
        })
        .await
        .map_err(|_| "PDF export interrupted".to_string())?
    }
    #[cfg(not(all(windows, feature = "test-support", feature = "update-transport")))]
    {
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
}

#[tauri::command]
async fn reveal_last_pdf(state: State<'_, PdfExportState>) -> Result<(), String> {
    pdf_export::reveal_last_saved(state.inner())
}

#[cfg(all(windows, feature = "test-support", feature = "update-transport"))]
use crate::update_preflight::{offer_preview::OfferPreview, offer_session::DisplayOffer};

#[cfg(all(windows, feature = "test-support", feature = "update-transport"))]
#[tauri::command]
fn begin_update_activity(
    workspace: State<'_, Arc<Workspace>>,
    activity: crate::workspace::update_jobs::Activity,
) -> Result<String, String> {
    workspace
        .update_jobs
        .begin_activity(activity)
        .map(|id| id.to_string())
}

#[cfg(all(windows, feature = "test-support", feature = "update-transport"))]
#[tauri::command]
fn end_update_activity(workspace: State<'_, Arc<Workspace>>, id: String) -> Result<(), String> {
    workspace
        .update_jobs
        .end_activity(uuid::Uuid::parse_str(&id).map_err(|_| "Invalid activity")?)
}

#[cfg(all(windows, feature = "test-support", feature = "update-transport"))]
#[tauri::command]
fn check_update_preview(preview: State<'_, Arc<OfferPreview>>) -> Result<DisplayOffer, String> {
    preview.check()
}
#[cfg(all(windows, feature = "test-support", feature = "update-transport"))]
#[tauri::command]
fn dismiss_update_preview(
    preview: State<'_, Arc<OfferPreview>>,
    offer_id: String,
) -> Result<(), String> {
    preview.dismiss(&offer_id)
}
#[cfg(all(windows, feature = "test-support", feature = "update-transport"))]
#[tauri::command]
async fn confirm_update_preview(
    app: tauri::AppHandle,
    preview: State<'_, Arc<OfferPreview>>,
    offer_id: String,
    coordinated_renderer: bool,
) -> Result<(), String> {
    if !coordinated_renderer {
        return Err("Update coordination is unavailable.".into());
    }
    let preview = Arc::clone(preview.inner());
    tauri::async_runtime::spawn_blocking(move || {
        preview.confirm(&offer_id, app.state::<PdfExportState>().inner())
    })
    .await
    .map_err(|_| "Update preview interrupted".to_string())?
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
            #[cfg(all(windows, feature = "update-transport"))]
            let db = Backend::open_owned(path).map_err(std::io::Error::other)?;
            #[cfg(not(all(windows, feature = "update-transport")))]
            let db = Backend::open(path).map_err(std::io::Error::other)?;
            let db = Arc::new(Workspace::new(db, selection));
            let startup_db = Arc::clone(&db);
            #[cfg(all(windows, feature = "test-support", feature = "update-transport"))]
            if let Some(window) = app.get_webview_window("main").filter(|_| _synthetic) {
                crate::workspace::update_downloads::track(&window, db.update_jobs.clone());
            }
            #[cfg(all(windows, feature = "test-support", feature = "update-transport"))]
            app.manage(Arc::new(OfferPreview::new(_synthetic, Arc::clone(&db))));
            app.manage(db);
            // Synthetic sessions must not change the Windows user's credentials
            // or write a migration marker in the normal app-data directory.
            #[cfg(windows)]
            if let Some(local_data) = app.path().app_local_data_dir().ok().filter(|_| !_synthetic) {
                std::thread::spawn(move || crate::legacy_credential_cleanup::run(&local_data));
            }
            // Startup snapshots can wait for SQLite or disk; keep the event loop free.
            // The service records its outcome for the Settings health display.
            #[cfg(all(windows, feature = "test-support", feature = "update-transport"))]
            let startup_job = startup_db
                .update_jobs
                .enter()
                .map_err(std::io::Error::other)?;
            std::thread::spawn(move || {
                #[cfg(all(windows, feature = "test-support", feature = "update-transport"))]
                {
                    let _job = startup_job;
                    let _ = startup_db.with_backend(|db| db.create_startup_backup());
                }
                #[cfg(not(all(windows, feature = "test-support", feature = "update-transport")))]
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
        #[cfg(all(windows, feature = "test-support", feature = "update-transport"))]
        begin_update_activity,
        #[cfg(all(windows, feature = "test-support", feature = "update-transport"))]
        end_update_activity,
        #[cfg(all(windows, feature = "test-support", feature = "update-transport"))]
        check_update_preview,
        #[cfg(all(windows, feature = "test-support", feature = "update-transport"))]
        confirm_update_preview,
        #[cfg(all(windows, feature = "test-support", feature = "update-transport"))]
        dismiss_update_preview,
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
