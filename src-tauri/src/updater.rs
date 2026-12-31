use crate::fs_safe::{replace_file_atomic, validate_single_filename};
use serde_json::{json, Value};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};

pub const GITHUB_LATEST_API: &str = "https://api.github.com/repos/Pearx1n/PearMind/releases/latest";
pub const GITHUB_RELEASES_PAGE: &str = "https://github.com/Pearx1n/PearMind/releases/latest";
const MAX_UPDATE_JSON_BYTES: usize = 2 * 1024 * 1024;
const MAX_INSTALLER_BYTES: u64 = 128 * 1024 * 1024;
const MIN_INSTALLER_BYTES: u64 = 64 * 1024;

pub fn parse_semver(raw: &str) -> Option<(u64, u64, u64)> {
    let trimmed = raw.trim().trim_start_matches(['v', 'V']);
    let core = trimmed.split(['-', '+']).next()?.trim();
    if core.is_empty() {
        return None;
    }
    let mut parts = core.split('.');
    let major = parts.next()?.parse::<u64>().ok()?;
    let minor = parts.next().unwrap_or("0").parse::<u64>().ok()?;
    let patch = parts.next().unwrap_or("0").parse::<u64>().ok()?;
    if parts.next().is_some() {
        return None;
    }
    Some((major, minor, patch))
}

pub fn is_newer_version(current: &str, candidate: &str) -> bool {
    match (parse_semver(current), parse_semver(candidate)) {
        (Some(cur), Some(cand)) => cand > cur,
        _ => false,
    }
}

pub fn validate_update_url(url: &str) -> Result<(), String> {
    if url.chars().any(|c| c == '\r' || c == '\n' || c == '\0') {
        return Err("更新链接包含非法控制字符".to_string());
    }
    let trimmed = url.trim();
    let lower = trimmed.to_ascii_lowercase();
    if !lower.starts_with("https://") {
        return Err("更新链接仅允许使用安全的 HTTPS 协议".to_string());
    }
    let rest = &trimmed[8..];
    let authority = rest.split(['/', '?', '#']).next().unwrap_or("");
    if authority.is_empty()
        || authority.contains('@')
        || authority.chars().any(|c| c.is_whitespace())
    {
        return Err("更新链接格式无效".to_string());
    }
    let host = authority
        .split(':')
        .next()
        .unwrap_or("")
        .to_ascii_lowercase();
    let allowed = host == "api.github.com"
        || host == "github.com"
        || host == "objects.githubusercontent.com"
        || host == "release-assets.githubusercontent.com"
        || host.ends_with(".githubusercontent.com");
    if !allowed {
        return Err(format!("不允许从非 GitHub 官方域名检查或下载更新: {}", host));
    }
    Ok(())
}

pub fn detect_windows_is_installed() -> bool {
    #[cfg(target_os = "windows")]
    {
        if let Ok(exe) = std::env::current_exe() {
            if let Some(dir) = exe.parent() {
                return dir.join("uninstall.exe").exists() || dir.join("Uninstall.exe").exists();
            }
        }
        false
    }
    #[cfg(not(target_os = "windows"))]
    {
        false
    }
}

