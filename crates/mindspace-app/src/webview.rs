use crate::bridge::{self, AppPaths};
use serde_json::{json, Value};
use std::cell::RefCell;
use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::rc::Rc;
use std::thread;
use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2, ICoreWebView2Controller, ICoreWebView2Environment, ICoreWebView2Environment6,
    ICoreWebView2Settings3, ICoreWebView2_3, ICoreWebView2_7,
    COREWEBVIEW2_HOST_RESOURCE_ACCESS_KIND_ALLOW, COREWEBVIEW2_PRINT_ORIENTATION_LANDSCAPE,
    COREWEBVIEW2_PRINT_ORIENTATION_PORTRAIT,
};
use webview2_com::{
    CreateCoreWebView2ControllerCompletedHandler, CreateCoreWebView2EnvironmentCompletedHandler,
    NewWindowRequestedEventHandler, PrintToPdfCompletedHandler, WebMessageReceivedEventHandler,
};
use windows::core::{s, w, Interface, HRESULT, HSTRING, PCWSTR};
use windows::Win32::Foundation::{HWND, LPARAM, RECT, WPARAM};
use windows::Win32::Graphics::Dwm::DwmSetWindowAttribute;
use windows::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryW};
use windows::Win32::UI::WindowsAndMessaging::{
    GetClientRect, KillTimer, MessageBoxW, PostMessageW, SetWindowTextW, MB_ICONERROR, MB_OK,
    WM_APP,
};

pub const APP_VERSION: &str = env!("MINDSPACE_VERSION");
pub const WM_APP_POST_JSON: u32 = WM_APP + 10;
pub const WM_APP_SELFTEST_DONE: u32 = WM_APP + 11;
pub const WM_APP_CLOSE_NOW: u32 = WM_APP + 12;
pub const TIMER_SELFTEST: usize = 9001;

type CreateEnvWithOptionsFn = unsafe extern "system" fn(
    browser_executable_folder: PCWSTR,
    user_data_folder: PCWSTR,
    environment_options: *mut core::ffi::c_void,
    environment_created_handler: *mut core::ffi::c_void,
) -> HRESULT;

pub struct HostState {
    pub hwnd: HWND,
    pub runtime_dir: PathBuf,
    pub www_dir: PathBuf,
    pub startup_file: Option<PathBuf>,
    pub selftest_report: Option<PathBuf>,
    pub paths: AppPaths,
    pub environment: Option<ICoreWebView2Environment>,
    pub controller: Option<ICoreWebView2Controller>,
    pub webview: Option<ICoreWebView2>,
    pub is_dirty: bool,
    pub force_close: bool,
    pub close_after_save: bool,
    pub exit_code: i32,
}

impl HostState {
    pub fn post_json(&self, v: &Value) {
        if let Some(ref wv) = self.webview {
            if let Ok(s) = serde_json::to_string(v) {
                unsafe {
                    let _ = wv.PostWebMessageAsJson(&HSTRING::from(&s));
                }
            }
        }
    }

    pub fn reply(&self, req_id: &str, ok: bool, data: Value, err: Option<&str>) {
        if req_id.is_empty() {
            return;
        }
        let mut msg = json!({
            "id": req_id,
            "type": "host.reply",
            "ok": ok,
            "data": data
        });
        if let Some(e) = err {
            msg["error"] = json!(e);
        }
        self.post_json(&msg);
    }

    pub fn resize_webview(&self) {
        if let Some(ref ctrl) = self.controller {
            unsafe {
                let mut rc = RECT::default();
                if GetClientRect(self.hwnd, &mut rc).is_ok() {
                    let _ = ctrl.SetBounds(rc);
                }
            }
        }
    }
}

