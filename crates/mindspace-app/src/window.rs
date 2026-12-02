use crate::bridge;
use crate::job;
use crate::scheduler::HardwareScheduler;
use crate::webview::{
    apply_dwm_chrome, init_webview, HostState, TIMER_FORCE_CLOSE, TIMER_SELFTEST,
    WM_APP_CLOSE_NOW, WM_APP_ENTER_RECOVERY, WM_APP_POST_JSON, WM_APP_RETRY_WEBVIEW,
    WM_APP_SELFTEST_DONE,
};
use crate::AppLaunchConfig;
use serde_json::json;
use std::cell::RefCell;
use std::fs;
use std::path::PathBuf;
use std::rc::Rc;
use windows::core::{w, HSTRING, PCWSTR};
use windows::Win32::Foundation::{COLORREF, HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::Graphics::Gdi::{
    CreateFontW, CreateSolidBrush, DeleteObject, CLEARTYPE_QUALITY, CLIP_DEFAULT_PRECIS,
    DEFAULT_CHARSET, DEFAULT_PITCH, FF_SWISS, FW_BOLD, FW_NORMAL, HFONT, OUT_DEFAULT_PRECIS,
};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::HiDpi::GetDpiForWindow;
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW, GetMessageW, GetSystemMetrics,
    GetWindowLongPtrW, KillTimer, LoadCursorW, LoadIconW, MessageBoxW, MINMAXINFO, PostMessageW,
    PostQuitMessage, RegisterClassExW, SendMessageW, SetTimer, SetWindowLongPtrW, SetWindowPos,
    ShowWindow, TranslateMessage, BS_DEFPUSHBUTTON, BS_PUSHBUTTON, CS_HREDRAW, CS_VREDRAW,
    GWLP_USERDATA, HMENU, IDC_ARROW, IDCANCEL, IDYES, MB_ICONQUESTION, MB_YESNOCANCEL, MSG,
    SM_CXSCREEN, SM_CYSCREEN, SWP_NOACTIVATE, SWP_NOZORDER, SW_SHOWNOACTIVATE, SW_SHOWNORMAL,
    WM_CLOSE, WM_COMMAND, WM_DESTROY, WM_DPICHANGED, WM_GETMINMAXINFO, WM_SETFONT,
    WM_SETTINGCHANGE, WM_SIZE, WM_TIMER, WNDCLASSEXW,
    WS_CHILD, WS_OVERLAPPEDWINDOW, WS_TABSTOP, WS_VISIBLE,
};

const ID_WV2_TITLE: isize = 5001;
const ID_WV2_DETAIL: isize = 5002;
const ID_WV2_RETRY: isize = 5003;
const ID_WV2_REPAIR: isize = 5004;
const ID_WV2_EXIT: isize = 5005;
const FORCE_CLOSE_TIMEOUT_MS: u32 = 2500;

struct WindowHolder {
    state: Rc<RefCell<HostState>>,
}

unsafe fn make_ui_font(height: i32, bold: bool) -> HFONT {
    CreateFontW(
        height,
        0,
        0,
        0,
        if bold { FW_BOLD.0 as i32 } else { FW_NORMAL.0 as i32 },
        0,
        0,
        0,
        DEFAULT_CHARSET,
        OUT_DEFAULT_PRECIS,
        CLIP_DEFAULT_PRECIS,
        CLEARTYPE_QUALITY,
        (DEFAULT_PITCH.0 | FF_SWISS.0) as u32,
        w!("Segoe UI"),
    )
}

unsafe fn clear_recovery_controls(st: &mut HostState) {
    for h in st.recovery_ctrls.drain(..) {
        let _ = DestroyWindow(h);
    }
    for f in st.recovery_fonts.drain(..) {
        let _ = DeleteObject(f.into());
    }
}