pub fn select_release_asset(
    assets: &[Value],
    target_os: &str,
    target_arch: &str,
    win_installed: bool,
) -> Option<(String, String, u64, String)> {
    let mut list: Vec<(String, String, u64)> = Vec::new();
    for item in assets {
        let name = item
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let url = item
            .get("browser_download_url")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let size = item.get("size").and_then(|v| v.as_u64()).unwrap_or(0);
        if !name.is_empty() && !url.is_empty() {
            list.push((name, url, size));
        }
    }

    if target_os == "windows" {
        if win_installed {
            if let Some((n, u, s)) = list.iter().find(|(n, _, _)| {
                let low = n.to_ascii_lowercase();
                low.ends_with(".exe") && low.contains("setup")
            }) {
                return Some((n.clone(), u.clone(), *s, "windows-setup".to_string()));
            }
        } else if let Some((n, u, s)) = list.iter().find(|(n, _, _)| {
            let low = n.to_ascii_lowercase();
            low.ends_with(".exe") && low.contains("portable")
        }) {
            return Some((n.clone(), u.clone(), *s, "windows-portable".to_string()));
        }
        if let Some((n, u, s)) = list.iter().find(|(n, _, _)| {
            let low = n.to_ascii_lowercase();
            low.ends_with(".exe") && low.contains("setup")
        }) {
            return Some((n.clone(), u.clone(), *s, "windows-setup".to_string()));
        }
        if let Some((n, u, s)) = list
            .iter()
            .find(|(n, _, _)| n.to_ascii_lowercase().ends_with(".exe"))
        {
            return Some((n.clone(), u.clone(), *s, "windows-portable".to_string()));
        }
    } else if target_os == "macos" {
        let prefer_suffix = if target_arch == "aarch64" {
            "-arm64.dmg"
        } else {
            "-x64.dmg"
        };
        if let Some((n, u, s)) = list
            .iter()
            .find(|(n, _, _)| n.to_ascii_lowercase().ends_with(prefer_suffix))
        {
            return Some((n.clone(), u.clone(), *s, "macos-dmg".to_string()));
        }
        if let Some((n, u, s)) = list
            .iter()
            .find(|(n, _, _)| n.to_ascii_lowercase().ends_with(".dmg"))
        {
            return Some((n.clone(), u.clone(), *s, "macos-dmg".to_string()));
        }
    }
    None
}

pub fn evaluate_release_json(
    current_ver: &str,
    release_val: &Value,
    target_os: &str,
    target_arch: &str,
    win_installed: bool,
) -> Result<Value, String> {
    let tag_name = release_val
        .get("tag_name")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim();
    if tag_name.is_empty() {
        return Err("发布元数据缺少版本号 (tag_name)".to_string());
    }
    let latest_clean = match parse_semver(tag_name) {
        Some((maj, min, pat)) => format!("{}.{}.{}", maj, min, pat),
        None => tag_name.trim_start_matches(['v', 'V']).to_string(),
    };
    let current_clean = match parse_semver(current_ver) {
        Some((maj, min, pat)) => format!("{}.{}.{}", maj, min, pat),
        None => current_ver.trim().to_string(),
    };
    let has_update = is_newer_version(&current_clean, &latest_clean);
    let release_name = release_val
        .get("name")
        .and_then(|v| v.as_str())
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(tag_name);
    let release_notes = release_val
        .get("body")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    let release_url_raw = release_val
        .get("html_url")
        .and_then(|v| v.as_str())
        .unwrap_or(GITHUB_RELEASES_PAGE);
    let release_url = if validate_update_url(release_url_raw).is_ok() {
        release_url_raw.to_string()
    } else {
        GITHUB_RELEASES_PAGE.to_string()
    };
    let published_at = release_val
        .get("published_at")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    let assets = release_val
        .get("assets")
        .and_then(|v| v.as_array())
        .map(|a| a.as_slice())
        .unwrap_or(&[]);

    let (asset_name, download_url, asset_size, install_kind) =
        match select_release_asset(assets, target_os, target_arch, win_installed) {
            Some((n, u, s, k)) => {
                validate_update_url(&u)?;
                (n, u, s, k)
            }
            None => (String::new(), String::new(), 0, String::new()),
        };

    Ok(json!({
        "ok": true,
        "currentVersion": current_clean,
        "latestVersion": latest_clean,
        "tagName": tag_name,
        "hasUpdate": has_update,
        "releaseName": release_name,
        "releaseNotes": release_notes,
        "releaseUrl": release_url,
        "publishedAt": published_at,
        "assetName": asset_name,
        "downloadUrl": download_url,
        "assetSize": asset_size,
        "installKind": install_kind
    }))
}

