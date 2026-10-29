//! Narrow IPC boundary. SQLite work runs off the native event loop, including
//! lock waits and snapshot operations; the Backend still serializes transactions.
#[cfg(all(
    windows,
    any(feature = "test-support", feature = "manual-drive-backup")
))]
use crate::drive_backup::{self, DriveBackupResult};
#[cfg(all(
    windows,
    any(feature = "test-support", feature = "manual-drive-backup")
))]
use crate::google_drive_auth::{DriveConnection, DriveDisconnect, DriveStatus};
use crate::pdf_export::{self, PdfExportResult, PdfExportState};
use crate::workspace::Workspace;
use crate::{
    application::{
        backups::{BackupManifest, BackupPreview, BackupResult, BackupStatus},
        item_sales::ItemSalesRanking,
        master_batch::{MasterBatchApplied, MasterBatchPlan, MasterBatchRequest},
        Backend,
    },
    contracts::*,
};
use std::sync::Arc;
use tauri::{Manager, State};
use tauri_plugin_dialog::DialogExt;

#[cfg(all(
    windows,
    any(feature = "test-support", feature = "manual-drive-backup")
))]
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
#[cfg(all(
    windows,
    any(feature = "test-support", feature = "manual-drive-backup")
))]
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
        crate::drive_restore::restore(
            backend,
            std::path::Path::new(&archive),
            &cache,
            &passphrase,
            confirmed,
        )
    })
    .await
}

