use crate::fs_safe::{
    atomic_write_bytes, create_file_exclusive, make_sibling_temp_path, replace_file_atomic,
    validate_ai_url, validate_single_filename, MAX_HTTP_RESPONSE_BYTES, MAX_IMAGE_BYTES,
    MAX_VSDX_ENTRIES, MAX_VSDX_TOTAL_BYTES, MAX_XML_BYTES,
};
use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeSet;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use zip::write::SimpleFileOptions;

const CHANGELOG_MD: &str = include_str!("../../CHANGELOG.md");

#[derive(Serialize, Deserialize, Clone)]
pub struct RecentFile {
    pub path: String,
    pub title: String,
    #[serde(rename = "openedAt")]
    pub opened_at: String,
}

#[derive(Clone)]
pub struct AppPaths {
    pub settings_path: PathBuf,
    pub recent_path: PathBuf,
    pub local_dir: PathBuf,
    pub state_path: PathBuf,
    pub default_docs_dir: PathBuf,
}

#[cfg(target_os = "windows")]
mod plat {
    use super::*;
    use windows::core::{w, HSTRING, PCWSTR, PWSTR};
    use windows::Win32::Foundation::{HWND, LPARAM};
    use windows::Win32::Graphics::Dwm::{DwmSetWindowAttribute, DWMWINDOWATTRIBUTE};
    use windows::Win32::Graphics::Gdi::{
        EnumFontFamiliesExW, GetDC, ReleaseDC, DEFAULT_CHARSET, LOGFONTW, TEXTMETRICW,
    };
    use windows::Win32::Networking::WinHttp::{
        WinHttpCloseHandle, WinHttpConnect, WinHttpCrackUrl, WinHttpOpen, WinHttpOpenRequest,
        WinHttpQueryDataAvailable, WinHttpQueryHeaders, WinHttpReadData, WinHttpReceiveResponse,
        WinHttpSendRequest, WinHttpSetTimeouts, URL_COMPONENTS, WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
        WINHTTP_FLAG_SECURE, WINHTTP_QUERY_FLAG_NUMBER, WINHTTP_QUERY_STATUS_CODE,
    };
    use windows::Win32::System::Com::CoTaskMemFree;
    use windows::Win32::System::Registry::{
        RegCloseKey, RegOpenKeyExW, RegQueryValueExW, HKEY, HKEY_CURRENT_USER, KEY_READ,
    };
    use windows::Win32::UI::Shell::{
        FOLDERID_Documents, FOLDERID_LocalAppData, FOLDERID_RoamingAppData, KNOWN_FOLDER_FLAG,
        SHFileOperationW, SHGetKnownFolderPath, ShellExecuteW, FOF_ALLOWUNDO, FOF_NOCONFIRMATION,
        FOF_NOERRORUI, FOF_SILENT, FO_DELETE, SHFILEOPSTRUCTW,
    };
    use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    fn known_dir(id: &windows::core::GUID) -> Option<PathBuf> {
        unsafe {
            SHGetKnownFolderPath(id, KNOWN_FOLDER_FLAG(0), None)
                .ok()
                .and_then(|p| {
                    let s = p.to_string().ok();
                    CoTaskMemFree(Some(p.0 as *const _));
                    s.map(PathBuf::from)
                })
        }
    }

    pub fn get_app_paths() -> AppPaths {
        let base = known_dir(&FOLDERID_RoamingAppData).unwrap_or_else(|| PathBuf::from("."));
        let local_base = std::env::var_os("LOCALAPPDATA")
            .map(PathBuf::from)
            .or_else(|| known_dir(&FOLDERID_LocalAppData))
            .unwrap_or_else(|| PathBuf::from("."));
        let docs_base = known_dir(&FOLDERID_Documents).unwrap_or_else(|| local_base.clone());

        let dir = base.join("PearMind");
        let _ = fs::create_dir_all(&dir);
        let local_dir = local_base.join("PearMind");
        let _ = fs::create_dir_all(&local_dir);
        let default_docs_dir = docs_base.join("PearMind");
        let _ = fs::create_dir_all(&default_docs_dir);

        let settings_path = dir.join("settings.json");
        let recent_path = dir.join("recent.json");
        let state_path = local_dir.join("state.json");
        for legacy_name in ["Pearmin", "MindSpace"] {
            let legacy_dir = base.join(legacy_name);
            if !settings_path.exists() && legacy_dir.join("settings.json").exists() {
                let _ = fs::copy(legacy_dir.join("settings.json"), &settings_path);
            }
            if !recent_path.exists() && legacy_dir.join("recent.json").exists() {
                let _ = fs::copy(legacy_dir.join("recent.json"), &recent_path);
            }
        }
        AppPaths {
            settings_path,
            recent_path,
            local_dir,
            state_path,
            default_docs_dir,
        }
    }

