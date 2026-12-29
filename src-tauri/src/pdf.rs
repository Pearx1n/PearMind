use std::path::PathBuf;
use tauri::WebviewWindow;
use tokio::sync::oneshot;

#[cfg(target_os = "windows")]
pub async fn export_pdf_to_file(
    window: WebviewWindow,
    out_path: PathBuf,
    landscape: bool,
) -> Result<(), String> {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2Environment6, ICoreWebView2_7, COREWEBVIEW2_PRINT_ORIENTATION_LANDSCAPE,
        COREWEBVIEW2_PRINT_ORIENTATION_PORTRAIT,
    };
    use webview2_com::PrintToPdfCompletedHandler;
    use windows_core::{Interface, HSTRING};

    if let Some(p) = out_path.parent() {
        let _ = std::fs::create_dir_all(p);
    }

    let (tx, rx) = oneshot::channel::<Result<(), String>>();
    let path_str = out_path.to_string_lossy().to_string();

    window
        .with_webview(move |webview| {
            let tx_slot = std::sync::Arc::new(std::sync::Mutex::new(Some(tx)));
            let send_err = |msg: &str| {
                if let Some(s) = tx_slot.lock().unwrap().take() {
                    let _ = s.send(Err(msg.to_string()));
                }
            };

            let env = webview.environment();
            let ctrl = webview.controller();
            unsafe {
                let Ok(env6) = env.cast::<ICoreWebView2Environment6>() else {
                    send_err("ICoreWebView2Environment6 不可用");
                    return;
                };
                let Ok(ps) = env6.CreatePrintSettings() else {
                    send_err("CreatePrintSettings 失败");
                    return;
                };
                let _ = ps.SetShouldPrintBackgrounds(true);
                let _ = ps.SetOrientation(if landscape {
                    COREWEBVIEW2_PRINT_ORIENTATION_LANDSCAPE
                } else {
                    COREWEBVIEW2_PRINT_ORIENTATION_PORTRAIT
                });
                let _ = ps.SetMarginTop(0.25);
                let _ = ps.SetMarginBottom(0.25);
                let _ = ps.SetMarginLeft(0.25);
                let _ = ps.SetMarginRight(0.25);

                let Ok(wv) = ctrl.CoreWebView2() else {
                    send_err("获取 CoreWebView2 失败");
                    return;
                };
                let Ok(wv7) = wv.cast::<ICoreWebView2_7>() else {
                    send_err("ICoreWebView2_7 不可用");
                    return;
                };

                let tx_cb = tx_slot.clone();
                let p_cb = out_path.clone();
                let handler = PrintToPdfCompletedHandler::create(Box::new(move |res, ok| {
                    let out = if let Err(e) = res {
                        Err(e.to_string())
                    } else if !ok || !p_cb.exists() {
                        Err("PrintToPdf 失败".to_string())
                    } else {
                        Ok(())
                    };
                    if let Some(s) = tx_cb.lock().unwrap().take() {
                        let _ = s.send(out);
                    }
                    Ok(())
                }));

                if let Err(e) = wv7.PrintToPdf(&HSTRING::from(path_str.as_str()), &ps, &handler) {
                    send_err(&e.to_string());
                }
            }
        })
        .map_err(|e| e.to_string())?;

    rx.await.map_err(|_| "PDF 导出通道已关闭".to_string())?
}

#[cfg(target_os = "macos")]
pub async fn export_pdf_to_file(
    window: WebviewWindow,
    out_path: PathBuf,
    _landscape: bool,
) -> Result<(), String> {
    use objc2_foundation::{NSData, NSError};
    use objc2_web_kit::WKWebView;
    use std::sync::{Arc, Mutex};

    if let Some(p) = out_path.parent() {
        let _ = std::fs::create_dir_all(p);
    }

    let _ = window.eval("document.body.classList.add('ms-pdf-capture');");
    tokio::time::sleep(std::time::Duration::from_millis(60)).await;

    let (tx, rx) = oneshot::channel::<Result<(), String>>();
    let path_cb = out_path.clone();

    let res_attach = window.with_webview(move |webview| {
        let tx_slot: Arc<Mutex<Option<oneshot::Sender<Result<(), String>>>>> =
            Arc::new(Mutex::new(Some(tx)));
        unsafe {
            let wk: &WKWebView = &*(webview.inner() as *const WKWebView);
            let tx_inner = tx_slot.clone();
            let handler = block2::RcBlock::new(move |data: *mut NSData, err: *mut NSError| {
                let res = if !err.is_null() {
                    Err((*err).localizedDescription().to_string())
                } else if data.is_null() {
                    Err("WKWebView PDF 输出为空".to_string())
                } else {
                    let bytes = (&*data).to_vec();
                    std::fs::write(&path_cb, &bytes).map_err(|e| e.to_string())
                };
                if let Some(s) = tx_inner.lock().unwrap().take() {
                    let _ = s.send(res);
                }
            });
            wk.createPDFWithConfiguration_completionHandler(None, &handler);
        }
    });

    if let Err(e) = res_attach {
        let _ = window.eval("document.body.classList.remove('ms-pdf-capture');");
        return Err(e.to_string());
    }

    let wait_res = tokio::time::timeout(std::time::Duration::from_secs(30), rx)
        .await
        .map_err(|_| "macOS PDF 导出超时（30s）".to_string())
        .and_then(|r| r.map_err(|_| "PDF 导出通道已关闭".to_string()));
    let _ = window.eval("document.body.classList.remove('ms-pdf-capture');");
    wait_res?
}

#[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
pub async fn export_pdf_to_file(
    _window: WebviewWindow,
    _out_path: PathBuf,
    _landscape: bool,
) -> Result<(), String> {
    Err("当前平台暂不支持原生矢量 PDF 导出".to_string())
}
