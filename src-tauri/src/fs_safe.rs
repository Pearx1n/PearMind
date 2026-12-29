use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

pub const MAX_IMAGE_BYTES: usize = 16 * 1024 * 1024;
pub const MAX_XML_BYTES: usize = 32 * 1024 * 1024;
pub const MAX_VSDX_ENTRIES: usize = 256;
pub const MAX_VSDX_TOTAL_BYTES: usize = 64 * 1024 * 1024;
pub const MAX_HTTP_RESPONSE_BYTES: usize = 8 * 1024 * 1024;

static TMP_SEQ: AtomicU64 = AtomicU64::new(1);

const RESERVED_WIN_NAMES: &[&str] = &[
    "CON", "PRN", "AUX", "NUL",
    "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9",
    "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];

pub fn make_sibling_temp_path(target: &Path) -> Result<PathBuf, String> {
    let parent = target
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."));
    fs::create_dir_all(parent).map_err(|e| format!("创建目标目录失败: {}", e))?;
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let seq = TMP_SEQ.fetch_add(1, Ordering::Relaxed);
    Ok(parent.join(format!(".pearmind-tmp-{}-{}-{}.tmp", std::process::id(), nanos, seq)))
}

pub fn replace_file_atomic(tmp_path: &Path, dst_path: &Path) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use windows::core::HSTRING;
        use windows::Win32::Storage::FileSystem::{
            MoveFileExW, MOVEFILE_REPLACE_EXISTING, MOVEFILE_WRITE_THROUGH,
        };
        let src_h = HSTRING::from(tmp_path.to_string_lossy().as_ref());
        let dst_h = HSTRING::from(dst_path.to_string_lossy().as_ref());
        let res = unsafe {
            MoveFileExW(&src_h, &dst_h, MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH)
        };
        if let Err(e) = res {
            let _ = fs::remove_file(tmp_path);
            return Err(format!("替换目标文件失败（原文件已保留）: {}", e));
        }
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        if let Err(e) = fs::rename(tmp_path, dst_path) {
            let _ = fs::remove_file(tmp_path);
            return Err(format!("替换目标文件失败（原文件已保留）: {}", e));
        }
        Ok(())
    }
}

pub fn atomic_write_bytes(path: &Path, data: &[u8]) -> Result<(), String> {
    let tmp = make_sibling_temp_path(path)?;
    let write_res = (|| -> Result<(), String> {
        let mut f = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&tmp)
            .map_err(|e| format!("创建临时写入文件失败: {}", e))?;
        f.write_all(data)
            .map_err(|e| format!("写入临时文件失败: {}", e))?;
        f.sync_all()
            .map_err(|e| format!("刷新磁盘缓存失败: {}", e))?;
        Ok(())
    })();
    if let Err(e) = write_res {
        let _ = fs::remove_file(&tmp);
        return Err(e);
    }
    replace_file_atomic(&tmp, path)
}

pub fn create_file_exclusive(path: &Path, data: &[u8]) -> Result<(), String> {
    if let Some(p) = path.parent() {
        fs::create_dir_all(p).map_err(|e| format!("创建目标目录失败: {}", e))?;
    }
    let mut f = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(path)
        .map_err(|e| format!("创建文件失败: {}", e))?;
    f.write_all(data)
        .map_err(|e| format!("写入文件失败: {}", e))?;
    f.sync_all()
        .map_err(|e| format!("刷新磁盘缓存失败: {}", e))?;
    Ok(())
}

