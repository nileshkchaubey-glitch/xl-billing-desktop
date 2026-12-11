//! Native Windows-only, offline PDF export of the currently rendered print document.
//! Financial data always comes from the existing saved React invoice/receipt/report
//! views; rendering uses the same WebView2/CSS as Windows Print to PDF.
use serde::Serialize;
use std::{
    fs::{self, File, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc, Mutex,
    },
    time::Duration,
};
use tauri::{Manager, WebviewWindow};
use tauri_plugin_dialog::DialogExt;
use uuid::Uuid;
#[cfg(windows)]
use webview2_com::{
    Microsoft::Web::WebView2::Win32::{ICoreWebView2Environment6, ICoreWebView2_7},
    PrintToPdfCompletedHandler,
};
#[cfg(windows)]
use windows_core::{Interface, PCWSTR};

#[derive(Default)]
pub struct PdfExportState {
    busy: AtomicBool,
    last_file: Mutex<Option<PathBuf>>,
}

pub(crate) struct BusyGuard<'a>(&'a AtomicBool);
impl Drop for BusyGuard<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::Release);
    }
}

#[cfg(all(windows, feature = "test-support", feature = "update-transport"))]
impl PdfExportState {
    pub(crate) fn reserve_update_preview(&self) -> Option<BusyGuard<'_>> {
        self.busy
            .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
            .ok()?;
        Some(BusyGuard(&self.busy))
    }
}