unsafe fn enter_webview_recovery_mode(hwnd: HWND, state: &Rc<RefCell<HostState>>, reason: &str) {
    let mut st = state.borrow_mut();
    st.webview = None;
    st.controller = None;
    clear_recovery_controls(&mut st);

    let dpi = GetDpiForWindow(hwnd).max(96) as f32;
    let sc = |px: i32| -> i32 { (px as f32 * (dpi / 96.0)).round() as i32 };
    let hinst = GetModuleHandleW(None).unwrap_or_default();

    let f_title = make_ui_font(sc(24), true);
    let f_body = make_ui_font(sc(16), false);
    let f_btn = make_ui_font(sc(16), true);

    let title_hwnd = CreateWindowExW(
        Default::default(),
        w!("STATIC"),
        w!("WebView2 运行环境暂不可用，请点击修复或重试"),
        WS_CHILD | WS_VISIBLE,
        sc(72),
        sc(72),
        sc(760),
        sc(34),
        Some(hwnd),
        Some(HMENU(ID_WV2_TITLE as *mut _)),
        Some(hinst.into()),
        None,
    );
    let detail_text = format!(
        "PearMind 依赖系统内置的 Microsoft Edge WebView2 运行时来绘制思维导图画布。\n\n诊断信息：{}\n\n您可以直接点击下方「重试启动」，或前往微软官网一键修复/重装 Evergreen WebView2 Runtime。",
        reason
    );
    let detail_hwnd = CreateWindowExW(
        Default::default(),
        w!("STATIC"),
        &HSTRING::from(detail_text),
        WS_CHILD | WS_VISIBLE,
        sc(72),
        sc(118),
        sc(760),
        sc(130),
        Some(hwnd),
        Some(HMENU(ID_WV2_DETAIL as *mut _)),
        Some(hinst.into()),
        None,
    );
    let retry_hwnd = CreateWindowExW(
        Default::default(),
        w!("BUTTON"),
        w!("🔄 重试启动"),
        WS_CHILD | WS_VISIBLE | WS_TABSTOP | windows::Win32::UI::WindowsAndMessaging::WINDOW_STYLE(BS_DEFPUSHBUTTON as u32),
        sc(72),
        sc(268),
        sc(150),
        sc(40),
        Some(hwnd),
        Some(HMENU(ID_WV2_RETRY as *mut _)),
        Some(hinst.into()),
        None,
    );
    let repair_hwnd = CreateWindowExW(
        Default::default(),
        w!("BUTTON"),
        w!("⬇️ 下载 / 修复 WebView2 Runtime"),
        WS_CHILD | WS_VISIBLE | WS_TABSTOP | windows::Win32::UI::WindowsAndMessaging::WINDOW_STYLE(BS_PUSHBUTTON as u32),
        sc(238),
        sc(268),
        sc(250),
        sc(40),
        Some(hwnd),
        Some(HMENU(ID_WV2_REPAIR as *mut _)),
        Some(hinst.into()),
        None,
    );
    let exit_hwnd = CreateWindowExW(
        Default::default(),
        w!("BUTTON"),
        w!("退出"),
        WS_CHILD | WS_VISIBLE | WS_TABSTOP | windows::Win32::UI::WindowsAndMessaging::WINDOW_STYLE(BS_PUSHBUTTON as u32),
        sc(504),
        sc(268),
        sc(110),
        sc(40),
        Some(hwnd),
        Some(HMENU(ID_WV2_EXIT as *mut _)),
        Some(hinst.into()),
        None,
    );

    if let Ok(h) = title_hwnd {
        SendMessageW(h, WM_SETFONT, Some(WPARAM(f_title.0 as usize)), Some(LPARAM(1)));
        st.recovery_ctrls.push(h);
    }
    if let Ok(h) = detail_hwnd {
        SendMessageW(h, WM_SETFONT, Some(WPARAM(f_body.0 as usize)), Some(LPARAM(1)));
        st.recovery_ctrls.push(h);
    }
    for opt in [retry_hwnd, repair_hwnd, exit_hwnd] {
        if let Ok(h) = opt {
            SendMessageW(h, WM_SETFONT, Some(WPARAM(f_btn.0 as usize)), Some(LPARAM(1)));
            st.recovery_ctrls.push(h);
        }
    }
    st.recovery_fonts.extend([f_title, f_body, f_btn]);
    st.recovery_shown = st.recovery_ctrls.len() >= 5;

    let should_auto_retry = st.wv2_recovery_report.is_some() && st.simulate_wv2_failure;
    st.simulate_wv2_failure = false;
    drop(st);

    if should_auto_retry {
        let _ = PostMessageW(Some(hwnd), WM_APP_RETRY_WEBVIEW, WPARAM(0), LPARAM(0));
    }
}