#[cfg(target_os = "windows")]
mod plat {
    use super::*;
    use std::time::Instant;
    use windows::core::{w, HSTRING, PCWSTR, PWSTR};
    use windows::Win32::Networking::WinHttp::{
        WinHttpCloseHandle, WinHttpConnect, WinHttpCrackUrl, WinHttpOpen, WinHttpOpenRequest,
        WinHttpQueryDataAvailable, WinHttpQueryHeaders, WinHttpReadData, WinHttpReceiveResponse,
        WinHttpSendRequest, WinHttpSetTimeouts, URL_COMPONENTS, WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
        WINHTTP_FLAG_SECURE, WINHTTP_QUERY_CONTENT_LENGTH, WINHTTP_QUERY_FLAG_NUMBER,
        WINHTTP_QUERY_STATUS_CODE,
    };

    fn crack_https_url(url: &str) -> Result<(String, u16, String), String> {
        validate_update_url(url)?;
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
                .map_err(|e| format!("解析更新链接失败: {}", e))?;
            let host = String::from_utf16_lossy(&host_buf[..comps.dwHostNameLength as usize]);
            let path = String::from_utf16_lossy(&path_buf[..comps.dwUrlPathLength as usize]);
            let path_or_root = if path.is_empty() { "/".to_string() } else { path };
            Ok((host, comps.nPort, path_or_root))
        }
    }

    pub fn http_get_text(url: &str) -> Result<String, String> {
        let (host, port, path) = crack_https_url(url)?;
        unsafe {
            let h_session = WinHttpOpen(
                w!("PearMind-Updater/3.0"),
                WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
                PCWSTR::null(),
                PCWSTR::null(),
                0,
            );
            if h_session.is_null() {
                return Err("初始化网络会话失败 (WinHttpOpen)".to_string());
            }
            let _ = WinHttpSetTimeouts(h_session, 10_000, 10_000, 20_000, 30_000);

            let res = (|| -> Result<String, String> {
                let h_conn = WinHttpConnect(h_session, &HSTRING::from(&host), port, 0);
                if h_conn.is_null() {
                    return Err("连接 GitHub 更新服务器失败".to_string());
                }
                let inner_res = (|| -> Result<String, String> {
                    let h_req = WinHttpOpenRequest(
                        h_conn,
                        w!("GET"),
                        &HSTRING::from(&path),
                        None,
                        PCWSTR::null(),
                        std::ptr::null(),
                        WINHTTP_FLAG_SECURE,
                    );
                    if h_req.is_null() {
                        return Err("创建更新请求失败".to_string());
                    }
                    let req_res = (|| -> Result<String, String> {
                        let hdrs = "Accept: application/vnd.github+json\r\nUser-Agent: PearMind-Desktop/3.0\r\n";
                        let hdr_wide: Vec<u16> = hdrs.encode_utf16().collect();
                        WinHttpSendRequest(h_req, Some(&hdr_wide), None, 0, 0, 0)
                            .map_err(|e| format!("请求更新信息失败: {}", e))?;
                        WinHttpReceiveResponse(h_req, std::ptr::null_mut())
                            .map_err(|e| format!("等待服务器响应失败: {}", e))?;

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

                        let mut bytes = Vec::new();
                        loop {
                            let mut avail = 0u32;
                            WinHttpQueryDataAvailable(h_req, &mut avail)
                                .map_err(|e| format!("读取更新响应失败: {}", e))?;
                            if avail == 0 {
                                break;
                            }
                            if bytes.len().saturating_add(avail as usize) > MAX_UPDATE_JSON_BYTES {
                                return Err("更新元数据超过安全大小限制".to_string());
                            }
                            let mut chunk = vec![0u8; avail as usize];
                            let mut read = 0u32;
                            WinHttpReadData(h_req, chunk.as_mut_ptr() as *mut _, avail, &mut read)
                                .map_err(|e| format!("接收更新元数据失败: {}", e))?;
                            if read == 0 {
                                break;
                            }
                            bytes.extend_from_slice(&chunk[..read as usize]);
                        }
                        if status_code < 200 || status_code >= 300 {
                            return Err(format!("GitHub API 返回状态 HTTP {}", status_code));
                        }
                        String::from_utf8(bytes)
                            .map_err(|_| "更新元数据包含无效 UTF-8 编码".to_string())
                    })();
                    let _ = WinHttpCloseHandle(h_req);
                    req_res
                })();
                let _ = WinHttpCloseHandle(h_conn);
                inner_res
            })();
            let _ = WinHttpCloseHandle(h_session);
            res
        }
    }

    pub fn http_download_file<F: FnMut(u64, u64)>(
        url: &str,
        dest_path: &Path,
        mut on_progress: F,
    ) -> Result<u64, String> {
        let (host, port, path) = crack_https_url(url)?;
        if let Some(parent) = dest_path.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("创建更新缓存目录失败: {}", e))?;
        }
        let tmp_path = dest_path.with_extension("part");
        let _ = fs::remove_file(&tmp_path);

        let dl_res = unsafe {
            let h_session = WinHttpOpen(
                w!("PearMind-Updater/3.0"),
                WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
                PCWSTR::null(),
                PCWSTR::null(),
                0,
            );
            if h_session.is_null() {
                return Err("初始化下载会话失败 (WinHttpOpen)".to_string());
            }
            let _ = WinHttpSetTimeouts(h_session, 15_000, 15_000, 30_000, 120_000);

            let res = (|| -> Result<u64, String> {
                let h_conn = WinHttpConnect(h_session, &HSTRING::from(&host), port, 0);
                if h_conn.is_null() {
                    return Err("连接下载服务器失败".to_string());
                }
                let inner_res = (|| -> Result<u64, String> {
                    let h_req = WinHttpOpenRequest(
                        h_conn,
                        w!("GET"),
                        &HSTRING::from(&path),
                        None,
                        PCWSTR::null(),
                        std::ptr::null(),
                        WINHTTP_FLAG_SECURE,
                    );
                    if h_req.is_null() {
                        return Err("创建下载请求失败".to_string());
                    }
                    let req_res = (|| -> Result<u64, String> {
                        let hdrs = "User-Agent: PearMind-Desktop/3.0\r\n";
                        let hdr_wide: Vec<u16> = hdrs.encode_utf16().collect();
                        WinHttpSendRequest(h_req, Some(&hdr_wide), None, 0, 0, 0)
                            .map_err(|e| format!("发起下载请求失败: {}", e))?;
                        WinHttpReceiveResponse(h_req, std::ptr::null_mut())
                            .map_err(|e| format!("等待下载响应失败: {}", e))?;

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
                        .map_err(|e| format!("读取下载状态码失败: {}", e))?;
                        if status_code < 200 || status_code >= 300 {
                            return Err(format!("下载失败：HTTP {}", status_code));
                        }

                        let mut content_len = 0u32;
                        let mut cl_size = std::mem::size_of::<u32>() as u32;
                        let mut cl_idx = 0u32;
                        let total_bytes = if WinHttpQueryHeaders(
                            h_req,
                            WINHTTP_QUERY_CONTENT_LENGTH | WINHTTP_QUERY_FLAG_NUMBER,
                            PCWSTR::null(),
                            Some(&mut content_len as *mut u32 as *mut _),
                            &mut cl_size,
                            &mut cl_idx,
                        )
                        .is_ok()
                        {
                            content_len as u64
                        } else {
                            0u64
                        };
                        if total_bytes > MAX_INSTALLER_BYTES {
                            return Err("安装包体积超过 128 MiB 安全限制".to_string());
                        }

                        let mut file = OpenOptions::new()
                            .write(true)
                            .create_new(true)
                            .open(&tmp_path)
                            .map_err(|e| format!("创建临时安装包失败: {}", e))?;

                        let mut downloaded: u64 = 0;
                        let mut last_tick = Instant::now();
                        let mut buf = vec![0u8; 64 * 1024];
                        loop {
                            let mut avail = 0u32;
                            WinHttpQueryDataAvailable(h_req, &mut avail)
                                .map_err(|e| format!("查询下载流失败: {}", e))?;
                            if avail == 0 {
                                break;
                            }
                            let to_read = avail.min(buf.len() as u32);
                            let mut read = 0u32;
                            WinHttpReadData(
                                h_req,
                                buf.as_mut_ptr() as *mut _,
                                to_read,
                                &mut read,
                            )
                            .map_err(|e| format!("下载数据包失败: {}", e))?;
                            if read == 0 {
                                break;
                            }
                            downloaded = downloaded.saturating_add(read as u64);
                            if downloaded > MAX_INSTALLER_BYTES {
                                return Err("下载体积超出 128 MiB 安全限制".to_string());
                            }
                            file.write_all(&buf[..read as usize])
                                .map_err(|e| format!("写入缓存文件失败: {}", e))?;
                            if last_tick.elapsed().as_millis() >= 120 {
                                last_tick = Instant::now();
                                on_progress(downloaded, total_bytes);
                            }
                        }
                        file.flush().map_err(|e| format!("刷新安装包失败: {}", e))?;
                        on_progress(downloaded, total_bytes.max(downloaded));
                        Ok(downloaded)
                    })();
                    let _ = WinHttpCloseHandle(h_req);
                    req_res
                })();
                let _ = WinHttpCloseHandle(h_conn);
                inner_res
            })();
            let _ = WinHttpCloseHandle(h_session);
            res
        };

        let size = match dl_res {
            Ok(n) => n,
            Err(e) => {
                let _ = fs::remove_file(&tmp_path);
                return Err(e);
            }
        };
        if size < MIN_INSTALLER_BYTES {
            let _ = fs::remove_file(&tmp_path);
            return Err("下载的安装包不完整或体积异常偏小".to_string());
        }
        if dest_path
            .extension()
            .and_then(|s| s.to_str())
            .map(|s| s.eq_ignore_ascii_case("exe"))
            .unwrap_or(false)
        {
            let head = fs::read(&tmp_path).map_err(|e| e.to_string())?;
            if head.len() < 2 || &head[0..2] != b"MZ" {
                let _ = fs::remove_file(&tmp_path);
                return Err("下载的文件不是有效的 Windows PE 安装包".to_string());
            }
        }
        replace_file_atomic(&tmp_path, dest_path)?;
        Ok(size)
    }
}