    pub fn is_system_dark_mode() -> bool {
        unsafe {
            let mut hkey = HKEY::default();
            let sub = w!(r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize");
            if RegOpenKeyExW(HKEY_CURRENT_USER, sub, Some(0), KEY_READ, &mut hkey).is_err() {
                return false;
            }
            let mut val: u32 = 1;
            let mut len: u32 = std::mem::size_of::<u32>() as u32;
            let ok = RegQueryValueExW(
                hkey,
                w!("AppsUseLightTheme"),
                None,
                None,
                Some(&mut val as *mut u32 as *mut u8),
                Some(&mut len),
            )
            .is_ok();
            let _ = RegCloseKey(hkey);
            ok && val == 0
        }
    }

    pub fn reveal_in_explorer(path: &Path) {
        let target = if path.exists() {
            path.to_path_buf()
        } else if let Some(p) = path.parent() {
            p.to_path_buf()
        } else {
            return;
        };
        let arg = if target.is_file() {
            format!("/select,\"{}\"", target.to_string_lossy())
        } else {
            format!("\"{}\"", target.to_string_lossy())
        };
        unsafe {
            let _ = ShellExecuteW(
                None,
                w!("open"),
                w!("explorer.exe"),
                &HSTRING::from(arg),
                None,
                SW_SHOWNORMAL,
            );
        }
    }

    pub fn delete_file_to_recycle_bin(path: &Path) -> Result<(), String> {
        if !path.exists() {
            return Err("文件不存在".to_string());
        }
        let abs = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
        let raw = abs.to_string_lossy();
        let trimmed = raw.strip_prefix(r"\\?\").unwrap_or(&raw);
        let mut wide: Vec<u16> = trimmed.encode_utf16().collect();
        wide.push(0);
        wide.push(0);
        let mut op = SHFILEOPSTRUCTW {
            hwnd: HWND::default(),
            wFunc: FO_DELETE,
            pFrom: PCWSTR(wide.as_ptr()),
            fFlags: (FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_NOERRORUI | FOF_SILENT).0 as u16,
            ..Default::default()
        };
        let rc = unsafe { SHFileOperationW(&mut op) };
        if rc == 0 && !op.fAnyOperationsAborted.as_bool() {
            Ok(())
        } else {
            Err(format!("移至回收站失败（原文件已保留，code={}）", rc))
        }
    }

    pub fn open_external_url(url: &str) -> Result<(), String> {
        let trimmed = url.trim();
        let lower = trimmed.to_ascii_lowercase();
        if lower.starts_with("http://") || lower.starts_with("https://") || lower.starts_with("mailto:") {
            unsafe {
                let h = ShellExecuteW(None, w!("open"), &HSTRING::from(trimmed), None, None, SW_SHOWNORMAL);
                if (h.0 as isize) <= 32 {
                    return Err("无法调用系统默认浏览器打开该链接".to_string());
                }
            }
            Ok(())
        } else {
            Err("仅允许打开 http(s) 或 mailto 链接".to_string())
        }
    }

    pub fn open_local_path(path: &str) -> Result<(), String> {
        let trimmed = path.trim();
        if trimmed.is_empty() || !Path::new(trimmed).exists() {
            return Err(format!("本地目标不存在: {}", trimmed));
        }
        unsafe {
            let h = ShellExecuteW(None, w!("open"), &HSTRING::from(trimmed), None, None, SW_SHOWNORMAL);
            if (h.0 as isize) <= 32 {
                return Err(format!("无法打开本地路径: {}", trimmed));
            }
        }
        Ok(())
    }

    pub fn http_post_json(url: &str, api_key: &str, body_json: &str) -> Result<(u32, String), String> {
        validate_ai_url(url, api_key)?;
        unsafe {
            let url_wide: Vec<u16> = url.trim().encode_utf16().collect();
            let mut host_buf = vec![0u16; 256];
            let mut path_buf = vec![0u16; 2048];
            let mut comps = URL_COMPONENTS {
                dwStructSize: std::mem::size_of::<URL_COMPONENTS>() as u32,
                lpszHostName: PWSTR(host_buf.as_mut_ptr()),
                dwHostNameLength: host_buf.len() as u32,
                lpszUrlPath: PWSTR(path_buf.as_mut_ptr()),
                dwUrlPathLength: path_buf.len() as u32,
                ..Default::default()
            };

            WinHttpCrackUrl(&url_wide, 0, &mut comps)
                .map_err(|e| format!("URL 解析失败: {}", e))?;

            let host = String::from_utf16_lossy(&host_buf[..comps.dwHostNameLength as usize]);
            let path = String::from_utf16_lossy(&path_buf[..comps.dwUrlPathLength as usize]);
            let path_or_root = if path.is_empty() { "/".to_string() } else { path };
            let is_https = comps.nScheme.0 == 2;

            let h_session = WinHttpOpen(
                w!("PearMind/3.0"),
                WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
                PCWSTR::null(),
                PCWSTR::null(),
                0,
            );
            if h_session.is_null() {
                return Err("WinHttpOpen failed".to_string());
            }
            let _ = WinHttpSetTimeouts(h_session, 10_000, 10_000, 30_000, 60_000);

            let res = (|| -> Result<(u32, String), String> {
                let h_conn = WinHttpConnect(h_session, &HSTRING::from(&host), comps.nPort, 0);
                if h_conn.is_null() {
                    return Err("WinHttpConnect failed".to_string());
                }

                let req_res = (|| -> Result<(u32, String), String> {
                    let flags = if is_https { WINHTTP_FLAG_SECURE } else { Default::default() };
                    let h_req = WinHttpOpenRequest(
                        h_conn,
                        w!("POST"),
                        &HSTRING::from(&path_or_root),
                        None,
                        PCWSTR::null(),
                        std::ptr::null(),
                        flags,
                    );
                    if h_req.is_null() {
                        return Err("WinHttpOpenRequest failed".to_string());
                    }

                    let inner = (|| -> Result<(u32, String), String> {
                        let mut headers = String::from("Content-Type: application/json; charset=utf-8\r\n");
                        if !api_key.is_empty() {
                            headers.push_str(&format!("Authorization: Bearer {}\r\n", api_key));
                        }
                        let hdr_wide: Vec<u16> = headers.encode_utf16().collect();
                        let body_bytes = body_json.as_bytes();

                        WinHttpSendRequest(
                            h_req,
                            Some(&hdr_wide),
                            Some(body_bytes.as_ptr() as *const _),
                            body_bytes.len() as u32,
                            body_bytes.len() as u32,
                            0,
                        )
                        .map_err(|e| format!("发送请求失败: {}", e))?;

                        WinHttpReceiveResponse(h_req, std::ptr::null_mut())
                            .map_err(|e| format!("接收响应失败: {}", e))?;

                        let mut status_code = 0u32;
                        let mut status_len = std::mem::size_of::<u32>() as u32;
                        let mut hdr_idx = 0u32;
                        WinHttpQueryHeaders(
                            h_req,
                            WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
                            PCWSTR::null(),
                            Some(&mut status_code as *mut u32 as *mut _),
                            &mut status_len,
                            &mut hdr_idx,
                        )
                        .map_err(|e| format!("读取响应状态码失败: {}", e))?;

                        let mut resp_bytes = Vec::new();
                        loop {
                            let mut avail = 0u32;
                            WinHttpQueryDataAvailable(h_req, &mut avail)
                                .map_err(|e| format!("查询响应数据失败: {}", e))?;
                            if avail == 0 {
                                break;
                            }
                            if resp_bytes.len().saturating_add(avail as usize) > MAX_HTTP_RESPONSE_BYTES {
                                return Err("AI 响应体积超过 8 MiB 安全限制".to_string());
                            }
                            let mut chunk = vec![0u8; avail as usize];
                            let mut read = 0u32;
                            WinHttpReadData(h_req, chunk.as_mut_ptr() as *mut _, avail, &mut read)
                                .map_err(|e| format!("读取响应正文失败: {}", e))?;
                            if read == 0 {
                                break;
                            }
                            resp_bytes.extend_from_slice(&chunk[..read as usize]);
                        }
                        let text = String::from_utf8(resp_bytes)
                            .map_err(|_| "AI 响应包含无效 UTF-8 数据".to_string())?;
                        Ok((status_code, text))
                    })();

                    let _ = WinHttpCloseHandle(h_req);
                    inner
                })();

                let _ = WinHttpCloseHandle(h_conn);
                req_res
            })();

            let _ = WinHttpCloseHandle(h_session);
            res
        }
    }

    unsafe extern "system" fn enum_font_families_proc(
        lpelfe: *const LOGFONTW,
        _lpntme: *const TEXTMETRICW,
        _font_type: u32,
        lparam: LPARAM,
    ) -> i32 {
        if lpelfe.is_null() || lparam.0 == 0 {
            return 1;
        }
        let set = &mut *(lparam.0 as *mut BTreeSet<String>);
        let face = &(*lpelfe).lfFaceName;
        let len = face.iter().position(|&c| c == 0).unwrap_or(face.len());
        let name = String::from_utf16_lossy(&face[..len]).trim().to_string();
        if !name.is_empty() && !name.starts_with('@') {
            set.insert(name);
        }
        1
    }

    pub fn enumerate_system_fonts() -> Vec<String> {
        let mut set = BTreeSet::new();
        unsafe {
            let hdc = GetDC(None);
            if !hdc.is_invalid() {
                let lf = LOGFONTW {
                    lfCharSet: DEFAULT_CHARSET,
                    ..Default::default()
                };
                let _ = EnumFontFamiliesExW(
                    hdc,
                    &lf,
                    Some(enum_font_families_proc),
                    LPARAM(&mut set as *mut BTreeSet<String> as isize),
                    0,
                );
                let _ = ReleaseDC(None, hdc);
            }
        }
        set.into_iter().collect()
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

    pub fn apply_dwm_chrome(hwnd_raw: isize, is_dark: bool, caption_hex: &str, text_hex: &str) {
        if hwnd_raw == 0 {
            return;
        }
        let hwnd = HWND(hwnd_raw as *mut _);
        unsafe {
            let dark: i32 = if is_dark { 1 } else { 0 };
            let _ = DwmSetWindowAttribute(hwnd, DWMWINDOWATTRIBUTE(20), &dark as *const _ as *const _, 4);
            let round: i32 = 2;
            let _ = DwmSetWindowAttribute(hwnd, DWMWINDOWATTRIBUTE(33), &round as *const _ as *const _, 4);
            if let Some(c) = parse_colorref(caption_hex) {
                let _ = DwmSetWindowAttribute(hwnd, DWMWINDOWATTRIBUTE(35), &c as *const _ as *const _, 4);
            }
            if let Some(c) = parse_colorref(text_hex) {
                let _ = DwmSetWindowAttribute(hwnd, DWMWINDOWATTRIBUTE(36), &c as *const _ as *const _, 4);
            }
        }
    }
}

#[cfg(not(target_os = "windows"))]
mod plat {
    use super::*;
    use std::process::{Command, Stdio};

    pub fn get_app_paths() -> AppPaths {
        let home = std::env::var_os("HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from("."));
        #[cfg(target_os = "macos")]
        let app_dir = home.join("Library").join("Application Support").join("PearMind");
        #[cfg(not(target_os = "macos"))]
        let app_dir = std::env::var_os("XDG_CONFIG_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| home.join(".config"))
            .join("PearMind");
        let _ = fs::create_dir_all(&app_dir);

        let docs_dir = home.join("Documents").join("PearMind");
        let _ = fs::create_dir_all(&docs_dir);

        AppPaths {
            settings_path: app_dir.join("settings.json"),
            recent_path: app_dir.join("recent.json"),
            local_dir: app_dir.clone(),
            state_path: app_dir.join("state.json"),
            default_docs_dir: docs_dir,
        }
    }

    pub fn is_system_dark_mode() -> bool {
        #[cfg(target_os = "macos")]
        {
            if let Ok(out) = Command::new("defaults")
                .args(["read", "-g", "AppleInterfaceStyle"])
                .output()
            {
                let s = String::from_utf8_lossy(&out.stdout);
                return s.to_ascii_lowercase().contains("dark");
            }
        }
        false
    }

    pub fn reveal_in_explorer(path: &Path) {
        let target = if path.exists() {
            path.to_path_buf()
        } else if let Some(p) = path.parent() {
            p.to_path_buf()
        } else {
            return;
        };
        #[cfg(target_os = "macos")]
        {
            if target.is_file() {
                let _ = Command::new("open").arg("-R").arg(&target).spawn();
            } else {
                let _ = Command::new("open").arg(&target).spawn();
            }
        }
        #[cfg(not(target_os = "macos"))]
        {
            let dir = if target.is_file() {
                target.parent().unwrap_or(&target).to_path_buf()
            } else {
                target
            };
            let _ = Command::new("xdg-open").arg(dir).spawn();
        }
    }

    pub fn delete_file_to_recycle_bin(path: &Path) -> Result<(), String> {
        if !path.exists() {
            return Err("文件不存在".to_string());
        }
        if trash::delete(path).is_ok() || !path.exists() {
            return Ok(());
        }
        // Fallback for headless environments moving to ~/.Trash without ever permanently deleting
        if let Some(home) = std::env::var_os("HOME").map(PathBuf::from) {
            let trash_dir = home.join(".Trash");
            if fs::create_dir_all(&trash_dir).is_ok() {
                let fname = path.file_name().and_then(|s| s.to_str()).unwrap_or("pearmind-item");
                let mut dst = trash_dir.join(fname);
                if dst.exists() {
                    let uniq = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
                    dst = trash_dir.join(format!("{}-{}", uniq, fname));
                }
                if fs::rename(path, &dst).is_ok() {
                    return Ok(());
                }
            }
        }
        Err("移至废纸篓失败：系统未允许访问废纸篓，原文件已保留".to_string())
    }

    pub fn open_external_url(url: &str) -> Result<(), String> {
        let trimmed = url.trim();
        let lower = trimmed.to_ascii_lowercase();
        if lower.starts_with("http://") || lower.starts_with("https://") || lower.starts_with("mailto:") {
            #[cfg(target_os = "macos")]
            let status = Command::new("open").arg(trimmed).spawn().map_err(|e| e.to_string());
            #[cfg(not(target_os = "macos"))]
            let status = Command::new("xdg-open").arg(trimmed).spawn().map_err(|e| e.to_string());
            status.map(|_| ())
        } else {
            Err("仅允许打开 http(s) 或 mailto 链接".to_string())
        }
    }

    pub fn open_local_path(path: &str) -> Result<(), String> {
        let trimmed = path.trim();
        if trimmed.is_empty() || !Path::new(trimmed).exists() {
            return Err(format!("本地目标不存在: {}", trimmed));
        }
        #[cfg(target_os = "macos")]
        let status = Command::new("open").arg(trimmed).spawn().map_err(|e| e.to_string());
        #[cfg(not(target_os = "macos"))]
        let status = Command::new("xdg-open").arg(trimmed).spawn().map_err(|e| e.to_string());
        status.map(|_| ())
    }

    struct TempCurlConfig(Option<PathBuf>);
    impl Drop for TempCurlConfig {
        fn drop(&mut self) {
            if let Some(ref p) = self.0 {
                let _ = fs::remove_file(p);
            }
        }
    }

    pub fn http_post_json(url: &str, api_key: &str, body_json: &str) -> Result<(u32, String), String> {
        use std::os::unix::fs::OpenOptionsExt;
        validate_ai_url(url, api_key)?;
        let max_bytes_str = MAX_HTTP_RESPONSE_BYTES.to_string();
        let mut cmd = Command::new("curl");
        cmd.args([
            "-sS", "--max-time", "60", "--max-filesize", &max_bytes_str,
            "-X", "POST", "-H", "Content-Type: application/json; charset=utf-8",
        ]);
        let mut cfg_guard = TempCurlConfig(None);
        if !api_key.is_empty() {
            let uniq = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
            let cfg_path = std::env::temp_dir().join(format!(".pearmind-curl-{}-{}.cfg", std::process::id(), uniq));
            let mut f = fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .mode(0o600)
                .open(&cfg_path)
                .map_err(|e| format!("创建临时请求配置失败: {}", e))?;
            let escaped = api_key.replace('\\', "\\\\").replace('"', "\\\"");
            writeln!(f, "header = \"Authorization: Bearer {}\"", escaped)
                .map_err(|e| format!("写入请求配置失败: {}", e))?;
            cfg_guard.0 = Some(cfg_path.clone());
            cmd.arg("-K").arg(&cfg_path);
        }
        cmd.args(["--data-binary", "@-", "-w", "\n%{http_code}", url.trim()]);
        cmd.stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        let mut child = cmd.spawn().map_err(|e| format!("启动 curl 失败: {}", e))?;
        if let Some(mut stdin) = child.stdin.take() {
            stdin.write_all(body_json.as_bytes())
                .map_err(|e| format!("写入请求正文失败: {}", e))?;
        }
        let out = child
            .wait_with_output()
            .map_err(|e| format!("HTTP 请求执行失败: {}", e))?;
        drop(cfg_guard);
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            return Err(if err.is_empty() { "HTTP 请求失败".to_string() } else { err });
        }
        let full = String::from_utf8(out.stdout)
            .map_err(|_| "AI 响应包含无效 UTF-8 数据".to_string())?;
        let (body, code_str) = match full.rfind('\n') {
            Some(idx) => (&full[..idx], full[idx + 1..].trim()),
            None => ("", full.trim()),
        };
        let code = code_str.parse::<u32>().unwrap_or(0);
        Ok((code, body.to_string()))
    }

    pub fn enumerate_system_fonts() -> Vec<String> {
        let mut db = fontdb::Database::new();
        db.load_system_fonts();
        let mut set = BTreeSet::new();
        for face in db.faces() {
            for (family, _) in &face.families {
                let name = family.trim();
                if !name.is_empty() && !name.starts_with('.') {
                    set.insert(name.to_string());
                }
            }
        }
        set.into_iter().collect()
    }

    pub fn apply_dwm_chrome(_hwnd_raw: isize, _is_dark: bool, _caption_hex: &str, _text_hex: &str) {}
}

pub use plat::{
    apply_dwm_chrome, delete_file_to_recycle_bin, enumerate_system_fonts, get_app_paths,
    http_post_json, is_system_dark_mode, open_external_url, open_local_path, reveal_in_explorer,
};

pub fn get_isolated_app_paths(root: &Path) -> AppPaths {
    let docs = root.join("docs");
    let _ = fs::create_dir_all(root);
    let _ = fs::create_dir_all(&docs);
    AppPaths {
        settings_path: root.join("settings.json"),
        recent_path: root.join("recent.json"),
        local_dir: root.to_path_buf(),
        state_path: root.join("state.json"),
        default_docs_dir: docs,
    }
}

fn is_stale_selftest_path(p: &str) -> bool {
    let low = p.to_ascii_lowercase();
    low.contains("pearmind-selftest-")
        || low.contains("bench-1000")
        || low.contains("bench1000")
}

pub fn purge_stale_selftest_records(paths: &AppPaths) {
    if let Ok(raw) = fs::read_to_string(&paths.recent_path) {
        if let Ok(list) = serde_json::from_str::<Vec<RecentFile>>(&raw) {
            let orig_len = list.len();
            let filtered: Vec<RecentFile> = list
                .into_iter()
                .filter(|x| !is_stale_selftest_path(&x.path) && !is_stale_selftest_path(&x.title))
                .collect();
            if filtered.len() != orig_len {
                if let Ok(s) = serde_json::to_string_pretty(&filtered) {
                    let _ = atomic_write_bytes(&paths.recent_path, s.as_bytes());
                }
            }
        }
    }

    if let Ok(raw) = fs::read_to_string(&paths.state_path) {
        if let Ok(v) = serde_json::from_str::<Value>(&raw) {
            let last_p = v
                .get("lastFilePath")
                .and_then(|s| s.as_str())
                .unwrap_or("");
            let last_n = v.get("fileName").and_then(|s| s.as_str()).unwrap_or("");
            if is_stale_selftest_path(last_p) || is_stale_selftest_path(last_n) {
                let _ = fs::remove_file(&paths.state_path);
            }
        }
    }
}

pub fn load_local_state(paths: &AppPaths) -> (bool, Value) {
    if !paths.state_path.exists() {
        return (false, json!({}));
    }
    if let Ok(raw) = fs::read_to_string(&paths.state_path) {
        if let Ok(v) = serde_json::from_str::<Value>(&raw) {
            if v.is_object() {
                return (true, v);
            }
        }
    }
    (false, json!({}))
}

pub fn save_local_state(paths: &AppPaths, state_val: &Value) -> Result<(), String> {
    let s = serde_json::to_string_pretty(state_val).map_err(|e| e.to_string())?;
    atomic_write_bytes(&paths.state_path, s.as_bytes())
}

pub fn delete_local_state(paths: &AppPaths) {
    let _ = fs::remove_file(&paths.state_path);
}

pub fn extract_changelog_for_version(ver: &str) -> String {
    let target = format!("## [{}]", ver);
    let mut lines = Vec::new();
    let mut in_section = false;
    for line in CHANGELOG_MD.lines() {
        if line.trim_start().starts_with("## [") {
            if in_section {
                break;
            }
            if line.contains(&target) {
                in_section = true;
                lines.push(line.to_string());
                continue;
            }
        } else if in_section {
            lines.push(line.to_string());
        }
    }
    if lines.is_empty() {
        format!("## PearMind v{} 更新内容\n- 跨平台 Tauri 2.x 架构升级与性能优化。", ver)
    } else {
        lines.join("\n").trim().to_string()
    }
}

pub fn load_settings(paths: &AppPaths) -> Value {
    if let Ok(raw) = fs::read_to_string(&paths.settings_path) {
        if let Ok(v) = serde_json::from_str::<Value>(&raw) {
            if v.is_object() {
                return v;
            }
        }
    }
    json!({})
}

pub fn save_settings(paths: &AppPaths, settings: &Value) {
    if let Ok(s) = serde_json::to_string_pretty(settings) {
        let _ = atomic_write_bytes(&paths.settings_path, s.as_bytes());
    }
}

pub fn load_recent_files(paths: &AppPaths) -> Vec<RecentFile> {
    if let Ok(raw) = fs::read_to_string(&paths.recent_path) {
        if let Ok(list) = serde_json::from_str::<Vec<RecentFile>>(&raw) {
            return list.into_iter().filter(|x| Path::new(&x.path).exists()).collect();
        }
    }
    Vec::new()
}

pub fn add_recent_file(paths: &AppPaths, path: &Path) -> Vec<RecentFile> {
    let path_str = path.to_string_lossy().to_string();
    let title = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("PearMind")
        .to_string();

    let mut next = vec![RecentFile {
        path: path_str.clone(),
        title,
        opened_at: current_iso_timestamp(),
    }];

    for item in load_recent_files(paths) {
        if !item.path.eq_ignore_ascii_case(&path_str) {
            next.push(item);
            if next.len() >= 12 {
                break;
            }
        }
    }
    if let Ok(s) = serde_json::to_string_pretty(&next) {
        let _ = atomic_write_bytes(&paths.recent_path, s.as_bytes());
    }
    next
}

fn current_iso_timestamp() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    format!("unix:{}", secs)
}

pub fn read_document_file(path: &Path) -> Result<Value, String> {
    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| format!(".{}", s.to_ascii_lowercase()))
        .unwrap_or_default();

    if ext == ".vsdx" || ext == ".vdx" {
        return read_visio_file(path);
    }

    let content = if ext == ".itmz" {
        let file = File::open(path).map_err(|e| e.to_string())?;
        let mut zip = zip::ZipArchive::new(file).map_err(|e| e.to_string())?;
        let mut chosen_idx = None;
        for i in 0..zip.len() {
            if let Ok(entry) = zip.by_index(i) {
                let name = entry.name().to_ascii_lowercase();
                if name == "mapdata.xml" {
                    chosen_idx = Some(i);
                    break;
                }
                if chosen_idx.is_none() && (name.ends_with(".xml") || name.ends_with(".opml")) {
                    chosen_idx = Some(i);
                }
            }
        }
        if let Some(idx) = chosen_idx {
            let entry = zip.by_index(idx).map_err(|e| e.to_string())?;
            let mut limited = entry.take((MAX_XML_BYTES + 1) as u64);
            let mut buf = String::new();
            limited.read_to_string(&mut buf).map_err(|e| e.to_string())?;
            if buf.len() > MAX_XML_BYTES {
                return Err("导图文件超过 32 MiB 限制".to_string());
            }
            buf
        } else {
            String::new()
        }
    } else {
        fs::read_to_string(path).map_err(|e| e.to_string())?
    };

    Ok(json!({
        "path": path.to_string_lossy(),
        "name": path.file_name().and_then(|s| s.to_str()).unwrap_or("document"),
        "ext": ext,
        "content": content
    }))
}

pub fn is_supported_mind_ext(path: &Path) -> bool {
    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    matches!(ext.as_str(), "mind" | "pearmind" | "pearmin" | "mindspace")
}

pub fn list_mind_files(dir: &Path) -> Result<Vec<Value>, String> {
    if !dir.exists() {
        return Ok(Vec::new());
    }
    let rd = fs::read_dir(dir).map_err(|e| format!("读取目录失败: {}", e))?;
    let mut rows: Vec<(u64, Value)> = Vec::new();
    for entry_res in rd {
        let Ok(entry) = entry_res else { continue };
        let path = entry.path();
        if !path.is_file() || !is_supported_mind_ext(&path) {
            continue;
        }
        let meta = match entry.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };
        let mod_ms = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        let name = path.file_name().and_then(|s| s.to_str()).unwrap_or("").to_string();
        rows.push((
            mod_ms,
            json!({
                "path": path.to_string_lossy(),
                "name": name,
                "size": meta.len(),
                "modifiedMs": mod_ms
            }),
        ));
    }
    rows.sort_by(|a, b| b.0.cmp(&a.0));
    Ok(rows.into_iter().map(|(_, v)| v).collect())
}

pub fn create_mind_file(dir: &Path, raw_name: &str, content: &str) -> Result<Value, String> {
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let base = validate_single_filename(raw_name)?;
    let lower = base.to_ascii_lowercase();
    let filename = if lower.ends_with(".mind") || lower.ends_with(".pearmind") {
        base
    } else {
        format!("{}.mind", base)
    };
    validate_single_filename(&filename)?;
    let stem = Path::new(&filename).file_stem().and_then(|s| s.to_str()).unwrap_or("新建导图");
    let ext = Path::new(&filename).extension().and_then(|s| s.to_str()).unwrap_or("mind");
    let mut target = dir.join(&filename);
    let mut idx = 1usize;
    loop {
        if !target.exists() && create_file_exclusive(&target, content.as_bytes()).is_ok() {
            break;
        }
        target = dir.join(format!("{} ({}).{}", stem, idx, ext));
        idx += 1;
        if idx > 10_000 {
            return Err("同目录重名文件过多，创建失败".to_string());
        }
    }
    Ok(json!({
        "path": target.to_string_lossy(),
        "name": target.file_name().and_then(|s| s.to_str()).unwrap_or("new.mind")
    }))
}

pub fn rename_mind_file(old_path: &Path, new_name: &str) -> Result<Value, String> {
    if !old_path.exists() {
        return Err("原文件不存在".to_string());
    }
    let clean = validate_single_filename(new_name)?;
    let old_ext = old_path.extension().and_then(|s| s.to_str()).unwrap_or("mind");
    let lower = clean.to_ascii_lowercase();
    let final_name = if lower.ends_with(".mind")
        || lower.ends_with(".pearmind")
        || lower.ends_with(".pearmin")
        || lower.ends_with(".mindspace")
    {
        clean
    } else {
        format!("{}.{}", clean, old_ext)
    };
    validate_single_filename(&final_name)?;
    let parent = old_path.parent().ok_or_else(|| "无效路径".to_string())?;
    let new_path = parent.join(&final_name);
    if new_path.exists() && new_path != old_path {
        return Err(format!("同名文件已存在: {}", final_name));
    }
    fs::rename(old_path, &new_path).map_err(|e| e.to_string())?;
    Ok(json!({
        "oldPath": old_path.to_string_lossy(),
        "path": new_path.to_string_lossy(),
        "name": final_name
    }))
}

pub fn duplicate_mind_file(src_path: &Path) -> Result<Value, String> {
    if !src_path.exists() {
        return Err("原文件不存在".to_string());
    }
    let parent = src_path.parent().ok_or_else(|| "无效路径".to_string())?;
    let stem = src_path.file_stem().and_then(|s| s.to_str()).unwrap_or("导图");
    let ext = src_path.extension().and_then(|s| s.to_str()).unwrap_or("mind");
    let mut dst = parent.join(format!("{} - 副本.{}", stem, ext));
    let mut idx = 2usize;
    while dst.exists() {
        dst = parent.join(format!("{} - 副本 ({}).{}", stem, idx, ext));
        idx += 1;
    }
    fs::copy(src_path, &dst).map_err(|e| e.to_string())?;
    Ok(json!({
        "path": dst.to_string_lossy(),
        "name": dst.file_name().and_then(|s| s.to_str()).unwrap_or("")
    }))
}

pub fn write_vsdx_zip(out_path: &Path, entries: &serde_json::Map<String, Value>) -> Result<(), String> {
    let tmp = make_sibling_temp_path(out_path)?;
    let write_res = (|| -> Result<(), String> {
        let file = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&tmp)
            .map_err(|e| format!("创建临时 VSDX 文件失败: {}", e))?;
        let mut writer = zip::ZipWriter::new(file);
        let opts = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
        for (name, val) in entries {
            let txt = val.as_str().unwrap_or("");
            writer.start_file(name, opts).map_err(|e| e.to_string())?;
            writer.write_all(txt.as_bytes()).map_err(|e| e.to_string())?;
        }
        let finish_file = writer.finish().map_err(|e| e.to_string())?;
        finish_file.sync_all().map_err(|e| format!("刷新 VSDX 缓存失败: {}", e))?;
        Ok(())
    })();
    if let Err(e) = write_res {
        let _ = fs::remove_file(&tmp);
        return Err(e);
    }
    replace_file_atomic(&tmp, out_path)
}

