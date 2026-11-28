use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeSet;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use zip::write::SimpleFileOptions;
use windows::core::{w, HSTRING, PCWSTR, PWSTR};
use windows::Win32::Foundation::{HWND, LPARAM};
use windows::Win32::Graphics::Gdi::{
    EnumFontFamiliesExW, GetDC, ReleaseDC, DEFAULT_CHARSET, LOGFONTW, TEXTMETRICW,
};
use windows::Win32::Networking::WinHttp::{
    WinHttpCloseHandle, WinHttpConnect, WinHttpCrackUrl, WinHttpOpen, WinHttpOpenRequest,
    WinHttpQueryDataAvailable, WinHttpQueryHeaders, WinHttpReadData, WinHttpReceiveResponse,
    WinHttpSendRequest, URL_COMPONENTS, WINHTTP_ACCESS_TYPE_DEFAULT_PROXY, WINHTTP_FLAG_SECURE,
    WINHTTP_QUERY_FLAG_NUMBER, WINHTTP_QUERY_STATUS_CODE,
};
use windows::Win32::System::Com::{CoCreateInstance, CoTaskMemFree, CLSCTX_INPROC_SERVER};
use windows::Win32::UI::Shell::Common::COMDLG_FILTERSPEC;
use windows::Win32::UI::Shell::{
    FileOpenDialog, FileSaveDialog, FOLDERID_RoamingAppData, IFileOpenDialog, IFileSaveDialog,
    KNOWN_FOLDER_FLAG, SHGetKnownFolderPath, ShellExecuteW, FOS_FILEMUSTEXIST, FOS_FORCEFILESYSTEM,
    FOS_OVERWRITEPROMPT, SIGDN_FILESYSPATH,
};
use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

#[derive(Serialize, Deserialize, Clone)]
pub struct RecentFile {
    pub path: String,
    pub title: String,
    #[serde(rename = "openedAt")]
    pub opened_at: String,
}

pub struct AppPaths {
    pub settings_path: PathBuf,
    pub recent_path: PathBuf,
}

pub fn get_app_paths() -> AppPaths {
    let base = unsafe {
        SHGetKnownFolderPath(&FOLDERID_RoamingAppData, KNOWN_FOLDER_FLAG(0), None)
            .ok()
            .and_then(|p| {
                let s = p.to_string().ok();
                CoTaskMemFree(Some(p.0 as *const _));
                s.map(PathBuf::from)
            })
            .unwrap_or_else(|| PathBuf::from("."))
    };
    let dir = base.join("PearMind");
    let _ = fs::create_dir_all(&dir);
    let settings_path = dir.join("settings.json");
    let recent_path = dir.join("recent.json");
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
        let _ = fs::write(&paths.settings_path, s.as_bytes());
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
        let _ = fs::write(&paths.recent_path, s.as_bytes());
    }
    next
}

