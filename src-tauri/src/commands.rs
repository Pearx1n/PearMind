use crate::bridge;
use crate::job;
use crate::pdf;
use crate::scheduler::{HardwareScheduler, PerfMode};
use crate::updater;
use serde_json::{json, Value};
use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, State, Theme, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

pub const APP_VERSION: &str = env!("MINDSPACE_VERSION");

pub struct AppState {
    pub paths: bridge::AppPaths,
    pub scheduler: HardwareScheduler,
    pub startup_file: Mutex<Option<PathBuf>>,
    pub selftest_report: Option<PathBuf>,
    pub job_hold_file: Option<PathBuf>,
    pub ephemeral_wv2_dir: Option<PathBuf>,
    pub ephemeral_app_dir: Option<PathBuf>,
    pub is_headless: bool,
    pub is_dirty: AtomicBool,
    pub close_in_progress: AtomicBool,
    pub close_acked: AtomicBool,
    pub force_close: AtomicBool,
    pub selftest_finished: Arc<AtomicBool>,
}

fn empty_obj(payload: Option<Value>) -> Value {
    payload.unwrap_or_else(|| json!({}))
}

#[tauri::command]
pub fn app_ready(state: State<'_, AppState>) -> Result<Value, String> {
    let settings = bridge::load_settings(&state.paths);
    if let Some(pm) = settings.get("perfMode").and_then(|v| v.as_str()) {
        state.scheduler.set_mode(PerfMode::from_str(pm));
    }
    let recent = bridge::load_recent_files(&state.paths);
    let startup = state
        .startup_file
        .lock()
        .unwrap()
        .clone()
        .and_then(|p| bridge::read_document_file(&p).ok());
    let (has_state, local_state) = bridge::load_local_state(&state.paths);
    let sys_dark = bridge::is_system_dark_mode();
    let default_folder = state.paths.default_docs_dir.to_string_lossy().to_string();
    let sched_status = state.scheduler.status_json();
    let is_selftest = state.selftest_report.is_some();
    let changelog = bridge::extract_changelog_for_version(APP_VERSION);

    if let Some(ref hold_p) = state.job_hold_file {
        let hold_path = hold_p.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(800));
            let root_pid = std::process::id();
            let children = job::collect_descendant_pids(root_pid);
            let wv_pids: Vec<u32> = children
                .iter()
                .filter(|(_, exe)| exe.eq_ignore_ascii_case("msedgewebview2.exe"))
                .map(|(pid, _)| *pid)
                .collect();
            let _ = fs::write(
                &hold_path,
                serde_json::to_string_pretty(&json!({
                    "pid": root_pid,
                    "webviewPids": wv_pids
                }))
                .unwrap_or_default(),
            );
        });
    }

    #[cfg(target_os = "windows")]
    let platform = "win11-tauri";
    #[cfg(target_os = "macos")]
    let platform = "macos-tauri";
    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
    let platform = "desktop-tauri";

    Ok(json!({
        "appVersion": APP_VERSION,
        "platform": platform,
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
    }))
}

#[tauri::command]
pub async fn fonts_list() -> Result<Value, String> {
    let fonts = tauri::async_runtime::spawn_blocking(bridge::enumerate_system_fonts)
        .await
        .map_err(|e| e.to_string())?;
    Ok(json!({ "fonts": fonts }))
}

#[tauri::command]
pub fn state_load(state: State<'_, AppState>) -> Result<Value, String> {
    let (has_state, local_state) = bridge::load_local_state(&state.paths);
    Ok(json!({ "hasStateFile": has_state, "localState": local_state }))
}

#[tauri::command]
pub fn state_save(state: State<'_, AppState>, payload: Option<Value>) -> Result<Value, String> {
    let p = empty_obj(payload);
    let state_obj = p.get("state").unwrap_or(&p);
    bridge::save_local_state(&state.paths, state_obj)?;
    Ok(Value::Null)
}

#[tauri::command]
pub fn state_reset(state: State<'_, AppState>) -> Result<Value, String> {
    bridge::delete_local_state(&state.paths);
    Ok(json!({ "deleted": true }))
}

