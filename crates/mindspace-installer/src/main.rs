#![windows_subsystem = "windows"]

use std::cmp::Ordering;
use std::env;
use std::fs::{self, File};
use std::io::Cursor;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::thread;
use windows::core::{w, BOOL, Interface, HSTRING, PCWSTR, PWSTR};
use windows::Win32::Foundation::{COLORREF, HWND, LPARAM, LRESULT, RECT, WPARAM};
use windows::Win32::Graphics::Dwm::DwmSetWindowAttribute;
use windows::Win32::Graphics::Gdi::{
    BeginPaint, BitBlt, CreateCompatibleDC, CreateDIBSection, CreateFontW, CreatePen,
    CreateSolidBrush, DeleteDC, DeleteObject, EndPaint, FillRect, InvalidateRect, RoundRect,
    SelectObject, SetBkColor, SetBkMode, SetTextColor, BITMAPINFO, BITMAPINFOHEADER, BI_RGB,
    CLEARTYPE_QUALITY, CLIP_DEFAULT_PRECIS, DEFAULT_CHARSET, DEFAULT_PITCH, DIB_RGB_COLORS,
    DT_CENTER, DT_SINGLELINE, DT_VCENTER, FF_SWISS, FW_BOLD, FW_NORMAL, HBRUSH, HDC, HFONT,
    OPAQUE, OUT_DEFAULT_PRECIS, PAINTSTRUCT, PS_SOLID, SRCCOPY, TRANSPARENT,
};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, IPersistFile,
    CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED,
};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::System::Registry::{
    RegCloseKey, RegCreateKeyExW, RegDeleteTreeW, RegDeleteValueW, RegOpenKeyExW,
    RegQueryValueExW, RegSetValueExW, HKEY, HKEY_CURRENT_USER, KEY_READ, KEY_SET_VALUE, KEY_WRITE,
    REG_DWORD, REG_OPTION_NON_VOLATILE, REG_SZ,
};
use windows::Win32::System::Threading::CREATE_NO_WINDOW;
use windows::Win32::UI::Controls::{
    InitCommonControlsEx, DRAWITEMSTRUCT, ICC_PROGRESS_CLASS, ICC_STANDARD_CLASSES,
    INITCOMMONCONTROLSEX, ODS_DISABLED, ODS_SELECTED, PBM_SETPOS,
};
use windows::Win32::UI::HiDpi::{
    GetDpiForWindow, SetProcessDpiAwarenessContext, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2,
};
use windows::Win32::UI::Input::KeyboardAndMouse::EnableWindow;
use windows::Win32::UI::Shell::Common::IObjectArray;
use windows::Win32::UI::Shell::{
    FileOpenDialog, FOLDERID_Desktop, FOLDERID_LocalAppData, FOLDERID_Programs,
    FOLDERID_RoamingAppData, IFileOpenDialog, IShellLinkW, SHChangeNotify, SHGetKnownFolderPath,
    ShellExecuteW, ShellLink, FOS_FORCEFILESYSTEM, FOS_PICKFOLDERS, KNOWN_FOLDER_FLAG,
    SHCNE_ASSOCCHANGED, SHCNF_IDLIST, SIGDN_FILESYSPATH,
};
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW, EnumChildWindows,
    GetMessageW, GetSystemMetrics, GetWindowLongPtrW, GetWindowLongW, GetWindowTextLengthW,
    GetWindowTextW, LoadCursorW, LoadIconW, MessageBoxW, PostMessageW, PostQuitMessage,
    RegisterClassExW, SendMessageW, SetWindowLongPtrW, SetWindowPos, SetWindowTextW, ShowWindow,
    TranslateMessage, BM_GETCHECK, BM_SETCHECK, BS_AUTOCHECKBOX, BS_AUTORADIOBUTTON, BS_OWNERDRAW,
    CS_HREDRAW, CS_VREDRAW, ES_AUTOHSCROLL, GWLP_USERDATA, GWL_STYLE, IDC_ARROW, IDYES,
    MB_ICONERROR, MB_ICONQUESTION, MB_ICONWARNING, MB_OK, MB_YESNO, MSG, SM_CXSCREEN, SM_CYSCREEN,
    SWP_NOMOVE, SWP_NOZORDER, SW_HIDE, SW_SHOWNORMAL, WM_APP, WM_COMMAND, WM_CTLCOLOREDIT,
    WM_CTLCOLORSTATIC, WM_DESTROY, WM_DRAWITEM, WM_PAINT, WM_SETFONT, WM_SETTINGCHANGE,
    WNDCLASSEXW, WS_BORDER, WS_CAPTION, WS_CHILD, WS_GROUP, WS_MINIMIZEBOX, WS_SYSMENU,
    WS_TABSTOP, WS_VISIBLE,
};

const APP_VERSION: &str = env!("MINDSPACE_VERSION");
const PAYLOAD_ZIP: &[u8] = include_bytes!("../../../build/payload.zip");
const LOGO_RGBA_256: &[u8] = include_bytes!("../../../build/installer-logo-256.rgba");
const REAL_UNINSTALL_ROOT: &str = r"Software\Microsoft\Windows\CurrentVersion\Uninstall";
const RUN_REG_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";

const ID_DESC_LBL: isize = 100;
const ID_PATH_EDIT: isize = 101;
const ID_INSTALL_BTN: isize = 102;
const ID_ADV_BTN: isize = 103;
const ID_PROGRESS: isize = 104;
const ID_BROWSE_BTN: isize = 105;
const ID_ACTUAL_LBL: isize = 106;
const ID_RAD_UPGRADE: isize = 107;
const ID_RAD_REPAIR: isize = 108;
const ID_RAD_UNINSTALL: isize = 109;
const ID_CHK_DESKTOP: isize = 110;
const ID_CHK_STARTMENU: isize = 111;
const ID_CHK_ASSOC: isize = 112;
const ID_CHK_AUTOSTART: isize = 113;

const EN_KILLFOCUS_CODE: u16 = 0x0200;
const EN_CHANGE_CODE: u16 = 0x0300;
const WM_APP_PROGRESS: u32 = WM_APP + 1;
const WM_APP_DONE: u32 = WM_APP + 2;
const WM_APP_ERR: u32 = WM_APP + 3;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum ActionMode {
    FreshInstall,
    Upgrade,
    Repair,
    UninstallOld,
}

#[derive(Clone, Debug)]
struct InstalledApp {
    display_name: String,
    version: String,
    install_dir: PathBuf,
    uninstall_subkey: String,
}

impl InstalledApp {
    fn is_legacy_brand(&self) -> bool {
        !self.uninstall_subkey.eq_ignore_ascii_case("PearMind")
    }
}

struct TaskOutcome {
    mode: ActionMode,
    launch_exe: Option<PathBuf>,
    message: String,
}

const fn rgb(r: u8, g: u8, b: u8) -> COLORREF {
    COLORREF(((b as u32) << 16) | ((g as u32) << 8) | (r as u32))
}

struct ThemePalette {
    canvas_bg: COLORREF,
    card_bg: COLORREF,
    card_border: COLORREF,
    edit_bg: COLORREF,
    text_primary: COLORREF,
    text_emerald: COLORREF,
    btn_primary: COLORREF,
    btn_primary_pressed: COLORREF,
    btn_primary_disabled: COLORREF,
    btn_sec: COLORREF,
    btn_sec_pressed: COLORREF,
    btn_sec_border: COLORREF,
    track_bg: COLORREF,
    caption_bg: COLORREF,
}

fn palette_for(dark: bool) -> ThemePalette {
    if dark {
        ThemePalette {
            canvas_bg: rgb(14, 26, 20),
            card_bg: rgb(21, 38, 29),
            card_border: rgb(42, 74, 56),
            edit_bg: rgb(12, 22, 17),
            text_primary: rgb(236, 253, 245),
            text_emerald: rgb(74, 222, 128),
            btn_primary: rgb(22, 163, 74),
            btn_primary_pressed: rgb(21, 128, 61),
            btn_primary_disabled: rgb(51, 65, 85),
            btn_sec: rgb(28, 53, 39),
            btn_sec_pressed: rgb(37, 68, 51),
            btn_sec_border: rgb(53, 94, 71),
            track_bg: rgb(30, 56, 42),
            caption_bg: rgb(15, 61, 36),
        }
    } else {
        ThemePalette {
            canvas_bg: rgb(255, 255, 255),
            card_bg: rgb(255, 255, 255),
            card_border: rgb(216, 235, 220),
            edit_bg: rgb(255, 255, 255),
            text_primary: rgb(15, 45, 29),
            text_emerald: rgb(21, 128, 61),
            btn_primary: rgb(22, 163, 74),
            btn_primary_pressed: rgb(21, 128, 61),
            btn_primary_disabled: rgb(148, 163, 184),
            btn_sec: rgb(242, 249, 244),
            btn_sec_pressed: rgb(220, 252, 231),
            btn_sec_border: rgb(199, 223, 201),
            track_bg: rgb(230, 244, 233),
            caption_bg: rgb(21, 128, 61),
        }
    }
}