struct TemporaryPdf(PathBuf);
impl Drop for TemporaryPdf {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfExportResult {
    pub path: String,
    pub file_name: String,
}

pub fn check_filename(name: &str, kind: &str) -> Result<(), String> {
    match kind {
        "INVOICE" | "RECEIPT" | "STATEMENT" => {}
        _ => return Err("PDF export type is not supported".into()),
    }
    let stem = name
        .strip_suffix(".pdf")
        .ok_or("PDF name must end with .pdf")?;
    if stem.is_empty()
        || stem.len() > 90
        || !stem
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_')
        || stem.ends_with('-')
    {
        return Err("Choose a safe PDF name (letters, numbers, hyphens or underscores)".into());
    }
    // Device names are unsafe even with .pdf extension.
    let upper = stem.to_ascii_uppercase();
    let is_port_name = upper.len() == 4
        && (upper.starts_with("COM") || upper.starts_with("LPT"))
        && matches!(upper.as_bytes()[3], b'1'..=b'9');
    if matches!(upper.as_str(), "CON" | "PRN" | "AUX" | "NUL") || is_port_name {
        return Err("Reserved Windows PDF filename".into());
    }
    Ok(())
}

fn validate_target(path: &Path) -> Result<(), String> {
    if !path.is_absolute()
        || !path
            .extension()
            .is_some_and(|v| v.eq_ignore_ascii_case("pdf"))
    {
        return Err("Choose an absolute .pdf file path".into());
    }
    if fs::symlink_metadata(path).is_ok() {
        return Err("This file already exists. Choose a different name; existing PDFs are never overwritten.".into());
    }
    // An inaccessible destination must not be treated as an absent file.
    if let Err(e) = fs::symlink_metadata(path) {
        if e.kind() != std::io::ErrorKind::NotFound {
            return Err(format!("Cannot safely check destination: {e}"));
        }
    }
    Ok(())
}

fn validate_pdf(file: &Path) -> Result<(), String> {
    let data = fs::read(file).map_err(|e| format!("Cannot read generated PDF: {e}"))?;
    if data.len() < 1000
        || data.len() > 100 * 1024 * 1024
        || !data.starts_with(b"%PDF-")
        || !data[data.len().saturating_sub(2048)..]
            .windows(5)
            .any(|b| b == b"%%EOF")
    {
        return Err("PDF generation returned an invalid or oversized document".into());
    }
    Ok(())
}

fn copy_new_only(temp: &Path, dest: &Path) -> Result<(), String> {
    validate_target(dest)?;
    let mut src = File::open(temp).map_err(|e| format!("Cannot open PDF: {e}"))?;
    let mut target = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(dest)
        .map_err(|e| format!("Cannot create new PDF without overwriting: {e}"))?;
    let result = std::io::copy(&mut src, &mut target)
        .and_then(|_| target.flush())
        .and_then(|_| target.sync_all());
    drop(target);
    if let Err(e) = result {
        let _ = fs::remove_file(dest);
        return Err(format!("Unable to finish PDF export: {e}"));
    }
    Ok(())
}

#[cfg(windows)]
async fn render_visible_pdf(
    window: WebviewWindow,
    output: &Path,
    tracking: impl Send + 'static,
) -> Result<(), String> {
    let path = output.to_string_lossy().into_owned();
    let (sender, receiver) = mpsc::channel::<Result<(), String>>();
    window
        .with_webview(move |webview| {
            let init = (|| -> windows_core::Result<()> {
                unsafe {
                    let controller = webview
                        .controller()
                        .CoreWebView2()?
                        .cast::<ICoreWebView2_7>()?;
                    let environment = webview.environment().cast::<ICoreWebView2Environment6>()?;
                    let settings = environment.CreatePrintSettings()?;
                    // The billing product's single supported paper size is A5 portrait.
                    settings.SetPageWidth(148.0 / 25.4)?;
                    settings.SetPageHeight(210.0 / 25.4)?;
                    settings.SetMarginTop(10.0 / 25.4)?;
                    settings.SetMarginBottom(10.0 / 25.4)?;
                    settings.SetMarginLeft(10.0 / 25.4)?;
                    settings.SetMarginRight(10.0 / 25.4)?;
                    settings.SetShouldPrintBackgrounds(true)?;
                    settings.SetShouldPrintHeaderAndFooter(false)?;
                    let completed = sender.clone();
                    let mut tracking = Some(tracking);
                    let handler =
                        PrintToPdfCompletedHandler::create(Box::new(move |status, successful| {
                            tracking.take();
                            let result = status.map_err(|e| e.to_string()).and_then(|()| {
                                if successful {
                                    Ok(())
                                } else {
                                    Err("WebView2 PrintToPdf failed".into())
                                }
                            });
                            let _ = completed.send(result);
                            Ok(())
                        }));
                    let path_utf16 = path.encode_utf16().chain(Some(0)).collect::<Vec<_>>();
                    controller.PrintToPdf(PCWSTR(path_utf16.as_ptr()), &settings, &handler)?;
                }
                Ok(())
            })();
            if let Err(e) = init {
                let _ = sender.send(Err(format!("PDF setup failed: {e}")));
            }
        })
        .map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        receiver
            .recv_timeout(Duration::from_secs(60))
            .map_err(|_| "PDF generation timed out; try again".to_string())?
    })
    .await
    .map_err(|_| "PDF worker was interrupted".to_string())?
}

// Keep the native Windows adapter explicit. Non-Windows desktop targets
// do not silently fall back to HTML downloads.
#[cfg(not(windows))]
async fn render_visible_pdf(
    _window: WebviewWindow,
    _output: &Path,
    _tracking: impl Send + 'static,
) -> Result<(), String> {
    Err("Direct PDF export requires the Windows desktop application".into())
}