pub fn init_webview(state_rc: Rc<RefCell<HostState>>) {
    let (hwnd, runtime_dir, www_dir, is_selftest) = {
        let st = state_rc.borrow();
        (
            st.hwnd,
            st.runtime_dir.clone(),
            st.www_dir.clone(),
            st.selftest_report.is_some(),
        )
    };

    let loader_path = runtime_dir.join("WebView2Loader.dll");
    let create_fn: CreateEnvWithOptionsFn = unsafe {
        let hmod = match LoadLibraryW(&HSTRING::from(loader_path.to_string_lossy().as_ref())) {
            Ok(m) => m,
            Err(e) => {
                handle_fatal_init(&state_rc, &format!("加载 WebView2Loader.dll 失败: {}", e));
                return;
            }
        };
        match GetProcAddress(hmod, s!("CreateCoreWebView2EnvironmentWithOptions")) {
            Some(proc_addr) => std::mem::transmute(proc_addr),
            None => {
                handle_fatal_init(&state_rc, "未找到 CreateCoreWebView2EnvironmentWithOptions 导出函数");
                return;
            }
        }
    };

    let user_data_dir = if is_selftest {
        env::temp_dir().join(format!("PearMind-SelfTest-WV2-{}", std::process::id()))
    } else {
        env::var_os("LOCALAPPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from("."))
            .join("PearMind")
            .join("WebView2Data")
    };
    let _ = fs::create_dir_all(&user_data_dir);

    let st_env = state_rc.clone();
    let env_handler = CreateCoreWebView2EnvironmentCompletedHandler::create(Box::new(move |res, env| {
        if let Err(e) = res {
            handle_fatal_init(&st_env, &format!("初始化 Edge WebView2 环境失败: {}", e));
            return Ok(());
        }
        let Some(env) = env else {
            handle_fatal_init(&st_env, "WebView2 环境实例为空");
            return Ok(());
        };

        st_env.borrow_mut().environment = Some(env.clone());
        let st_ctrl = st_env.clone();
        let www_clone = www_dir.clone();

        let ctrl_handler = CreateCoreWebView2ControllerCompletedHandler::create(Box::new(move |res, ctrl| {
            if let Err(e) = res {
                handle_fatal_init(&st_ctrl, &format!("创建 WebView2 控制器失败: {}", e));
                return Ok(());
            }
            let Some(ctrl) = ctrl else {
                handle_fatal_init(&st_ctrl, "WebView2 控制器为空");
                return Ok(());
            };

            unsafe {
                let mut rc = RECT::default();
                let _ = GetClientRect(hwnd, &mut rc);
                let _ = ctrl.SetBounds(rc);
                let _ = ctrl.SetIsVisible(true);

                let wv = match ctrl.CoreWebView2() {
                    Ok(w) => w,
                    Err(e) => {
                        handle_fatal_init(&st_ctrl, &format!("获取 CoreWebView2 失败: {}", e));
                        return Ok(());
                    }
                };

                if let Ok(settings) = wv.Settings() {
                    let _ = settings.SetIsStatusBarEnabled(false);
                    let _ = settings.SetAreDefaultContextMenusEnabled(false);
                    if let Ok(s3) = settings.cast::<ICoreWebView2Settings3>() {
                        let _ = s3.SetAreBrowserAcceleratorKeysEnabled(false);
                    }
                    let _ = settings.SetIsZoomControlEnabled(false);
                    let _ = settings.SetIsBuiltInErrorPageEnabled(true);
                }

                if let Ok(wv3) = wv.cast::<ICoreWebView2_3>() {
                    let _ = wv3.SetVirtualHostNameToFolderMapping(
                        w!("app.pearmind.local"),
                        &HSTRING::from(www_clone.to_string_lossy().as_ref()),
                        COREWEBVIEW2_HOST_RESOURCE_ACCESS_KIND_ALLOW,
                    );
                }

                let mut token = 0i64;
                let st_msg = st_ctrl.clone();
                let msg_handler = WebMessageReceivedEventHandler::create(Box::new(move |_sender, args| {
                    if let Some(args) = args {
                        let mut raw_pw = windows::core::PWSTR::null();
                        if args.WebMessageAsJson(&mut raw_pw).is_ok() {
                            let raw_json = raw_pw.to_string().unwrap_or_default();
                            windows::Win32::System::Com::CoTaskMemFree(Some(raw_pw.0 as *const _));
                            handle_web_message(&st_msg, &raw_json);
                        }
                    }
                    Ok(())
                }));
                let _ = wv.add_WebMessageReceived(&msg_handler, &mut token);

                let nw_handler = NewWindowRequestedEventHandler::create(Box::new(move |_sender, args| {
                    if let Some(args) = args {
                        let _ = args.SetHandled(true);
                        let mut uri_pw = windows::core::PWSTR::null();
                        if args.Uri(&mut uri_pw).is_ok() {
                            if let Ok(u) = uri_pw.to_string() {
                                bridge::open_external_url(&u);
                            }
                            windows::Win32::System::Com::CoTaskMemFree(Some(uri_pw.0 as *const _));
                        }
                    }
                    Ok(())
                }));
                let _ = wv.add_NewWindowRequested(&nw_handler, &mut token);

                let url = if is_selftest {
                    "https://app.pearmind.local/index.html?selftest=1"
                } else {
                    "https://app.pearmind.local/index.html"
                };
                let _ = wv.Navigate(&HSTRING::from(url));

                let mut st = st_ctrl.borrow_mut();
                st.controller = Some(ctrl);
                st.webview = Some(wv);
            }
            Ok(())
        }));

        unsafe {
            let _ = env.CreateCoreWebView2Controller(hwnd, &ctrl_handler);
        }
        Ok(())
    }));

    unsafe {
        let user_data_h = HSTRING::from(user_data_dir.to_string_lossy().as_ref());
        let hr = create_fn(
            PCWSTR::null(),
            PCWSTR(user_data_h.as_ptr()),
            std::ptr::null_mut(),
            env_handler.as_raw(),
        );
        if hr.is_err() {
            handle_fatal_init(&state_rc, &format!("WebView2 运行时启动失败 ({:?})", hr));
        }
    }
}

fn handle_fatal_init(state_rc: &Rc<RefCell<HostState>>, msg: &str) {
    let (hwnd, report_path) = {
        let mut st = state_rc.borrow_mut();
        st.exit_code = 1;
        (st.hwnd, st.selftest_report.clone())
    };
    if let Some(rp) = report_path {
        if let Some(p) = rp.parent() {
            let _ = fs::create_dir_all(p);
        }
        let body = json!({ "passed": false, "errors": [msg] });
        let _ = fs::write(&rp, serde_json::to_string(&body).unwrap_or_default());
        unsafe {
            let _ = PostMessageW(Some(hwnd), WM_APP_SELFTEST_DONE, WPARAM(1), LPARAM(0));
        }
    } else {
        unsafe {
            MessageBoxW(
                Some(hwnd),
                &HSTRING::from(format!("无法启动 梨想 PearMind（请确认已安装 Edge WebView2 运行时）：\n\n{}", msg)),
                w!("梨想 PearMind"),
                MB_OK | MB_ICONERROR,
            );
            let _ = PostMessageW(Some(hwnd), WM_APP_CLOSE_NOW, WPARAM(0), LPARAM(0));
        }
    }
}

fn handle_web_message(state_rc: &Rc<RefCell<HostState>>, raw_json: &str) {
    let parsed: Value = match serde_json::from_str::<Value>(raw_json) {
        Ok(Value::String(inner)) => serde_json::from_str(&inner).unwrap_or(Value::Null),
        Ok(v) => v,
        Err(_) => return,
    };

    let req_id = parsed.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let msg_type = parsed.get("type").and_then(|v| v.as_str()).unwrap_or("");
    let payload = parsed.get("payload").cloned().unwrap_or_else(|| json!({}));

    match msg_type {
        "app.ready" => {
            let st = state_rc.borrow();
            let settings = bridge::load_settings(&st.paths);
            let recent = bridge::load_recent_files(&st.paths);
            let startup = st.startup_file.as_ref().and_then(|p| bridge::read_document_file(p).ok());
            let system_fonts = bridge::enumerate_system_fonts();
            st.reply(
                &req_id,
                true,
                json!({
                    "appVersion": APP_VERSION,
                    "platform": "win11-rust",
                    "settings": settings,
                    "recentFiles": recent,
                    "systemFonts": system_fonts,
                    "selfTestMode": st.selftest_report.is_some(),
                    "startupFile": startup
                }),
                None,
            );
        }

        "fonts.list" => {
            let fonts = bridge::enumerate_system_fonts();
            state_rc.borrow().reply(&req_id, true, json!({ "fonts": fonts }), None);
        }

        "window.setState" => {
            let title = payload.get("title").and_then(|v| v.as_str()).unwrap_or("");
            let is_dirty = payload.get("isDirty").and_then(|v| v.as_bool()).unwrap_or(false);
            let is_dark = payload.get("isDark").and_then(|v| v.as_bool()).unwrap_or(false);
            let cap_hex = payload.get("captionColor").and_then(|v| v.as_str()).unwrap_or("");
            let txt_hex = payload.get("textColor").and_then(|v| v.as_str()).unwrap_or("");

            let full_title = if title.is_empty() || title == "PearMind" {
                format!("{}PearMind", if is_dirty { "* " } else { "" })
            } else {
                format!("{}{} - PearMind", if is_dirty { "* " } else { "" }, title)
            };

            let hwnd = {
                let mut st = state_rc.borrow_mut();
                st.is_dirty = is_dirty;
                st.hwnd
            };
            unsafe {
                let _ = SetWindowTextW(hwnd, &HSTRING::from(&full_title));
            }
            apply_dwm_chrome(hwnd, is_dark, cap_hex, txt_hex);
            state_rc.borrow().reply(&req_id, true, Value::Null, None);
        }

        "window.confirmClose" => {
            let hwnd = {
                let mut st = state_rc.borrow_mut();
                st.is_dirty = false;
                st.force_close = true;
                st.hwnd
            };
            unsafe {
                let _ = PostMessageW(Some(hwnd), WM_APP_CLOSE_NOW, WPARAM(0), LPARAM(0));
            }
        }

        "file.open" => {
            let hwnd = state_rc.borrow().hwnd;
            if let Some(path) = bridge::pick_open_document(hwnd) {
                match bridge::read_document_file(&path) {
                    Ok(mut file_data) => {
                        let st = state_rc.borrow();
                        let recent = bridge::add_recent_file(&st.paths, &path);
                        file_data["recentFiles"] = json!(recent);
                        st.reply(&req_id, true, file_data, None);
                    }
                    Err(e) => state_rc.borrow().reply(&req_id, false, Value::Null, Some(&e)),
                }
            } else {
                state_rc.borrow().reply(&req_id, true, json!({ "canceled": true }), None);
            }
        }

        "file.openPath" => {
            let path_str = payload.get("path").and_then(|v| v.as_str()).unwrap_or("");
            let path = Path::new(path_str);
            if path_str.is_empty() || !path.exists() {
                state_rc.borrow().reply(&req_id, false, Value::Null, Some(&format!("文件不存在: {}", path_str)));
                return;
            }
            match bridge::read_document_file(path) {
                Ok(mut file_data) => {
                    let st = state_rc.borrow();
                    let recent = bridge::add_recent_file(&st.paths, path);
                    file_data["recentFiles"] = json!(recent);
                    st.reply(&req_id, true, file_data, None);
                }
                Err(e) => state_rc.borrow().reply(&req_id, false, Value::Null, Some(&e)),
            }
        }

        "file.save" | "file.saveAs" => {
            let force_as = msg_type == "file.saveAs";
            let cur_path = payload.get("path").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let suggested = payload.get("suggestedName").and_then(|v| v.as_str()).unwrap_or("未命名思维导图");
            let content = payload.get("content").and_then(|v| v.as_str()).unwrap_or("");
            let cur_lower = cur_path.to_ascii_lowercase();

            let target_path = if !force_as
                && !cur_path.is_empty()
                && (cur_lower.ends_with(".pearmind")
                    || cur_lower.ends_with(".pearmin")
                    || cur_lower.ends_with(".mindspace"))
            {
                Some(PathBuf::from(cur_path))
            } else {
                let hwnd = state_rc.borrow().hwnd;
                let def_name = format!("{}.pearmind", suggested);
                bridge::show_save_dialog(
                    hwnd,
                    "保存 梨想 PearMind 思维导图",
                    "pearmind",
                    &def_name,
                    "梨想 PearMind 思维导图 (*.pearmind)",
                    "*.pearmind",
                )
            };

            let Some(out_path) = target_path else {
                let mut st = state_rc.borrow_mut();
                st.close_after_save = false;
                st.reply(&req_id, true, json!({ "canceled": true }), None);
                return;
            };

            if let Some(p) = out_path.parent() {
                let _ = fs::create_dir_all(p);
            }
            if let Err(e) = fs::write(&out_path, content.as_bytes()) {
                state_rc.borrow().reply(&req_id, false, Value::Null, Some(&e.to_string()));
                return;
            }

            let (should_close, hwnd) = {
                let mut st = state_rc.borrow_mut();
                st.is_dirty = false;
                let recent = bridge::add_recent_file(&st.paths, &out_path);
                let name = out_path.file_name().and_then(|s| s.to_str()).unwrap_or("PearMind.pearmind");
                st.reply(
                    &req_id,
                    true,
                    json!({
                        "path": out_path.to_string_lossy(),
                        "name": name,
                        "recentFiles": recent
                    }),
                    None,
                );
                let sc = st.close_after_save;
                st.close_after_save = false;
                if sc {
                    st.force_close = true;
                }
                (sc, st.hwnd)
            };
            if should_close {
                unsafe {
                    let _ = PostMessageW(Some(hwnd), WM_APP_CLOSE_NOW, WPARAM(0), LPARAM(0));
                }
            }
        }

        "file.export" => {
            let format = payload.get("format").and_then(|v| v.as_str()).unwrap_or("").to_ascii_lowercase();
            let suggested = payload.get("suggestedName").and_then(|v| v.as_str()).unwrap_or("PearMind-Export");
            let (flt_name, flt_pat) = match format.as_str() {
                "vsdx" => ("Microsoft Visio 绘图 (*.vsdx)", "*.vsdx"),
                "pdf" => ("PDF 文档 (*.pdf)", "*.pdf"),
                "png" => ("PNG 图片 (*.png)", "*.png"),
                "jpg" => ("JPEG 图片 (*.jpg)", "*.jpg"),
                "svg" => ("SVG 矢量图 (*.svg)", "*.svg"),
                "md" => ("Markdown (*.md)", "*.md"),
                "opml" => ("OPML 2.0 (*.opml)", "*.opml"),
                "mm" => ("FreeMind (*.mm)", "*.mm"),
                _ => ("纯文本 (*.txt)", "*.txt"),
            };

            let hwnd = state_rc.borrow().hwnd;
            let def_name = format!("{}.{}", suggested, format);
            let Some(out_path) = bridge::show_save_dialog(
                hwnd,
                &format!("导出为 {}", format.to_ascii_uppercase()),
                &format,
                &def_name,
                flt_name,
                flt_pat,
            ) else {
                state_rc.borrow().reply(&req_id, true, json!({ "canceled": true }), None);
                return;
            };

            if format == "pdf" {
                let landscape = payload.get("landscape").and_then(|v| v.as_bool()).unwrap_or(true);
                export_pdf_async(state_rc.clone(), &req_id, out_path, landscape, false);
                return;
            }

            let write_res = if format == "vsdx" {
                match payload.get("entries").and_then(|v| v.as_object()) {
                    Some(entries) => bridge::write_vsdx_zip(&out_path, entries),
                    None => Err("缺少 Visio VSDX 文档条目数据".to_string()),
                }
            } else if format == "png" || format == "jpg" {
                let data_url = payload.get("dataUrl").and_then(|v| v.as_str()).unwrap_or("");
                bridge::decode_data_url_bytes(data_url).and_then(|b| fs::write(&out_path, b).map_err(|e| e.to_string()))
            } else {
                let content = payload.get("content").and_then(|v| v.as_str()).unwrap_or("");
                fs::write(&out_path, content.as_bytes()).map_err(|e| e.to_string())
            };

            match write_res {
                Ok(_) => state_rc.borrow().reply(&req_id, true, json!({ "path": out_path.to_string_lossy() }), None),
                Err(e) => state_rc.borrow().reply(&req_id, false, Value::Null, Some(&e)),
            }
        }

        "visio.open" => {
            let hwnd = state_rc.borrow().hwnd;
            if let Some(path) = bridge::pick_visio_file(hwnd) {
                match bridge::read_visio_file(&path) {
                    Ok(mut visio_data) => {
                        let st = state_rc.borrow();
                        let recent = bridge::add_recent_file(&st.paths, &path);
                        visio_data["recentFiles"] = json!(recent);
                        st.reply(&req_id, true, visio_data, None);
                    }
                    Err(e) => state_rc.borrow().reply(&req_id, false, Value::Null, Some(&e)),
                }
            } else {
                state_rc.borrow().reply(&req_id, true, json!({ "canceled": true }), None);
            }
        }

        "visio.openPath" => {
            let path_str = payload.get("path").and_then(|v| v.as_str()).unwrap_or("");
            let path = Path::new(path_str);
            if path_str.is_empty() || !path.exists() {
                state_rc.borrow().reply(&req_id, false, Value::Null, Some(&format!("Visio 文件不存在: {}", path_str)));
                return;
            }
            match bridge::read_visio_file(path) {
                Ok(visio_data) => state_rc.borrow().reply(&req_id, true, visio_data, None),
                Err(e) => state_rc.borrow().reply(&req_id, false, Value::Null, Some(&e)),
            }
        }

        "image.pick" => {
            let hwnd = state_rc.borrow().hwnd;
            if let Some(path) = bridge::pick_image_file(hwnd) {
                match bridge::read_image_payload(&path) {
                    Ok(v) => state_rc.borrow().reply(&req_id, true, v, None),
                    Err(e) => state_rc.borrow().reply(&req_id, false, Value::Null, Some(&e)),
                }
            } else {
                state_rc.borrow().reply(&req_id, true, json!({ "canceled": true }), None);
            }
        }

        "settings.save" => {
            let settings_obj = payload.get("settings").unwrap_or(&payload);
            let st = state_rc.borrow();
            bridge::save_settings(&st.paths, settings_obj);
            st.reply(&req_id, true, Value::Null, None);
        }

        "ai.request" => {
            let url = payload.get("url").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let api_key = payload.get("apiKey").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let body = payload.get("body").and_then(|v| v.as_str()).unwrap_or("{}").to_string();
            let hwnd_val = state_rc.borrow().hwnd.0 as isize;

            thread::spawn(move || {
                let msg = match bridge::winhttp_post_json(&url, &api_key, &body) {
                    Ok((status, resp_body)) => {
                        let ok = status >= 200 && status < 300;
                        json!({
                            "id": req_id,
                            "type": "host.reply",
                            "ok": ok,
                            "data": { "ok": ok, "status": status, "body": resp_body },
                            "error": if ok { Value::Null } else { json!(format!("HTTP {}", status)) }
                        })
                    }
                    Err(err) => json!({
                        "id": req_id,
                        "type": "host.reply",
                        "ok": false,
                        "data": { "ok": false, "error": err },
                        "error": err
                    }),
                };
                if let Ok(s) = serde_json::to_string(&msg) {
                    let ptr = Box::into_raw(Box::new(s));
                    unsafe {
                        let _ = PostMessageW(Some(HWND(hwnd_val as *mut _)), WM_APP_POST_JSON, WPARAM(0), LPARAM(ptr as isize));
                    }
                }
            });
        }

        "shell.openExternal" => {
            let url = payload.get("url").and_then(|v| v.as_str()).unwrap_or("");
            bridge::open_external_url(url);
            state_rc.borrow().reply(&req_id, true, Value::Null, None);
        }

        "shell.openLocal" => {
            let path = payload.get("path").and_then(|v| v.as_str()).unwrap_or("");
            bridge::open_local_path(path);
            state_rc.borrow().reply(&req_id, true, Value::Null, None);
        }

        "selftest.exportPdf" => {
            let uniq = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(1);
            let tmp_pdf = env::temp_dir().join(format!("pearmind-selftest-{}.pdf", uniq));
            export_pdf_async(state_rc.clone(), &req_id, tmp_pdf, true, true);
        }

        "selftest.visioRoundtrip" => {
            let uniq = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(1);
            let tmp_vsdx = env::temp_dir().join(format!("pearmind-selftest-{}.vsdx", uniq));
            let res = (|| -> Result<Value, String> {
                let entries = payload
                    .get("entries")
                    .and_then(|v| v.as_object())
                    .ok_or_else(|| "Missing VSDX entries".to_string())?;
                bridge::write_vsdx_zip(&tmp_vsdx, entries)?;
                let meta = fs::metadata(&tmp_vsdx).map_err(|e| e.to_string())?;
                let bytes = fs::read(&tmp_vsdx).map_err(|e| e.to_string())?;
                let is_zip = bytes.len() > 4 && &bytes[0..4] == b"PK\x03\x04";
                let read_back = bridge::read_visio_file(&tmp_vsdx)?;
                Ok(json!({
                    "ok": is_zip && meta.len() > 500,
                    "size": meta.len(),
                    "readBack": read_back
                }))
            })();
            let _ = fs::remove_file(&tmp_vsdx);
            match res {
                Ok(v) => state_rc.borrow().reply(&req_id, true, v, None),
                Err(e) => state_rc.borrow().reply(&req_id, false, Value::Null, Some(&e)),
            }
        }

        "selftest.result" => {
            let passed = payload.get("passed").and_then(|v| v.as_bool()).unwrap_or(false);
            let (hwnd, report_path) = {
                let mut st = state_rc.borrow_mut();
                st.exit_code = if passed { 0 } else { 1 };
                (st.hwnd, st.selftest_report.clone())
            };
            unsafe {
                let _ = KillTimer(Some(hwnd), TIMER_SELFTEST);
            }
            if let Some(rp) = report_path {
                if let Some(p) = rp.parent() {
                    let _ = fs::create_dir_all(p);
                }
                let _ = fs::write(&rp, serde_json::to_string(&payload).unwrap_or_default().as_bytes());
            }
            unsafe {
                let _ = PostMessageW(
                    Some(hwnd),
                    WM_APP_SELFTEST_DONE,
                    WPARAM(if passed { 0 } else { 1 }),
                    LPARAM(0),
                );
            }
        }

        _ => {
            state_rc
                .borrow()
                .reply(&req_id, false, Value::Null, Some(&format!("Unknown action: {}", msg_type)));
        }
    }
}

fn export_pdf_async(
    state_rc: Rc<RefCell<HostState>>,
    req_id: &str,
    out_path: PathBuf,
    landscape: bool,
    verify_and_delete: bool,
) {
    let (env_opt, wv_opt) = {
        let st = state_rc.borrow();
        (st.environment.clone(), st.webview.clone())
    };
    let (Some(env), Some(wv)) = (env_opt, wv_opt) else {
        state_rc.borrow().reply(req_id, false, Value::Null, Some("WebView2 未就绪"));
        return;
    };

    unsafe {
        let Ok(env6) = env.cast::<ICoreWebView2Environment6>() else {
            state_rc.borrow().reply(req_id, false, Value::Null, Some("ICoreWebView2Environment6 不可用"));
            return;
        };
        let Ok(ps) = env6.CreatePrintSettings() else {
            state_rc.borrow().reply(req_id, false, Value::Null, Some("CreatePrintSettings 失败"));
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

        let Ok(wv7) = wv.cast::<ICoreWebView2_7>() else {
            state_rc.borrow().reply(req_id, false, Value::Null, Some("ICoreWebView2_7 不可用"));
            return;
        };

        let st_cb = state_rc.clone();
        let id_owned = req_id.to_string();
        let path_cb = out_path.clone();

        let handler = PrintToPdfCompletedHandler::create(Box::new(move |res, ok| {
            if let Err(e) = res {
                st_cb.borrow().reply(&id_owned, false, Value::Null, Some(&e.to_string()));
                return Ok(());
            }
            if !ok || !path_cb.exists() {
                st_cb.borrow().reply(&id_owned, false, Value::Null, Some("PrintToPdf 失败"));
                return Ok(());
            }
            if verify_and_delete {
                let bytes = fs::read(&path_cb).unwrap_or_default();
                let size = bytes.len();
                let header = String::from_utf8_lossy(&bytes[..size.min(5)]).to_string();
                let _ = fs::remove_file(&path_cb);
                st_cb.borrow().reply(
                    &id_owned,
                    true,
                    json!({ "ok": true, "size": size, "header": header }),
                    None,
                );
            } else {
                st_cb.borrow().reply(
                    &id_owned,
                    true,
                    json!({ "path": path_cb.to_string_lossy() }),
                    None,
                );
            }
            Ok(())
        }));

        if let Err(e) = wv7.PrintToPdf(&HSTRING::from(out_path.to_string_lossy().as_ref()), &ps, &handler) {
            state_rc.borrow().reply(req_id, false, Value::Null, Some(&e.to_string()));
        }
    }
}

pub fn apply_dwm_chrome(hwnd: HWND, is_dark: bool, caption_hex: &str, text_hex: &str) {
    unsafe {
        let dark: i32 = if is_dark { 1 } else { 0 };
        let _ = DwmSetWindowAttribute(
            hwnd,
            windows::Win32::Graphics::Dwm::DWMWINDOWATTRIBUTE(20),
            &dark as *const _ as *const _,
            4,
        );
        let round: i32 = 2;
        let _ = DwmSetWindowAttribute(
            hwnd,
            windows::Win32::Graphics::Dwm::DWMWINDOWATTRIBUTE(33),
            &round as *const _ as *const _,
            4,
        );
        if let Some(c) = parse_colorref(caption_hex) {
            let _ = DwmSetWindowAttribute(
                hwnd,
                windows::Win32::Graphics::Dwm::DWMWINDOWATTRIBUTE(35),
                &c as *const _ as *const _,
                4,
            );
        }
        if let Some(c) = parse_colorref(text_hex) {
            let _ = DwmSetWindowAttribute(
                hwnd,
                windows::Win32::Graphics::Dwm::DWMWINDOWATTRIBUTE(36),
                &c as *const _ as *const _,
                4,
            );
        }
    }
}

fn parse_colorref(hex: &str) -> Option<u32> {
    let h = hex.trim().strip_prefix('#')?;
    if h.len() != 6 {
        return None;
    }
    let r = u8::from_str_radix(&h[0..2], 16).ok()? as u32;
    let g = u8::from_str_radix(&h[2..4], 16).ok()? as u32;
    let b = u8::from_str_radix(&h[4..6], 16).ok()? as u32;
    Some((b << 16) | (g << 8) | r)
}
