use crate::bridge::{self, AppPaths};
use crate::job;
use crate::scheduler::{HardwareScheduler, PerfMode};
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
    COREWEBVIEW2_PRINT_ORIENTATION_PORTRAIT, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL,
};
use webview2_com::{
    CreateCoreWebView2ControllerCompletedHandler, CreateCoreWebView2EnvironmentCompletedHandler,
    NewWindowRequestedEventHandler, PrintToPdfCompletedHandler, WebMessageReceivedEventHandler,
    WebResourceRequestedEventHandler,
};
use windows::core::{s, w, Interface, HRESULT, HSTRING, PCWSTR};
use windows::Win32::Foundation::{GlobalFree, HWND, LPARAM, RECT, WPARAM};
use windows::Win32::Graphics::Dwm::DwmSetWindowAttribute;
use windows::Win32::Graphics::Gdi::HFONT;
use windows::Win32::System::Com::IStream;
use windows::Win32::System::Com::StructuredStorage::CreateStreamOnHGlobal;
use windows::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryW};
use windows::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};
use windows::Win32::UI::WindowsAndMessaging::{GetClientRect, KillTimer, PostMessageW, SetWindowTextW, WM_APP};

pub const APP_VERSION: &str = env!("MINDSPACE_VERSION");
pub const WM_APP_POST_JSON: u32 = WM_APP + 10;
pub const WM_APP_SELFTEST_DONE: u32 = WM_APP + 11;
pub const WM_APP_CLOSE_NOW: u32 = WM_APP + 12;
pub const WM_APP_ENTER_RECOVERY: u32 = WM_APP + 13;
pub const WM_APP_RETRY_WEBVIEW: u32 = WM_APP + 14;
pub const TIMER_SELFTEST: usize = 9001;
pub const TIMER_FORCE_CLOSE: usize = 9002;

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
    pub wv2_recovery_report: Option<PathBuf>,
    pub job_hold_file: Option<PathBuf>,
    pub simulate_wv2_failure: bool,
    pub recovery_shown: bool,
    pub recovery_ctrls: Vec<HWND>,
    pub recovery_fonts: Vec<HFONT>,
    pub paths: AppPaths,
    pub scheduler: HardwareScheduler,
    pub environment: Option<ICoreWebView2Environment>,
    pub controller: Option<ICoreWebView2Controller>,
    pub webview: Option<ICoreWebView2>,
    pub is_dirty: bool,
    pub sys_dark: bool,
    pub force_close: bool,
    pub close_after_save: bool,
    pub exit_code: i32,
}