unsafe fn is_system_dark_mode() -> bool {
    let mut hkey = HKEY::default();
    let subkey = w!(r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize");
    if RegOpenKeyExW(HKEY_CURRENT_USER, subkey, Some(0), KEY_READ, &mut hkey).is_ok() {
        let mut val: u32 = 1;
        let mut size = std::mem::size_of::<u32>() as u32;
        let ok = RegQueryValueExW(
            hkey,
            w!("AppsUseLightTheme"),
            None,
            None,
            Some(&mut val as *mut u32 as *mut u8),
            Some(&mut size),
        )
        .is_ok();
        let _ = RegCloseKey(hkey);
        if ok {
            return val == 0;
        }
    }
    false
}

unsafe fn apply_installer_dwm_chrome(hwnd: HWND, dark: bool) {
    use windows::Win32::Graphics::Dwm::DWMWINDOWATTRIBUTE;
    let pal = palette_for(dark);
    let round: i32 = 2;
    let _ = DwmSetWindowAttribute(hwnd, DWMWINDOWATTRIBUTE(33), &round as *const _ as *const _, 4);
    let dark_val: i32 = if dark { 1 } else { 0 };
    let _ = DwmSetWindowAttribute(hwnd, DWMWINDOWATTRIBUTE(20), &dark_val as *const _ as *const _, 4);
    let cap_val = pal.caption_bg.0;
    let _ = DwmSetWindowAttribute(hwnd, DWMWINDOWATTRIBUTE(35), &cap_val as *const _ as *const _, 4);
    let txt_val = rgb(255, 255, 255).0;
    let _ = DwmSetWindowAttribute(hwnd, DWMWINDOWATTRIBUTE(36), &txt_val as *const _ as *const _, 4);
}

struct AppState {
    hwnd: HWND,
    scale: f32,
    font_normal: HFONT,
    font_bold: HFONT,
    font_title: HFONT,
    font_sub: HFONT,
    dark_mode: bool,
    bg_brush: HBRUSH,
    card_brush: HBRUSH,
    edit_brush: HBRUSH,
    progress_pct: i32,
    detected: Option<InstalledApp>,
    mode: ActionMode,
    advanced_open: bool,
    installing: bool,
    desc_lbl: HWND,
    path_edit: HWND,
    install_btn: HWND,
    adv_btn: HWND,
    progress: HWND,
    browse_btn: HWND,
    actual_lbl: HWND,
    rad_upgrade: HWND,
    rad_repair: HWND,
    rad_uninstall: HWND,
    chk_desktop: HWND,
    chk_start: HWND,
    chk_assoc: HWND,
    chk_autostart: HWND,
    installed_exe: Option<PathBuf>,
}

impl AppState {
    fn s(&self, px: i32) -> i32 {
        (px as f32 * self.scale).round() as i32
    }
}

pub fn resolve_install_dir(selected: &Path) -> PathBuf {
    let mut trimmed = selected
        .to_string_lossy()
        .trim()
        .trim_end_matches(&['\\', '/'][..])
        .to_string();
    if trimmed.is_empty() {
        return get_default_parent_dir().join("PearMind");
    }
    if trimmed.len() == 2 && trimmed.as_bytes()[1] == b':' {
        trimmed.push('\\');
    }
    let clean = PathBuf::from(&trimmed);
    if let Some(name) = clean.file_name().and_then(|n| n.to_str()) {
        if name.eq_ignore_ascii_case("PearMind") {
            return clean;
        }
    }
    clean.join("PearMind")
}

pub fn compare_semver(a: &str, b: &str) -> Ordering {
    let parse = |s: &str| -> (u32, u32, u32) {
        let cleaned = s.trim().trim_start_matches(&['v', 'V'][..]);
        let mut nums = cleaned.split('.').map(|p| {
            let digits: String = p.chars().take_while(|c| c.is_ascii_digit()).collect();
            digits.parse::<u32>().unwrap_or(0)
        });
        (
            nums.next().unwrap_or(0),
            nums.next().unwrap_or(0),
            nums.next().unwrap_or(0),
        )
    };
    parse(a).cmp(&parse(b))
}

fn known_folder(id: &windows::core::GUID) -> Option<PathBuf> {
    unsafe {
        let ptr: PWSTR = SHGetKnownFolderPath(id, KNOWN_FOLDER_FLAG(0), None).ok()?;
        let s = ptr.to_string().ok();
        CoTaskMemFree(Some(ptr.0 as *const _));
        s.map(PathBuf::from)
    }
}

fn get_default_parent_dir() -> PathBuf {
    if let Some(local) = known_folder(&FOLDERID_LocalAppData) {
        return local.join("Programs");
    }
    PathBuf::from(r"C:\Programs")
}

fn reg_get_sz(subkey: &str, name: &str) -> Option<String> {
    unsafe {
        let mut hkey = HKEY::default();
        let sub_h = HSTRING::from(subkey);
        if RegOpenKeyExW(HKEY_CURRENT_USER, &sub_h, Some(0), KEY_READ, &mut hkey).is_err() {
            return None;
        }
        let name_h = HSTRING::from(name);
        let mut byte_len = 0u32;
        let res = RegQueryValueExW(hkey, &name_h, None, None, None, Some(&mut byte_len));
        if res.is_err() || byte_len < 2 {
            let _ = RegCloseKey(hkey);
            return None;
        }
        let mut buf = vec![0u16; (byte_len / 2 + 1) as usize];
        let res2 = RegQueryValueExW(
            hkey,
            &name_h,
            None,
            None,
            Some(buf.as_mut_ptr() as *mut u8),
            Some(&mut byte_len),
        );
        let _ = RegCloseKey(hkey);
        if res2.is_err() {
            return None;
        }
        let used = (byte_len as usize / 2).min(buf.len());
        let nul_pos = buf[..used].iter().position(|&c| c == 0).unwrap_or(used);
        let out = String::from_utf16_lossy(&buf[..nul_pos]).trim().to_string();
        if out.is_empty() {
            None
        } else {
            Some(out)
        }
    }
}

fn reg_set_sz(subkey: &str, name: Option<&str>, val: &str) {
    unsafe {
        let mut hkey = HKEY::default();
        let sub_h = HSTRING::from(subkey);
        if RegCreateKeyExW(
            HKEY_CURRENT_USER,
            &sub_h,
            Some(0),
            None,
            REG_OPTION_NON_VOLATILE,
            KEY_WRITE,
            None,
            &mut hkey,
            None,
        )
        .is_ok()
        {
            let mut wide: Vec<u16> = val.encode_utf16().collect();
            wide.push(0);
            let bytes: &[u8] =
                std::slice::from_raw_parts(wide.as_ptr() as *const u8, wide.len() * 2);
            let name_h = name.map(HSTRING::from);
            let name_p = name_h
                .as_ref()
                .map(|h| PCWSTR(h.as_ptr()))
                .unwrap_or(PCWSTR::null());
            let _ = RegSetValueExW(hkey, name_p, Some(0), REG_SZ, Some(bytes));
            let _ = RegCloseKey(hkey);
        }
    }
}

fn reg_set_dword(subkey: &str, name: &str, val: u32) {
    unsafe {
        let mut hkey = HKEY::default();
        let sub_h = HSTRING::from(subkey);
        if RegCreateKeyExW(
            HKEY_CURRENT_USER,
            &sub_h,
            Some(0),
            None,
            REG_OPTION_NON_VOLATILE,
            KEY_WRITE,
            None,
            &mut hkey,
            None,
        )
        .is_ok()
        {
            let name_h = HSTRING::from(name);
            let bytes = val.to_le_bytes();
            let _ = RegSetValueExW(hkey, &name_h, Some(0), REG_DWORD, Some(&bytes));
            let _ = RegCloseKey(hkey);
        }
    }
}

fn reg_delete_tree(subkey: &str) {
    unsafe {
        let _ = RegDeleteTreeW(HKEY_CURRENT_USER, &HSTRING::from(subkey));
    }
}

fn reg_delete_value(subkey: &str, name: &str) {
    unsafe {
        let mut hkey = HKEY::default();
        if RegOpenKeyExW(HKEY_CURRENT_USER, &HSTRING::from(subkey), Some(0), KEY_SET_VALUE, &mut hkey).is_ok() {
            let _ = RegDeleteValueW(hkey, &HSTRING::from(name));
            let _ = RegCloseKey(hkey);
        }
    }
}

fn detect_installed_with_root(uninstall_root: &str, check_default_disk_fallback: bool) -> Option<InstalledApp> {
    let candidates = [
        ("PearMind", "PearMind.exe", "梨想 PearMind", "未知版本"),
        ("Pearmin", "Pearmin.exe", "梨想 Pearmin", "2.2.0"),
        ("MindSpace", "MindSpace.exe", "MindSpace 思维导图", "2.1.0"),
    ];

    for (subkey, exe_name, fallback_name, fallback_ver) in candidates {
        let reg_key = format!(r"{}\{}", uninstall_root, subkey);
        if let Some(loc) = reg_get_sz(&reg_key, "InstallLocation") {
            let p = PathBuf::from(&loc);
            if p.exists() && (p.join(exe_name).exists() || p.join("Uninstall.exe").exists()) {
                let ver = reg_get_sz(&reg_key, "DisplayVersion").unwrap_or_else(|| fallback_ver.to_string());
                let name = reg_get_sz(&reg_key, "DisplayName").unwrap_or_else(|| fallback_name.to_string());
                return Some(InstalledApp {
                    display_name: name,
                    version: ver,
                    install_dir: p,
                    uninstall_subkey: subkey.to_string(),
                });
            }
        }

        if check_default_disk_fallback {
            let def_dir = get_default_parent_dir().join(subkey);
            if def_dir.join(exe_name).exists() {
                return Some(InstalledApp {
                    display_name: fallback_name.to_string(),
                    version: fallback_ver.to_string(),
                    install_dir: def_dir,
                    uninstall_subkey: subkey.to_string(),
                });
            }
        }
    }

    None
}

fn extract_payload_to<F: FnMut(i32)>(target_dir: &Path, mut on_progress: F) -> Result<u64, String> {
    fs::create_dir_all(target_dir)
        .map_err(|e| format!("无法创建安装目录 {}: {}", target_dir.display(), e))?;
    let mut archive = zip::ZipArchive::new(Cursor::new(PAYLOAD_ZIP))
        .map_err(|e| format!("读取内置安装包负载失败: {}", e))?;

    let total = archive.len().max(1);
    let mut total_bytes = 0u64;

    for i in 0..archive.len() {
        let mut file = archive.by_index(i).map_err(|e| e.to_string())?;
        let rel = match file.enclosed_name() {
            Some(p) => p.to_path_buf(),
            None => continue,
        };
        let dest = target_dir.join(&rel);
        if file.is_dir() {
            fs::create_dir_all(&dest).map_err(|e| e.to_string())?;
        } else {
            if let Some(parent) = dest.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            let mut out = File::create(&dest).map_err(|e| format!("写入 {} 失败: {}", dest.display(), e))?;
            std::io::copy(&mut file, &mut out).map_err(|e| e.to_string())?;
            total_bytes += file.size();
        }
        on_progress(((i + 1) * 76 / total) as i32);
    }
    Ok(total_bytes)
}

fn stop_running_instances() {
    for exe in ["PearMind.exe", "Pearmin.exe", "MindSpace.exe"] {
        let _ = Command::new("taskkill.exe")
            .args(["/F", "/IM", exe])
            .creation_flags(CREATE_NO_WINDOW.0)
            .output();
    }
}

fn migrate_legacy_appdata() {
    if let Some(roam) = known_folder(&FOLDERID_RoamingAppData) {
        let dst = roam.join("PearMind");
        let _ = fs::create_dir_all(&dst);
        for legacy_name in ["Pearmin", "MindSpace"] {
            let src = roam.join(legacy_name);
            if src.exists() {
                for fname in ["settings.json", "recent.json"] {
                    let s = src.join(fname);
                    let d = dst.join(fname);
                    if s.exists() && !d.exists() {
                        let _ = fs::copy(s, d);
                    }
                }
            }
        }
    }
}

fn clear_runtime_cache() {
    if let Some(local) = known_folder(&FOLDERID_LocalAppData) {
        let _ = fs::remove_dir_all(local.join("PearMind").join("Runtime"));
        let _ = fs::remove_dir_all(local.join("Pearmin").join("Runtime"));
        let _ = fs::remove_dir_all(local.join("MindSpace").join("Runtime"));
    }
}

fn create_shortcut(
    lnk_path: &Path,
    target_exe: &Path,
    work_dir: &Path,
    ico_path: &Path,
    desc: &str,
) -> Result<(), String> {
    unsafe {
        let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)
            .map_err(|e| format!("ShellLink error: {}", e))?;
        link.SetPath(&HSTRING::from(target_exe.to_string_lossy().as_ref()))
            .map_err(|e| e.to_string())?;
        link.SetWorkingDirectory(&HSTRING::from(work_dir.to_string_lossy().as_ref()))
            .map_err(|e| e.to_string())?;
        link.SetDescription(&HSTRING::from(desc))
            .map_err(|e| e.to_string())?;
        if ico_path.exists() {
            link.SetIconLocation(&HSTRING::from(ico_path.to_string_lossy().as_ref()), 0)
                .map_err(|e| e.to_string())?;
        }
        let persist: IPersistFile = link.cast().map_err(|e| e.to_string())?;
        if let Some(parent) = lnk_path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        persist
            .Save(&HSTRING::from(lnk_path.to_string_lossy().as_ref()), true)
            .map_err(|e| format!("保存快捷方式失败: {}", e))?;
    }
    Ok(())
}

