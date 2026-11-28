#![windows_subsystem = "windows"]

use std::cmp::Ordering;
use std::env;
use std::fs::{self, File};
use std::io::Cursor;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::thread;
use windows::core::{w, Interface, HSTRING, PCWSTR, PWSTR};
use windows::Win32::Foundation::{COLORREF, HWND, LPARAM, LRESULT, RECT, WPARAM};
use windows::Win32::Graphics::Dwm::DwmSetWindowAttribute;
use windows::Win32::Graphics::Gdi::{
    BeginPaint, CreateFontW, CreateSolidBrush, EndPaint, FillRect, InvalidateRect, SetBkColor,
    SetBkMode, SetTextColor, CLEARTYPE_QUALITY, CLIP_DEFAULT_PRECIS, DEFAULT_CHARSET,
    DEFAULT_PITCH, FF_SWISS, FW_BOLD, FW_NORMAL, HBRUSH, HDC, HFONT, OPAQUE, OUT_DEFAULT_PRECIS,
    PAINTSTRUCT, TRANSPARENT,
};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, IPersistFile,
    CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED,
};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::System::Registry::{
    RegCloseKey, RegCreateKeyExW, RegDeleteTreeW, RegOpenKeyExW, RegQueryValueExW, RegSetValueExW,
    HKEY, HKEY_CURRENT_USER, KEY_READ, KEY_WRITE, REG_DWORD, REG_OPTION_NON_VOLATILE, REG_SZ,
};
use windows::Win32::System::Threading::CREATE_NO_WINDOW;
use windows::Win32::UI::Controls::{
    InitCommonControlsEx, ICC_PROGRESS_CLASS, ICC_STANDARD_CLASSES, INITCOMMONCONTROLSEX, PBM_SETPOS,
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
    CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW, GetMessageW,
    GetWindowLongPtrW, GetWindowTextLengthW, GetWindowTextW, LoadCursorW, LoadIconW,
    MessageBoxW, PostMessageW, PostQuitMessage, RegisterClassExW, SendMessageW, SetWindowLongPtrW,
    SetWindowTextW, ShowWindow, TranslateMessage, BM_GETCHECK, BM_SETCHECK, BS_AUTOCHECKBOX,
    BS_AUTORADIOBUTTON, BS_DEFPUSHBUTTON, BS_PUSHBUTTON, CS_HREDRAW, CS_VREDRAW, ES_AUTOHSCROLL,
    GWLP_USERDATA, IDC_ARROW, IDYES, MB_ICONERROR, MB_ICONQUESTION, MB_ICONWARNING, MB_OK,
    MB_YESNO, MSG, SW_HIDE, SW_SHOWNORMAL, WM_APP, WM_COMMAND, WM_CTLCOLORSTATIC, WM_DESTROY,
    WM_PAINT, WM_SETFONT, WNDCLASSEXW, WS_BORDER, WS_CAPTION, WS_CHILD, WS_GROUP, WS_MINIMIZEBOX,
    WS_SYSMENU, WS_TABSTOP, WS_VISIBLE,
};

const APP_VERSION: &str = env!("MINDSPACE_VERSION");
const PAYLOAD_ZIP: &[u8] = include_bytes!("../../../build/payload.zip");
const REAL_UNINSTALL_ROOT: &str = r"Software\Microsoft\Windows\CurrentVersion\Uninstall";

const ID_PATH_EDIT: isize = 101;
const ID_BROWSE_BTN: isize = 102;
const ID_CHK_DESKTOP: isize = 103;
const ID_CHK_STARTMENU: isize = 104;
const ID_CHK_ASSOC: isize = 105;
const ID_INSTALL_BTN: isize = 106;
const ID_ACTUAL_LBL: isize = 107;
const ID_STATUS_LBL: isize = 108;
const ID_PROGRESS: isize = 109;
const ID_DETECT_LBL: isize = 110;
const ID_RAD_UPGRADE: isize = 111;
const ID_RAD_REPAIR: isize = 112;
const ID_RAD_UNINSTALL: isize = 113;
const ID_EXIT_BTN: isize = 114;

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