pub fn validate_single_filename(raw: &str) -> Result<String, String> {
    let name = raw.trim();
    if name.is_empty() || name == "." || name == ".." {
        return Err("文件名不能为空或相对路径".to_string());
    }
    if raw.ends_with(' ') || name.ends_with('.') {
        return Err("文件名末尾不能包含空格或句点".to_string());
    }
    for ch in name.chars() {
        if ch.is_control()
            || matches!(ch, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|')
        {
            return Err("文件名不能包含路径分隔符或特殊字符 \\ / : * ? \" < > |".to_string());
        }
    }
    let stem = name.split('.').next().unwrap_or(name).to_ascii_uppercase();
    if RESERVED_WIN_NAMES.contains(&stem.as_str()) {
        return Err(format!("文件名 '{}' 为系统保留名称", name));
    }
    Ok(name.to_string())
}

pub fn validate_ai_url(url: &str, api_key: &str) -> Result<(), String> {
    if url.chars().any(|c| c == '\r' || c == '\n' || c == '\0')
        || api_key.chars().any(|c| c == '\r' || c == '\n' || c == '\0')
    {
        return Err("AI 请求地址或密钥包含非法控制字符".to_string());
    }
    let trimmed = url.trim();
    if trimmed.is_empty() {
        return Err("AI 接口地址不能为空".to_string());
    }
    let lower = trimmed.to_ascii_lowercase();
    let (is_http, rest) = if lower.starts_with("https://") {
        (false, &trimmed[8..])
    } else if lower.starts_with("http://") {
        (true, &trimmed[7..])
    } else {
        return Err("AI 接口地址仅支持 HTTPS 协议或本地 http://localhost".to_string());
    };

    let authority = rest.split(['/', '?', '#']).next().unwrap_or("");
    if authority.is_empty() || authority.contains('@') || authority.chars().any(|c| c.is_whitespace()) {
        return Err("AI 接口地址格式无效".to_string());
    }
    let host = if authority.starts_with('[') {
        authority
            .split(']')
            .next()
            .unwrap_or("")
            .trim_start_matches('[')
    } else {
        authority.split(':').next().unwrap_or("")
    };
    if host.is_empty() {
        return Err("AI 接口主机名为空".to_string());
    }
    if is_http
        && !host.eq_ignore_ascii_case("localhost")
        && host != "127.0.0.1"
        && host != "::1"
    {
        return Err("出于安全考虑，远程 AI 接口仅允许 HTTPS；本地模型请使用 localhost / 127.0.0.1".to_string());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_test_dir(tag: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let dir = std::env::temp_dir().join(format!("pearmind-unit-{}-{}-{}", tag, std::process::id(), nanos));
        let _ = fs::create_dir_all(&dir);
        dir
    }

    #[test]
    fn atomic_write_creates_and_replaces_safely() {
        let dir = temp_test_dir("atomic");
        let target = dir.join("doc.mind");
        atomic_write_bytes(&target, b"v1-payload").expect("initial atomic write");
        assert_eq!(fs::read(&target).unwrap(), b"v1-payload");

        atomic_write_bytes(&target, b"v2-longer-payload").expect("overwrite atomic write");
        assert_eq!(fs::read(&target).unwrap(), b"v2-longer-payload");

        let leftovers: Vec<_> = fs::read_dir(&dir)
            .unwrap()
            .filter_map(|e| e.ok())
            .filter(|e| e.file_name().to_string_lossy().contains(".pearmind-tmp-"))
            .collect();
        assert!(leftovers.is_empty(), "leftover temp files found: {:?}", leftovers);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn single_filename_validation_blocks_traversal_and_reserved() {
        assert!(validate_single_filename("../evil.mind").is_err());
        assert!(validate_single_filename(r"sub\evil.mind").is_err());
        assert!(validate_single_filename("CON").is_err());
        assert!(validate_single_filename("nul.mind").is_err());
        assert!(validate_single_filename(".").is_err());
        assert!(validate_single_filename("..").is_err());
        assert!(validate_single_filename("bad:name.mind").is_err());
        assert!(validate_single_filename("  ").is_err());
        assert_eq!(
            validate_single_filename("2026春季发布.mind").unwrap(),
            "2026春季发布.mind"
        );
    }

    #[test]
    fn exclusive_create_fails_when_target_exists() {
        let dir = temp_test_dir("excl");
        let target = dir.join("existing.mind");
        create_file_exclusive(&target, b"first").expect("first exclusive create");
        assert!(create_file_exclusive(&target, b"second").is_err());
        assert_eq!(fs::read(&target).unwrap(), b"first");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn ai_url_validation_enforces_https_and_no_crlf() {
        assert!(validate_ai_url("https://api.openai.com/v1/chat/completions", "sk-123").is_ok());
        assert!(validate_ai_url("http://localhost:11434/v1/chat/completions", "").is_ok());
        assert!(validate_ai_url("http://127.0.0.1:8080/v1", "").is_ok());
        assert!(validate_ai_url("http://[::1]:8080/v1", "").is_ok());
        assert!(validate_ai_url("http://169.254.169.254/latest", "").is_err());
        assert!(validate_ai_url("http://example.com/v1", "sk-123").is_err());
        assert!(validate_ai_url("file:///C:/Windows/System32", "").is_err());
        assert!(validate_ai_url("https://api.openai.com/v1", "sk-1\r\nX-Bad: 1").is_err());
    }
}