fn remove_known_shortcuts(legacy_subkey: Option<&str>, remove_pearmind: bool) {
    for folder_id in [FOLDERID_Desktop, FOLDERID_Programs] {
        if let Some(dir) = known_folder(&folder_id) {
            if remove_pearmind {
                let _ = fs::remove_file(dir.join("梨想 PearMind.lnk"));
                let _ = fs::remove_file(dir.join("PearMind.lnk"));
            }
            if matches!(legacy_subkey, Some("Pearmin")) || remove_pearmind {
                let _ = fs::remove_file(dir.join("梨想 Pearmin.lnk"));
                let _ = fs::remove_file(dir.join("Pearmin.lnk"));
            }
            if matches!(legacy_subkey, Some("MindSpace")) || remove_pearmind {
                let _ = fs::remove_file(dir.join("MindSpace.lnk"));
            }
        }
    }
}

fn register_file_association(exe_path: &Path, ico_path: &Path) {
    let exe_str = exe_path.to_string_lossy().to_string();
    let ico_str = if ico_path.exists() {
        ico_path.to_string_lossy().to_string()
    } else {
        format!("{},0", exe_str)
    };
    reg_set_sz(r"Software\Classes\.mind", None, "PearMind.Document");
    reg_set_sz(r"Software\Classes\.pearmind", None, "PearMind.Document");
    reg_set_sz(r"Software\Classes\PearMind.Document", None, "梨想 PearMind 思维导图文档");
    reg_set_sz(r"Software\Classes\PearMind.Document\DefaultIcon", None, &ico_str);
    reg_set_sz(
        r"Software\Classes\PearMind.Document\shell\open\command",
        None,
        &format!("\"{}\" \"%1\"", exe_str),
    );
    // Keep legacy .pearmin and .mindspace files double-clickable with PearMind.exe
    reg_set_sz(r"Software\Classes\.pearmin", None, "PearMind.Document");
    reg_set_sz(r"Software\Classes\.mindspace", None, "PearMind.Document");
}

fn register_uninstall_entry(
    uninstall_root: &str,
    product_subkey: &str,
    install_dir: &Path,
    exe_path: &Path,
    uninstall_path: &Path,
    ico_path: &Path,
    total_bytes: u64,
) {
    let key = format!(r"{}\{}", uninstall_root, product_subkey);
    let ico_str = if ico_path.exists() {
        ico_path.to_string_lossy().to_string()
    } else {
        exe_path.to_string_lossy().to_string()
    };
    reg_set_sz(&key, Some("DisplayName"), "梨想 PearMind");
    reg_set_sz(&key, Some("DisplayVersion"), APP_VERSION);
    reg_set_sz(&key, Some("Publisher"), "PearMind Studio (梨想)");
    reg_set_sz(&key, Some("InstallLocation"), &install_dir.to_string_lossy());
    reg_set_sz(&key, Some("DisplayIcon"), &ico_str);
    reg_set_sz(
        &key,
        Some("UninstallString"),
        &format!("\"{}\"", uninstall_path.to_string_lossy()),
    );
    reg_set_dword(&key, "EstimatedSize", (total_bytes / 1024).max(1024) as u32);
    reg_set_dword(&key, "NoModify", 1);
    reg_set_dword(&key, "NoRepair", 1);
}

fn cleanup_legacy_brand_install(uninstall_root: &str, legacy: &InstalledApp, real_env: bool) {
    if real_env {
        migrate_legacy_appdata();
        remove_known_shortcuts(Some(&legacy.uninstall_subkey), false);
        reg_delete_tree(r"Software\Classes\Pearmin.Document");
        reg_delete_tree(r"Software\Classes\MindSpace.Document");
    }
    reg_delete_tree(&format!(r"{}\{}", uninstall_root, legacy.uninstall_subkey));
    if legacy.install_dir.exists() {
        let _ = fs::remove_dir_all(&legacy.install_dir);
    }
}

#[allow(clippy::too_many_arguments)]
fn run_action_sync<F: FnMut(i32)>(
    mode: ActionMode,
    detected: Option<&InstalledApp>,
    selected_dir: &Path,
    mk_desktop: bool,
    mk_start: bool,
    mk_assoc: bool,
    mk_autostart: bool,
    uninstall_root: &str,
    real_env: bool,
    mut on_progress: F,
) -> Result<TaskOutcome, String> {
    if real_env && mode != ActionMode::FreshInstall {
        stop_running_instances();
    }

    if mode == ActionMode::UninstallOld {
        on_progress(25);
        let target_app = detected.ok_or_else(|| "未检测到需要卸载的已安装版本。".to_string())?;
        if real_env {
            let legacy_key = if target_app.is_legacy_brand() {
                Some(target_app.uninstall_subkey.as_str())
            } else {
                None
            };
            remove_known_shortcuts(legacy_key, !target_app.is_legacy_brand());
            clear_runtime_cache();
            match target_app.uninstall_subkey.as_str() {
                "MindSpace" => {
                    reg_delete_tree(r"Software\Classes\.mindspace");
                    reg_delete_tree(r"Software\Classes\MindSpace.Document");
                }
                "Pearmin" => {
                    reg_delete_tree(r"Software\Classes\.pearmin");
                    reg_delete_tree(r"Software\Classes\Pearmin.Document");
                }
                _ => {
                    reg_delete_tree(r"Software\Classes\.mind");
                    reg_delete_tree(r"Software\Classes\.pearmind");
                    reg_delete_tree(r"Software\Classes\.pearmin");
                    reg_delete_tree(r"Software\Classes\.mindspace");
                    reg_delete_tree(r"Software\Classes\PearMind.Document");
                    reg_delete_value(RUN_REG_KEY, "PearMind");
                }
            }
            unsafe {
                SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, None, None);
            }
        }
        on_progress(82);
        reg_delete_tree(&format!(r"{}\{}", uninstall_root, target_app.uninstall_subkey));
        if target_app.install_dir.exists() {
            fs::remove_dir_all(&target_app.install_dir)
                .map_err(|e| format!("卸载目录清理失败（请先关闭占用程序）: {}", e))?;
        }
        on_progress(100);
        return Ok(TaskOutcome {
            mode,
            launch_exe: None,
            message: format!("已成功卸载旧版本：{} ({})", target_app.display_name, target_app.version),
        });
    }

    let install_dir = if mode == ActionMode::Repair {
        detected
            .map(|d| d.install_dir.clone())
            .unwrap_or_else(|| resolve_install_dir(selected_dir))
    } else {
        resolve_install_dir(selected_dir)
    };

    if mode == ActionMode::Upgrade {
        if let Some(old) = detected {
            if old.is_legacy_brand() {
                cleanup_legacy_brand_install(uninstall_root, old, real_env);
            }
        }
    }

    if real_env && (mode == ActionMode::Upgrade || mode == ActionMode::Repair) {
        clear_runtime_cache();
    }

    on_progress(5);
    let total_bytes = extract_payload_to(&install_dir, &mut on_progress)?;
    let exe_path = install_dir.join("PearMind.exe");
    let uninstall_path = install_dir.join("Uninstall.exe");
    let ico_path = install_dir.join("PearMind.ico");

    on_progress(82);
    if real_env {
        if mode == ActionMode::Upgrade {
            remove_known_shortcuts(Some("Pearmin"), false);
            remove_known_shortcuts(Some("MindSpace"), false);
        }
        if mk_desktop {
            if let Some(desk) = known_folder(&FOLDERID_Desktop) {
                create_shortcut(
                    &desk.join("梨想 PearMind.lnk"),
                    &exe_path,
                    &install_dir,
                    &ico_path,
                    "梨想 PearMind 思维导图",
                )?;
            }
        }
        if mk_start {
            if let Some(prog) = known_folder(&FOLDERID_Programs) {
                create_shortcut(
                    &prog.join("梨想 PearMind.lnk"),
                    &exe_path,
                    &install_dir,
                    &ico_path,
                    "梨想 PearMind 思维导图",
                )?;
            }
        }
        if mk_assoc || mode == ActionMode::Repair {
            register_file_association(&exe_path, &ico_path);
        }
        if mk_autostart {
            reg_set_sz(
                RUN_REG_KEY,
                Some("PearMind"),
                &format!("\"{}\"", exe_path.to_string_lossy()),
            );
        } else {
            reg_delete_value(RUN_REG_KEY, "PearMind");
        }
        unsafe {
            SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, None, None);
        }
    }

    on_progress(92);
    register_uninstall_entry(
        uninstall_root,
        "PearMind",
        &install_dir,
        &exe_path,
        &uninstall_path,
        &ico_path,
        total_bytes,
    );
    on_progress(100);

    let msg = match mode {
        ActionMode::Upgrade => format!("升级完成！已更新至 PearMind v{}", APP_VERSION),
        ActionMode::Repair => "修复完成！全部组件已恢复正常。".to_string(),
        _ => "安装完成！点击「开始使用」立即开启 PearMind。".to_string(),
    };
    Ok(TaskOutcome {
        mode,
        launch_exe: Some(exe_path),
        message: msg,
    })
}

fn get_hwnd_text(hwnd: HWND) -> String {
    unsafe {
        let len = GetWindowTextLengthW(hwnd);
        if len <= 0 {
            return String::new();
        }
        let mut buf = vec![0u16; (len + 1) as usize];
        let copied = GetWindowTextW(hwnd, &mut buf);
        String::from_utf16_lossy(&buf[..copied as usize])
    }
}

fn set_hwnd_text(hwnd: HWND, text: &str) {
    unsafe {
        let _ = SetWindowTextW(hwnd, &HSTRING::from(text));
    }
}

fn pick_folder_dialog(owner: HWND) -> Option<String> {
    unsafe {
        let dlg: IFileOpenDialog = CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER).ok()?;
        let opts = dlg.GetOptions().ok()?;
        dlg.SetOptions(opts | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM).ok()?;
        dlg.SetTitle(w!("选择安装基础目录（将自动创建 PearMind 软件文件夹）")).ok()?;
        if dlg.Show(Some(owner)).is_err() {
            return None;
        }
        let item = dlg.GetResult().ok()?;
        let pwstr = item.GetDisplayName(SIGDN_FILESYSPATH).ok()?;
        let s = pwstr.to_string().ok();
        CoTaskMemFree(Some(pwstr.0 as *const _));
        let _ = std::mem::size_of::<IObjectArray>();
        s
    }
}

fn update_actual_dir_label(st: &AppState) {
    let actual = if st.mode == ActionMode::Repair {
        st.detected
            .as_ref()
            .map(|d| d.install_dir.clone())
            .unwrap_or_else(|| resolve_install_dir(Path::new(&get_hwnd_text(st.path_edit))))
    } else if st.mode == ActionMode::UninstallOld {
        st.detected
            .as_ref()
            .map(|d| d.install_dir.clone())
            .unwrap_or_default()
    } else {
        resolve_install_dir(Path::new(&get_hwnd_text(st.path_edit)))
    };

    let prefix = if st.mode == ActionMode::UninstallOld {
        "将卸载目录："
    } else if st.mode == ActionMode::Repair {
        "修复目标："
    } else {
        "实际位置："
    };
    set_hwnd_text(st.actual_lbl, &format!("{}{}", prefix, actual.display()));
}