#[cfg(all(
    windows,
    any(feature = "test-support", feature = "manual-drive-backup")
))]
#[tauri::command]
async fn google_drive_backup(
    app: tauri::AppHandle,
    db: State<'_, Arc<Workspace>>,
    auth: State<'_, Arc<DriveConnection>>,
    passphrase: String,
    confirmed: bool,
) -> Result<DriveBackupResult, String> {
    let workspace = Arc::clone(db.inner());
    let credentials = Arc::clone(auth.inner());
    tauri::async_runtime::spawn_blocking(move || {
        drive_backup::create(app, workspace, credentials, passphrase, confirmed)
    })
    .await
    .map_err(|_| "Encrypted Drive backup task was interrupted".to_string())?
}
#[cfg(all(
    windows,
    any(feature = "test-support", feature = "manual-drive-backup")
))]
#[tauri::command]
async fn google_drive_status(
    state: State<'_, Arc<DriveConnection>>,
) -> Result<DriveStatus, String> {
    let drive = Arc::clone(state.inner());
    tauri::async_runtime::spawn_blocking(move || drive.status())
        .await
        .map_err(|_| "Google status interrupted".to_string())?
}
#[cfg(all(
    windows,
    any(feature = "test-support", feature = "manual-drive-backup")
))]
#[tauri::command]
async fn google_drive_connect(
    state: State<'_, Arc<DriveConnection>>,
    client_id: String,
    client_secret: String,
) -> Result<DriveStatus, String> {
    let drive = Arc::clone(state.inner());
    tauri::async_runtime::spawn_blocking(move || drive.connect(client_id, client_secret))
        .await
        .map_err(|_| "Google connection interrupted".to_string())?
}
#[cfg(all(
    windows,
    any(feature = "test-support", feature = "manual-drive-backup")
))]
#[tauri::command]
async fn google_drive_check(state: State<'_, Arc<DriveConnection>>) -> Result<DriveStatus, String> {
    let drive = Arc::clone(state.inner());
    tauri::async_runtime::spawn_blocking(move || drive.check())
        .await
        .map_err(|_| "Google verification interrupted".to_string())?
}
#[cfg(all(
    windows,
    any(feature = "test-support", feature = "manual-drive-backup")
))]
#[tauri::command]
async fn google_drive_disconnect(
    state: State<'_, Arc<DriveConnection>>,
) -> Result<DriveDisconnect, String> {
    let drive = Arc::clone(state.inner());
    tauri::async_runtime::spawn_blocking(move || drive.disconnect())
        .await
        .map_err(|_| "Google disconnect interrupted".to_string())?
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
async fn select_legacy_backup(window: tauri::WebviewWindow) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        window
            .dialog()
            .file()
            .set_parent(&window)
            .set_title("Choose XL Billing private JSON backup")
            .add_filter("XL Billing JSON backup", &["json"])
            .blocking_pick_file()
            .map(|p| {
                p.into_path()
                    .map_err(|_| "Choose a local JSON file".to_string())
                    .and_then(|p| {
                        p.into_os_string()
                            .into_string()
                            .map_err(|_| "Backup path cannot be represented".into())
                    })
            })
            .transpose()
    })
    .await
    .map_err(|_| {
        "File selection was interrupted. Retry or enter the file path manually.".to_string()
    })?
}
#[tauri::command]
async fn preview_legacy_import(
    db: State<'_, Arc<Workspace>>,
    input: LegacyPreviewInput,
) -> Result<LegacyImportPreview, String> {
    database_task(Arc::clone(db.inner()), move |db| {
        db.preview_legacy_import(input)
    })
    .await
}
#[tauri::command]
async fn import_legacy(
    app: tauri::AppHandle,
    db: State<'_, Arc<Workspace>>,
    input: LegacyImportInput,
) -> Result<LegacyImportResult, String> {
    let default_directory = app
        .path()
        .app_data_dir()
        .map_err(|_| "Cannot locate workspace selection folder")?;
    let selection =
        crate::profile::selection_directory(default_directory, std::env::args_os().skip(1))?;
    database_task(Arc::clone(db.inner()), move |db| {
        let mut result = db.import_legacy(input)?;
        crate::profile::activate_imported_profile(
            &selection,
            std::path::Path::new(&result.directory),
        )?;
        result.executable_path = std::env::current_exe()
            .ok()
            .and_then(|p| p.into_os_string().into_string().ok());
        Ok(result)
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
    crate::printing_acceptance::print_to_pdf(window, paper, file_name).await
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
    state: State<'_, PdfExportState>,
    kind: String,
    file_name: String,
) -> Result<Option<PdfExportResult>, String> {
    pdf_export::export(window, state.inner(), kind, file_name).await
}

#[tauri::command]
async fn reveal_last_pdf(state: State<'_, PdfExportState>) -> Result<(), String> {
    pdf_export::reveal_last_saved(state.inner())
}

pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            app.manage(PdfExportState::default());
            #[cfg(all(
                windows,
                any(feature = "test-support", feature = "manual-drive-backup")
            ))]
            app.manage(Arc::new(DriveConnection::default()));
            let path = crate::profile::database_path(
                app.path().app_data_dir()?,
                std::env::args_os().skip(1),
            )
            .map_err(std::io::Error::other)?;
            let db = Backend::open(path).map_err(std::io::Error::other)?;
            let selection = crate::profile::selection_directory(
                app.path().app_data_dir()?,
                std::env::args_os().skip(1),
            )
            .map_err(std::io::Error::other)?;
            let db = Arc::new(Workspace::new(db, selection));
            let startup_db = Arc::clone(&db);
            app.manage(db);
            // Startup snapshots can wait for SQLite or disk; keep the event loop free.
            // The service records its outcome for the Settings health display.
            std::thread::spawn(move || {
                let _ = startup_db.with_backend(|db| db.create_startup_backup());
            });
            Ok(())
        });
    let builder = builder.invoke_handler(tauri::generate_handler![
        #[cfg(all(
            windows,
            any(feature = "test-support", feature = "manual-drive-backup")
        ))]
        select_encrypted_backup,
        #[cfg(all(
            windows,
            any(feature = "test-support", feature = "manual-drive-backup")
        ))]
        restore_encrypted_backup,
        #[cfg(all(
            windows,
            any(feature = "test-support", feature = "manual-drive-backup")
        ))]
        google_drive_backup,
        #[cfg(all(
            windows,
            any(feature = "test-support", feature = "manual-drive-backup")
        ))]
        google_drive_status,
        #[cfg(all(
            windows,
            any(feature = "test-support", feature = "manual-drive-backup")
        ))]
        google_drive_connect,
        #[cfg(all(
            windows,
            any(feature = "test-support", feature = "manual-drive-backup")
        ))]
        google_drive_check,
        #[cfg(all(
            windows,
            any(feature = "test-support", feature = "manual-drive-backup")
        ))]
        google_drive_disconnect,
        export_visible_pdf,
        reveal_last_pdf,
        get_invoice_numbering,
        set_invoice_numbering,
        preview_invoice_number,
        select_legacy_backup,
        preview_legacy_import,
        import_legacy,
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
        create_item,
        last_rate,
        party_invoice_history,
        item_rate_history,
        preview_invoice,
        create_invoice,
        get_invoice,
        save_draft,
        clear_draft,
        health,
        create_payment,
        list_payments,
        reverse_payment,
        amend_invoice,
        cancel_invoice,
        invoice_history,
        financial_report,
        dashboard,
        get_preferences,
        save_preferences,
        select_backup_folder,
        backup_status,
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