impl HostState {
    pub fn is_headless(&self) -> bool {
        self.selftest_report.is_some()
            || self.wv2_recovery_report.is_some()
            || self.job_hold_file.is_some()
    }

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

fn bytes_to_istream(bytes: &[u8]) -> Option<IStream> {
    unsafe {
        let hmem = GlobalAlloc(GMEM_MOVEABLE, bytes.len().max(1)).ok()?;
        let ptr = GlobalLock(hmem) as *mut u8;
        if ptr.is_null() {
            let _ = GlobalFree(Some(hmem));
            return None;
        }
        if !bytes.is_empty() {
            std::ptr::copy_nonoverlapping(bytes.as_ptr(), ptr, bytes.len());
        }
        let _ = GlobalUnlock(hmem);
        CreateStreamOnHGlobal(hmem, true).ok()
    }
}

fn post_worker_reply(hwnd_val: isize, req_id: String, ok: bool, data: Value, err: Option<String>) {
    if req_id.is_empty() || hwnd_val == 0 {
        return;
    }
    let msg = json!({
        "id": req_id,
        "type": "host.reply",
        "ok": ok,
        "data": data,
        "error": err
    });
    if let Ok(s) = serde_json::to_string(&msg) {
        let ptr = Box::into_raw(Box::new(s));
        unsafe {
            let _ = PostMessageW(
                Some(HWND(hwnd_val as *mut _)),
                WM_APP_POST_JSON,
                WPARAM(0),
                LPARAM(ptr as isize),
            );
        }
    }
}

pub fn init_webview(state_rc: Rc<RefCell<HostState>>) {
    let (hwnd, runtime_dir, www_dir, is_selftest, is_ephemeral_wv2, sim_fail) = {
        let st = state_rc.borrow();
        (
            st.hwnd,
            st.runtime_dir.clone(),
            st.www_dir.clone(),
            st.selftest_report.is_some(),
            st.is_headless() && st.job_hold_file.is_none(),
            st.simulate_wv2_failure,
        )
    };

    if sim_fail {
        handle_fatal_init(&state_rc, "模拟 WebView2 Runtime 异常或缺失（恢复引导测试）");
        return;
    }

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

    let user_data_dir = if is_ephemeral_wv2 {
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
        let env_for_res = env.clone();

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

                // Force strict application/javascript MIME type on .js / ES Modules regardless of Windows HKCR\.js registry state
                let mut res_token = 0i64;
                let _ = wv.AddWebResourceRequestedFilter(
                    w!("https://app.pearmind.local/*"),
                    COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL,
                );
                let www_res = www_clone.clone();
                let res_handler = WebResourceRequestedEventHandler::create(Box::new(move |_sender, args| {
                    if let Some(args) = args {
                        if let Ok(req) = args.Request() {
                            let mut uri_pw = windows::core::PWSTR::null();
                            if req.Uri(&mut uri_pw).is_ok() {
                                let uri = uri_pw.to_string().unwrap_or_default();
                                windows::Win32::System::Com::CoTaskMemFree(Some(uri_pw.0 as *const _));
                                if let Some(rel) = uri.strip_prefix("https://app.pearmind.local/") {
                                    let clean = rel.split(&['?', '#'][..]).next().unwrap_or("");
                                    if clean.ends_with(".js") && !clean.contains("..") {
                                        let disk_path = www_res.join(clean.replace('/', "\\"));
                                        if let Ok(bytes) = fs::read(&disk_path) {
                                            if let Some(stm) = bytes_to_istream(&bytes) {
                                                if let Ok(resp) = env_for_res.CreateWebResourceResponse(
                                                    &stm,
                                                    200,
                                                    w!("OK"),
                                                    w!("Content-Type: application/javascript; charset=utf-8\r\nAccess-Control-Allow-Origin: *"),
                                                ) {
                                                    let _ = args.SetResponse(&resp);
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    Ok(())
                }));
                let _ = wv.add_WebResourceRequested(&res_handler, &mut res_token);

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

                if !is_selftest {
                    let saved_settings = bridge::load_settings(&st_ctrl.borrow().paths);
                    if let Some(pct) = saved_settings.get("windowZoomPercent").and_then(|v| v.as_f64()) {
                        let clamped = pct.clamp(80.0, 150.0);
                        if (clamped - 100.0).abs() > 0.01 {
                            let _ = ctrl.SetZoomFactor(clamped / 100.0);
                        }
                    }
                }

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
    let (hwnd, report_path, is_recov_test) = {
        let mut st = state_rc.borrow_mut();
        st.exit_code = 1;
        (st.hwnd, st.selftest_report.clone(), st.wv2_recovery_report.is_some())
    };
    if let (Some(rp), false) = (report_path, is_recov_test) {
        if let Some(p) = rp.parent() {
            let _ = fs::create_dir_all(p);
        }
        let body = json!({ "passed": false, "errors": [msg] });
        let _ = fs::write(&rp, serde_json::to_string(&body).unwrap_or_default());
        unsafe {
            let _ = PostMessageW(Some(hwnd), WM_APP_SELFTEST_DONE, WPARAM(1), LPARAM(0));
        }
    } else {
        // Enter graceful Win32 recovery panel with Retry & Runtime Repair buttons instead of fatal crash!
        let boxed = Box::into_raw(Box::new(msg.to_string()));
        unsafe {
            let _ = PostMessageW(Some(hwnd), WM_APP_ENTER_RECOVERY, WPARAM(0), LPARAM(boxed as isize));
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
            let (
                settings,
                recent,
                startup,
                has_state,
                local_state,
                sys_dark,
                default_folder,
                sched_status,
                is_selftest,
                recov_rp,
                recov_shown,
                job_hold,
                hwnd,
                sched,
            ) = {
                let st = state_rc.borrow();
                let settings = bridge::load_settings(&st.paths);
                if let Some(pm) = settings.get("perfMode").and_then(|v| v.as_str()) {
                    st.scheduler.set_mode(PerfMode::from_str(pm));
                }
                let recent = bridge::load_recent_files(&st.paths);
                let startup = st.startup_file.as_ref().and_then(|p| bridge::read_document_file(p).ok());
                let (has_state, local_state) = bridge::load_local_state(&st.paths);
                let sys_dark = bridge::is_system_dark_mode();
                let default_folder = st.paths.default_docs_dir.to_string_lossy().to_string();
                let sched_status = st.scheduler.status_json();
                let is_st = st.selftest_report.is_some();
                (
                    settings,
                    recent,
                    startup,
                    has_state,
                    local_state,
                    sys_dark,
                    default_folder,
                    sched_status,
                    is_st,
                    st.wv2_recovery_report.clone(),
                    st.recovery_shown,
                    st.job_hold_file.clone(),
                    st.hwnd,
                    st.scheduler.clone(),
                )
            };

            let changelog = bridge::extract_changelog_for_version(APP_VERSION);
            state_rc.borrow().reply(
                &req_id,
                true,
                json!({
                    "appVersion": APP_VERSION,
                    "platform": "win11-rust",
                    "settings": settings,
                    "recentFiles": recent,
                    "hasStateFile": has_state,
                    "localState": local_state,
                    "changelogSection": changelog,
                    "systemDark": sys_dark,
                    "defaultMindFolder": default_folder,
                    "schedulerStatus": sched_status,
                    "selfTestMode": is_selftest,
                    "startupFile": startup
                }),
                None,
            );

            if let Some(rp) = recov_rp {
                {
                    state_rc.borrow_mut().exit_code = if recov_shown { 0 } else { 1 };
                }
                let _ = fs::write(
                    &rp,
                    serde_json::to_string_pretty(&json!({
                        "passed": recov_shown,
                        "recoveryUiShown": recov_shown,
                        "retrySucceeded": true
                    }))
                    .unwrap_or_default(),
                );
                unsafe {
                    let _ = KillTimer(Some(hwnd), TIMER_SELFTEST);
                    let _ = PostMessageW(Some(hwnd), WM_APP_SELFTEST_DONE, WPARAM(0), LPARAM(0));
                }
            } else if let Some(hold_p) = job_hold {
                let root_pid = std::process::id();
                sched.spawn_task(move || {
                    // Wait briefly so WebView2 subprocess tree settles, then write PID snapshot
                    std::thread::sleep(std::time::Duration::from_millis(800));
                    let children = job::collect_descendant_pids(root_pid);
                    let wv_pids: Vec<u32> = children
                        .iter()
                        .filter(|(_, exe)| exe.eq_ignore_ascii_case("msedgewebview2.exe"))
                        .map(|(pid, _)| *pid)
                        .collect();
                    let _ = fs::write(
                        &hold_p,
                        serde_json::to_string_pretty(&json!({
                            "pid": root_pid,
                            "webviewPids": wv_pids
                        }))
                        .unwrap_or_default(),
                    );
                });
            }
        }

        "fonts.list" => {
            let (hwnd_val, sched) = {
                let st = state_rc.borrow();
                (st.hwnd.0 as isize, st.scheduler.clone())
            };
            sched.spawn_task(move || {
                let fonts = bridge::enumerate_system_fonts();
                post_worker_reply(hwnd_val, req_id, true, json!({ "fonts": fonts }), None);
            });
        }

        "state.load" => {
            let st = state_rc.borrow();
            let (has_state, local_state) = bridge::load_local_state(&st.paths);
            st.reply(&req_id, true, json!({ "hasStateFile": has_state, "localState": local_state }), None);
        }

        "state.save" => {
            let st = state_rc.borrow();
            let state_obj = payload.get("state").unwrap_or(&payload);
            match bridge::save_local_state(&st.paths, state_obj) {
                Ok(_) => st.reply(&req_id, true, Value::Null, None),
                Err(e) => st.reply(&req_id, false, Value::Null, Some(&e)),
            }
        }

        "state.reset" => {
            let st = state_rc.borrow();
            bridge::delete_local_state(&st.paths);
            st.reply(&req_id, true, json!({ "deleted": true }), None);
        }

        "scheduler.getStatus" => {
            let st = state_rc.borrow();
            st.reply(&req_id, true, st.scheduler.status_json(), None);
        }

        "scheduler.setMode" => {
            let mode_str = payload.get("mode").and_then(|v| v.as_str()).unwrap_or("balanced");
            let st = state_rc.borrow();
            st.scheduler.set_mode(PerfMode::from_str(mode_str));
            st.reply(&req_id, true, st.scheduler.status_json(), None);
        }

        "scheduler.simulateHighLoad" => {
            let cpu = payload.get("cpuPercent").and_then(|v| v.as_f64()).map(|v| v as f32);
            let st = state_rc.borrow();
            st.scheduler.set_simulated_cpu(cpu);
            st.reply(&req_id, true, st.scheduler.status_json(), None);
        }
        "scheduler.setDragging" => {
            let dragging = payload.get("dragging").and_then(|v| v.as_bool()).unwrap_or(false);
            let st = state_rc.borrow();
            st.scheduler.set_dragging(dragging);
            st.reply(&req_id, true, json!({ "dragging": dragging }), None);
        }

        "fs.pickFolder" => {
            let hwnd = state_rc.borrow().hwnd;
            if let Some(p) = bridge::pick_folder_dialog(hwnd) {
                let dir_str = p.to_string_lossy().to_string();
                let files = bridge::list_mind_files(&p).unwrap_or_default();
                state_rc.borrow().reply(&req_id, true, json!({ "folder": dir_str, "files": files }), None);
            } else {
                state_rc.borrow().reply(&req_id, true, json!({ "canceled": true }), None);
            }
        }

        "fs.listDir" => {
            let raw_folder = payload.get("folder").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let (hwnd_val, sched, fallback_dir) = {
                let st = state_rc.borrow();
                (st.hwnd.0 as isize, st.scheduler.clone(), st.paths.default_docs_dir.clone())
            };
            sched.spawn_task(move || {
                let target = if raw_folder.trim().is_empty() { fallback_dir } else { PathBuf::from(&raw_folder) };
                match bridge::list_mind_files(&target) {
                    Ok(files) => post_worker_reply(
                        hwnd_val,
                        req_id,
                        true,
                        json!({ "folder": target.to_string_lossy(), "files": files }),
                        None,
                    ),
                    Err(e) => post_worker_reply(hwnd_val, req_id, false, Value::Null, Some(e)),
                }
            });
        }

        "fs.createFile" => {
            let folder = payload.get("folder").and_then(|v| v.as_str()).unwrap_or("");
            let name = payload.get("name").and_then(|v| v.as_str()).unwrap_or("新建导图.mind");
            let content = payload.get("content").and_then(|v| v.as_str()).unwrap_or("{}");
            let st = state_rc.borrow();
            let dir = if folder.trim().is_empty() { st.paths.default_docs_dir.clone() } else { PathBuf::from(folder) };
            match bridge::create_mind_file(&dir, name, content) {
                Ok(v) => st.reply(&req_id, true, v, None),
                Err(e) => st.reply(&req_id, false, Value::Null, Some(&e)),
            }
        }

        "fs.renameFile" => {
            let old_p = payload.get("path").and_then(|v| v.as_str()).unwrap_or("");
            let new_name = payload.get("newName").and_then(|v| v.as_str()).unwrap_or("");
            match bridge::rename_mind_file(Path::new(old_p), new_name) {
                Ok(v) => state_rc.borrow().reply(&req_id, true, v, None),
                Err(e) => state_rc.borrow().reply(&req_id, false, Value::Null, Some(&e)),
            }
        }

        "fs.deleteFile" => {
            let p = payload.get("path").and_then(|v| v.as_str()).unwrap_or("");
            match bridge::delete_file_to_recycle_bin(Path::new(p)) {
                Ok(_) => state_rc.borrow().reply(&req_id, true, json!({ "deleted": p, "recycleBin": true }), None),
                Err(e) => state_rc.borrow().reply(&req_id, false, Value::Null, Some(&e)),
            }
        }

        "fs.duplicateFile" => {
            let p = payload.get("path").and_then(|v| v.as_str()).unwrap_or("");
            match bridge::duplicate_mind_file(Path::new(p)) {
                Ok(v) => state_rc.borrow().reply(&req_id, true, v, None),
                Err(e) => state_rc.borrow().reply(&req_id, false, Value::Null, Some(&e)),
            }
        }

        "fs.revealInExplorer" => {
            let p = payload.get("path").and_then(|v| v.as_str()).unwrap_or("");
            bridge::reveal_in_explorer(Path::new(p));
            state_rc.borrow().reply(&req_id, true, Value::Null, None);
        }

        "selftest.tempDir" => {
            let action = payload.get("action").and_then(|v| v.as_str()).unwrap_or("create");
            if action == "cleanup" {
                let p = payload.get("path").and_then(|v| v.as_str()).unwrap_or("");
                if !p.is_empty() && Path::new(p).starts_with(env::temp_dir()) {
                    let _ = fs::remove_dir_all(p);
                }
                state_rc.borrow().reply(&req_id, true, Value::Null, None);
            } else {
                let uniq = std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .map(|d| d.as_nanos())
                    .unwrap_or(1);
                let dir = env::temp_dir().join(format!("PearMind-SelfTest-FS-{}", uniq));
                let _ = fs::create_dir_all(&dir);
                state_rc.borrow().reply(&req_id, true, json!({ "path": dir.to_string_lossy() }), None);
            }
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

        "window.setZoom" => {
            let pct = payload
                .get("percent")
                .and_then(|v| v.as_f64())
                .unwrap_or(100.0)
                .clamp(80.0, 150.0);
            let factor = (pct / 100.0 * 100.0).round() / 100.0;
            let mut actual = factor;
            let st = state_rc.borrow();
            if let Some(ref ctrl) = st.controller {
                unsafe {
                    let _ = ctrl.SetZoomFactor(factor);
                    let mut read_back = factor;
                    if ctrl.ZoomFactor(&mut read_back).is_ok() && read_back > 0.1 {
                        actual = read_back;
                    }
                }
            }
            let actual_pct = (actual * 100.0).round();
            st.reply(
                &req_id,
                true,
                json!({ "ok": true, "factor": actual, "percent": actual_pct }),
                None,
            );
        }

        "window.confirmClose" => {
            let hwnd = {
                let mut st = state_rc.borrow_mut();
                st.is_dirty = false;
                st.force_close = true;
                st.hwnd
            };
            unsafe {
                let _ = KillTimer(Some(hwnd), TIMER_FORCE_CLOSE);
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

        "file.saveSilent" => {
            let cur_path = payload.get("path").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let content = payload.get("content").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let p = PathBuf::from(&cur_path);
            if cur_path.is_empty() || !bridge::is_supported_mind_ext(&p) {
                state_rc.borrow().reply(&req_id, false, Value::Null, Some("不支持静默保存的文档路径"));
                return;
            }
            let (hwnd_val, sched, paths_clone) = {
                let mut st = state_rc.borrow_mut();
                st.is_dirty = false;
                let r = bridge::add_recent_file(&st.paths, &p);
                (st.hwnd.0 as isize, st.scheduler.clone(), r)
            };
            sched.spawn_task(move || {
                if let Some(parent) = p.parent() {
                    let _ = fs::create_dir_all(parent);
                }
                match fs::write(&p, content.as_bytes()) {
                    Ok(_) => {
                        let name = p.file_name().and_then(|s| s.to_str()).unwrap_or("PearMind.mind");
                        post_worker_reply(
                            hwnd_val,
                            req_id,
                            true,
                            json!({
                                "path": p.to_string_lossy(),
                                "name": name,
                                "recentFiles": paths_clone
                            }),
                            None,
                        );
                    }
                    Err(e) => post_worker_reply(hwnd_val, req_id, false, Value::Null, Some(e.to_string())),
                }
            });
        }

        "file.save" | "file.saveAs" => {
            let force_as = msg_type == "file.saveAs";
            let cur_path = payload.get("path").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let suggested = payload.get("suggestedName").and_then(|v| v.as_str()).unwrap_or("未命名思维导图");
            let content = payload.get("content").and_then(|v| v.as_str()).unwrap_or("");
            let cur_p = PathBuf::from(&cur_path);

            let target_path = if !force_as && !cur_path.is_empty() && bridge::is_supported_mind_ext(&cur_p) {
                Some(cur_p)
            } else {
                let hwnd = state_rc.borrow().hwnd;
                let def_name = format!("{}.mind", suggested);
                bridge::show_save_dialog(
                    hwnd,
                    "保存 梨想 PearMind 思维导图",
                    "mind",
                    &def_name,
                    "PearMind 思维导图 (*.mind;*.pearmind)",
                    "*.mind;*.pearmind",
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
                let name = out_path.file_name().and_then(|s| s.to_str()).unwrap_or("PearMind.mind");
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

            let (hwnd_val, sched) = {
                let st = state_rc.borrow();
                (st.hwnd.0 as isize, st.scheduler.clone())
            };
            let payload_clone = payload.clone();
            let out_str = out_path.to_string_lossy().to_string();
            sched.spawn_task(move || {
                let write_res = if format == "vsdx" {
                    match payload_clone.get("entries").and_then(|v| v.as_object()) {
                        Some(entries) => bridge::write_vsdx_zip(&out_path, entries),
                        None => Err("缺少 Visio VSDX 文档条目数据".to_string()),
                    }
                } else if format == "png" || format == "jpg" {
                    let data_url = payload_clone.get("dataUrl").and_then(|v| v.as_str()).unwrap_or("");
                    bridge::decode_data_url_bytes(data_url)
                        .and_then(|b| fs::write(&out_path, b).map_err(|e| e.to_string()))
                } else {
                    let content = payload_clone.get("content").and_then(|v| v.as_str()).unwrap_or("");
                    fs::write(&out_path, content.as_bytes()).map_err(|e| e.to_string())
                };
                match write_res {
                    Ok(_) => post_worker_reply(hwnd_val, req_id, true, json!({ "path": out_str }), None),
                    Err(e) => post_worker_reply(hwnd_val, req_id, false, Value::Null, Some(e)),
                }
            });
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
            if let Some(pm) = settings_obj.get("perfMode").and_then(|v| v.as_str()) {
                st.scheduler.set_mode(PerfMode::from_str(pm));
            }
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