pub async fn export(
    window: WebviewWindow,
    state: &PdfExportState,
    kind: String,
    file_name: String,
    tracking: impl Clone + Send + 'static,
) -> Result<Option<PdfExportResult>, String> {
    check_filename(&file_name, &kind)?;
    if state
        .busy
        .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
        .is_err()
    {
        return Err("Another PDF is being exported".into());
    }
    let _busy = BusyGuard(&state.busy);
    let choose = window.clone();
    let default_name = file_name.clone();
    let selected = tauri::async_runtime::spawn_blocking(move || {
        choose
            .dialog()
            .file()
            .set_parent(&choose)
            .set_title("Save XL Billing PDF")
            .set_file_name(&default_name)
            .add_filter("PDF document", &["pdf"])
            .blocking_save_file()
            .map(|v| {
                v.into_path()
                    .map_err(|_| "Choose a local PDF file".to_string())
            })
            .transpose()
    })
    .await
    .map_err(|_| "PDF save dialog interrupted".to_string())??;
    let Some(dest) = selected else {
        return Ok(None);
    };
    validate_target(&dest)?;
    let folder = window
        .path()
        .app_cache_dir()
        .map_err(|e| e.to_string())?
        .join("pdf-export-work");
    fs::create_dir_all(&folder)
        .map_err(|e| format!("Cannot prepare private PDF workspace: {e}"))?;
    let tmp = folder.join(format!(
        "{}-{}.pdf",
        kind.to_ascii_lowercase(),
        Uuid::new_v4()
    ));
    // Reserve a unique path so WebView2 cannot replace someone else's file.
    drop(
        OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&tmp)
            .map_err(|e| format!("Cannot reserve private PDF output: {e}"))?,
    );
    let _temp = TemporaryPdf(tmp.clone());
    render_visible_pdf(window, &tmp, tracking.clone()).await?;
    validate_pdf(&tmp)?;
    copy_new_only(&tmp, &dest)?;
    *state
        .last_file
        .lock()
        .map_err(|_| "Cannot remember saved PDF location")? = Some(dest.clone());
    Ok(Some(PdfExportResult {
        file_name: dest
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned(),
        path: dest.to_string_lossy().into_owned(),
    }))
}

pub fn reveal_last_saved(state: &PdfExportState) -> Result<(), String> {
    let file = state
        .last_file
        .lock()
        .map_err(|_| "Saved PDF location unavailable")?
        .clone()
        .ok_or("No PDF exported in this session")?;
    if !file.is_file() {
        return Err("Saved PDF has been moved or deleted".into());
    }
    #[cfg(windows)]
    {
        // No shell invocation or file content upload; Explorer selects the saved file.
        std::process::Command::new("explorer.exe")
            .arg(format!("/select,{}", file.display()))
            .spawn()
            .map_err(|e| format!("Cannot open PDF folder: {e}"))?;
        Ok(())
    }
    #[cfg(not(windows))]
    {
        Err("Reveal PDF requires Windows".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn refuses_traversal_device_names_and_invalid_types() {
        assert!(check_filename("invoice-XL-000004.pdf", "INVOICE").is_ok());
        for name in [
            "../bill.pdf",
            r"C:\bill.pdf",
            "bill.exe",
            "CON.pdf",
            "LPT9.pdf",
            "COM3.pdf",
            "invoice.1.pdf",
            "invoice test.pdf",
            "bill.pdf:metadata",
        ] {
            assert!(check_filename(name, "INVOICE").is_err(), "{name}");
        }
        assert!(check_filename("test.pdf", "UNKNOWN").is_err());
    }
    #[test]
    fn never_overwrites_or_accepts_a_symlink_destination() {
        let root = tempfile::tempdir().unwrap();
        let src = root.path().join("source.pdf");
        fs::write(
            &src,
            [b"%PDF-".as_slice(), &vec![b'X'; 1100], b"%%EOF"].concat(),
        )
        .unwrap();
        let dest = root.path().join("done.pdf");
        copy_new_only(&src, &dest).unwrap();
        assert_eq!(fs::read(&dest).unwrap(), fs::read(&src).unwrap());
        assert!(copy_new_only(&src, &dest).is_err());
        assert_eq!(fs::read(&dest).unwrap(), fs::read(&src).unwrap());
    }
    #[test]
    fn verifies_header_footer_and_valid_length() {
        let root = tempfile::tempdir().unwrap();
        let file = root.path().join("test.pdf");
        fs::write(
            &file,
            [b"%PDF-".as_slice(), &vec![b'X'; 1024], b"%%EOF"].concat(),
        )
        .unwrap();
        assert!(validate_pdf(&file).is_ok());
        fs::write(&file, b"%PDF-invalid").unwrap();
        assert!(validate_pdf(&file).is_err());
    }
}