struct AppState {
    scale: f32,
    font_normal: HFONT,
    font_title: HFONT,
    bg_brush: HBRUSH,
    detected: Option<InstalledApp>,
    mode: ActionMode,
    detect_lbl: HWND,
    rad_upgrade: HWND,
    rad_repair: HWND,
    rad_uninstall: HWND,
    path_edit: HWND,
    browse_btn: HWND,
    chk_desktop: HWND,
    chk_start: HWND,
    chk_assoc: HWND,
    actual_lbl: HWND,
    status_lbl: HWND,
    progress: HWND,
    install_btn: HWND,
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
        on_progress(((i + 1) * 88 / total) as i32);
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

fn run_action_sync<F: FnMut(i32)>(
    mode: ActionMode,
    detected: Option<&InstalledApp>,
    selected_dir: &Path,
    mk_desktop: bool,
    mk_start: bool,
    mk_assoc: bool,
    uninstall_root: &str,
    real_env: bool,
    mut on_progress: F,
) -> Result<TaskOutcome, String> {
    if real_env && mode != ActionMode::FreshInstall {
        stop_running_instances();
    }

    if mode == ActionMode::UninstallOld {
        on_progress(20);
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
                    reg_delete_tree(r"Software\Classes\.pearmind");
                    reg_delete_tree(r"Software\Classes\.pearmin");
                    reg_delete_tree(r"Software\Classes\.mindspace");
                    reg_delete_tree(r"Software\Classes\PearMind.Document");
                }
            }
            unsafe {
                SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, None, None);
            }
        }
        on_progress(55);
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

    let total_bytes = extract_payload_to(&install_dir, &mut on_progress)?;
    let exe_path = install_dir.join("PearMind.exe");
    let uninstall_path = install_dir.join("Uninstall.exe");
    let ico_path = install_dir.join("PearMind.ico");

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
        unsafe {
            SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, None, None);
        }
    }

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
        ActionMode::Upgrade => format!("升级完成！已更新至 梨想 PearMind v{}：{}", APP_VERSION, install_dir.display()),
        ActionMode::Repair => format!("修复完成！已恢复全部组件与文档关联：{}", install_dir.display()),
        _ => format!("安装完成！已部署到：{}", install_dir.display()),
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
        "将卸载的本地安装目录："
    } else if st.mode == ActionMode::Repair {
        "将修复的目标目录："
    } else {
        "实际安装目录（自动创建 PearMind 文件夹）："
    };
    set_hwnd_text(st.actual_lbl, &format!("{}{}", prefix, actual.display()));
}

unsafe fn sync_mode_ui(st: &mut AppState) {
    st.installed_exe = None;
    let has_det = st.detected.is_some();
    for rad in [st.rad_upgrade, st.rad_repair, st.rad_uninstall] {
        let _ = ShowWindow(rad, if has_det { SW_SHOWNORMAL } else { SW_HIDE });
        let _ = EnableWindow(rad, has_det);
    }
    let _ = ShowWindow(st.detect_lbl, if has_det { SW_SHOWNORMAL } else { SW_HIDE });

    let path_editable = st.mode == ActionMode::FreshInstall || st.mode == ActionMode::Upgrade;
    let chk_enabled = st.mode != ActionMode::UninstallOld;
    let _ = EnableWindow(st.path_edit, path_editable);
    let _ = EnableWindow(st.browse_btn, path_editable);
    let _ = EnableWindow(st.chk_desktop, chk_enabled);
    let _ = EnableWindow(st.chk_start, chk_enabled);
    let _ = EnableWindow(st.chk_assoc, chk_enabled);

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

    match st.mode {
        ActionMode::FreshInstall => {
            set_hwnd_text(st.install_btn, "立即安装");
            set_hwnd_text(st.status_lbl, "准备就绪，点击“立即安装”开始部署 梨想 PearMind。");
        }
        ActionMode::Upgrade => {
            set_hwnd_text(st.install_btn, "立即升级");
            set_hwnd_text(
                st.status_lbl,
                &format!("将升级到 v{}，您的偏好设置与导图文件均会安全保留。", APP_VERSION),
            );
        }
        ActionMode::Repair => {
            set_hwnd_text(st.install_btn, "立即修复");
            set_hwnd_text(st.status_lbl, "将重新覆盖核心运行组件并修复桌面快捷方式与文件关联。");
        }
        ActionMode::UninstallOld => {
            set_hwnd_text(st.install_btn, "卸载老版本");
            set_hwnd_text(st.status_lbl, "注意：将移除本地旧版程序文件夹与快捷方式（保留个人导图文档）。");
        }
    }
    update_actual_dir_label(st);
}

