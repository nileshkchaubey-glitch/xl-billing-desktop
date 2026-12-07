//! Windows acceptance support only. This module is excluded from owner builds.
//! It prints the current, real WebView2 document; it never launches a browser or
//! grants the renderer a filesystem API.
use std::{fs::OpenOptions, sync::mpsc, time::Duration};

use tauri::{Manager, WebviewWindow};
use webview2_com::{
    Microsoft::Web::WebView2::Win32::{ICoreWebView2Environment6, ICoreWebView2_7},
    PrintToPdfCompletedHandler,
};
use windows_core::{Interface, PCWSTR};

fn validate_file_name(file_name: &str) -> Result<(), String> {
    let stem = file_name
        .strip_suffix(".pdf")
        .ok_or("Acceptance PDF filename must end in .pdf")?;
    if !stem.starts_with("invoice-")
        || stem.len() > 96
        || !stem
            .bytes()
            .all(|character| character.is_ascii_alphanumeric() || character == b'-')
    {
        return Err(
            "Acceptance PDF filename must be invoice- followed by ASCII letters, digits or hyphens"
                .into(),
        );
    }
    Ok(())
}

pub async fn print_to_pdf(
    window: WebviewWindow,
    paper: String,
    file_name: String,
    tracking: impl Send + 'static,
) -> Result<String, String> {
    validate_file_name(&file_name)?;
    let (width_mm, height_mm) = match paper.as_str() {
        "A4" => (210.0, 297.0),
        "A5" => (148.0, 210.0),
        _ => return Err("Acceptance paper must be A4 or A5".into()),
    };
    let directory = window
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?
        .join("acceptance-prints");
    std::fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
    let output = directory.join(file_name);
    // Atomically reserve our own empty output. Existing files, including links,
    // cannot be overwritten by this command. WebView2 replaces this reservation.
    drop(
        OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&output)
            .map_err(|error| format!("Cannot reserve acceptance PDF: {error}"))?,
    );
    let output_path = output.to_string_lossy().into_owned();
    let print_path = output_path.clone();
    let (sender, receiver) = mpsc::channel::<Result<(), String>>();

    window
        .with_webview(move |webview| {
            // COM objects and callbacks remain on the WebView2 UI thread. Only
            // a plain result crosses the channel to a blocking worker below.
            let setup = (|| -> windows_core::Result<()> {
                unsafe {
                    let view = webview
                        .controller()
                        .CoreWebView2()?
                        .cast::<ICoreWebView2_7>()?;
                    let environment = webview.environment().cast::<ICoreWebView2Environment6>()?;
                    let settings = environment.CreatePrintSettings()?;
                    settings.SetPageWidth(width_mm / 25.4)?;
                    settings.SetPageHeight(height_mm / 25.4)?;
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
                            let result = status.map_err(|error| error.to_string()).and_then(|()| {
                                if successful {
                                    Ok(())
                                } else {
                                    Err("WebView2 PrintToPdf reported failure".into())
                                }
                            });
                            let _ = completed.send(result);
                            Ok(())
                        }));
                    let wide_path = print_path.encode_utf16().chain(Some(0)).collect::<Vec<_>>();
                    view.PrintToPdf(PCWSTR(wide_path.as_ptr()), &settings, &handler)?;
                }
                Ok(())
            })();
            if let Err(error) = setup {
                let _ = sender.send(Err(format!("WebView2 PrintToPdf setup: {error}")));
            }
        })
        .map_err(|error| error.to_string())?;

    // Never block the GUI message pump: WebView2 delivers completion there.
    tauri::async_runtime::spawn_blocking(move || {
        receiver
            .recv_timeout(Duration::from_secs(60))
            .map_err(|error| format!("WebView2 PrintToPdf completion: {error}"))?
    })
    .await
    .map_err(|error| error.to_string())??;
    let bytes = std::fs::read(&output).map_err(|error| error.to_string())?;
    if !bytes.starts_with(b"%PDF-") || bytes.len() < 1000 {
        return Err("WebView2 output is not a nonempty PDF".into());
    }
    Ok(output_path)
}

#[cfg(test)]
mod tests {
    use super::validate_file_name;

    #[test]
    fn acceptance_export_cannot_choose_a_path_or_device_name() {
        assert!(validate_file_name("invoice-40-lines-a5-001.pdf").is_ok());
        for invalid in [
            "../invoice-1.pdf",
            "C:\\invoice-1.pdf",
            "invoice-1/escape.pdf",
            "invoice-1\\escape.pdf",
            "invoice-1.pdf:other",
            "CON.pdf",
            "invoice-1.PDF",
            "invoice-1.pdf ",
        ] {
            assert!(validate_file_name(invalid).is_err(), "{invalid}");
        }
    }
}