unsafe fn sync_layout_and_mode(st: &mut AppState) {
    let adv = st.advanced_open && !st.installing && st.installed_exe.is_none();
    let has_det = st.detected.is_some();

    let win_w = st.s(560);
    let win_h = st.s(if adv { if has_det { 596 } else { 526 } } else { 420 });
    let _ = SetWindowPos(st.hwnd, None, 0, 0, win_w, win_h, SWP_NOMOVE | SWP_NOZORDER);

    let show_opt = if adv { SW_SHOWNORMAL } else { SW_HIDE };
    let show_rad = if adv && has_det { SW_SHOWNORMAL } else { SW_HIDE };
    let show_main_inputs = if st.installing || st.installed_exe.is_some() { SW_HIDE } else { SW_SHOWNORMAL };

    let _ = ShowWindow(st.desc_lbl, SW_SHOWNORMAL);
    let _ = ShowWindow(st.path_edit, show_main_inputs);
    let _ = ShowWindow(st.adv_btn, show_main_inputs);
    let _ = ShowWindow(st.install_btn, SW_SHOWNORMAL);
    // Custom rounded progress track is painted in WM_PAINT; keep child HWND hidden.
    let _ = ShowWindow(st.progress, SW_HIDE);

    for ctrl in [
        st.browse_btn,
        st.actual_lbl,
        st.chk_desktop,
        st.chk_start,
        st.chk_assoc,
        st.chk_autostart,
    ] {
        let _ = ShowWindow(ctrl, show_opt);
    }
    for rad in [st.rad_upgrade, st.rad_repair, st.rad_uninstall] {
        let _ = ShowWindow(rad, show_rad);
        let _ = EnableWindow(rad, has_det);
    }

    let path_w = st.s(if adv { 366 } else { 460 });
    let btn_y = st.s(if adv { if has_det { 504 } else { 436 } } else { 296 });
    let _ = SetWindowPos(st.desc_lbl, None, st.s(42), st.s(204), st.s(460), st.s(28), SWP_NOZORDER);
    let _ = SetWindowPos(st.path_edit, None, st.s(42), st.s(242), path_w, st.s(34), SWP_NOZORDER);
    let _ = SetWindowPos(st.browse_btn, None, st.s(416), st.s(241), st.s(86), st.s(36), SWP_NOZORDER);
    let _ = SetWindowPos(st.actual_lbl, None, st.s(42), st.s(282), st.s(460), st.s(22), SWP_NOZORDER);
    let _ = SetWindowPos(st.adv_btn, None, st.s(42), btn_y, st.s(136), st.s(42), SWP_NOZORDER);
    let _ = SetWindowPos(st.install_btn, None, st.s(336), btn_y, st.s(166), st.s(42), SWP_NOZORDER);

    set_hwnd_text(st.adv_btn, if adv { "收起设置 ▴" } else { "高级设置 ▾" });

    if !st.installing && st.installed_exe.is_none() {
        let path_editable = st.mode == ActionMode::FreshInstall || st.mode == ActionMode::Upgrade;
        let chk_enabled = st.mode != ActionMode::UninstallOld;
        let _ = EnableWindow(st.path_edit, path_editable);
        let _ = EnableWindow(st.browse_btn, path_editable);
        let _ = EnableWindow(st.chk_desktop, chk_enabled);
        let _ = EnableWindow(st.chk_start, chk_enabled);
        let _ = EnableWindow(st.chk_assoc, chk_enabled);
        let _ = EnableWindow(st.chk_autostart, chk_enabled);

        if let Some(ref det) = st.detected {
            if st.mode == ActionMode::Repair || st.mode == ActionMode::UninstallOld {
                set_hwnd_text(st.path_edit, &det.install_dir.to_string_lossy());
            } else if st.mode == ActionMode::Upgrade {
                let target = if det.is_legacy_brand() {
                    det.install_dir
                        .parent()
                        .unwrap_or_else(|| Path::new("C:\\"))
                        .join("PearMind")
                } else {
                    det.install_dir.clone()
                };
                set_hwnd_text(st.path_edit, &target.to_string_lossy());
            }
        }

        if let Some(ref det) = st.detected {
            let desc = match st.mode {
                ActionMode::Upgrade => format!("检测到已安装 v{}，是否升级到 v{}？", det.version, APP_VERSION),
                ActionMode::Repair => format!("已选择修复 v{}（恢复运行组件与文件关联）", det.version),
                ActionMode::UninstallOld => format!("已选择卸载 v{}（个人导图文档将完整保留）", det.version),
                ActionMode::FreshInstall => "极简高效的 Windows 11 原生思维导图工具。".to_string(),
            };
            set_hwnd_text(st.desc_lbl, &desc);
        } else {
            set_hwnd_text(st.desc_lbl, "清新轻量的 Windows 11 原生思维导图工具。");
        }

        let btn_lbl = match st.mode {
            ActionMode::FreshInstall => "开始安装",
            ActionMode::Upgrade => "确认升级",
            ActionMode::Repair => "立即修复",
            ActionMode::UninstallOld => "确认卸载",
        };
        set_hwnd_text(st.install_btn, btn_lbl);
        update_actual_dir_label(st);
    }
    let _ = InvalidateRect(Some(st.adv_btn), None, false);
    let _ = InvalidateRect(Some(st.install_btn), None, false);
    let _ = InvalidateRect(Some(st.browse_btn), None, false);
    let _ = InvalidateRect(Some(st.hwnd), None, true);
}

unsafe fn make_font(em_px: i32, weight: i32, face: PCWSTR) -> HFONT {
    CreateFontW(
        -em_px.abs(),
        0,
        0,
        0,
        weight,
        0,
        0,
        0,
        DEFAULT_CHARSET,
        OUT_DEFAULT_PRECIS,
        CLIP_DEFAULT_PRECIS,
        CLEARTYPE_QUALITY,
        (DEFAULT_PITCH.0 | FF_SWISS.0) as u32,
        face,
    )
}

fn gradient_rgb_at(y: i32, scale: f32, dark: bool) -> (f32, f32, f32) {
    let stops: [(f32, (f32, f32, f32)); 5] = if dark {
        [
            (0.0, (15.0, 61.0, 36.0)),
            (64.0 * scale, (22.0, 101.0, 52.0)),
            (130.0 * scale, (20.0, 54.0, 36.0)),
            (196.0 * scale, (14.0, 26.0, 20.0)),
            (9999.0, (14.0, 26.0, 20.0)),
        ]
    } else {
        [
            (0.0, (21.0, 128.0, 61.0)),
            (58.0 * scale, (34.0, 197.0, 94.0)),
            (116.0 * scale, (167.0, 243.0, 208.0)),
            (172.0 * scale, (236.0, 253.0, 245.0)),
            (218.0 * scale, (255.0, 255.0, 255.0)),
        ]
    };
    let yf = y as f32;
    if yf <= stops[0].0 {
        return stops[0].1;
    }
    for i in 0..(stops.len() - 1) {
        let (y0, c0) = stops[i];
        let (y1, c1) = stops[i + 1];
        if yf <= y1 {
            let t = ((yf - y0) / (y1 - y0).max(1.0)).clamp(0.0, 1.0);
            let s = t * t * (3.0 - 2.0 * t);
            return (
                c0.0 + (c1.0 - c0.0) * s,
                c0.1 + (c1.1 - c0.1) * s,
                c0.2 + (c1.2 - c0.2) * s,
            );
        }
    }
    stops[stops.len() - 1].1
}

unsafe fn paint_hero_gradient_and_logo(hdc: HDC, w: i32, h: i32, st: &AppState) {
    if w <= 0 || h <= 0 {
        return;
    }
    let bmi = BITMAPINFO {
        bmiHeader: BITMAPINFOHEADER {
            biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: w,
            biHeight: -h,
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB.0,
            ..Default::default()
        },
        ..Default::default()
    };
    let mut bits_ptr: *mut core::ffi::c_void = std::ptr::null_mut();
    let Ok(hbmp) = CreateDIBSection(Some(hdc), &bmi, DIB_RGB_COLORS, &mut bits_ptr, None, 0) else {
        FillRect(hdc, &RECT { left: 0, top: 0, right: w, bottom: h }, st.bg_brush);
        return;
    };
    if bits_ptr.is_null() {
        let _ = DeleteObject(hbmp.into());
        return;
    }

    let pixels = std::slice::from_raw_parts_mut(bits_ptr as *mut u32, (w * h) as usize);
    for y in 0..h {
        let (rf, gf, bf) = gradient_rgb_at(y, st.scale, st.dark_mode);
        let col = 0xFF00_0000
            | ((rf.round().clamp(0.0, 255.0) as u32) << 16)
            | ((gf.round().clamp(0.0, 255.0) as u32) << 8)
            | (bf.round().clamp(0.0, 255.0) as u32);
        let row_start = (y * w) as usize;
        for x in 0..(w as usize) {
            pixels[row_start + x] = col;
        }
    }

    if LOGO_RGBA_256.len() == 256 * 256 * 4 {
        let logo_sz = st.s(84).max(32);
        let dst_x0 = (w - logo_sz) / 2;
        let dst_y0 = st.s(20);
        let inv_sz = 256.0 / (logo_sz as f32);
        for ly in 0..logo_sz {
            let py = dst_y0 + ly;
            if py < 0 || py >= h {
                continue;
            }
            let fy0 = (ly as f32) * inv_sz;
            let fy1 = ((ly + 1) as f32) * inv_sz;
            let sy0 = (fy0.floor() as i32).max(0);
            let sy1 = ((fy1.ceil() as i32) - 1).min(255);
            let (bg_r, bg_g, bg_b) = gradient_rgb_at(py, st.scale, st.dark_mode);
            for lx in 0..logo_sz {
                let px = dst_x0 + lx;
                if px < 0 || px >= w {
                    continue;
                }
                let fx0 = (lx as f32) * inv_sz;
                let fx1 = ((lx + 1) as f32) * inv_sz;
                let sx0 = (fx0.floor() as i32).max(0);
                let sx1 = ((fx1.ceil() as i32) - 1).min(255);

                let mut sum_r = 0.0f32;
                let mut sum_g = 0.0f32;
                let mut sum_b = 0.0f32;
                let mut sum_a = 0.0f32;
                let mut w_tot = 0.0f32;
                for sy in sy0..=sy1 {
                    let wy = (sy as f32 + 1.0).min(fy1) - (sy as f32).max(fy0);
                    if wy <= 0.0 {
                        continue;
                    }
                    for sx in sx0..=sx1 {
                        let wx = (sx as f32 + 1.0).min(fx1) - (sx as f32).max(fx0);
                        if wx <= 0.0 {
                            continue;
                        }
                        let weight = wx * wy;
                        let idx = ((sy as usize) * 256 + (sx as usize)) * 4;
                        let sa = LOGO_RGBA_256[idx + 3] as f32 / 255.0;
                        sum_r += (LOGO_RGBA_256[idx] as f32) * sa * weight;
                        sum_g += (LOGO_RGBA_256[idx + 1] as f32) * sa * weight;
                        sum_b += (LOGO_RGBA_256[idx + 2] as f32) * sa * weight;
                        sum_a += sa * weight;
                        w_tot += weight;
                    }
                }
                if w_tot > 0.0 {
                    let pa = (sum_a / w_tot).clamp(0.0, 1.0);
                    let pr = sum_r / w_tot;
                    let pg = sum_g / w_tot;
                    let pb = sum_b / w_tot;
                    let r = (pr + bg_r * (1.0 - pa)).round().clamp(0.0, 255.0) as u32;
                    let g = (pg + bg_g * (1.0 - pa)).round().clamp(0.0, 255.0) as u32;
                    let b = (pb + bg_b * (1.0 - pa)).round().clamp(0.0, 255.0) as u32;
                    pixels[(py * w + px) as usize] = 0xFF00_0000 | (r << 16) | (g << 8) | b;
                }
            }
        }
    }

    let mem_dc = CreateCompatibleDC(Some(hdc));
    let old_bmp = SelectObject(mem_dc, hbmp.into());
    let _ = BitBlt(hdc, 0, 0, w, h, Some(mem_dc), 0, 0, SRCCOPY);
    SelectObject(mem_dc, old_bmp);
    let _ = DeleteDC(mem_dc);
    let _ = DeleteObject(hbmp.into());
}

