pub mod bridge;
pub mod commands;
pub mod fs_safe;
pub mod job;
pub mod pdf;
pub mod scheduler;
pub mod updater;

use commands::AppState;
use serde_json::json;
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{Emitter, Manager, RunEvent, Theme, WebviewUrl, WebviewWindowBuilder, WindowEvent};

#[derive(Default)]
pub struct AppLaunchConfig {
    pub startup_file: Option<PathBuf>,
    pub selftest_report: Option<PathBuf>,
    pub job_hold_file: Option<PathBuf>,
}

pub fn run(cfg: AppLaunchConfig) {
    let is_selftest = cfg.selftest_report.is_some();
    let is_headless = is_selftest || cfg.job_hold_file.is_some();
    let is_ephemeral_wv2 = is_headless && cfg.job_hold_file.is_none();

    let (paths, ephemeral_app_dir) = if is_headless {
        let tmp_app = std::env::temp_dir().join(format!("PearMind-SelfTest-AppData-{}", std::process::id()));
        (bridge::get_isolated_app_paths(&tmp_app), Some(tmp_app))
    } else {
        let p = bridge::get_app_paths();
        bridge::purge_stale_selftest_records(&p);
        (p, None)
    };
    let saved_settings = bridge::load_settings(&paths);

    #[cfg(target_os = "windows")]
    let wv2_data_dir = if is_ephemeral_wv2 {
        let dir = std::env::temp_dir().join(format!("PearMind-SelfTest-WV2-{}", std::process::id()));
        let _ = fs::create_dir_all(&dir);
        Some(dir)
    } else {
        let dir = std::env::var_os("LOCALAPPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from("."))
            .join("PearMind")
            .join("WebView2Data");
        let _ = fs::create_dir_all(&dir);
        Some(dir)
    };
    #[cfg(not(target_os = "windows"))]
    let wv2_data_dir: Option<PathBuf> = {
        let _ = is_ephemeral_wv2;
        None
    };

    let selftest_report_for_wd = cfg.selftest_report.clone();
    let startup_file_mutex = Mutex::new(cfg.startup_file);
    let selftest_finished = Arc::new(AtomicBool::new(false));
    let selftest_finished_setup = selftest_finished.clone();
    let wv2_dir_for_exit = if is_ephemeral_wv2 { wv2_data_dir.clone() } else { None };
    let app_dir_for_exit = ephemeral_app_dir.clone();

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(move |app| {
            let scheduler = scheduler::HardwareScheduler::start(
                paths.local_dir.clone(),
                app.handle().clone(),
            );

            let state = AppState {
                paths,
                scheduler,
                startup_file: startup_file_mutex,
                selftest_report: cfg.selftest_report,
                job_hold_file: cfg.job_hold_file,
                ephemeral_wv2_dir: wv2_dir_for_exit.clone(),
                ephemeral_app_dir: app_dir_for_exit.clone(),
                is_headless,
                is_dirty: AtomicBool::new(false),
                close_in_progress: AtomicBool::new(false),
                close_acked: AtomicBool::new(false),
                force_close: AtomicBool::new(false),
                selftest_finished: selftest_finished_setup.clone(),
            };
            app.manage(state);

            let url = if is_selftest {
                WebviewUrl::App("index.html?selftest=1".into())
            } else {
                WebviewUrl::App("index.html".into())
            };

            let mut builder = WebviewWindowBuilder::new(app, "main", url).title("PearMind");

            if is_headless {
                builder = builder
                    .inner_size(1280.0, 820.0)
                    .min_inner_size(800.0, 600.0)
                    .focused(false)
                    .visible(true);
                #[cfg(target_os = "windows")]
                {
                    builder = builder.position(-3200.0, -3200.0);
                }
                #[cfg(target_os = "macos")]
                {
                    builder = builder.position(40.0, 40.0);
                }
            } else {
                builder = builder
                    .inner_size(1380.0, 880.0)
                    .min_inner_size(960.0, 640.0)
                    .center()
                    .visible(true);
            }

            #[cfg(target_os = "windows")]
            {
                builder = builder.additional_browser_args(
                    "--renderer-process-limit=2 --disable-features=msWebOOUI,msPdfOOUI",
                );
                if let Some(ref dir) = wv2_data_dir {
                    builder = builder.data_directory(dir.clone());
                }
            }

            let window = builder.build()?;

            #[cfg(target_os = "windows")]
            if let Ok(hwnd) = window.hwnd() {
                let sys_dark = bridge::is_system_dark_mode();
                bridge::apply_dwm_chrome(
                    hwnd.0 as isize,
                    sys_dark,
                    if sys_dark { "#1C1C1E" } else { "#F8F9FB" },
                    if sys_dark { "#F5F5F7" } else { "#1D1D1F" },
                );
            }

            if !is_selftest {
                if let Some(pct) = saved_settings
                    .get("windowZoomPercent")
                    .and_then(|v| v.as_f64())
                {
                    let clamped = pct.clamp(80.0, 150.0);
                    if (clamped - 100.0).abs() > 0.01 {
                        let _ = window.set_zoom(clamped / 100.0);
                    }
                }
            }

            if let Some(ref rp) = selftest_report_for_wd {
                let rp_wd = rp.clone();
                let fin_wd = selftest_finished_setup;
                let app_wd = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(90));
                    if !fin_wd.load(Ordering::SeqCst) {
                        if let Some(parent) = rp_wd.parent() {
                            let _ = fs::create_dir_all(parent);
                        }
                        let _ = fs::write(
                            &rp_wd,
                            br#"{"passed":false,"errors":["Timeout waiting for self-test (90s)."]}"#,
                        );
                        app_wd.exit(1);
                    }
                });
            }

            Ok(())
        })
        .on_window_event(|window, event| match event {
            WindowEvent::CloseRequested { api, .. } => {
                if let Some(state) = window.try_state::<AppState>() {
                    if !state.force_close.load(Ordering::SeqCst) && !state.is_headless {
                        api.prevent_close();
                        let was_closing = state.close_in_progress.swap(true, Ordering::SeqCst);
                        state.close_acked.store(false, Ordering::SeqCst);
                        let _ = window.emit("host:requestClose", json!({}));
                        if !was_closing && !state.is_dirty.load(Ordering::SeqCst) {
                            let win_cb = window.clone();
                            let app_cb = window.app_handle().clone();
                            std::thread::spawn(move || {
                                std::thread::sleep(std::time::Duration::from_millis(2500));
                                if let Some(st) = app_cb.try_state::<AppState>() {
                                    if !st.force_close.load(Ordering::SeqCst)
                                        && !st.close_acked.load(Ordering::SeqCst)
                                        && !st.is_dirty.load(Ordering::SeqCst)
                                    {
                                        st.force_close.store(true, Ordering::SeqCst);
                                        let _ = win_cb.close();
                                    }
                                }
                            });
                        }
                    }
                }
            }
            WindowEvent::ThemeChanged(theme) => {
                let is_dark = matches!(theme, Theme::Dark);
                let _ = window.emit("host:systemThemeChanged", json!({ "systemDark": is_dark }));
            }
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            commands::app_ready,
            commands::fonts_list,
            commands::state_load,
            commands::state_save,
            commands::state_reset,
            commands::settings_save,
            commands::scheduler_get_status,
            commands::scheduler_set_mode,
            commands::scheduler_simulate_high_load,
            commands::scheduler_set_dragging,
            commands::fs_pick_folder,
            commands::fs_list_dir,
            commands::fs_create_file,
            commands::fs_rename_file,
            commands::fs_delete_file,
            commands::fs_duplicate_file,
            commands::fs_reveal_in_explorer,
            commands::window_set_state,
            commands::window_set_zoom,
            commands::window_close_ack,
            commands::window_cancel_close,
            commands::window_confirm_close,
            commands::file_open,
            commands::file_open_path,
            commands::file_save_silent,
            commands::file_save,
            commands::file_save_as,
            commands::file_export,
            commands::visio_open,
            commands::visio_open_path,
            commands::image_pick,
            commands::ai_request,
            commands::shell_open_external,
            commands::shell_open_local,
            commands::update_check,
            commands::update_download,
            commands::update_install,
            commands::selftest_temp_dir,
            commands::selftest_export_pdf,
            commands::selftest_visio_roundtrip,
            commands::selftest_result,
        ])
        .build(tauri::generate_context!())
        .expect("error while building PearMind Tauri application");

    app.run(|app_handle, event| match event {
        #[cfg(any(target_os = "macos", target_os = "ios", target_os = "android"))]
        RunEvent::Opened { urls } => {
            let mut set_initial = false;
            for u in urls {
                if let Ok(path) = u.to_file_path() {
                    if path.exists() {
                        if !set_initial {
                            if let Some(st) = app_handle.try_state::<AppState>() {
                                let mut lock = st.startup_file.lock().unwrap();
                                if lock.is_none() {
                                    *lock = Some(path.clone());
                                }
                            }
                            set_initial = true;
                        }
                        let _ = app_handle.emit(
                            "host:openFile",
                            json!({ "path": path.to_string_lossy() }),
                        );
                    }
                }
            }
        }
        RunEvent::Exit => {
            if let Some(st) = app_handle.try_state::<AppState>() {
                st.scheduler.shutdown();
                job::terminate_descendant_webview_processes();
                if let Some(ref tmp_dir) = st.ephemeral_wv2_dir {
                    let _ = fs::remove_dir_all(tmp_dir);
                }
                if let Some(ref tmp_app) = st.ephemeral_app_dir {
                    let _ = fs::remove_dir_all(tmp_app);
                }
            }
        }
        _ => {}
    });
}
