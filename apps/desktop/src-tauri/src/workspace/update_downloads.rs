//! Observe desktop CSV downloads after the renderer hands them to WebView2.
use super::update_jobs::JobGate;
use tauri::{Emitter, WebviewWindow};
use webview2_com::{
    take_pwstr, DownloadStartingEventHandler,
    Microsoft::Web::WebView2::Win32::{
        ICoreWebView2Settings3, ICoreWebView2_4, COREWEBVIEW2_DOWNLOAD_STATE,
        COREWEBVIEW2_DOWNLOAD_STATE_COMPLETED, COREWEBVIEW2_DOWNLOAD_STATE_INTERRUPTED,
    },
    StateChangedEventHandler,
};
use windows_core::Interface;

pub(crate) fn track(window: &WebviewWindow, gate: JobGate) {
    // If dispatch or registration fails, preparation stays disabled.
    let app = window.clone();
    let _ = window.with_webview(move |webview| {
        let ready = (|| -> windows_core::Result<()> {
            unsafe {
                let view = webview.controller().CoreWebView2()?;
                let settings = view.Settings()?;
                // Built-in browser printing bypasses the app's tracked controls.
                settings.SetAreDefaultContextMenusEnabled(false)?;
                settings
                    .cast::<ICoreWebView2Settings3>()?
                    .SetAreBrowserAcceleratorKeysEnabled(false)?;
                let downloads = gate.clone();
                let handler = DownloadStartingEventHandler::create(Box::new(move |_, args| {
                    let Some(args) = args else {
                        downloads.set_print_tracking(false);
                        return Ok(());
                    };
                    let Ok(job) = downloads.enter_print() else {
                        return args.SetCancel(true).inspect_err(|_| {
                            downloads.set_print_tracking(false);
                        });
                    };
                    let observe = || {
                        let operation = args.DownloadOperation()?;
                        let mut uri = windows_core::PWSTR::null();
                        operation.Uri(&mut uri)?;
                        let uri = take_pwstr(uri);
                        let mut lease = Some(job);
                        let tracking = downloads.clone();
                        let completed = StateChangedEventHandler::create(Box::new(move |op, _| {
                            let Some(op) = op else {
                                tracking.set_print_tracking(false);
                                return Ok(());
                            };
                            let terminal = (|| {
                                let mut state = COREWEBVIEW2_DOWNLOAD_STATE::default();
                                op.State(&mut state)?;
                                let mut can_resume = windows_core::BOOL::default();
                                if state == COREWEBVIEW2_DOWNLOAD_STATE_INTERRUPTED {
                                    op.CanResume(&mut can_resume)?;
                                }
                                Ok::<_, windows_core::Error>(
                                    state == COREWEBVIEW2_DOWNLOAD_STATE_COMPLETED
                                        || (state == COREWEBVIEW2_DOWNLOAD_STATE_INTERRUPTED
                                            && !can_resume.as_bool()),
                                )
                            })();
                            match terminal {
                                Ok(true) => {
                                    lease.take();
                                }
                                Ok(false) => {}
                                Err(_) => tracking.set_print_tracking(false),
                            }
                            Ok(())
                        }));
                        operation.add_StateChanged(&completed, &mut 0)?;
                        // Release renderer admission only after native ownership.
                        let _ = app.emit("update-csv-started", uri);
                        Ok::<_, windows_core::Error>(())
                    };
                    if observe().is_err() {
                        downloads.set_print_tracking(false);
                        args.SetCancel(true)?;
                    }
                    Ok(())
                }));
                view.cast::<ICoreWebView2_4>()?
                    .add_DownloadStarting(&handler, &mut 0)
            }
        })()
        .is_ok();
        gate.set_print_tracking(ready);
    });
}