unsafe fn set_ctrl_font(hwnd: HWND, font: HFONT) {
    SendMessageW(hwnd, WM_SETFONT, Some(WPARAM(font.0 as usize)), Some(LPARAM(1)));
}

unsafe extern "system" fn wnd_proc(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    let ptr = GetWindowLongPtrW(hwnd, GWLP_USERDATA) as *mut AppState;
    match msg {
        WM_PAINT => {
            let mut ps = PAINTSTRUCT::default();
            let hdc: HDC = BeginPaint(hwnd, &mut ps);
            if !ptr.is_null() {
                let st = &*ptr;
                let pal = palette_for(st.dark_mode);
                let mut rc = RECT::default();
                let _ = windows::Win32::UI::WindowsAndMessaging::GetClientRect(hwnd, &mut rc);

                // Smooth Mint->White vertical gradient + Retina 256x256 downsampled logo
                paint_hero_gradient_and_logo(hdc, rc.right, rc.bottom, st);

                // Centered English-only brand title + crisp version subtitle
                SetBkMode(hdc, TRANSPARENT);
                SetTextColor(hdc, pal.text_primary);
                let old_f = SelectObject(hdc, st.font_title.into());
                let mut t_rc = RECT {
                    left: st.s(20),
                    top: st.s(110),
                    right: rc.right - st.s(20),
                    bottom: st.s(150),
                };
                let mut title_w: Vec<u16> = "PearMind".encode_utf16().collect();
                windows::Win32::Graphics::Gdi::DrawTextW(
                    hdc,
                    &mut title_w,
                    &mut t_rc,
                    DT_CENTER | DT_VCENTER | DT_SINGLELINE,
                );

                SetTextColor(hdc, pal.text_emerald);
                SelectObject(hdc, st.font_sub.into());
                let mut v_rc = RECT {
                    left: st.s(20),
                    top: st.s(150),
                    right: rc.right - st.s(20),
                    bottom: st.s(174),
                };
                let mut ver_w: Vec<u16> = format!("v{}", APP_VERSION).encode_utf16().collect();
                windows::Win32::Graphics::Gdi::DrawTextW(
                    hdc,
                    &mut ver_w,
                    &mut v_rc,
                    DT_CENTER | DT_VCENTER | DT_SINGLELINE,
                );
                SelectObject(hdc, old_f);

                // Porcelain rounded surface card inside white lower half
                let card_pen = CreatePen(PS_SOLID, 1, pal.card_border);
                let old_pen = SelectObject(hdc, card_pen.into());
                let old_brush = SelectObject(hdc, st.card_brush.into());
                let card_r = st.s(14);
                let _ = RoundRect(
                    hdc,
                    st.s(26),
                    st.s(186),
                    (rc.right - st.s(26)).max(st.s(80)),
                    (rc.bottom - st.s(16)).max(st.s(220)),
                    card_r,
                    card_r,
                );
                SelectObject(hdc, old_pen);
                SelectObject(hdc, old_brush);
                let _ = DeleteObject(card_pen.into());

                // Custom Mint->Lime progress pill when installing or completed
                if st.installing || st.installed_exe.is_some() {
                    let tr_l = st.s(42);
                    let tr_t = st.s(248);
                    let tr_r = (rc.right - st.s(42)).max(tr_l + st.s(60));
                    let tr_b = st.s(270);
                    let tr_pen = CreatePen(PS_SOLID, 1, pal.card_border);
                    let tr_br = CreateSolidBrush(pal.track_bg);
                    let op = SelectObject(hdc, tr_pen.into());
                    let ob = SelectObject(hdc, tr_br.into());
                    let pill_r = st.s(11);
                    let _ = RoundRect(hdc, tr_l, tr_t, tr_r, tr_b, pill_r, pill_r);
                    SelectObject(hdc, op);
                    SelectObject(hdc, ob);
                    let _ = DeleteObject(tr_pen.into());
                    let _ = DeleteObject(tr_br.into());

                    let pct = st.progress_pct.clamp(0, 100);
                    if pct > 0 {
                        let span = ((tr_r - tr_l - st.s(2)) as f32 * (pct as f32 / 100.0)).round() as i32;
                        let fill_r = (tr_l + span).max(tr_l + st.s(16)).min(tr_r - st.s(1));
                        let fill_col = if pct >= 100 { rgb(22, 163, 74) } else { rgb(34, 197, 94) };
                        let fp = CreatePen(PS_SOLID, 1, fill_col);
                        let fb = CreateSolidBrush(fill_col);
                        let op2 = SelectObject(hdc, fp.into());
                        let ob2 = SelectObject(hdc, fb.into());
                        let _ = RoundRect(hdc, tr_l + st.s(1), tr_t + st.s(1), fill_r, tr_b - st.s(1), st.s(10), st.s(10));
                        SelectObject(hdc, op2);
                        SelectObject(hdc, ob2);
                        let _ = DeleteObject(fp.into());
                        let _ = DeleteObject(fb.into());
                    }
                }
            }
            let _ = EndPaint(hwnd, &ps);
            LRESULT(0)
        }
        WM_DRAWITEM => {
            if !ptr.is_null() && lparam.0 != 0 {
                let st = &*ptr;
                let dis = &*(lparam.0 as *const DRAWITEMSTRUCT);
                let id = dis.CtlID as isize;
                let pal = palette_for(st.dark_mode);
                let rc = dis.rcItem;
                let pressed = (dis.itemState.0 & ODS_SELECTED.0) != 0;
                let disabled = (dis.itemState.0 & ODS_DISABLED.0) != 0;

                FillRect(dis.hDC, &rc, st.card_brush);

                let is_primary = id == ID_INSTALL_BTN;
                let fill_col = if is_primary {
                    if disabled {
                        pal.btn_primary_disabled
                    } else if pressed {
                        pal.btn_primary_pressed
                    } else {
                        pal.btn_primary
                    }
                } else if pressed {
                    pal.btn_sec_pressed
                } else {
                    pal.btn_sec
                };
                let border_col = if is_primary { fill_col } else { pal.btn_sec_border };
                let txt_col = if is_primary { rgb(255, 255, 255) } else { pal.text_primary };

                let pen = CreatePen(PS_SOLID, 1, border_col);
                let brush = CreateSolidBrush(fill_col);
                let old_pen = SelectObject(dis.hDC, pen.into());
                let old_brush = SelectObject(dis.hDC, brush.into());
                let r = st.s(10);
                let _ = RoundRect(dis.hDC, rc.left, rc.top, rc.right, rc.bottom, r, r);
                SelectObject(dis.hDC, old_pen);
                SelectObject(dis.hDC, old_brush);
                let _ = DeleteObject(pen.into());
                let _ = DeleteObject(brush.into());

                let text = get_hwnd_text(dis.hwndItem);
                let mut wide: Vec<u16> = text.encode_utf16().collect();
                let font_h = if is_primary { st.font_bold } else { st.font_normal };
                let old_f = SelectObject(dis.hDC, font_h.into());
                SetBkMode(dis.hDC, TRANSPARENT);
                SetTextColor(dis.hDC, txt_col);
                let mut trc = rc;
                windows::Win32::Graphics::Gdi::DrawTextW(
                    dis.hDC,
                    &mut wide,
                    &mut trc,
                    DT_CENTER | DT_VCENTER | DT_SINGLELINE,
                );
                SelectObject(dis.hDC, old_f);
                return LRESULT(1);
            }
            LRESULT(0)
        }
        WM_CTLCOLORSTATIC => {
            if !ptr.is_null() {
                let st = &*ptr;
                let pal = palette_for(st.dark_mode);
                let hdc = HDC(wparam.0 as *mut _);
                SetBkMode(hdc, OPAQUE);
                SetBkColor(hdc, pal.card_bg);
                let ctrl_hwnd = HWND(lparam.0 as *mut _);
                if ctrl_hwnd == st.desc_lbl && st.detected.is_some() {
                    SetTextColor(hdc, pal.text_emerald);
                } else {
                    SetTextColor(hdc, pal.text_primary);
                }
                return LRESULT(st.card_brush.0 as isize);
            }
            DefWindowProcW(hwnd, msg, wparam, lparam)
        }
        WM_CTLCOLOREDIT => {
            if !ptr.is_null() {
                let st = &*ptr;
                let pal = palette_for(st.dark_mode);
                let hdc = HDC(wparam.0 as *mut _);
                SetBkMode(hdc, OPAQUE);
                SetBkColor(hdc, pal.edit_bg);
                SetTextColor(hdc, pal.text_primary);
                return LRESULT(st.edit_brush.0 as isize);
            }
            DefWindowProcW(hwnd, msg, wparam, lparam)
        }
        WM_SETTINGCHANGE => {
            if !ptr.is_null() {
                let st = &mut *ptr;
                let new_dark = is_system_dark_mode();
                if new_dark != st.dark_mode {
                    st.dark_mode = new_dark;
                    let pal = palette_for(new_dark);
                    let _ = DeleteObject(st.bg_brush.into());
                    let _ = DeleteObject(st.card_brush.into());
                    let _ = DeleteObject(st.edit_brush.into());
                    st.bg_brush = CreateSolidBrush(pal.canvas_bg);
                    st.card_brush = CreateSolidBrush(pal.card_bg);
                    st.edit_brush = CreateSolidBrush(pal.edit_bg);
                    apply_installer_dwm_chrome(hwnd, new_dark);
                    let _ = InvalidateRect(Some(hwnd), None, true);
                }
            }
            DefWindowProcW(hwnd, msg, wparam, lparam)
        }
        WM_COMMAND => {
            if !ptr.is_null() {
                let st = &mut *ptr;
                let id = (wparam.0 & 0xFFFF) as isize;
                let code = ((wparam.0 >> 16) & 0xFFFF) as u16;
                if id == ID_ADV_BTN {
                    st.advanced_open = !st.advanced_open;
                    sync_layout_and_mode(st);
                } else if id == ID_RAD_UPGRADE {
                    st.mode = ActionMode::Upgrade;
                    sync_layout_and_mode(st);
                } else if id == ID_RAD_REPAIR {
                    st.mode = ActionMode::Repair;
                    sync_layout_and_mode(st);
                } else if id == ID_RAD_UNINSTALL {
                    st.mode = ActionMode::UninstallOld;
                    sync_layout_and_mode(st);
                } else if id == ID_PATH_EDIT && code == EN_CHANGE_CODE {
                    update_actual_dir_label(st);
                } else if id == ID_PATH_EDIT && code == EN_KILLFOCUS_CODE {
                    if st.mode == ActionMode::FreshInstall || st.mode == ActionMode::Upgrade {
                        let raw = get_hwnd_text(st.path_edit);
                        if !raw.trim().is_empty() {
                            let resolved = resolve_install_dir(Path::new(&raw));
                            let resolved_str = resolved.to_string_lossy().to_string();
                            if resolved_str != raw {
                                set_hwnd_text(st.path_edit, &resolved_str);
                            }
                        }
                        update_actual_dir_label(st);
                    }
                } else if id == ID_BROWSE_BTN {
                    if let Some(folder) = pick_folder_dialog(hwnd) {
                        let resolved = resolve_install_dir(Path::new(&folder));
                        set_hwnd_text(st.path_edit, &resolved.to_string_lossy());
                        update_actual_dir_label(st);
                    }
                } else if id == ID_INSTALL_BTN {
                    if let Some(ref exe_path) = st.installed_exe {
                        let _ = ShellExecuteW(
                            Some(hwnd),
                            w!("open"),
                            &HSTRING::from(exe_path.to_string_lossy().as_ref()),
                            None,
                            None,
                            SW_SHOWNORMAL,
                        );
                        let _ = DestroyWindow(hwnd);
                        return LRESULT(0);
                    }

                    if st.mode == ActionMode::UninstallOld {
                        let ans = MessageBoxW(
                            Some(hwnd),
                            w!("确认要卸载本地已安装的老版本吗？\n（程序目录将被移除，个人导图文档保留）"),
                            w!("确认卸载"),
                            MB_YESNO | MB_ICONQUESTION,
                        );
                        if ans != IDYES {
                            return LRESULT(0);
                        }
                    }

                    let raw_dir = get_hwnd_text(st.path_edit);
                    if (st.mode == ActionMode::FreshInstall || st.mode == ActionMode::Upgrade) && raw_dir.trim().is_empty() {
                        MessageBoxW(Some(hwnd), w!("请选择有效的安装路径。"), w!("PearMind"), MB_OK | MB_ICONWARNING);
                        return LRESULT(0);
                    }
                    if st.mode == ActionMode::FreshInstall || st.mode == ActionMode::Upgrade {
                        let resolved_dir = resolve_install_dir(Path::new(&raw_dir));
                        set_hwnd_text(st.path_edit, &resolved_dir.to_string_lossy());
                    }
                    let mk_d = SendMessageW(st.chk_desktop, BM_GETCHECK, None, None).0 == 1;
                    let mk_s = SendMessageW(st.chk_start, BM_GETCHECK, None, None).0 == 1;
                    let mk_a = SendMessageW(st.chk_assoc, BM_GETCHECK, None, None).0 == 1;
                    let mk_auto = SendMessageW(st.chk_autostart, BM_GETCHECK, None, None).0 == 1;

                    // Switch to crisp 1-page in-place progress view
                    st.advanced_open = false;
                    st.installing = true;
                    st.progress_pct = 5;
                    sync_layout_and_mode(st);
                    let _ = EnableWindow(st.install_btn, false);
                    set_hwnd_text(st.install_btn, "安装中...");
                    let _ = InvalidateRect(Some(st.install_btn), None, false);
                    set_hwnd_text(
                        st.desc_lbl,
                        if st.mode == ActionMode::UninstallOld { "正在卸载旧版本..." } else { "正在解压核心组件..." },
                    );
                    SendMessageW(st.progress, PBM_SETPOS, Some(WPARAM(5)), Some(LPARAM(0)));

                    let mode = st.mode;
                    let det_clone = st.detected.clone();
                    let hwnd_val = hwnd.0 as isize;
                    thread::spawn(move || {
                        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
                        let target = HWND(hwnd_val as *mut _);
                        let res = run_action_sync(
                            mode,
                            det_clone.as_ref(),
                            Path::new(&raw_dir),
                            mk_d,
                            mk_s,
                            mk_a,
                            mk_auto,
                            REAL_UNINSTALL_ROOT,
                            true,
                            |pct| {
                                let _ = PostMessageW(Some(target), WM_APP_PROGRESS, WPARAM(pct as usize), LPARAM(0));
                            },
                        );
                        match res {
                            Ok(outcome) => {
                                let boxed = Box::into_raw(Box::new(outcome));
                                let _ = PostMessageW(Some(target), WM_APP_DONE, WPARAM(0), LPARAM(boxed as isize));
                            }
                            Err(err) => {
                                let boxed = Box::into_raw(Box::new(err));
                                let _ = PostMessageW(Some(target), WM_APP_ERR, WPARAM(0), LPARAM(boxed as isize));
                            }
                        }
                        CoUninitialize();
                    });
                }
            }
            LRESULT(0)
        }
        WM_APP_PROGRESS => {
            if !ptr.is_null() {
                let st = &mut *ptr;
                let pct = (wparam.0 as i32).clamp(0, 100);
                st.progress_pct = pct;
                SendMessageW(st.progress, PBM_SETPOS, Some(wparam), Some(LPARAM(0)));
                let step_txt = if st.mode == ActionMode::UninstallOld {
                    if pct < 80 { "步骤：清理旧版程序与快捷方式..." } else { "步骤：完成清理..." }
                } else if pct <= 78 {
                    "步骤 [1/3] 正在解压程序与离线资源..."
                } else if pct < 100 {
                    "步骤 [2/3] 正在注册快捷方式与文档关联..."
                } else {
                    "步骤 [3/3] 安装完成！"
                };
                set_hwnd_text(st.desc_lbl, step_txt);
                let prog_rc = RECT {
                    left: st.s(36),
                    top: st.s(242),
                    right: st.s(524),
                    bottom: st.s(276),
                };
                let _ = InvalidateRect(Some(hwnd), Some(&prog_rc), false);
            }
            LRESULT(0)
        }
        WM_APP_DONE => {
            let outcome = *Box::from_raw(lparam.0 as *mut TaskOutcome);
            if !ptr.is_null() {
                let st = &mut *ptr;
                st.installing = false;
                st.progress_pct = 100;
                SendMessageW(st.progress, PBM_SETPOS, Some(WPARAM(100)), Some(LPARAM(0)));
                set_hwnd_text(st.desc_lbl, &outcome.message);
                if outcome.mode == ActionMode::UninstallOld {
                    st.detected = None;
                    st.mode = ActionMode::FreshInstall;
                    let def = get_default_parent_dir().join("PearMind");
                    set_hwnd_text(st.path_edit, &def.to_string_lossy());
                    sync_layout_and_mode(st);
                    set_hwnd_text(st.desc_lbl, &outcome.message);
                    let _ = EnableWindow(st.install_btn, true);
                    let _ = InvalidateRect(Some(st.install_btn), None, false);
                } else {
                    st.installed_exe = outcome.launch_exe;
                    sync_layout_and_mode(st);
                    set_hwnd_text(st.desc_lbl, &outcome.message);
                    set_hwnd_text(st.install_btn, "开始使用");
                    let _ = EnableWindow(st.install_btn, true);
                    let _ = InvalidateRect(Some(st.install_btn), None, false);
                }
            }
            LRESULT(0)
        }
        WM_APP_ERR => {
            let err_msg = *Box::from_raw(lparam.0 as *mut String);
            if !ptr.is_null() {
                let st = &mut *ptr;
                st.installing = false;
                sync_layout_and_mode(st);
                set_hwnd_text(st.desc_lbl, &format!("操作失败：{}", err_msg));
                let _ = EnableWindow(st.install_btn, true);
                let _ = InvalidateRect(Some(st.install_btn), None, false);
                MessageBoxW(Some(hwnd), &HSTRING::from(err_msg), w!("操作失败"), MB_OK | MB_ICONERROR);
            }
            LRESULT(0)
        }
        WM_DESTROY => {
            if !ptr.is_null() {
                let st = &*ptr;
                let _ = DeleteObject(st.bg_brush.into());
                let _ = DeleteObject(st.card_brush.into());
                let _ = DeleteObject(st.edit_brush.into());
                let _ = DeleteObject(st.font_normal.into());
                let _ = DeleteObject(st.font_bold.into());
                let _ = DeleteObject(st.font_title.into());
                let _ = DeleteObject(st.font_sub.into());
            }
            PostQuitMessage(0);
            LRESULT(0)
        }
        _ => DefWindowProcW(hwnd, msg, wparam, lparam),
    }
}