#[cfg(not(target_os = "windows"))]
mod plat {
    use super::*;
    use std::process::Command;

    pub fn http_get_text(url: &str) -> Result<String, String> {
        validate_update_url(url)?;
        let out = Command::new("curl")
            .args([
                "-sS",
                "-L",
                "--max-time",
                "20",
                "--proto",
                "=https",
                "-H",
                "Accept: application/vnd.github+json",
                "-H",
                "User-Agent: PearMind-Desktop/3.0",
                "-w",
                "\n%{http_code}",
                url.trim(),
            ])
            .output()
            .map_err(|e| format!("启动 curl 检查更新失败: {}", e))?;
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            return Err(if err.is_empty() {
                "检查更新网络请求失败".to_string()
            } else {
                err
            });
        }
        if out.stdout.len() > MAX_UPDATE_JSON_BYTES {
            return Err("更新元数据超过安全大小限制".to_string());
        }
        let full = String::from_utf8(out.stdout)
            .map_err(|_| "更新元数据包含无效 UTF-8".to_string())?;
        let (body, code_str) = match full.rfind('\n') {
            Some(idx) => (&full[..idx], full[idx + 1..].trim()),
            None => ("", full.trim()),
        };
        let code = code_str.parse::<u32>().unwrap_or(0);
        if code < 200 || code >= 300 {
            return Err(format!("GitHub API 返回状态 HTTP {}", code));
        }
        Ok(body.to_string())
    }

    pub fn http_download_file<F: FnMut(u64, u64)>(
        url: &str,
        dest_path: &Path,
        mut on_progress: F,
    ) -> Result<u64, String> {
        validate_update_url(url)?;
        if let Some(parent) = dest_path.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("创建更新缓存目录失败: {}", e))?;
        }
        let tmp_path = dest_path.with_extension("part");
        let _ = fs::remove_file(&tmp_path);
        let max_bytes = MAX_INSTALLER_BYTES.to_string();
        let status = Command::new("curl")
            .args([
                "-fsSL",
                "--max-time",
                "180",
                "--proto",
                "=https",
                "--max-filesize",
                &max_bytes,
                "-H",
                "User-Agent: PearMind-Desktop/3.0",
                "-o",
                &tmp_path.to_string_lossy(),
                url.trim(),
            ])
            .status()
            .map_err(|e| format!("启动 curl 下载更新失败: {}", e))?;
        if !status.success() {
            let _ = fs::remove_file(&tmp_path);
            return Err("下载安装包失败".to_string());
        }
        let meta = fs::metadata(&tmp_path).map_err(|e| e.to_string())?;
        if meta.len() < MIN_INSTALLER_BYTES {
            let _ = fs::remove_file(&tmp_path);
            return Err("下载的安装包不完整或体积异常偏小".to_string());
        }
        let size = meta.len();
        replace_file_atomic(&tmp_path, dest_path)?;
        on_progress(size, size);
        Ok(size)
    }
}

