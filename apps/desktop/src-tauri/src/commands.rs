//! Narrow IPC boundary. The UI has no SQL or filesystem mutation capability.
use crate::{
    application::Backend,
    contracts::{
        Bootstrap, Business, BusinessInput, Health, Invoice, InvoiceInput, Item, ItemInput, Party,
        PartyInput, Totals,
    },
};
use tauri::{Manager, State};

#[tauri::command]
fn bootstrap(db: State<'_, Backend>) -> Result<Bootstrap, String> {
    db.bootstrap()
}
#[tauri::command]
fn save_business(db: State<'_, Backend>, input: BusinessInput) -> Result<Business, String> {
    db.save_business(input)
}
#[tauri::command]
fn create_party(db: State<'_, Backend>, input: PartyInput) -> Result<Party, String> {
    db.create_party(input)
}
#[tauri::command]
fn create_item(db: State<'_, Backend>, input: ItemInput) -> Result<Item, String> {
    db.create_item(input)
}
#[tauri::command]
fn last_rate(
    db: State<'_, Backend>,
    party_id: String,
    item_id: String,
) -> Result<Option<String>, String> {
    db.last_rate(&party_id, &item_id)
}
#[tauri::command]
fn preview_invoice(db: State<'_, Backend>, input: InvoiceInput) -> Result<Totals, String> {
    db.preview_invoice(input)
}
#[tauri::command]
fn create_invoice(db: State<'_, Backend>, input: InvoiceInput) -> Result<Invoice, String> {
    db.create_invoice(input)
}
#[tauri::command]
fn get_invoice(db: State<'_, Backend>, id: String) -> Result<Invoice, String> {
    db.get_invoice(&id)
}
#[tauri::command]
fn save_draft(db: State<'_, Backend>, input: InvoiceInput) -> Result<(), String> {
    db.save_draft(input)
}
#[tauri::command]
fn clear_draft(db: State<'_, Backend>) -> Result<(), String> {
    db.clear_draft()
}
#[tauri::command]
fn health(db: State<'_, Backend>) -> Result<Health, String> {
    db.health()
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

pub fn run() {
    let builder = tauri::Builder::default().setup(|app| {
        let data = app.path().app_data_dir()?;
        std::fs::create_dir_all(&data)?;
        let db = Backend::open(data.join("xl-billing-test-profile.sqlite3"))
            .map_err(std::io::Error::other)?;
        app.manage(db);
        Ok(())
    });
    #[cfg(not(all(windows, feature = "test-support")))]
    let builder = builder.invoke_handler(tauri::generate_handler![
        bootstrap,
        save_business,
        create_party,
        create_item,
        last_rate,
        preview_invoice,
        create_invoice,
        get_invoice,
        save_draft,
        clear_draft,
        health
    ]);
    #[cfg(all(windows, feature = "test-support"))]
    let builder = builder.invoke_handler(tauri::generate_handler![
        bootstrap,
        save_business,
        create_party,
        create_item,
        last_rate,
        preview_invoice,
        create_invoice,
        get_invoice,
        save_draft,
        clear_draft,
        health,
        acceptance_print_to_pdf
    ]);
    builder
        .run(tauri::generate_context!())
        .expect("XL Billing could not start; check app-data permissions and database health");
}