unsafe fn make_font(height: i32, bold: bool) -> HFONT {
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
                let mut rc = RECT::default();
                let _ = windows::Win32::UI::WindowsAndMessaging::GetClientRect(hwnd, &mut rc);
                FillRect(hdc, &rc, st.bg_brush);

                // Top fresh pear-emerald -> spring teal gradient banner
                let banner_h = st.s(96);
                let steps = rc.right.max(1);
                for x in 0..steps {
                    let t = x as f32 / steps as f32;
                    let r = (22.0 + (13.0 - 22.0) * t) as u8;
                    let g = (163.0 + (148.0 - 163.0) * t) as u8;
                    let b = (74.0 + (136.0 - 74.0) * t) as u8;
                    let col = COLORREF((b as u32) << 16 | (g as u32) << 8 | (r as u32));
                    let br = CreateSolidBrush(col);
                    let stripe = RECT { left: x, top: 0, right: x + 1, bottom: banner_h };
                    FillRect(hdc, &stripe, br);
                    let _ = windows::Win32::Graphics::Gdi::DeleteObject(br.into());
                }

                // Tilted Pear Logo + Brand Title
                if let Ok(hmod) = GetModuleHandleW(None) {
                    if let Ok(icon) = LoadIconW(Some(hmod.into()), PCWSTR(1 as *const u16)) {
                        let _ = windows::Win32::UI::WindowsAndMessaging::DrawIconEx(
                            hdc,
                            st.s(22),
                            st.s(18),
                            icon,
                            st.s(58),
                            st.s(58),
                            0,
                            None,
                            windows::Win32::UI::WindowsAndMessaging::DI_NORMAL,
                        );
                    }
                }

                SetBkMode(hdc, TRANSPARENT);
                SetTextColor(hdc, COLORREF(0x00FF_FFFF));
                let old_f = windows::Win32::Graphics::Gdi::SelectObject(hdc, st.font_title.into());
                let mut t_rc = RECT {
                    left: st.s(94),
                    top: st.s(18),
                    right: rc.right - st.s(20),
                    bottom: st.s(52),
                };
                let title_str = format!("梨想 PearMind  v{}", APP_VERSION);
                let mut title_w: Vec<u16> = title_str.encode_utf16().collect();
                windows::Win32::Graphics::Gdi::DrawTextW(
                    hdc,
                    &mut title_w,
                    &mut t_rc,
                    windows::Win32::Graphics::Gdi::DT_LEFT,
                );

                SetTextColor(hdc, COLORREF(0x00E4_FC_DC));
                windows::Win32::Graphics::Gdi::SelectObject(hdc, st.font_normal.into());
                let mut s_rc = RECT {
                    left: st.s(96),
                    top: st.s(54),
                    right: rc.right - st.s(20),
                    bottom: st.s(84),
                };
                let sub_str = "清新思维导图 · 支持本地版本检测 / 升级 / 修复 / 卸载旧版";
                let mut sub_w: Vec<u16> = sub_str.encode_utf16().collect();
                windows::Win32::Graphics::Gdi::DrawTextW(
                    hdc,
                    &mut sub_w,
                    &mut s_rc,
                    windows::Win32::Graphics::Gdi::DT_LEFT,
                );
                windows::Win32::Graphics::Gdi::SelectObject(hdc, old_f);
            }
            let _ = EndPaint(hwnd, &ps);
            LRESULT(0)
        }
        WM_CTLCOLORSTATIC => {
            if !ptr.is_null() {
                let st = &*ptr;
                let hdc = HDC(wparam.0 as *mut _);
                SetBkMode(hdc, OPAQUE);
                SetBkColor(hdc, COLORREF(0x00F6_FBF6));
                let ctrl_hwnd = HWND(lparam.0 as *mut _);
                if ctrl_hwnd == st.detect_lbl {
                    SetTextColor(hdc, COLORREF(0x003D_80_15));
                } else {
                    SetTextColor(hdc, COLORREF(0x0020_3016));
                }
                return LRESULT(st.bg_brush.0 as isize);
            }
            DefWindowProcW(hwnd, msg, wparam, lparam)
        }
        WM_COMMAND => {
            if !ptr.is_null() {
                let st = &mut *ptr;
                let id = (wparam.0 & 0xFFFF) as isize;
                let code = ((wparam.0 >> 16) & 0xFFFF) as u16;
                if id == ID_EXIT_BTN {
                    let _ = DestroyWindow(hwnd);
                    return LRESULT(0);
                } else if id == ID_RAD_UPGRADE {
                    st.mode = ActionMode::Upgrade;
                    sync_mode_ui(st);
                } else if id == ID_RAD_REPAIR {
                    st.mode = ActionMode::Repair;
                    sync_mode_ui(st);
                } else if id == ID_RAD_UNINSTALL {
                    st.mode = ActionMode::UninstallOld;
                    sync_mode_ui(st);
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
                            w!("确认要卸载本地已安装的老版本吗？\n（程序目录将被移除，您个人保存的导图文档不会被删除）"),
                            w!("确认卸载老版本"),
                            MB_YESNO | MB_ICONQUESTION,
                        );
                        if ans != IDYES {
                            return LRESULT(0);
                        }
                    }

                    let raw_dir = get_hwnd_text(st.path_edit);
                    if (st.mode == ActionMode::FreshInstall || st.mode == ActionMode::Upgrade) && raw_dir.trim().is_empty() {
                        MessageBoxW(Some(hwnd), w!("请选择有效的安装路径。"), w!("梨想 PearMind"), MB_OK | MB_ICONWARNING);
                        return LRESULT(0);
                    }
                    if st.mode == ActionMode::FreshInstall || st.mode == ActionMode::Upgrade {
                        let resolved_dir = resolve_install_dir(Path::new(&raw_dir));
                        set_hwnd_text(st.path_edit, &resolved_dir.to_string_lossy());
                        update_actual_dir_label(st);
                    }
                    let mk_d = SendMessageW(st.chk_desktop, BM_GETCHECK, None, None).0 == 1;
                    let mk_s = SendMessageW(st.chk_start, BM_GETCHECK, None, None).0 == 1;
                    let mk_a = SendMessageW(st.chk_assoc, BM_GETCHECK, None, None).0 == 1;

                    let _ = EnableWindow(st.install_btn, false);
                    let _ = EnableWindow(st.browse_btn, false);
                    let _ = EnableWindow(st.path_edit, false);
                    let _ = EnableWindow(st.rad_upgrade, false);
                    let _ = EnableWindow(st.rad_repair, false);
                    let _ = EnableWindow(st.rad_uninstall, false);
                    set_hwnd_text(st.status_lbl, "正在执行操作，请稍候...");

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
                let st = &*ptr;
                SendMessageW(st.progress, PBM_SETPOS, Some(wparam), Some(LPARAM(0)));
            }
            LRESULT(0)
        }
        WM_APP_DONE => {
            let outcome = *Box::from_raw(lparam.0 as *mut TaskOutcome);
            if !ptr.is_null() {
                let st = &mut *ptr;
                SendMessageW(st.progress, PBM_SETPOS, Some(WPARAM(100)), Some(LPARAM(0)));
                set_hwnd_text(st.status_lbl, &outcome.message);
                if outcome.mode == ActionMode::UninstallOld {
                    st.detected = None;
                    st.mode = ActionMode::FreshInstall;
                    let def = get_default_parent_dir().join("PearMind");
                    set_hwnd_text(st.path_edit, &def.to_string_lossy());
                    sync_mode_ui(st);
                    set_hwnd_text(st.status_lbl, &outcome.message);
                    set_hwnd_text(st.install_btn, &format!("全新安装 v{}", APP_VERSION));
                    let _ = EnableWindow(st.install_btn, true);
                } else {
                    st.installed_exe = outcome.launch_exe;
                    set_hwnd_text(st.install_btn, "完成并启动 梨想");
                    let _ = EnableWindow(st.install_btn, true);
                }
            }
            LRESULT(0)
        }
        WM_APP_ERR => {
            let err_msg = *Box::from_raw(lparam.0 as *mut String);
            if !ptr.is_null() {
                let st = &mut *ptr;
                set_hwnd_text(st.status_lbl, &format!("操作失败：{}", err_msg));
                sync_mode_ui(st);
                let _ = EnableWindow(st.install_btn, true);
                MessageBoxW(Some(hwnd), &HSTRING::from(err_msg), w!("操作失败"), MB_OK | MB_ICONERROR);
            }
            LRESULT(0)
        }
        WM_DESTROY => {
            PostQuitMessage(0);
            LRESULT(0)
        }
        _ => DefWindowProcW(hwnd, msg, wparam, lparam),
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

    // 2. Upgrade legacy Pearmin -> PearMind v2.3.0
    let target_parent = sandbox_root.join("D_Soft");
    let upg = run_action_sync(
        ActionMode::Upgrade,
        Some(&det1),
        &target_parent,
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

    // Verify upgraded registry & detect v2.3.0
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
        match run_action_sync(mode, detected.as_ref(), &base_dir, true, true, true, REAL_UNINSTALL_ROOT, true, |_| {}) {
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
    let initial_mode = match &detected {
        Some(det) => {
            if det.is_legacy_brand() || compare_semver(&det.version, APP_VERSION) == Ordering::Less {
                ActionMode::Upgrade
            } else {
                ActionMode::Repair
            }
        }
        None => ActionMode::FreshInstall,
    };

    unsafe {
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

        let win_title = HSTRING::from(format!("梨想 PearMind v{} 安装与维护向导", APP_VERSION));
        let hwnd = CreateWindowExW(
            Default::default(),
            class_name,
            &win_title,
            WS_OVERLAPPED_FIXED(),
            100,
            100,
            600,
            560,
            None,
            None,
            Some(hinstance.into()),
            None,
        )
        .unwrap();

        let dpi = GetDpiForWindow(hwnd).max(96) as f32;
        let scale = dpi / 96.0;
        let s = |px: i32| -> i32 { (px as f32 * scale).round() as i32 };

        let win_w = s(600);
        let win_h = s(560);
        let sw = windows::Win32::UI::WindowsAndMessaging::GetSystemMetrics(
            windows::Win32::UI::WindowsAndMessaging::SM_CXSCREEN,
        );
        let sh = windows::Win32::UI::WindowsAndMessaging::GetSystemMetrics(
            windows::Win32::UI::WindowsAndMessaging::SM_CYSCREEN,
        );
        let _ = windows::Win32::UI::WindowsAndMessaging::SetWindowPos(
            hwnd,
            None,
            (sw - win_w) / 2,
            (sh - win_h) / 2,
            win_w,
            win_h,
            Default::default(),
        );

        let round: i32 = 2;
        let _ = DwmSetWindowAttribute(
            hwnd,
            windows::Win32::Graphics::Dwm::DWMWINDOWATTRIBUTE(33),
            &round as *const _ as *const _,
            4,
        );

        let font_normal = make_font(s(16), false);
        let font_bold = make_font(s(16), true);
        let font_title = make_font(s(26), true);
        let bg_brush = CreateSolidBrush(COLORREF(0x00F6_FBF6));

        let detect_text = match &detected {
            Some(d) => {
                let relation = match compare_semver(&d.version, APP_VERSION) {
                    Ordering::Less => format!("发现旧版本 v{}，可升级至 v{}", d.version, APP_VERSION),
                    Ordering::Equal => format!("已安装当前版本 v{}，可修复或卸载", d.version),
                    Ordering::Greater => format!("已安装较新版本 v{}", d.version),
                };
                format!("检测到本地版本：{} — {}", d.display_name, relation)
            }
            None => String::new(),
        };

        let detect_lbl = CreateWindowExW(
            Default::default(),
            w!("STATIC"),
            &HSTRING::from(&detect_text),
            WS_CHILD | WS_VISIBLE,
            s(24),
            s(108),
            s(544),
            s(22),
            Some(hwnd),
            Some(windows::Win32::UI::WindowsAndMessaging::HMENU(ID_DETECT_LBL as *mut _)),
            Some(hinstance.into()),
            None,
        )
        .unwrap();
        set_ctrl_font(detect_lbl, font_bold);

        let rad_upgrade_text = HSTRING::from(format!("升级版本（更新至 v{}，保留用户配置与导图）", APP_VERSION));
        let rad_upgrade = CreateWindowExW(
            Default::default(),
            w!("BUTTON"),
            &rad_upgrade_text,
            WS_CHILD
                | WS_VISIBLE
                | WS_GROUP
                | WS_TABSTOP
                | windows::Win32::UI::WindowsAndMessaging::WINDOW_STYLE(BS_AUTORADIOBUTTON as u32),
            s(26),
            s(134),
            s(520),
            s(22),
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
            w!("修复老版本（恢复缺失组件、图标与文档关联）"),
            WS_CHILD
                | WS_VISIBLE
                | windows::Win32::UI::WindowsAndMessaging::WINDOW_STYLE(BS_AUTORADIOBUTTON as u32),
            s(26),
            s(158),
            s(520),
            s(22),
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
            w!("卸载老版本（清理程序与快捷方式，保留个人导图文档）"),
            WS_CHILD
                | WS_VISIBLE
                | windows::Win32::UI::WindowsAndMessaging::WINDOW_STYLE(BS_AUTORADIOBUTTON as u32),
            s(26),
            s(182),
            s(520),
            s(22),
            Some(hwnd),
            Some(windows::Win32::UI::WindowsAndMessaging::HMENU(ID_RAD_UNINSTALL as *mut _)),
            Some(hinstance.into()),
            None,
        )
        .unwrap();
        set_ctrl_font(rad_uninstall, font_normal);

        match initial_mode {
            ActionMode::Upgrade => {
                SendMessageW(rad_upgrade, BM_SETCHECK, Some(WPARAM(1)), Some(LPARAM(0)));
            }
            ActionMode::Repair => {
                SendMessageW(rad_repair, BM_SETCHECK, Some(WPARAM(1)), Some(LPARAM(0)));
            }
            _ => {}
        }

        let base_y = if detected.is_some() { 216 } else { 118 };

        let lbl1 = CreateWindowExW(
            Default::default(),
            w!("STATIC"),
            w!("选择安装基础目录（将自动在该目录下创建 PearMind 文件夹）："),
            WS_CHILD | WS_VISIBLE,
            s(24),
            s(base_y),
            s(544),
            s(22),
            Some(hwnd),
            None,
            Some(hinstance.into()),
            None,
        )
        .unwrap();
        set_ctrl_font(lbl1, font_normal);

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
            s(24),
            s(base_y + 26),
            s(446),
            s(28),
            Some(hwnd),
            Some(windows::Win32::UI::WindowsAndMessaging::HMENU(ID_PATH_EDIT as *mut _)),
            Some(hinstance.into()),
            None,
        )
        .unwrap();
        set_ctrl_font(path_edit, font_normal);

        let browse_btn = CreateWindowExW(
            Default::default(),
            w!("BUTTON"),
            w!("浏览..."),
            WS_CHILD
                | WS_VISIBLE
                | WS_TABSTOP
                | windows::Win32::UI::WindowsAndMessaging::WINDOW_STYLE(BS_PUSHBUTTON as u32),
            s(480),
            s(base_y + 25),
            s(84),
            s(30),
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
            WS_CHILD | WS_VISIBLE,
            s(24),
            s(base_y + 60),
            s(544),
            s(22),
            Some(hwnd),
            Some(windows::Win32::UI::WindowsAndMessaging::HMENU(ID_ACTUAL_LBL as *mut _)),
            Some(hinstance.into()),
            None,
        )
        .unwrap();
        set_ctrl_font(actual_lbl, font_normal);

        let chk_y = base_y + 92;
        let chk_desktop = CreateWindowExW(
            Default::default(),
            w!("BUTTON"),
            w!("创建桌面快捷方式"),
            WS_CHILD
                | WS_VISIBLE
                | WS_TABSTOP
                | windows::Win32::UI::WindowsAndMessaging::WINDOW_STYLE(BS_AUTOCHECKBOX as u32),
            s(26),
            s(chk_y),
            s(260),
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
                | WS_VISIBLE
                | WS_TABSTOP
                | windows::Win32::UI::WindowsAndMessaging::WINDOW_STYLE(BS_AUTOCHECKBOX as u32),
            s(26),
            s(chk_y + 28),
            s(260),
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
            w!("关联 .pearmind / .pearmin / .mindspace 文档（双击直接打开）"),
            WS_CHILD
                | WS_VISIBLE
                | WS_TABSTOP
                | windows::Win32::UI::WindowsAndMessaging::WINDOW_STYLE(BS_AUTOCHECKBOX as u32),
            s(26),
            s(chk_y + 56),
            s(500),
            s(24),
            Some(hwnd),
            Some(windows::Win32::UI::WindowsAndMessaging::HMENU(ID_CHK_ASSOC as *mut _)),
            Some(hinstance.into()),
            None,
        )
        .unwrap();
        set_ctrl_font(chk_assoc, font_normal);
        SendMessageW(chk_assoc, BM_SETCHECK, Some(WPARAM(1)), Some(LPARAM(0)));

        let status_y = chk_y + 94;
        let status_lbl = CreateWindowExW(
            Default::default(),
            w!("STATIC"),
            w!(""),
            WS_CHILD | WS_VISIBLE,
            s(24),
            s(status_y),
            s(544),
            s(22),
            Some(hwnd),
            Some(windows::Win32::UI::WindowsAndMessaging::HMENU(ID_STATUS_LBL as *mut _)),
            Some(hinstance.into()),
            None,
        )
        .unwrap();
        set_ctrl_font(status_lbl, font_normal);

        let progress = CreateWindowExW(
            Default::default(),
            w!("msctls_progress32"),
            w!(""),
            WS_CHILD | WS_VISIBLE,
            s(24),
            s(status_y + 28),
            s(544),
            s(18),
            Some(hwnd),
            Some(windows::Win32::UI::WindowsAndMessaging::HMENU(ID_PROGRESS as *mut _)),
            Some(hinstance.into()),
            None,
        )
        .unwrap();

        let btn_y = status_y + 62;
        let exit_btn = CreateWindowExW(
            Default::default(),
            w!("BUTTON"),
            w!("退出"),
            WS_CHILD
                | WS_VISIBLE
                | WS_TABSTOP
                | windows::Win32::UI::WindowsAndMessaging::WINDOW_STYLE(BS_PUSHBUTTON as u32),
            s(298),
            s(btn_y),
            s(94),
            s(36),
            Some(hwnd),
            Some(windows::Win32::UI::WindowsAndMessaging::HMENU(ID_EXIT_BTN as *mut _)),
            Some(hinstance.into()),
            None,
        )
        .unwrap();
        set_ctrl_font(exit_btn, font_normal);

        let install_btn = CreateWindowExW(
            Default::default(),
            w!("BUTTON"),
            w!("立即安装"),
            WS_CHILD
                | WS_VISIBLE
                | WS_TABSTOP
                | windows::Win32::UI::WindowsAndMessaging::WINDOW_STYLE(BS_DEFPUSHBUTTON as u32),
            s(404),
            s(btn_y),
            s(164),
            s(36),
            Some(hwnd),
            Some(windows::Win32::UI::WindowsAndMessaging::HMENU(ID_INSTALL_BTN as *mut _)),
            Some(hinstance.into()),
            None,
        )
        .unwrap();
        set_ctrl_font(install_btn, font_bold);

        let mut state = Box::new(AppState {
            scale,
            font_normal,
            font_title,
            bg_brush,
            detected,
            mode: initial_mode,
            detect_lbl,
            rad_upgrade,
            rad_repair,
            rad_uninstall,
            path_edit,
            browse_btn,
            chk_desktop,
            chk_start,
            chk_assoc,
            actual_lbl,
            status_lbl,
            progress,
            install_btn,
            installed_exe: None,
        });
        sync_mode_ui(&mut state);
        let state_ptr = Box::into_raw(state);
        SetWindowLongPtrW(hwnd, GWLP_USERDATA, state_ptr as isize);

        let _ = ShowWindow(hwnd, SW_SHOWNORMAL);
        let _ = InvalidateRect(Some(hwnd), None, true);

        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }

        let _ = Box::from_raw(state_ptr);
        CoUninitialize();
    }
}

#[allow(non_snake_case)]
fn WS_OVERLAPPED_FIXED() -> windows::Win32::UI::WindowsAndMessaging::WINDOW_STYLE {
    WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX | WS_VISIBLE
}