unsafe fn create_installer_window(show: bool, detected: Option<InstalledApp>) -> (HWND, *mut AppState) {
    let icc = INITCOMMONCONTROLSEX {
        dwSize: std::mem::size_of::<INITCOMMONCONTROLSEX>() as u32,
        dwICC: ICC_STANDARD_CLASSES | ICC_PROGRESS_CLASS,
    };
    let _ = InitCommonControlsEx(&icc);

    let hinstance = GetModuleHandleW(None).unwrap();
    let class_name = w!("PearMindInstallerWnd");
    let wc = WNDCLASSEXW {
        cbSize: std::mem::size_of::<WNDCLASSEXW>() as u32,
        style: CS_HREDRAW | CS_VREDRAW,
        lpfnWndProc: Some(wnd_proc),
        hInstance: hinstance.into(),
        hIcon: LoadIconW(Some(hinstance.into()), PCWSTR(1 as *const u16)).unwrap_or_default(),
        hCursor: LoadCursorW(None, IDC_ARROW).unwrap_or_default(),
        lpszClassName: class_name,
        ..Default::default()
    };
    RegisterClassExW(&wc);

    let initial_mode = match &detected {
        Some(det) => {
            if det.is_legacy_brand() || compare_semver(&det.version, APP_VERSION) != Ordering::Greater {
                ActionMode::Upgrade
            } else {
                ActionMode::Repair
            }
        }
        None => ActionMode::FreshInstall,
    };

    let win_title = HSTRING::from(format!("PearMind v{}", APP_VERSION));
    let base_style = WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX;
    let hwnd = CreateWindowExW(
        Default::default(),
        class_name,
        &win_title,
        if show { base_style | WS_VISIBLE } else { base_style },
        100,
        100,
        560,
        420,
        None,
        None,
        Some(hinstance.into()),
        None,
    )
    .unwrap();

    let dpi = GetDpiForWindow(hwnd).max(96) as f32;
    let scale = dpi / 96.0;
    let s = |px: i32| -> i32 { (px as f32 * scale).round() as i32 };

    let win_w = s(560);
    let win_h = s(420);
    let sw = GetSystemMetrics(SM_CXSCREEN);
    let sh = GetSystemMetrics(SM_CYSCREEN);
    let _ = SetWindowPos(hwnd, None, (sw - win_w) / 2, (sh - win_h) / 2, win_w, win_h, Default::default());

    let dark_mode = is_system_dark_mode();
    let pal = palette_for(dark_mode);
    apply_installer_dwm_chrome(hwnd, dark_mode);

    let font_normal = make_font(s(16), FW_NORMAL.0 as i32, w!("Microsoft YaHei UI"));
    let font_bold = make_font(s(17), 600, w!("Microsoft YaHei UI"));
    let font_title = make_font(s(34), FW_BOLD.0 as i32, w!("Segoe UI"));
    let font_sub = make_font(s(14), 600, w!("Segoe UI"));
    let bg_brush = CreateSolidBrush(pal.canvas_bg);
    let card_brush = CreateSolidBrush(pal.card_bg);
    let edit_brush = CreateSolidBrush(pal.edit_bg);

    // 4 default visible controls on main minimalist page (<= 5):
    // 1. desc_lbl  2. path_edit  3. adv_btn  4. install_btn
    let desc_lbl = CreateWindowExW(
        Default::default(),
        w!("STATIC"),
        w!(""),
        WS_CHILD | WS_VISIBLE,
        s(42),
        s(204),
        s(460),
        s(28),
        Some(hwnd),
        Some(windows::Win32::UI::WindowsAndMessaging::HMENU(ID_DESC_LBL as *mut _)),
        Some(hinstance.into()),
        None,
    )
    .unwrap();
    set_ctrl_font(desc_lbl, font_bold);

    let def_path = get_default_parent_dir().join("PearMind");
    let path_edit = CreateWindowExW(
        Default::default(),
        w!("EDIT"),
        &HSTRING::from(def_path.to_string_lossy().as_ref()),
        WS_CHILD
            | WS_VISIBLE
            | WS_BORDER
            | WS_TABSTOP
            | windows::Win32::UI::WindowsAndMessaging::WINDOW_STYLE(ES_AUTOHSCROLL as u32),
        s(42),
        s(242),
        s(460),
        s(34),
        Some(hwnd),
        Some(windows::Win32::UI::WindowsAndMessaging::HMENU(ID_PATH_EDIT as *mut _)),
        Some(hinstance.into()),
        None,
    )
    .unwrap();
    set_ctrl_font(path_edit, font_normal);

    let adv_btn = CreateWindowExW(
        Default::default(),
        w!("BUTTON"),
        w!("高级设置 ▾"),
        WS_CHILD
            | WS_VISIBLE
            | WS_TABSTOP
            | windows::Win32::UI::WindowsAndMessaging::WINDOW_STYLE(BS_OWNERDRAW as u32),
        s(42),
        s(296),
        s(136),
        s(42),
        Some(hwnd),
        Some(windows::Win32::UI::WindowsAndMessaging::HMENU(ID_ADV_BTN as *mut _)),
        Some(hinstance.into()),
        None,
    )
    .unwrap();
    set_ctrl_font(adv_btn, font_normal);

    let install_btn = CreateWindowExW(
        Default::default(),
        w!("BUTTON"),
        w!("开始安装"),
        WS_CHILD
            | WS_VISIBLE
            | WS_TABSTOP
            | windows::Win32::UI::WindowsAndMessaging::WINDOW_STYLE(BS_OWNERDRAW as u32),
        s(336),
        s(296),
        s(166),
        s(42),
        Some(hwnd),
        Some(windows::Win32::UI::WindowsAndMessaging::HMENU(ID_INSTALL_BTN as *mut _)),
        Some(hinstance.into()),
        None,
    )
    .unwrap();
    set_ctrl_font(install_btn, font_bold);

    // Hidden controls revealed inside "高级设置" (progress is custom-painted in WM_PAINT)
    let progress = CreateWindowExW(
        Default::default(),
        w!("msctls_progress32"),
        w!(""),
        WS_CHILD,
        s(42),
        s(248),
        s(460),
        s(22),
        Some(hwnd),
        Some(windows::Win32::UI::WindowsAndMessaging::HMENU(ID_PROGRESS as *mut _)),
        Some(hinstance.into()),
        None,
    )
    .unwrap();

    let browse_btn = CreateWindowExW(
        Default::default(),
        w!("BUTTON"),
        w!("浏览..."),
        WS_CHILD
            | WS_TABSTOP
            | windows::Win32::UI::WindowsAndMessaging::WINDOW_STYLE(BS_OWNERDRAW as u32),
        s(416),
        s(241),
        s(86),
        s(36),
        Some(hwnd),
        Some(windows::Win32::UI::WindowsAndMessaging::HMENU(ID_BROWSE_BTN as *mut _)),
        Some(hinstance.into()),
        None,
    )
    .unwrap();
    set_ctrl_font(browse_btn, font_normal);

    let actual_lbl = CreateWindowExW(
        Default::default(),
        w!("STATIC"),
        w!(""),
        WS_CHILD,
        s(42),
        s(282),
        s(460),
        s(22),
        Some(hwnd),
        Some(windows::Win32::UI::WindowsAndMessaging::HMENU(ID_ACTUAL_LBL as *mut _)),
        Some(hinstance.into()),
        None,
    )
    .unwrap();
    set_ctrl_font(actual_lbl, font_normal);

    let rad_upgrade = CreateWindowExW(
        Default::default(),
        w!("BUTTON"),
        &HSTRING::from(format!("升级已安装版本至 v{}", APP_VERSION)),
        WS_CHILD
            | WS_GROUP
            | WS_TABSTOP
            | windows::Win32::UI::WindowsAndMessaging::WINDOW_STYLE(BS_AUTORADIOBUTTON as u32),
        s(44),
        s(310),
        s(456),
        s(24),
        Some(hwnd),
        Some(windows::Win32::UI::WindowsAndMessaging::HMENU(ID_RAD_UPGRADE as *mut _)),
        Some(hinstance.into()),
        None,
    )
    .unwrap();
    set_ctrl_font(rad_upgrade, font_normal);

    let rad_repair = CreateWindowExW(
        Default::default(),
        w!("BUTTON"),
        w!("修复已安装版本（恢复缺失组件与文档关联）"),
        WS_CHILD | windows::Win32::UI::WindowsAndMessaging::WINDOW_STYLE(BS_AUTORADIOBUTTON as u32),
        s(44),
        s(336),
        s(456),
        s(24),
        Some(hwnd),
        Some(windows::Win32::UI::WindowsAndMessaging::HMENU(ID_RAD_REPAIR as *mut _)),
        Some(hinstance.into()),
        None,
    )
    .unwrap();
    set_ctrl_font(rad_repair, font_normal);

    let rad_uninstall = CreateWindowExW(
        Default::default(),
        w!("BUTTON"),
        w!("卸载本地版本（保留个人导图文档）"),
        WS_CHILD | windows::Win32::UI::WindowsAndMessaging::WINDOW_STYLE(BS_AUTORADIOBUTTON as u32),
        s(44),
        s(362),
        s(456),
        s(24),
        Some(hwnd),
        Some(windows::Win32::UI::WindowsAndMessaging::HMENU(ID_RAD_UNINSTALL as *mut _)),
        Some(hinstance.into()),
        None,
    )
    .unwrap();
    set_ctrl_font(rad_uninstall, font_normal);

    if initial_mode == ActionMode::Upgrade {
        SendMessageW(rad_upgrade, BM_SETCHECK, Some(WPARAM(1)), Some(LPARAM(0)));
    } else if initial_mode == ActionMode::Repair {
        SendMessageW(rad_repair, BM_SETCHECK, Some(WPARAM(1)), Some(LPARAM(0)));
    }

    let chk_y = if detected.is_some() { 394 } else { 314 };
    let chk_desktop = CreateWindowExW(
        Default::default(),
        w!("BUTTON"),
        w!("创建桌面快捷方式"),
        WS_CHILD
            | WS_TABSTOP
            | windows::Win32::UI::WindowsAndMessaging::WINDOW_STYLE(BS_AUTOCHECKBOX as u32),
        s(44),
        s(chk_y),
        s(300),
        s(24),
        Some(hwnd),
        Some(windows::Win32::UI::WindowsAndMessaging::HMENU(ID_CHK_DESKTOP as *mut _)),
        Some(hinstance.into()),
        None,
    )
    .unwrap();
    set_ctrl_font(chk_desktop, font_normal);
    SendMessageW(chk_desktop, BM_SETCHECK, Some(WPARAM(1)), Some(LPARAM(0)));

    let chk_start = CreateWindowExW(
        Default::default(),
        w!("BUTTON"),
        w!("添加到开始菜单"),
        WS_CHILD
            | WS_TABSTOP
            | windows::Win32::UI::WindowsAndMessaging::WINDOW_STYLE(BS_AUTOCHECKBOX as u32),
        s(44),
        s(chk_y + 28),
        s(300),
        s(24),
        Some(hwnd),
        Some(windows::Win32::UI::WindowsAndMessaging::HMENU(ID_CHK_STARTMENU as *mut _)),
        Some(hinstance.into()),
        None,
    )
    .unwrap();
    set_ctrl_font(chk_start, font_normal);
    SendMessageW(chk_start, BM_SETCHECK, Some(WPARAM(1)), Some(LPARAM(0)));

    let chk_assoc = CreateWindowExW(
        Default::default(),
        w!("BUTTON"),
        w!("关联 .mind / .pearmind / .pearmin / .mindspace 文档"),
        WS_CHILD
            | WS_TABSTOP
            | windows::Win32::UI::WindowsAndMessaging::WINDOW_STYLE(BS_AUTOCHECKBOX as u32),
        s(44),
        s(chk_y + 56),
        s(456),
        s(24),
        Some(hwnd),
        Some(windows::Win32::UI::WindowsAndMessaging::HMENU(ID_CHK_ASSOC as *mut _)),
        Some(hinstance.into()),
        None,
    )
    .unwrap();
    set_ctrl_font(chk_assoc, font_normal);
    SendMessageW(chk_assoc, BM_SETCHECK, Some(WPARAM(1)), Some(LPARAM(0)));

    let chk_autostart = CreateWindowExW(
        Default::default(),
        w!("BUTTON"),
        w!("开机自动启动 PearMind"),
        WS_CHILD
            | WS_TABSTOP
            | windows::Win32::UI::WindowsAndMessaging::WINDOW_STYLE(BS_AUTOCHECKBOX as u32),
        s(44),
        s(chk_y + 84),
        s(320),
        s(24),
        Some(hwnd),
        Some(windows::Win32::UI::WindowsAndMessaging::HMENU(ID_CHK_AUTOSTART as *mut _)),
        Some(hinstance.into()),
        None,
    )
    .unwrap();
    set_ctrl_font(chk_autostart, font_normal);

    let mut state = Box::new(AppState {
        hwnd,
        scale,
        font_normal,
        font_bold,
        font_title,
        font_sub,
        dark_mode,
        bg_brush,
        card_brush,
        edit_brush,
        progress_pct: 0,
        detected,
        mode: initial_mode,
        advanced_open: false,
        installing: false,
        desc_lbl,
        path_edit,
        install_btn,
        adv_btn,
        progress,
        browse_btn,
        actual_lbl,
        rad_upgrade,
        rad_repair,
        rad_uninstall,
        chk_desktop,
        chk_start,
        chk_assoc,
        chk_autostart,
        installed_exe: None,
    });
    sync_layout_and_mode(&mut state);
    let state_ptr = Box::into_raw(state);
    SetWindowLongPtrW(hwnd, GWLP_USERDATA, state_ptr as isize);

    if show {
        let _ = ShowWindow(hwnd, SW_SHOWNORMAL);
        let _ = InvalidateRect(Some(hwnd), None, true);
    }
    (hwnd, state_ptr)
}