#[tauri::command]
pub fn settings_save(state: State<'_, AppState>, payload: Option<Value>) -> Result<Value, String> {
    let p = empty_obj(payload);
    let settings_obj = p.get("settings").unwrap_or(&p);
    if let Some(pm) = settings_obj.get("perfMode").and_then(|v| v.as_str()) {
        state.scheduler.set_mode(PerfMode::from_str(pm));
    }
    bridge::save_settings(&state.paths, settings_obj);
    Ok(Value::Null)
}

#[tauri::command]
pub fn scheduler_get_status(state: State<'_, AppState>) -> Result<Value, String> {
    let _ = state.scheduler.sample_memory_now();
    Ok(state.scheduler.status_json())
}

#[tauri::command]
pub fn scheduler_set_mode(state: State<'_, AppState>, payload: Option<Value>) -> Result<Value, String> {
    let p = empty_obj(payload);
    let mode_str = p.get("mode").and_then(|v| v.as_str()).unwrap_or("balanced");
    state.scheduler.set_mode(PerfMode::from_str(mode_str));
    Ok(state.scheduler.status_json())
}

#[tauri::command]
pub fn scheduler_simulate_high_load(
    state: State<'_, AppState>,
    payload: Option<Value>,
) -> Result<Value, String> {
    if !state.is_headless {
        return Err("模拟高负载仅在自动化自检会话中可用".to_string());
    }
    let p = empty_obj(payload);
    let cpu = p.get("cpuPercent").and_then(|v| v.as_f64()).map(|v| v as f32);
    state.scheduler.set_simulated_cpu(cpu);
    Ok(state.scheduler.status_json())
}

#[tauri::command]
pub fn scheduler_set_dragging(
    state: State<'_, AppState>,
    payload: Option<Value>,
) -> Result<Value, String> {
    let p = empty_obj(payload);
    let dragging = p.get("dragging").and_then(|v| v.as_bool()).unwrap_or(false);
    state.scheduler.set_dragging(dragging);
    Ok(json!({ "dragging": dragging }))
}

#[tauri::command]
pub async fn fs_pick_folder(app: AppHandle, window: WebviewWindow) -> Result<Value, String> {
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_parent(&window)
            .set_title("选择要固定管理的本地导图文件夹")
            .blocking_pick_folder()
            .and_then(|fp| fp.into_path().ok())
    })
    .await
    .map_err(|e| e.to_string())?;

    if let Some(p) = picked {
        let dir_str = p.to_string_lossy().to_string();
        let files = tauri::async_runtime::spawn_blocking(move || bridge::list_mind_files(&p))
            .await
            .map_err(|e| e.to_string())?
            .unwrap_or_default();
        Ok(json!({ "folder": dir_str, "files": files }))
    } else {
        Ok(json!({ "canceled": true }))
    }
}