pub fn read_visio_file(path: &Path) -> Result<Value, String> {
    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| format!(".{}", s.to_ascii_lowercase()))
        .unwrap_or_else(|| ".vsdx".to_string());
    let name = path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("diagram.vsdx")
        .to_string();

    if ext == ".vdx" {
        let meta = fs::metadata(path).map_err(|e| format!("读取 VDX 信息失败: {}", e))?;
        if meta.len() > MAX_XML_BYTES as u64 {
            return Err("VDX 文件超过 32 MiB 限制".to_string());
        }
        let file = File::open(path).map_err(|e| format!("读取 VDX 文件失败: {}", e))?;
        let mut xml = String::new();
        file.take((MAX_XML_BYTES + 1) as u64)
            .read_to_string(&mut xml)
            .map_err(|e| format!("读取 VDX 文件失败: {}", e))?;
        if xml.len() > MAX_XML_BYTES {
            return Err("VDX 文件超过 32 MiB 限制".to_string());
        }
        return Ok(json!({
            "path": path.to_string_lossy(),
            "name": name,
            "ext": ext,
            "isVisio": true,
            "vdxXml": xml
        }));
    }

    let file = File::open(path).map_err(|e| format!("打开 VSDX 文件失败: {}", e))?;
    let mut zip = zip::ZipArchive::new(file).map_err(|e| format!("无效的 VSDX 压缩包结构: {}", e))?;
    if zip.len() > MAX_VSDX_ENTRIES {
        return Err(format!("VSDX 文件条目数超过限制（最多 {} 项）", MAX_VSDX_ENTRIES));
    }
    let mut entries = serde_json::Map::new();
    let mut total_bytes: usize = 0;
    for i in 0..zip.len() {
        let entry = zip.by_index(i).map_err(|e| format!("读取 VSDX 条目失败: {}", e))?;
        let ename = entry.name().to_string();
        let lower = ename.to_ascii_lowercase();
        if lower.ends_with(".xml") || lower.ends_with(".rels") {
            let mut limited = entry.take((MAX_XML_BYTES + 1) as u64);
            let mut buf = String::new();
            limited
                .read_to_string(&mut buf)
                .map_err(|e| format!("解析 VSDX 条目 {} 失败: {}", ename, e))?;
            if buf.len() > MAX_XML_BYTES {
                return Err(format!("VSDX 单条 XML 超过 32 MiB 限制: {}", ename));
            }
            total_bytes = total_bytes.saturating_add(buf.len());
            if total_bytes > MAX_VSDX_TOTAL_BYTES {
                return Err("VSDX 解压内容总大小超过 64 MiB 安全限制".to_string());
            }
            entries.insert(ename, Value::String(buf));
        }
    }
    Ok(json!({
        "path": path.to_string_lossy(),
        "name": name,
        "ext": ext,
        "isVisio": true,
        "entries": entries
    }))
}