pub fn update_cache_dir() -> PathBuf {
    std::env::temp_dir().join("PearMind-Updates")
}

pub fn check_latest_release(current_ver: &str) -> Result<Value, String> {
    let raw = plat::http_get_text(GITHUB_LATEST_API)?;
    let parsed: Value =
        serde_json::from_str(&raw).map_err(|e| format!("解析 GitHub 发布信息失败: {}", e))?;
    evaluate_release_json(
        current_ver,
        &parsed,
        std::env::consts::OS,
        std::env::consts::ARCH,
        detect_windows_is_installed(),
    )
}

pub fn download_update_asset<F: FnMut(u64, u64)>(
    url: &str,
    asset_name: &str,
    on_progress: F,
) -> Result<(PathBuf, u64), String> {
    validate_update_url(url)?;
    let safe_name = validate_single_filename(asset_name)?;
    let dest = update_cache_dir().join(&safe_name);
    let size = plat::http_download_file(url, &dest, on_progress)?;
    Ok((dest, size))
}

pub fn launch_downloaded_update(file_path: &Path) -> Result<&'static str, String> {
    let cache_dir = update_cache_dir();
    let _ = fs::create_dir_all(&cache_dir);
    let canon_dir = fs::canonicalize(&cache_dir)
        .map_err(|e| format!("定位更新缓存目录失败: {}", e))?;
    let canon_file = fs::canonicalize(file_path)
        .map_err(|e| format!("安装包文件不存在: {}", e))?;
    if !canon_file.starts_with(&canon_dir) || !canon_file.is_file() {
        return Err("拒绝执行更新缓存目录之外的文件".to_string());
    }
    let name = canon_file
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();

    #[cfg(target_os = "windows")]
    {
        if name.ends_with(".exe") && name.contains("setup") {
            std::process::Command::new(&canon_file)
                .spawn()
                .map_err(|e| format!("启动安装程序失败: {}", e))?;
            return Ok("launched-installer");
        }
        crate::bridge::reveal_in_explorer(&canon_file);
        Ok("revealed-portable")
    }
    #[cfg(target_os = "macos")]
    {
        let _ = name;
        std::process::Command::new("open")
            .arg(&canon_file)
            .spawn()
            .map_err(|e| format!("打开 DMG 镜像失败: {}", e))?;
        Ok("mounted-dmg")
    }
    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
    {
        let _ = name;
        crate::bridge::reveal_in_explorer(&canon_file);
        Ok("revealed-package")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn semver_compare_handles_v_prefix_and_two_part_tags() {
        assert_eq!(parse_semver("v3.0.0"), Some((3, 0, 0)));
        assert_eq!(parse_semver("V3.0"), Some((3, 0, 0)));
        assert_eq!(parse_semver("2.9.0-beta.1"), Some((2, 9, 0)));
        assert!(is_newer_version("2.9.0", "v3.0.0"));
        assert!(!is_newer_version("3.0.0", "v3.0.0"));
        assert!(!is_newer_version("3.1.0", "v3.0.0"));
    }

    #[test]
    fn update_url_whitelist_rejects_untrusted_origins_and_http() {
        assert!(validate_update_url("https://api.github.com/repos/Pearx1n/PearMind/releases/latest").is_ok());
        assert!(validate_update_url("https://github.com/Pearx1n/PearMind/releases/download/v3.0.0/PearMind.exe").is_ok());
        assert!(validate_update_url("https://objects.githubusercontent.com/github-production-release-asset/123").is_ok());
        assert!(validate_update_url("http://github.com/Pearx1n/PearMind").is_err());
        assert!(validate_update_url("https://evil.com/PearMind.exe").is_err());
        assert!(validate_update_url("https://api.github.com.evil.org/x").is_err());
        assert!(validate_update_url("https://github.com/a\r\nb").is_err());
    }

    #[test]
    fn asset_selector_picks_correct_binary_per_platform_and_mode() {
        let assets = vec![
            json!({ "name": "PearMind-Win11-Portable-v3.0.0-x64.exe", "browser_download_url": "https://github.com/Pearx1n/PearMind/releases/download/v3.0.0/PearMind-Win11-Portable-v3.0.0-x64.exe", "size": 5500000 }),
            json!({ "name": "PearMind-Win11-Setup-v3.0.0-x64.exe", "browser_download_url": "https://github.com/Pearx1n/PearMind/releases/download/v3.0.0/PearMind-Win11-Setup-v3.0.0-x64.exe", "size": 2960000 }),
            json!({ "name": "PearMind-macOS-v3.0.0-arm64.dmg", "browser_download_url": "https://github.com/Pearx1n/PearMind/releases/download/v3.0.0/PearMind-macOS-v3.0.0-arm64.dmg", "size": 4190000 }),
            json!({ "name": "PearMind-macOS-v3.0.0-x64.dmg", "browser_download_url": "https://github.com/Pearx1n/PearMind/releases/download/v3.0.0/PearMind-macOS-v3.0.0-x64.dmg", "size": 4140000 }),
        ];

        let w_inst = select_release_asset(&assets, "windows", "x86_64", true).unwrap();
        assert_eq!(w_inst.0, "PearMind-Win11-Setup-v3.0.0-x64.exe");
        assert_eq!(w_inst.3, "windows-setup");

        let w_port = select_release_asset(&assets, "windows", "x86_64", false).unwrap();
        assert_eq!(w_port.0, "PearMind-Win11-Portable-v3.0.0-x64.exe");
        assert_eq!(w_port.3, "windows-portable");

        let m_arm = select_release_asset(&assets, "macos", "aarch64", false).unwrap();
        assert_eq!(m_arm.0, "PearMind-macOS-v3.0.0-arm64.dmg");
        assert_eq!(m_arm.3, "macos-dmg");

        let m_x64 = select_release_asset(&assets, "macos", "x86_64", false).unwrap();
        assert_eq!(m_x64.0, "PearMind-macOS-v3.0.0-x64.dmg");
        assert_eq!(m_x64.3, "macos-dmg");
    }

    #[test]
    fn evaluate_release_json_produces_expected_update_payload() {
        let rel = json!({
            "tag_name": "v3.1.0",
            "name": "PearMind v3.1.0",
            "body": "- 新增功能",
            "html_url": "https://github.com/Pearx1n/PearMind/releases/tag/v3.1.0",
            "published_at": "2027-01-10T00:00:00Z",
            "assets": [
                { "name": "PearMind-Win11-Setup-v3.1.0-x64.exe", "browser_download_url": "https://github.com/Pearx1n/PearMind/releases/download/v3.1.0/PearMind-Win11-Setup-v3.1.0-x64.exe", "size": 3000000 }
            ]
        });
        let out = evaluate_release_json("3.0.0", &rel, "windows", "x86_64", true).unwrap();
        assert_eq!(out["ok"], json!(true));
        assert_eq!(out["hasUpdate"], json!(true));
        assert_eq!(out["latestVersion"], json!("3.1.0"));
        assert_eq!(out["assetName"], json!("PearMind-Win11-Setup-v3.1.0-x64.exe"));
    }
}