#[tauri::command]
pub async fn fs_list_dir(
    state: State<'_, AppState>,
    payload: Option<Value>,
) -> Result<Value, String> {
    let p = empty_obj(payload);
    let raw_folder = p.get("folder").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let fallback_dir = state.paths.default_docs_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let target = if raw_folder.trim().is_empty() {
            fallback_dir
        } else {
            PathBuf::from(&raw_folder)
        };
        let files = bridge::list_mind_files(&target)?;
        Ok(json!({ "folder": target.to_string_lossy(), "files": files }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn fs_create_file(
    state: State<'_, AppState>,
    payload: Option<Value>,
) -> Result<Value, String> {
    let p = empty_obj(payload);
    let folder = p.get("folder").and_then(|v| v.as_str()).unwrap_or("");
    let name = p.get("name").and_then(|v| v.as_str()).unwrap_or("新建导图.mind");
    let content = p.get("content").and_then(|v| v.as_str()).unwrap_or("{}");
    let dir = if folder.trim().is_empty() {
        state.paths.default_docs_dir.clone()
    } else {
        PathBuf::from(folder)
    };
    bridge::create_mind_file(&dir, name, content)
}

#[tauri::command]
pub fn fs_rename_file(payload: Option<Value>) -> Result<Value, String> {
    let p = empty_obj(payload);
    let old_p = p.get("path").and_then(|v| v.as_str()).unwrap_or("");
    let new_name = p.get("newName").and_then(|v| v.as_str()).unwrap_or("");
    bridge::rename_mind_file(Path::new(old_p), new_name)
}

#[tauri::command]
pub async fn fs_delete_file(payload: Option<Value>) -> Result<Value, String> {
    let p = empty_obj(payload);
    let path_str = p.get("path").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let p_ret = path_str.clone();
    tauri::async_runtime::spawn_blocking(move || {
        bridge::delete_file_to_recycle_bin(Path::new(&path_str))?;
        Ok(json!({ "deleted": p_ret, "recycleBin": true }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn fs_duplicate_file(payload: Option<Value>) -> Result<Value, String> {
    let p = empty_obj(payload);
    let path_str = p.get("path").and_then(|v| v.as_str()).unwrap_or("");
    bridge::duplicate_mind_file(Path::new(path_str))
}

#[tauri::command]
pub fn fs_reveal_in_explorer(payload: Option<Value>) -> Result<Value, String> {
    let p = empty_obj(payload);
    let path_str = p.get("path").and_then(|v| v.as_str()).unwrap_or("");
    bridge::reveal_in_explorer(Path::new(path_str));
    Ok(Value::Null)
}

#[tauri::command]
pub fn window_set_state(
    window: WebviewWindow,
    state: State<'_, AppState>,
    payload: Option<Value>,
) -> Result<Value, String> {
    let p = empty_obj(payload);
    let title = p.get("title").and_then(|v| v.as_str()).unwrap_or("");
    let is_dirty = p.get("isDirty").and_then(|v| v.as_bool()).unwrap_or(false);
    let is_dark = p.get("isDark").and_then(|v| v.as_bool()).unwrap_or(false);
    let cap_hex = p.get("captionColor").and_then(|v| v.as_str()).unwrap_or("");
    let txt_hex = p.get("textColor").and_then(|v| v.as_str()).unwrap_or("");

    let full_title = if title.is_empty() || title == "PearMind" {
        format!("{}PearMind", if is_dirty { "* " } else { "" })
    } else {
        format!("{}{} - PearMind", if is_dirty { "* " } else { "" }, title)
    };

    state.is_dirty.store(is_dirty, Ordering::SeqCst);
    let _ = window.set_title(&full_title);
    let _ = window.set_theme(Some(if is_dark { Theme::Dark } else { Theme::Light }));

    #[cfg(target_os = "windows")]
    if let Ok(hwnd) = window.hwnd() {
        bridge::apply_dwm_chrome(hwnd.0 as isize, is_dark, cap_hex, txt_hex);
    }
    #[cfg(not(target_os = "windows"))]
    let _ = (cap_hex, txt_hex);

    Ok(Value::Null)
}

#[tauri::command]
pub fn window_set_zoom(window: WebviewWindow, payload: Option<Value>) -> Result<Value, String> {
    let p = empty_obj(payload);
    let pct = p
        .get("percent")
        .and_then(|v| v.as_f64())
        .unwrap_or(100.0)
        .clamp(80.0, 150.0);
    let factor = (pct / 100.0 * 100.0).round() / 100.0;
    window.set_zoom(factor).map_err(|e| e.to_string())?;
    let actual_pct = (factor * 100.0).round();
    Ok(json!({ "ok": true, "factor": factor, "percent": actual_pct }))
}

#[tauri::command]
pub fn window_close_ack(state: State<'_, AppState>) -> Result<Value, String> {
    state.close_acked.store(true, Ordering::SeqCst);
    Ok(Value::Null)
}

#[tauri::command]
pub fn window_cancel_close(state: State<'_, AppState>) -> Result<Value, String> {
    state.close_in_progress.store(false, Ordering::SeqCst);
    state.close_acked.store(false, Ordering::SeqCst);
    Ok(Value::Null)
}

#[tauri::command]
pub fn window_confirm_close(
    window: WebviewWindow,
    state: State<'_, AppState>,
) -> Result<Value, String> {
    state.is_dirty.store(false, Ordering::SeqCst);
    state.close_in_progress.store(false, Ordering::SeqCst);
    state.close_acked.store(true, Ordering::SeqCst);
    state.force_close.store(true, Ordering::SeqCst);
    let _ = window.close();
    Ok(Value::Null)
}

#[tauri::command]
pub async fn file_open(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, AppState>,
) -> Result<Value, String> {
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_parent(&window)
            .set_title("打开 PearMind 思维导图或 Visio 绘图")
            .add_filter(
                "PearMind 及兼容导图与 Visio 格式",
                &["mind", "pearmind", "pearmin", "mindspace", "vsdx", "vdx", "md", "markdown", "opml", "mm", "itmz", "txt"],
            )
            .add_filter("PearMind 思维导图", &["mind", "pearmind", "pearmin"])
            .add_filter("Microsoft Visio 绘图", &["vsdx", "vdx"])
            .add_filter("Markdown / OPML / FreeMind / 文本", &["md", "markdown", "opml", "mm", "itmz", "txt"])
            .blocking_pick_file()
            .and_then(|fp| fp.into_path().ok())
    })
    .await
    .map_err(|e| e.to_string())?;

    if let Some(path) = picked {
        let paths_clone = state.paths.clone();
        tauri::async_runtime::spawn_blocking(move || {
            let mut file_data = bridge::read_document_file(&path)?;
            let recent = bridge::add_recent_file(&paths_clone, &path);
            file_data["recentFiles"] = json!(recent);
            Ok(file_data)
        })
        .await
        .map_err(|e| e.to_string())?
    } else {
        Ok(json!({ "canceled": true }))
    }
}

#[tauri::command]
pub async fn file_open_path(
    state: State<'_, AppState>,
    payload: Option<Value>,
) -> Result<Value, String> {
    let p = empty_obj(payload);
    let path_str = p.get("path").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let paths_clone = state.paths.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let path = Path::new(&path_str);
        if path_str.is_empty() || !path.exists() {
            return Err(format!("文件不存在: {}", path_str));
        }
        let mut file_data = bridge::read_document_file(path)?;
        let recent = bridge::add_recent_file(&paths_clone, path);
        file_data["recentFiles"] = json!(recent);
        Ok(file_data)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn file_save_silent(
    state: State<'_, AppState>,
    payload: Option<Value>,
) -> Result<Value, String> {
    let p = empty_obj(payload);
    let cur_path = p.get("path").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let content = p.get("content").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let path = PathBuf::from(&cur_path);
    if cur_path.is_empty() || !bridge::is_supported_mind_ext(&path) {
        return Err("不支持静默保存的文档路径".to_string());
    }
    let paths_clone = state.paths.clone();
    tauri::async_runtime::spawn_blocking(move || {
        crate::fs_safe::atomic_write_bytes(&path, content.as_bytes())?;
        let recent = bridge::add_recent_file(&paths_clone, &path);
        let name = path.file_name().and_then(|s| s.to_str()).unwrap_or("PearMind.mind");
        Ok(json!({
            "path": path.to_string_lossy(),
            "name": name,
            "recentFiles": recent
        }))
    })
    .await
    .map_err(|e| e.to_string())?
}

async fn save_doc_inner(
    app: AppHandle,
    window: WebviewWindow,
    state: &AppState,
    payload: Option<Value>,
    force_as: bool,
) -> Result<Value, String> {
    let p = empty_obj(payload);
    let cur_path = p.get("path").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let suggested = p
        .get("suggestedName")
        .and_then(|v| v.as_str())
        .unwrap_or("未命名思维导图")
        .to_string();
    let content = p.get("content").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let cur_p = PathBuf::from(&cur_path);

    let target_path = if !force_as && !cur_path.is_empty() && bridge::is_supported_mind_ext(&cur_p) {
        Some(cur_p)
    } else {
        let def_name = format!("{}.mind", suggested);
        tauri::async_runtime::spawn_blocking(move || {
            app.dialog()
                .file()
                .set_parent(&window)
                .set_title("保存 梨想 PearMind 思维导图")
                .set_file_name(def_name)
                .add_filter("PearMind 思维导图", &["mind", "pearmind"])
                .blocking_save_file()
                .and_then(|fp| fp.into_path().ok())
        })
        .await
        .map_err(|e| e.to_string())?
    };

    let Some(out_path) = target_path else {
        return Ok(json!({ "canceled": true }));
    };

    let paths_clone = state.paths.clone();
    tauri::async_runtime::spawn_blocking(move || {
        crate::fs_safe::atomic_write_bytes(&out_path, content.as_bytes())?;
        let recent = bridge::add_recent_file(&paths_clone, &out_path);
        let name = out_path.file_name().and_then(|s| s.to_str()).unwrap_or("PearMind.mind");
        Ok(json!({
            "path": out_path.to_string_lossy(),
            "name": name,
            "recentFiles": recent
        }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn file_save(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, AppState>,
    payload: Option<Value>,
) -> Result<Value, String> {
    save_doc_inner(app, window, &state, payload, false).await
}

#[tauri::command]
pub async fn file_save_as(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, AppState>,
    payload: Option<Value>,
) -> Result<Value, String> {
    save_doc_inner(app, window, &state, payload, true).await
}

#[tauri::command]
pub async fn file_export(
    app: AppHandle,
    window: WebviewWindow,
    payload: Option<Value>,
) -> Result<Value, String> {
    let p = empty_obj(payload);
    let format = p
        .get("format")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let suggested = p
        .get("suggestedName")
        .and_then(|v| v.as_str())
        .unwrap_or("PearMind-Export")
        .to_string();
    let (flt_name, flt_ext) = match format.as_str() {
        "vsdx" => ("Microsoft Visio 绘图 (*.vsdx)", "vsdx"),
        "pdf" => ("PDF 文档 (*.pdf)", "pdf"),
        "png" => ("PNG 图片 (*.png)", "png"),
        "jpg" => ("JPEG 图片 (*.jpg)", "jpg"),
        "svg" => ("SVG 矢量图 (*.svg)", "svg"),
        "md" => ("Markdown (*.md)", "md"),
        "opml" => ("OPML 2.0 (*.opml)", "opml"),
        "mm" => ("FreeMind (*.mm)", "mm"),
        _ => ("纯文本 (*.txt)", "txt"),
    };
    let def_name = format!("{}.{}", suggested, format);
    let dlg_title = format!("导出为 {}", format.to_ascii_uppercase());
    let win_dlg = window.clone();

    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_parent(&win_dlg)
            .set_title(dlg_title)
            .set_file_name(def_name)
            .add_filter(flt_name, &[flt_ext])
            .blocking_save_file()
            .and_then(|fp| fp.into_path().ok())
    })
    .await
    .map_err(|e| e.to_string())?;

    let Some(out_path) = picked else {
        return Ok(json!({ "canceled": true }));
    };

    if format == "pdf" {
        let landscape = p.get("landscape").and_then(|v| v.as_bool()).unwrap_or(true);
        pdf::export_pdf_to_file(window, out_path.clone(), landscape).await?;
        return Ok(json!({ "path": out_path.to_string_lossy() }));
    }

    let p_clone = p.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let out_str = out_path.to_string_lossy().to_string();
        if format == "vsdx" {
            let entries = p_clone
                .get("entries")
                .and_then(|v| v.as_object())
                .ok_or_else(|| "缺少 Visio VSDX 文档条目数据".to_string())?;
            bridge::write_vsdx_zip(&out_path, entries)?;
        } else if format == "png" || format == "jpg" {
            let data_url = p_clone.get("dataUrl").and_then(|v| v.as_str()).unwrap_or("");
            let bytes = bridge::decode_data_url_bytes(data_url)?;
            crate::fs_safe::atomic_write_bytes(&out_path, &bytes)?;
        } else {
            let content = p_clone.get("content").and_then(|v| v.as_str()).unwrap_or("");
            crate::fs_safe::atomic_write_bytes(&out_path, content.as_bytes())?;
        }
        Ok(json!({ "path": out_str }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn visio_open(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, AppState>,
) -> Result<Value, String> {
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_parent(&window)
            .set_title("选择要查看的 Visio 文件")
            .add_filter("Microsoft Visio 绘图", &["vsdx", "vdx"])
            .blocking_pick_file()
            .and_then(|fp| fp.into_path().ok())
    })
    .await
    .map_err(|e| e.to_string())?;

    if let Some(path) = picked {
        let paths_clone = state.paths.clone();
        tauri::async_runtime::spawn_blocking(move || {
            let mut visio_data = bridge::read_visio_file(&path)?;
            let recent = bridge::add_recent_file(&paths_clone, &path);
            visio_data["recentFiles"] = json!(recent);
            Ok(visio_data)
        })
        .await
        .map_err(|e| e.to_string())?
    } else {
        Ok(json!({ "canceled": true }))
    }
}

#[tauri::command]
pub async fn visio_open_path(payload: Option<Value>) -> Result<Value, String> {
    let p = empty_obj(payload);
    let path_str = p.get("path").and_then(|v| v.as_str()).unwrap_or("").to_string();
    tauri::async_runtime::spawn_blocking(move || {
        let path = Path::new(&path_str);
        if path_str.is_empty() || !path.exists() {
            return Err(format!("Visio 文件不存在: {}", path_str));
        }
        bridge::read_visio_file(path)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn image_pick(app: AppHandle, window: WebviewWindow) -> Result<Value, String> {
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_parent(&window)
            .set_title("选择要插入的图片")
            .add_filter("图片文件", &["png", "jpg", "jpeg", "webp", "gif", "bmp", "svg"])
            .blocking_pick_file()
            .and_then(|fp| fp.into_path().ok())
    })
    .await
    .map_err(|e| e.to_string())?;

    if let Some(path) = picked {
        tauri::async_runtime::spawn_blocking(move || bridge::read_image_payload(&path))
            .await
            .map_err(|e| e.to_string())?
    } else {
        Ok(json!({ "canceled": true }))
    }
}

#[tauri::command]
pub async fn ai_request(payload: Option<Value>) -> Result<Value, String> {
    let p = empty_obj(payload);
    let url = p.get("url").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let api_key = p.get("apiKey").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let body = p.get("body").and_then(|v| v.as_str()).unwrap_or("{}").to_string();
    tauri::async_runtime::spawn_blocking(move || {
        let (status, resp_body) = bridge::http_post_json(&url, &api_key, &body)?;
        let ok = status >= 200 && status < 300;
        if ok {
            Ok(json!({ "ok": true, "status": status, "body": resp_body }))
        } else {
            Err(format!("HTTP {}", status))
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn shell_open_external(payload: Option<Value>) -> Result<Value, String> {
    let p = empty_obj(payload);
    let url = p.get("url").and_then(|v| v.as_str()).unwrap_or("");
    bridge::open_external_url(url)?;
    Ok(Value::Null)
}

#[tauri::command]
pub fn shell_open_local(payload: Option<Value>) -> Result<Value, String> {
    let p = empty_obj(payload);
    let path_str = p.get("path").and_then(|v| v.as_str()).unwrap_or("");
    bridge::open_local_path(path_str)?;
    Ok(Value::Null)
}

#[tauri::command]
pub async fn update_check(
    state: State<'_, AppState>,
    payload: Option<Value>,
) -> Result<Value, String> {
    let p = empty_obj(payload);
    if state.is_headless {
        if let Some(mock_rel) = p.get("mockRelease") {
            return updater::evaluate_release_json(
                APP_VERSION,
                mock_rel,
                std::env::consts::OS,
                std::env::consts::ARCH,
                updater::detect_windows_is_installed(),
            );
        }
    }
    tauri::async_runtime::spawn_blocking(|| updater::check_latest_release(APP_VERSION))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn update_download(
    app: AppHandle,
    payload: Option<Value>,
) -> Result<Value, String> {
    let p = empty_obj(payload);
    let url = p
        .get("downloadUrl")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    let asset_name = p
        .get("assetName")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    if url.is_empty() || asset_name.is_empty() {
        return Err("缺少更新包下载地址或文件名".to_string());
    }
    let app_h = app.clone();
    let (file_path, size) = tauri::async_runtime::spawn_blocking(move || {
        updater::download_update_asset(&url, &asset_name, |downloaded, total| {
            let pct = if total > 0 {
                ((downloaded as f64 / total as f64) * 100.0).min(100.0).round() as u32
            } else {
                0
            };
            let _ = app_h.emit(
                "updater:progress",
                json!({
                    "downloaded": downloaded,
                    "total": total,
                    "percent": pct
                }),
            );
        })
    })
    .await
    .map_err(|e| e.to_string())??;

    Ok(json!({
        "ok": true,
        "filePath": file_path.to_string_lossy(),
        "size": size
    }))
}

#[tauri::command]
pub fn update_install(
    app: AppHandle,
    state: State<'_, AppState>,
    payload: Option<Value>,
) -> Result<Value, String> {
    let p = empty_obj(payload);
    let file_path = p.get("filePath").and_then(|v| v.as_str()).unwrap_or("").trim();
    if file_path.is_empty() {
        return Err("缺少已下载的安装包路径".to_string());
    }
    let action = updater::launch_downloaded_update(Path::new(file_path))?;
    if action == "launched-installer" {
        state.is_dirty.store(false, Ordering::SeqCst);
        state.force_close.store(true, Ordering::SeqCst);
        let app_h = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(400));
            app_h.exit(0);
        });
    }
    Ok(json!({ "ok": true, "action": action }))
}

#[tauri::command]
pub fn selftest_temp_dir(state: State<'_, AppState>, payload: Option<Value>) -> Result<Value, String> {
    if !state.is_headless {
        return Err("该命令仅在自动化自检会话中可用".to_string());
    }
    let p = empty_obj(payload);
    let action = p.get("action").and_then(|v| v.as_str()).unwrap_or("create");
    if action == "cleanup" {
        let path_str = p.get("path").and_then(|v| v.as_str()).unwrap_or("");
        if !path_str.is_empty() && Path::new(path_str).starts_with(env::temp_dir()) {
            let _ = fs::remove_dir_all(path_str);
        }
        Ok(Value::Null)
    } else {
        let uniq = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(1);
        let dir = env::temp_dir().join(format!("PearMind-SelfTest-FS-{}", uniq));
        let _ = fs::create_dir_all(&dir);
        Ok(json!({ "path": dir.to_string_lossy() }))
    }
}

#[tauri::command]
pub async fn selftest_export_pdf(
    state: State<'_, AppState>,
    window: WebviewWindow,
) -> Result<Value, String> {
    if !state.is_headless {
        return Err("该命令仅在自动化自检会话中可用".to_string());
    }
    let uniq = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(1);
    let tmp_pdf = env::temp_dir().join(format!("pearmind-selftest-{}.pdf", uniq));
    pdf::export_pdf_to_file(window, tmp_pdf.clone(), true).await?;
    let bytes = fs::read(&tmp_pdf).unwrap_or_default();
    let size = bytes.len();
    let header = String::from_utf8_lossy(&bytes[..size.min(5)]).to_string();
    let _ = fs::remove_file(&tmp_pdf);
    Ok(json!({ "ok": true, "size": size, "header": header }))
}

#[tauri::command]
pub fn selftest_visio_roundtrip(
    state: State<'_, AppState>,
    payload: Option<Value>,
) -> Result<Value, String> {
    if !state.is_headless {
        return Err("该命令仅在自动化自检会话中可用".to_string());
    }
    let p = empty_obj(payload);
    let uniq = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(1);
    let tmp_vsdx = env::temp_dir().join(format!("pearmind-selftest-{}.vsdx", uniq));
    let res = (|| -> Result<Value, String> {
        let entries = p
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
    res
}

#[tauri::command]
pub fn selftest_result(
    app: AppHandle,
    state: State<'_, AppState>,
    payload: Option<Value>,
) -> Result<Value, String> {
    if !state.is_headless {
        return Err("该命令仅在自动化自检会话中可用".to_string());
    }
    let p = empty_obj(payload);
    let passed = p.get("passed").and_then(|v| v.as_bool()).unwrap_or(false);
    state.selftest_finished.store(true, Ordering::SeqCst);
    if let Some(ref rp) = state.selftest_report {
        if let Some(parent) = rp.parent() {
            let _ = fs::create_dir_all(parent);
        }
        let _ = fs::write(rp, serde_json::to_string(&p).unwrap_or_default().as_bytes());
    }
    let code = if passed { 0 } else { 1 };
    let app_h = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(40));
        app_h.exit(code);
    });
    Ok(Value::Null)
}