unsafe extern "system" fn wnd_proc(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    let ptr = GetWindowLongPtrW(hwnd, GWLP_USERDATA) as *mut WindowHolder;
    match msg {
        WM_SIZE => {
            if !ptr.is_null() {
                (&*ptr).state.borrow().resize_webview();
            }
            LRESULT(0)
        }
        WM_GETMINMAXINFO => {
            if lparam.0 != 0 {
                let dpi = GetDpiForWindow(hwnd).max(96) as f32;
                let scale = dpi / 96.0;
                let mmi = &mut *(lparam.0 as *mut MINMAXINFO);
                mmi.ptMinTrackSize.x = (960.0 * scale).round() as i32;
                mmi.ptMinTrackSize.y = (640.0 * scale).round() as i32;
            }
            LRESULT(0)
        }
        WM_DPICHANGED => {
            if !ptr.is_null() && lparam.0 != 0 {
                let rc = &*(lparam.0 as *const windows::Win32::Foundation::RECT);
                let _ = SetWindowPos(
                    hwnd,
                    None,
                    rc.left,
                    rc.top,
                    rc.right - rc.left,
                    rc.bottom - rc.top,
                    Default::default(),
                );
                (&*ptr).state.borrow().resize_webview();
            }
            LRESULT(0)
        }
        WM_APP_POST_JSON => {
            if lparam.0 != 0 {
                let json_str = *Box::from_raw(lparam.0 as *mut String);
                if !ptr.is_null() {
                    if let Some(ref wv) = (&*ptr).state.borrow().webview {
                        let _ = wv.PostWebMessageAsJson(&HSTRING::from(&json_str));
                    }
                }
            }
            LRESULT(0)
        }
        WM_APP_ENTER_RECOVERY => {
            if lparam.0 != 0 {
                let reason = *Box::from_raw(lparam.0 as *mut String);
                if !ptr.is_null() {
                    let st_rc = (&*ptr).state.clone();
                    enter_webview_recovery_mode(hwnd, &st_rc, &reason);
                }
            }
            LRESULT(0)
        }
        WM_APP_RETRY_WEBVIEW => {
            if !ptr.is_null() {
                let st_rc = (&*ptr).state.clone();
                clear_recovery_controls(&mut st_rc.borrow_mut());
                init_webview(st_rc);
            }
            LRESULT(0)
        }
        WM_COMMAND => {
            if !ptr.is_null() {
                let id = (wparam.0 & 0xFFFF) as isize;
                if id == ID_WV2_RETRY {
                    let st_rc = (&*ptr).state.clone();
                    clear_recovery_controls(&mut st_rc.borrow_mut());
                    init_webview(st_rc);
                    return LRESULT(0);
                } else if id == ID_WV2_REPAIR {
                    bridge::open_external_url("https://go.microsoft.com/fwlink/p/?LinkId=2124703");
                    return LRESULT(0);
                } else if id == ID_WV2_EXIT {
                    let _ = DestroyWindow(hwnd);
                    return LRESULT(0);
                }
            }
            DefWindowProcW(hwnd, msg, wparam, lparam)
        }
        WM_SETTINGCHANGE => {
            if !ptr.is_null() {
                let new_dark = bridge::is_system_dark_mode();
                let mut st = (&*ptr).state.borrow_mut();
                if new_dark != st.sys_dark {
                    st.sys_dark = new_dark;
                    apply_dwm_chrome(
                        hwnd,
                        new_dark,
                        if new_dark { "#15261D" } else { "#EEF7EF" },
                        if new_dark { "#ECFDF5" } else { "#163020" },
                    );
                    st.post_json(&json!({
                        "type": "host.systemThemeChanged",
                        "payload": { "systemDark": new_dark }
                    }));
                }
            }
            DefWindowProcW(hwnd, msg, wparam, lparam)
        }
        WM_APP_SELFTEST_DONE | WM_APP_CLOSE_NOW => {
            let _ = DestroyWindow(hwnd);
            LRESULT(0)
        }
        WM_TIMER => {
            if wparam.0 == TIMER_FORCE_CLOSE {
                let _ = KillTimer(Some(hwnd), TIMER_FORCE_CLOSE);
                if !ptr.is_null() {
                    (&*ptr).state.borrow_mut().force_close = true;
                }
                let _ = DestroyWindow(hwnd);
                return LRESULT(0);
            }
            if wparam.0 == TIMER_SELFTEST && !ptr.is_null() {
                let _ = KillTimer(Some(hwnd), TIMER_SELFTEST);
                let (selftest_rp, recov_rp) = {
                    let mut st = (&*ptr).state.borrow_mut();
                    st.exit_code = 1;
                    (
                        st.selftest_report.clone(),
                        st.wv2_recovery_report.clone(),
                    )
                };
                if let Some(rp) = selftest_rp {
                    let _ = fs::write(&rp, b"{\"passed\":false,\"errors\":[\"Self-test timed out.\"]}");
                }
                if let Some(rp) = recov_rp {
                    let _ = fs::write(&rp, b"{\"passed\":false,\"errors\":[\"Recovery test timed out.\"]}");
                }
                let _ = DestroyWindow(hwnd);
                return LRESULT(0);
            }
            DefWindowProcW(hwnd, msg, wparam, lparam)
        }
        WM_CLOSE => {
            if !ptr.is_null() {
                let holder = &*ptr;
                let (is_dirty, force_close, is_headless, has_wv) = {
                    let st = holder.state.borrow();
                    (
                        st.is_dirty,
                        st.force_close,
                        st.is_headless(),
                        st.webview.is_some(),
                    )
                };
                if !force_close && !is_headless {
                    if has_wv {
                        if !is_dirty {
                            let _ = SetTimer(Some(hwnd), TIMER_FORCE_CLOSE, FORCE_CLOSE_TIMEOUT_MS, None);
                        }
                        holder.state.borrow().post_json(&json!({
                            "type": "host.requestClose",
                            "payload": {}
                        }));
                        return LRESULT(0);
                    }
                    if is_dirty {
                        let ans = MessageBoxW(
                            Some(hwnd),
                            w!("当前思维导图有尚未保存的更改，是否在退出前保存？"),
                            w!("梨想 PearMind"),
                            MB_YESNOCANCEL | MB_ICONQUESTION,
                        );
                        if ans == IDCANCEL {
                            return LRESULT(0);
                        }
                        if ans == IDYES {
                            let mut st = holder.state.borrow_mut();
                            st.close_after_save = true;
                            st.post_json(&json!({ "type": "host.saveAndClose", "payload": {} }));
                            return LRESULT(0);
                        }
                    }
                }
            }
            let _ = DestroyWindow(hwnd);
            LRESULT(0)
        }
        WM_DESTROY => {
            if !ptr.is_null() {
                let mut st = (&*ptr).state.borrow_mut();
                st.scheduler.shutdown();
                st.webview = None;
                if let Some(ctrl) = st.controller.take() {
                    let _ = ctrl.Close();
                }
                clear_recovery_controls(&mut st);
                job::terminate_descendant_webview_processes();
            }
            PostQuitMessage(0);
            LRESULT(0)
        }
        _ => DefWindowProcW(hwnd, msg, wparam, lparam),
    }
}

