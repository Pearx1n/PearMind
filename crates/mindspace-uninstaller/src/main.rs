#![windows_subsystem = "windows"]

use std::env;
use std::fs;
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::Command;
use windows::core::{w, HSTRING, PWSTR};
use windows::Win32::Foundation::HWND;
use windows::Win32::System::Com::{CoInitializeEx, CoTaskMemFree, CoUninitialize, COINIT_APARTMENTTHREADED};
use windows::Win32::System::Registry::{
    RegCloseKey, RegDeleteTreeW, RegDeleteValueW, RegOpenKeyExW, HKEY, HKEY_CURRENT_USER, KEY_SET_VALUE,
};
use windows::Win32::System::Threading::CREATE_NO_WINDOW;
use windows::Win32::UI::Shell::{
    FOLDERID_Desktop, FOLDERID_Programs, SHChangeNotify, SHGetKnownFolderPath, SHCNE_ASSOCCHANGED,
    SHCNF_IDLIST,
};
use windows::Win32::UI::WindowsAndMessaging::{
    MessageBoxW, IDYES, MB_ICONINFORMATION, MB_ICONQUESTION, MB_OK, MB_YESNO,
};

fn known_folder(id: &windows::core::GUID) -> Option<PathBuf> {
    unsafe {
        let ptr: PWSTR = SHGetKnownFolderPath(id, windows::Win32::UI::Shell::KNOWN_FOLDER_FLAG(0), None).ok()?;
        let s = ptr.to_string().ok();
        CoTaskMemFree(Some(ptr.0 as *const _));
        s.map(PathBuf::from)
    }
}

fn delete_reg_tree(subkey: &windows::core::PCWSTR) {
    unsafe {
        let _ = RegDeleteTreeW(HKEY_CURRENT_USER, *subkey);
    }
}

fn delete_reg_value(subkey: &windows::core::PCWSTR, name: &windows::core::PCWSTR) {
    unsafe {
        let mut hkey = HKEY::default();
        if RegOpenKeyExW(HKEY_CURRENT_USER, *subkey, Some(0), KEY_SET_VALUE, &mut hkey).is_ok() {
            let _ = RegDeleteValueW(hkey, *name);
            let _ = RegCloseKey(hkey);
        }
    }
}

fn main() {
    let silent = env::args().any(|a| a.eq_ignore_ascii_case("--silent"));

    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
    }

    if !silent {
        let ans = unsafe {
            MessageBoxW(
                Some(HWND::default()),
                w!("确定要从 Windows 11 中卸载 梨想 (PearMind) 思维导图吗？\n（您保存的 .mind / .pearmind / .pearmin / .mindspace 导图文档不会被删除）"),
                w!("卸载 梨想 PearMind"),
                MB_YESNO | MB_ICONQUESTION,
            )
        };
        if ans != IDYES {
            unsafe { CoUninitialize() };
            return;
        }
    }

    // Stop running instance if launched from UI
    for exe in ["PearMind.exe", "Pearmin.exe"] {
        let _ = Command::new("taskkill.exe")
            .args(["/F", "/IM", exe])
            .creation_flags(CREATE_NO_WINDOW.0)
            .output();
    }

    if let Some(desktop) = known_folder(&FOLDERID_Desktop) {
        let _ = fs::remove_file(desktop.join("梨想 PearMind.lnk"));
        let _ = fs::remove_file(desktop.join("PearMind.lnk"));
        let _ = fs::remove_file(desktop.join("梨想 Pearmin.lnk"));
        let _ = fs::remove_file(desktop.join("Pearmin.lnk"));
        let _ = fs::remove_file(desktop.join("MindSpace.lnk"));
    }
    if let Some(programs) = known_folder(&FOLDERID_Programs) {
        let _ = fs::remove_file(programs.join("梨想 PearMind.lnk"));
        let _ = fs::remove_file(programs.join("PearMind.lnk"));
        let _ = fs::remove_file(programs.join("梨想 Pearmin.lnk"));
        let _ = fs::remove_file(programs.join("Pearmin.lnk"));
        let _ = fs::remove_file(programs.join("MindSpace.lnk"));
    }

    delete_reg_tree(&w!("Software\\Classes\\.mind"));
    delete_reg_tree(&w!("Software\\Classes\\.pearmind"));
    delete_reg_tree(&w!("Software\\Classes\\PearMind.Document"));
    delete_reg_tree(&w!("Software\\Classes\\.pearmin"));
    delete_reg_tree(&w!("Software\\Classes\\Pearmin.Document"));
    delete_reg_tree(&w!("Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\PearMind"));
    delete_reg_value(
        &w!("Software\\Microsoft\\Windows\\CurrentVersion\\Run"),
        &w!("PearMind"),
    );

    if let Some(local) = known_folder(&windows::Win32::UI::Shell::FOLDERID_LocalAppData) {
        let _ = fs::remove_dir_all(local.join("PearMind").join("Runtime"));
        let _ = fs::remove_dir_all(local.join("Pearmin").join("Runtime"));
    }

    unsafe {
        SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, None, None);
    }

    if let Ok(exe_path) = env::current_exe() {
        if let Some(install_dir) = exe_path.parent() {
            let dir_str = install_dir.to_string_lossy().to_string();
            let script = format!("timeout /t 2 /nobreak >nul & rmdir /s /q \"{}\"", dir_str);
            let _ = Command::new("cmd.exe")
                .args(["/c", &script])
                .creation_flags(CREATE_NO_WINDOW.0)
                .spawn();
        }
    }

    if !silent {
        let msg = HSTRING::from("梨想 PearMind 已成功卸载。");
        unsafe {
            MessageBoxW(
                Some(HWND::default()),
                &msg,
                w!("卸载完成"),
                MB_OK | MB_ICONINFORMATION,
            );
        }
    }

    unsafe { CoUninitialize() };
}