unsafe fn has_ws_visible(child: HWND) -> bool {
    ((GetWindowLongW(child, GWL_STYLE) as u32) & WS_VISIBLE.0) != 0
}

unsafe extern "system" fn count_visible_child_proc(child: HWND, lparam: LPARAM) -> BOOL {
    if has_ws_visible(child) {
        let cnt = &mut *(lparam.0 as *mut usize);
        *cnt += 1;
    }
    BOOL(1)
}

unsafe fn count_visible_children(parent: HWND) -> usize {
    let mut cnt = 0usize;
    let _ = EnumChildWindows(Some(parent), Some(count_visible_child_proc), LPARAM(&mut cnt as *mut usize as isize));
    cnt
}

fn run_ui_minimal_self_test() -> Result<String, String> {
    unsafe {
        // Check 1: Fresh install screen (<= 5 visible controls)
        let (hwnd1, ptr1) = create_installer_window(false, None);
        let init_visible = count_visible_children(hwnd1);
        if init_visible > 5 {
            let _ = DestroyWindow(hwnd1);
            let _ = Box::from_raw(ptr1);
            return Err(format!("Expected <= 5 initial visible controls, got {}", init_visible));
        }

        // Expand Advanced Settings and verify legacy options appear
        SendMessageW(hwnd1, WM_COMMAND, Some(WPARAM(ID_ADV_BTN as usize)), Some(LPARAM(0)));
        let st1 = &*ptr1;
        let adv_visible = has_ws_visible(st1.browse_btn)
            && has_ws_visible(st1.chk_desktop)
            && has_ws_visible(st1.chk_start)
            && has_ws_visible(st1.chk_assoc)
            && has_ws_visible(st1.chk_autostart);
        if !adv_visible {
            let _ = DestroyWindow(hwnd1);
            let _ = Box::from_raw(ptr1);
            return Err("Advanced controls did not become visible after expanding".to_string());
        }
        // Collapse back -> returns to <= 5
        SendMessageW(hwnd1, WM_COMMAND, Some(WPARAM(ID_ADV_BTN as usize)), Some(LPARAM(0)));
        let collapsed_visible = count_visible_children(hwnd1);
        let _ = DestroyWindow(hwnd1);
        let _ = Box::from_raw(ptr1);
        if collapsed_visible > 5 {
            return Err(format!("Expected <= 5 visible controls after collapse, got {}", collapsed_visible));
        }

        // Check 2: Old version detected shows single-sentence prompt, radios hidden until expanded
        let sim_old = InstalledApp {
            display_name: "梨想 PearMind".to_string(),
            version: "2.6.0".to_string(),
            install_dir: PathBuf::from(r"C:\Programs\PearMind"),
            uninstall_subkey: "PearMind".to_string(),
        };
        let (hwnd2, ptr2) = create_installer_window(false, Some(sim_old));
        let st2 = &*ptr2;
        let det_init_vis = count_visible_children(hwnd2);
        let det_prompt = get_hwnd_text(st2.desc_lbl);
        let radios_hidden = !has_ws_visible(st2.rad_upgrade)
            && !has_ws_visible(st2.rad_repair)
            && !has_ws_visible(st2.rad_uninstall);
        SendMessageW(hwnd2, WM_COMMAND, Some(WPARAM(ID_ADV_BTN as usize)), Some(LPARAM(0)));
        let radios_shown = has_ws_visible(st2.rad_upgrade)
            && has_ws_visible(st2.rad_repair)
            && has_ws_visible(st2.rad_uninstall);
        let _ = DestroyWindow(hwnd2);
        let _ = Box::from_raw(ptr2);

        if det_init_vis > 5 || !det_prompt.contains("检测到已安装 v2.6.0") || !radios_hidden || !radios_shown {
            return Err(format!(
                "Upgrade minimal UI check failed: vis={}, prompt='{}', hidden={}, shown={}",
                det_init_vis, det_prompt, radios_hidden, radios_shown
            ));
        }

        Ok(format!(
            "Installer minimal UI PASSED: initial_visible={}, upgrade_prompt='{}', advanced_toggles=ok",
            init_visible, det_prompt
        ))
    }
}