fn current_iso_timestamp() -> String {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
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
            let mut entry = zip.by_index(idx).map_err(|e| e.to_string())?;
            let mut buf = String::new();
            entry.read_to_string(&mut buf).map_err(|e| e.to_string())?;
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

pub fn pick_open_document(owner: HWND) -> Option<PathBuf> {
    let specs: [(&str, &str); 9] = [
        ("PearMind 及兼容导图与 Visio 格式", "*.pearmind;*.pearmin;*.mindspace;*.vsdx;*.vdx;*.md;*.markdown;*.opml;*.mm;*.itmz;*.txt"),
        ("PearMind 思维导图 (*.pearmind;*.pearmin)", "*.pearmind;*.pearmin"),
        ("Microsoft Visio 绘图 (*.vsdx;*.vdx)", "*.vsdx;*.vdx"),
        ("MindSpace 兼容文档 (*.mindspace)", "*.mindspace"),
        ("Markdown (*.md;*.markdown)", "*.md;*.markdown"),
        ("OPML (*.opml)", "*.opml"),
        ("FreeMind (*.mm)", "*.mm"),
        ("iThoughts (*.itmz)", "*.itmz"),
        ("纯文本 (*.txt)", "*.txt"),
    ];
    show_open_dialog(owner, "打开 PearMind 思维导图或 Visio 绘图", &specs)
}

pub fn pick_visio_file(owner: HWND) -> Option<PathBuf> {
    let specs: [(&str, &str); 2] = [
        ("Microsoft Visio 绘图 (*.vsdx;*.vdx)", "*.vsdx;*.vdx"),
        ("所有文件 (*.*)", "*.*"),
    ];
    show_open_dialog(owner, "选择要查看的 Visio 文件", &specs)
}

pub fn write_vsdx_zip(out_path: &Path, entries: &serde_json::Map<String, Value>) -> Result<(), String> {
    if let Some(p) = out_path.parent() {
        let _ = fs::create_dir_all(p);
    }
    let file = File::create(out_path).map_err(|e| format!("创建 VSDX 文件失败: {}", e))?;
    let mut writer = zip::ZipWriter::new(file);
    let opts = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
    for (name, val) in entries {
        let txt = val.as_str().unwrap_or("");
        writer.start_file(name, opts).map_err(|e| e.to_string())?;
        writer.write_all(txt.as_bytes()).map_err(|e| e.to_string())?;
    }
    writer.finish().map_err(|e| e.to_string())?;
    Ok(())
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
        let xml = fs::read_to_string(path).map_err(|e| format!("读取 VDX 文件失败: {}", e))?;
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
    let mut entries = serde_json::Map::new();
    for i in 0..zip.len() {
        if let Ok(mut entry) = zip.by_index(i) {
            let ename = entry.name().to_string();
            let lower = ename.to_ascii_lowercase();
            if lower.ends_with(".xml") || lower.ends_with(".rels") {
                let mut buf = String::new();
                if entry.read_to_string(&mut buf).is_ok() {
                    entries.insert(ename, Value::String(buf));
                }
            }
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

pub fn pick_image_file(owner: HWND) -> Option<PathBuf> {
    let specs: [(&str, &str); 2] = [
        ("图片文件", "*.png;*.jpg;*.jpeg;*.webp;*.gif;*.bmp;*.svg"),
        ("所有文件", "*.*"),
    ];
    show_open_dialog(owner, "选择要插入的图片", &specs)
}

fn show_open_dialog(owner: HWND, title: &str, filters: &[(&str, &str)]) -> Option<PathBuf> {
    unsafe {
        let dlg: IFileOpenDialog = CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER).ok()?;
        let opts = dlg.GetOptions().ok()?;
        dlg.SetOptions(opts | FOS_FILEMUSTEXIST | FOS_FORCEFILESYSTEM).ok()?;
        let _ = dlg.SetTitle(&HSTRING::from(title));

        let owned: Vec<(HSTRING, HSTRING)> = filters
            .iter()
            .map(|(n, s)| (HSTRING::from(*n), HSTRING::from(*s)))
            .collect();
        let specs: Vec<COMDLG_FILTERSPEC> = owned
            .iter()
            .map(|(n, s)| COMDLG_FILTERSPEC {
                pszName: PCWSTR(n.as_ptr()),
                pszSpec: PCWSTR(s.as_ptr()),
            })
            .collect();
        let _ = dlg.SetFileTypes(&specs);

        if dlg.Show(Some(owner)).is_err() {
            return None;
        }
        let item = dlg.GetResult().ok()?;
        let pwstr: PWSTR = item.GetDisplayName(SIGDN_FILESYSPATH).ok()?;
        let s = pwstr.to_string().ok();
        CoTaskMemFree(Some(pwstr.0 as *const _));
        s.map(PathBuf::from)
    }
}

pub fn show_save_dialog(
    owner: HWND,
    title: &str,
    default_ext: &str,
    default_filename: &str,
    filter_name: &str,
    filter_pattern: &str,
) -> Option<PathBuf> {
    unsafe {
        let dlg: IFileSaveDialog = CoCreateInstance(&FileSaveDialog, None, CLSCTX_INPROC_SERVER).ok()?;
        let opts = dlg.GetOptions().ok()?;
        dlg.SetOptions(opts | FOS_OVERWRITEPROMPT | FOS_FORCEFILESYSTEM).ok()?;
        let _ = dlg.SetTitle(&HSTRING::from(title));
        let _ = dlg.SetDefaultExtension(&HSTRING::from(default_ext));
        let _ = dlg.SetFileName(&HSTRING::from(default_filename));

        let n_h = HSTRING::from(filter_name);
        let s_h = HSTRING::from(filter_pattern);
        let spec = [COMDLG_FILTERSPEC {
            pszName: PCWSTR(n_h.as_ptr()),
            pszSpec: PCWSTR(s_h.as_ptr()),
        }];
        let _ = dlg.SetFileTypes(&spec);

        if dlg.Show(Some(owner)).is_err() {
            return None;
        }
        let item = dlg.GetResult().ok()?;
        let pwstr: PWSTR = item.GetDisplayName(SIGDN_FILESYSPATH).ok()?;
        let s = pwstr.to_string().ok();
        CoTaskMemFree(Some(pwstr.0 as *const _));
        s.map(PathBuf::from)
    }
}

pub fn read_image_payload(path: &Path) -> Result<Value, String> {
    let bytes = fs::read(path).map_err(|e| e.to_string())?;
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

pub fn open_external_url(url: &str) {
    let lower = url.to_ascii_lowercase();
    if lower.starts_with("http://") || lower.starts_with("https://") || lower.starts_with("mailto:") {
        unsafe {
            let _ = ShellExecuteW(None, w!("open"), &HSTRING::from(url), None, None, SW_SHOWNORMAL);
        }
    }
}

pub fn open_local_path(path: &str) {
    if Path::new(path).exists() {
        unsafe {
            let _ = ShellExecuteW(None, w!("open"), &HSTRING::from(path), None, None, SW_SHOWNORMAL);
        }
    }
}

pub fn winhttp_post_json(url: &str, api_key: &str, body_json: &str) -> Result<(u32, String), String> {
    unsafe {
        let url_wide: Vec<u16> = url.encode_utf16().collect();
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
        let is_https = comps.nScheme.0 == 2; // INTERNET_SCHEME_HTTPS

        let h_session = WinHttpOpen(
            w!("PearMind/2.3"),
            WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
            PCWSTR::null(),
            PCWSTR::null(),
            0,
        );
        if h_session.is_null() {
            return Err("WinHttpOpen failed".to_string());
        }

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
                    let _ = WinHttpQueryHeaders(
                        h_req,
                        WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
                        PCWSTR::null(),
                        Some(&mut status_code as *mut u32 as *mut _),
                        &mut status_len,
                        &mut hdr_idx,
                    );

                    let mut resp_bytes = Vec::new();
                    loop {
                        let mut avail = 0u32;
                        if WinHttpQueryDataAvailable(h_req, &mut avail).is_err() || avail == 0 {
                            break;
                        }
                        let mut chunk = vec![0u8; avail as usize];
                        let mut read = 0u32;
                        if WinHttpReadData(h_req, chunk.as_mut_ptr() as *mut _, avail, &mut read).is_err() || read == 0 {
                            break;
                        }
                        resp_bytes.extend_from_slice(&chunk[..read as usize]);
                    }
                    let text = String::from_utf8_lossy(&resp_bytes).to_string();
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

/// Enumerates locally installed font family names via Win32 GDI without requiring external tools.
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
