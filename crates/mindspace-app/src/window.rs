use crate::bridge;
use crate::webview::{
    apply_dwm_chrome, init_webview, HostState, TIMER_SELFTEST, WM_APP_CLOSE_NOW,
    WM_APP_POST_JSON, WM_APP_SELFTEST_DONE,
};
use serde_json::json;
use std::cell::RefCell;
use std::fs;
use std::path::PathBuf;
use std::rc::Rc;
use windows::core::{w, HSTRING, PCWSTR};
use windows::Win32::Foundation::{COLORREF, HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::Graphics::Gdi::CreateSolidBrush;
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::HiDpi::GetDpiForWindow;
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW, GetMessageW, GetSystemMetrics,
    GetWindowLongPtrW, KillTimer, LoadCursorW, LoadIconW, MessageBoxW, PostQuitMessage,
    RegisterClassExW, SetTimer, SetWindowLongPtrW, SetWindowPos, ShowWindow, TranslateMessage,
    CS_HREDRAW, CS_VREDRAW, GWLP_USERDATA, IDC_ARROW, IDCANCEL, IDYES, MB_ICONQUESTION,
    MB_YESNOCANCEL, MSG, SM_CXSCREEN, SM_CYSCREEN, SW_HIDE, SW_MINIMIZE, SW_SHOWNORMAL, WM_CLOSE,
    WM_DESTROY, WM_DPICHANGED, WM_SIZE, WM_TIMER, WNDCLASSEXW, WS_OVERLAPPEDWINDOW,
};

struct WindowHolder {
    state: Rc<RefCell<HostState>>,
}

unsafe extern "system" fn wnd_proc(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    let ptr = GetWindowLongPtrW(hwnd, GWLP_USERDATA) as *mut WindowHolder;
    match msg {
        WM_SIZE => {
            if !ptr.is_null() {
                let holder = &*ptr;
                holder.state.borrow().resize_webview();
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
        WM_APP_SELFTEST_DONE | WM_APP_CLOSE_NOW => {
            let _ = DestroyWindow(hwnd);
            LRESULT(0)
        }
        WM_TIMER => {
            if wparam.0 == TIMER_SELFTEST && !ptr.is_null() {
                let _ = KillTimer(Some(hwnd), TIMER_SELFTEST);
                let report_opt = {
                    let mut st = (&*ptr).state.borrow_mut();
                    st.exit_code = 1;
                    st.selftest_report.clone()
                };
                if let Some(rp) = report_opt {
                    let _ = fs::write(&rp, b"{\"passed\":false,\"errors\":[\"Self-test timed out after 45s.\"]}");
                }
                let _ = DestroyWindow(hwnd);
                return LRESULT(0);
            }
            DefWindowProcW(hwnd, msg, wparam, lparam)
        }
        WM_CLOSE => {
            if !ptr.is_null() {
                let holder = &*ptr;
                let (is_dirty, force_close, is_selftest) = {
                    let st = holder.state.borrow();
                    (st.is_dirty, st.force_close, st.selftest_report.is_some())
                };
                if !force_close && !is_selftest && is_dirty {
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
            let _ = DestroyWindow(hwnd);
            LRESULT(0)
        }
        WM_DESTROY => {
            PostQuitMessage(0);
            LRESULT(0)
        }
        _ => DefWindowProcW(hwnd, msg, wparam, lparam),
    }
}

pub fn run_app_window(
    startup_file: Option<PathBuf>,
    selftest_report: Option<PathBuf>,
    runtime_dir: PathBuf,
    www_dir: PathBuf,
) -> i32 {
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

        apply_dwm_chrome(hwnd, false, "#EEF7EF", "#163020");

        let is_selftest = selftest_report.is_some();
        let state_rc = Rc::new(RefCell::new(HostState {
            hwnd,
            runtime_dir,
            www_dir,
            startup_file,
            selftest_report,
            paths: bridge::get_app_paths(),
            environment: None,
            controller: None,
            webview: None,
            is_dirty: false,
            force_close: false,
            close_after_save: false,
            exit_code: 0,
        }));

        let holder_ptr = Box::into_raw(Box::new(WindowHolder { state: state_rc.clone() }));
        SetWindowLongPtrW(hwnd, GWLP_USERDATA, holder_ptr as isize);

        if is_selftest {
            let _ = ShowWindow(hwnd, SW_MINIMIZE);
            let _ = ShowWindow(hwnd, SW_HIDE);
            SetTimer(Some(hwnd), TIMER_SELFTEST, 45_000, None);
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
        if is_selftest {
            let tmp_wv2 = std::env::temp_dir().join(format!("PearMind-SelfTest-WV2-{}", std::process::id()));
            let _ = fs::remove_dir_all(&tmp_wv2);
        }
        code
    }
}