fn run_maintenance_self_test(sandbox_root: &Path) -> Result<(), String> {
    if sandbox_root.exists() {
        let _ = fs::remove_dir_all(sandbox_root);
    }
    let test_reg_root = r"Software\PearMindMaintenanceTest";
    reg_delete_tree(test_reg_root);

    let legacy_dir = sandbox_root.join("D_Soft").join("Pearmin");
    fs::create_dir_all(&legacy_dir).map_err(|e| e.to_string())?;
    fs::write(legacy_dir.join("Pearmin.exe"), b"OLD_V220").map_err(|e| e.to_string())?;
    reg_set_sz(&format!(r"{}\Pearmin", test_reg_root), Some("DisplayName"), "梨想 Pearmin");
    reg_set_sz(&format!(r"{}\Pearmin", test_reg_root), Some("DisplayVersion"), "2.2.0");
    reg_set_sz(&format!(r"{}\Pearmin", test_reg_root), Some("InstallLocation"), &legacy_dir.to_string_lossy());

    // 1. Detect legacy 2.2.0 installation and verify SemVer ordering
    let det1 = detect_installed_with_root(test_reg_root, false)
        .ok_or_else(|| "Failed to detect legacy Pearmin 2.2.0 in sandbox".to_string())?;
    if !det1.is_legacy_brand() || compare_semver(&det1.version, APP_VERSION) != Ordering::Less {
        return Err(format!("Expected legacy version < {}, got {:?}", APP_VERSION, det1));
    }

    // 2. Upgrade legacy Pearmin -> PearMind v2.7.0
    let target_parent = sandbox_root.join("D_Soft");
    let upg = run_action_sync(
        ActionMode::Upgrade,
        Some(&det1),
        &target_parent,
        false,
        false,
        false,
        false,
        test_reg_root,
        false,
        |_| {},
    )?;
    let pearmind_dir = target_parent.join("PearMind");
    if upg.launch_exe.is_none() || !pearmind_dir.join("PearMind.exe").exists() || legacy_dir.exists() {
        return Err("Upgrade did not migrate cleanly into <SelectedDir>\\PearMind".to_string());
    }

    // Verify upgraded registry & detect v2.7.0
    let det2 = detect_installed_with_root(test_reg_root, false)
        .ok_or_else(|| "Failed to detect upgraded PearMind installation".to_string())?;
    if det2.is_legacy_brand() || det2.version != APP_VERSION {
        return Err(format!("Upgraded detection mismatch: {:?}", det2));
    }

    // 3. Simulate missing component & run Repair (preserving extra user file inside folder)
    fs::write(pearmind_dir.join("user-note.txt"), b"keep").map_err(|e| e.to_string())?;
    fs::remove_file(pearmind_dir.join("WebView2Loader.dll")).map_err(|e| e.to_string())?;
    run_action_sync(
        ActionMode::Repair,
        Some(&det2),
        &target_parent,
        false,
        false,
        false,
        false,
        test_reg_root,
        false,
        |_| {},
    )?;
    if !pearmind_dir.join("WebView2Loader.dll").exists() || !pearmind_dir.join("user-note.txt").exists() {
        return Err("Repair failed to restore WebView2Loader.dll or overwrote user note".to_string());
    }

    // 4. Uninstall detected version completely
    run_action_sync(
        ActionMode::UninstallOld,
        Some(&det2),
        &target_parent,
        false,
        false,
        false,
        false,
        test_reg_root,
        false,
        |_| {},
    )?;
    if pearmind_dir.exists() || detect_installed_with_root(test_reg_root, false).is_some() {
        return Err("UninstallOld left directory or registry entry behind".to_string());
    }

    reg_delete_tree(test_reg_root);
    let _ = fs::remove_dir_all(sandbox_root);
    Ok(())
}

fn main() {
    unsafe {
        let _ = SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
    }

    let args: Vec<String> = env::args().collect();
    if args.len() >= 2 && args[1].eq_ignore_ascii_case("--test-ui-layout") {
        match run_ui_minimal_self_test() {
            Ok(msg) => {
                println!("{}", msg);
                unsafe { CoUninitialize() };
                return;
            }
            Err(e) => {
                eprintln!("UI minimal self-test FAILED: {}", e);
                unsafe { CoUninitialize() };
                std::process::exit(1);
            }
        }
    }
    if args.len() >= 3 && args[1].eq_ignore_ascii_case("--test-resolve") {
        let target = resolve_install_dir(Path::new(&args[2]));
        println!("{}", target.display());
        unsafe { CoUninitialize() };
        return;
    }
    if args.len() >= 3 && args[1].eq_ignore_ascii_case("--test-extract") {
        let target = resolve_install_dir(Path::new(&args[2]));
        match extract_payload_to(&target, |_| {}) {
            Ok(_) => {
                println!("Extracted payload to: {}", target.display());
                unsafe { CoUninitialize() };
                return;
            }
            Err(e) => {
                eprintln!("Extract failed: {}", e);
                unsafe { CoUninitialize() };
                std::process::exit(1);
            }
        }
    }
    if args.len() >= 3 && args[1].eq_ignore_ascii_case("--test-maintenance") {
        match run_maintenance_self_test(Path::new(&args[2])) {
            Ok(()) => {
                println!("Maintenance self-test (Detect -> Upgrade -> Repair -> Uninstall) PASSED.");
                unsafe { CoUninitialize() };
                return;
            }
            Err(e) => {
                eprintln!("Maintenance self-test FAILED: {}", e);
                unsafe { CoUninitialize() };
                std::process::exit(1);
            }
        }
    }

    if args.len() >= 2 && args[1].eq_ignore_ascii_case("--silent") {
        let detected = detect_installed_with_root(REAL_UNINSTALL_ROOT, true);
        let base_dir = args
            .get(2)
            .map(PathBuf::from)
            .unwrap_or_else(|| {
                detected
                    .as_ref()
                    .and_then(|d| if d.is_legacy_brand() { d.install_dir.parent().map(|p| p.to_path_buf()) } else { Some(d.install_dir.clone()) })
                    .unwrap_or_else(get_default_parent_dir)
            });
        let mode = if detected.is_some() { ActionMode::Upgrade } else { ActionMode::FreshInstall };
        match run_action_sync(mode, detected.as_ref(), &base_dir, true, true, true, false, REAL_UNINSTALL_ROOT, true, |_| {}) {
            Ok(outcome) => {
                println!("Silent {:?} succeeded: {}", outcome.mode, outcome.message);
                unsafe { CoUninitialize() };
                return;
            }
            Err(e) => {
                eprintln!("Silent operation failed: {}", e);
                unsafe { CoUninitialize() };
                std::process::exit(1);
            }
        }
    }

    let detected = detect_installed_with_root(REAL_UNINSTALL_ROOT, true);
    unsafe {
        let (hwnd, state_ptr) = create_installer_window(true, detected);
        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
        let _ = hwnd;
        let _ = Box::from_raw(state_ptr);
        CoUninitialize();
    }
}