pub fn read_image_payload(path: &Path) -> Result<Value, String> {
    let meta = fs::metadata(path).map_err(|e| e.to_string())?;
    if meta.len() > MAX_IMAGE_BYTES as u64 {
        return Err("图片文件超过 16 MiB 限制".to_string());
    }
    let file = File::open(path).map_err(|e| e.to_string())?;
    let mut bytes = Vec::with_capacity(meta.len() as usize);
    file.take((MAX_IMAGE_BYTES + 1) as u64)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    if bytes.len() > MAX_IMAGE_BYTES {
        return Err("图片文件超过 16 MiB 限制".to_string());
    }
    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_else(|| "png".to_string());
    let mime = match ext.as_str() {
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "bmp" => "image/bmp",
        "svg" => "image/svg+xml",
        _ => "image/png",
    };
    let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
    let data_url = format!("data:{};base64,{}", mime, b64);
    let (w, h) = parse_image_dimensions(&bytes, &ext);

    Ok(json!({
        "dataUrl": data_url,
        "name": path.file_name().and_then(|s| s.to_str()).unwrap_or("image"),
        "width": w,
        "height": h
    }))
}

fn parse_image_dimensions(bytes: &[u8], ext: &str) -> (u32, u32) {
    if ext == "png" && bytes.len() >= 24 && &bytes[0..8] == b"\x89PNG\r\n\x1a\n" {
        let w = u32::from_be_bytes([bytes[16], bytes[17], bytes[18], bytes[19]]);
        let h = u32::from_be_bytes([bytes[20], bytes[21], bytes[22], bytes[23]]);
        return (w, h);
    }
    if ext == "gif" && bytes.len() >= 10 && (&bytes[0..6] == b"GIF87a" || &bytes[0..6] == b"GIF89a") {
        let w = u16::from_le_bytes([bytes[6], bytes[7]]) as u32;
        let h = u16::from_le_bytes([bytes[8], bytes[9]]) as u32;
        return (w, h);
    }
    if ext == "bmp" && bytes.len() >= 26 && &bytes[0..2] == b"BM" {
        let w = i32::from_le_bytes([bytes[18], bytes[19], bytes[20], bytes[21]]).unsigned_abs();
        let h = i32::from_le_bytes([bytes[22], bytes[23], bytes[24], bytes[25]]).unsigned_abs();
        return (w, h);
    }
    if (ext == "jpg" || ext == "jpeg") && bytes.len() > 4 && bytes[0] == 0xFF && bytes[1] == 0xD8 {
        let mut i = 2usize;
        while i + 9 < bytes.len() {
            if bytes[i] != 0xFF {
                i += 1;
                continue;
            }
            let marker = bytes[i + 1];
            if marker == 0xC0 || marker == 0xC2 {
                let h = u16::from_be_bytes([bytes[i + 5], bytes[i + 6]]) as u32;
                let w = u16::from_be_bytes([bytes[i + 7], bytes[i + 8]]) as u32;
                return (w, h);
            }
            if marker == 0xD9 || marker == 0xDA {
                break;
            }
            let seg_len = u16::from_be_bytes([bytes[i + 2], bytes[i + 3]]) as usize;
            if seg_len < 2 {
                break;
            }
            i += 2 + seg_len;
        }
    }
    (0, 0)
}

pub fn decode_data_url_bytes(data_url: &str) -> Result<Vec<u8>, String> {
    let b64 = match data_url.find(',') {
        Some(idx) => &data_url[idx + 1..],
        None => data_url,
    };
    base64::engine::general_purpose::STANDARD
        .decode(b64.trim())
        .map_err(|e| format!("Base64 解码失败: {}", e))
}