pub fn run_app_window(launch: AppLaunchConfig, runtime_dir: PathBuf, www_dir: PathBuf) -> i32 {
    unsafe {
        let hinstance = GetModuleHandleW(None).unwrap();
        let class_name = w!("PearMindMainWndClass");
        let icon = LoadIconW(Some(hinstance.into()), PCWSTR(1 as *const u16)).unwrap_or_default();

        let wc = WNDCLASSEXW {
            cbSize: std::mem::size_of::<WNDCLASSEXW>() as u32,
            style: CS_HREDRAW | CS_VREDRAW,
            lpfnWndProc: Some(wnd_proc),
            hInstance: hinstance.into(),
            hIcon: icon,
            hIconSm: icon,
            hCursor: LoadCursorW(None, IDC_ARROW).unwrap_or_default(),
            hbrBackground: CreateSolidBrush(COLORREF(0x00F6_FBF6)),
            lpszClassName: class_name,
            ..Default::default()
        };
        RegisterClassExW(&wc);

        let title = HSTRING::from("PearMind");
        let hwnd = CreateWindowExW(
            Default::default(),
            class_name,
            &title,
            WS_OVERLAPPEDWINDOW,
            100,
            100,
            1420,
            900,
            None,
            None,
            Some(hinstance.into()),
            None,
        )
        .expect("CreateWindowExW failed");

        let dpi = GetDpiForWindow(hwnd).max(96) as f32;
        let scale = dpi / 96.0;
        let w = (1380.0 * scale).round() as i32;
        let h = (880.0 * scale).round() as i32;
        let sw = GetSystemMetrics(SM_CXSCREEN);
        let sh = GetSystemMetrics(SM_CYSCREEN);
        let _ = SetWindowPos(hwnd, None, (sw - w).max(40) / 2, (sh - h).max(40) / 2, w, h, Default::default());

        let sys_dark = bridge::is_system_dark_mode();
        apply_dwm_chrome(
            hwnd,
            sys_dark,
            if sys_dark { "#15261D" } else { "#EEF7EF" },
            if sys_dark { "#ECFDF5" } else { "#163020" },
        );

        let paths = bridge::get_app_paths();
        let scheduler = HardwareScheduler::start(paths.local_dir.clone(), hwnd);

        let simulate_wv2_failure = launch.wv2_recovery_test.is_some();
        let is_headless = launch.selftest_report.is_some()
            || launch.wv2_recovery_test.is_some()
            || launch.job_hold_file.is_some();

        let timeout_ms: u32 = 90_000;

        let is_ephemeral_wv2 = is_headless && launch.job_hold_file.is_none();
        let state_rc = Rc::new(RefCell::new(HostState {
            hwnd,
            runtime_dir,
            www_dir,
            startup_file: launch.startup_file,
            selftest_report: launch.selftest_report,
            wv2_recovery_report: launch.wv2_recovery_test,
            job_hold_file: launch.job_hold_file,
            simulate_wv2_failure,
            recovery_shown: false,
            recovery_ctrls: Vec::new(),
            recovery_fonts: Vec::new(),
            paths,
            scheduler,
            environment: None,
            controller: None,
            webview: None,
            is_dirty: false,
            sys_dark,
            force_close: false,
            close_after_save: false,
            exit_code: 0,
        }));

        let holder_ptr = Box::into_raw(Box::new(WindowHolder { state: state_rc.clone() }));
        SetWindowLongPtrW(hwnd, GWLP_USERDATA, holder_ptr as isize);

        if is_headless {
            // Keep a real offscreen 1280x820 surface without stealing focus or throttling Chromium rAF
            let _ = SetWindowPos(
                hwnd,
                None,
                -3200,
                -3200,
                1280,
                820,
                SWP_NOZORDER | SWP_NOACTIVATE,
            );
            let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
            if !state_rc.borrow().job_hold_file.is_some() {
                SetTimer(Some(hwnd), TIMER_SELFTEST, timeout_ms, None);
            }
        } else {
            let _ = ShowWindow(hwnd, SW_SHOWNORMAL);
        }

        init_webview(state_rc.clone());

        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }

        let code = state_rc.borrow().exit_code;
        SetWindowLongPtrW(hwnd, GWLP_USERDATA, 0);
        let _ = Box::from_raw(holder_ptr);
        if is_ephemeral_wv2 {
            let tmp_wv2 = std::env::temp_dir().join(format!("PearMind-SelfTest-WV2-{}", std::process::id()));
            let _ = fs::remove_dir_all(&tmp_wv2);
        }
        code
    }
}
