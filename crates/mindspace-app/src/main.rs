#![windows_subsystem = "windows"]

mod bridge;
mod job;
mod scheduler;
mod webview;
mod window;

use std::env;
use std::fs::{self, File};
use std::io::Cursor;
use std::path::{Path, PathBuf};
use windows::core::{w, HSTRING};
use windows::Win32::Foundation::HWND;
use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED};
use windows::Win32::UI::HiDpi::{SetProcessDpiAwarenessContext, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2};
use windows::Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONERROR, MB_OK};

const RUNTIME_ZIP: &[u8] = include_bytes!("../../../build/runtime.zip");
const APP_VERSION: &str = env!("MINDSPACE_VERSION");

pub struct AppLaunchConfig {
    pub startup_file: Option<PathBuf>,
    pub selftest_report: Option<PathBuf>,
    pub bench_report: Option<(PathBuf, u64)>,
    pub wv2_recovery_test: Option<PathBuf>,
    pub job_hold_file: Option<PathBuf>,
}

fn has_complete_runtime(dir: &Path) -> bool {
    dir.join("WebView2Loader.dll").exists() && dir.join("www").join("index.html").exists()
}

fn bootstrap_runtime() -> Result<PathBuf, String> {
    if let Ok(exe_path) = env::current_exe() {
        if let Some(base_dir) = exe_path.parent() {
            if has_complete_runtime(base_dir) {
                return Ok(base_dir.to_path_buf());
            }
        }
    }

    let local_app_data = env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
    let cache_dir = local_app_data
        .join("PearMind")
        .join("Runtime")
        .join(format!("v{}", APP_VERSION));
    let marker = cache_dir.join(".ready");

    if marker.exists() {
        if let Ok(tag) = fs::read_to_string(&marker) {
            if tag.trim() == APP_VERSION && has_complete_runtime(&cache_dir) {
                return Ok(cache_dir);
            }
        }
    }

    fs::create_dir_all(&cache_dir).map_err(|e| format!("创建运行时缓存失败: {}", e))?;
    let mut archive = zip::ZipArchive::new(Cursor::new(RUNTIME_ZIP))
        .map_err(|e| format!("读取内置运行组件失败: {}", e))?;
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
        let rel = match entry.enclosed_name() {
            Some(p) => p.to_path_buf(),
            None => continue,
        };
        let dest = cache_dir.join(&rel);
        if entry.is_dir() {
            fs::create_dir_all(&dest).map_err(|e| e.to_string())?;
        } else {
            if let Some(parent) = dest.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            let mut out = File::create(&dest).map_err(|e| e.to_string())?;
            std::io::copy(&mut entry, &mut out).map_err(|e| e.to_string())?;
        }
    }
    let _ = fs::write(&marker, APP_VERSION);
    Ok(cache_dir)
}

fn main() {
    // Bind PearMind.exe and all WebView2 child processes into a single Win32 Job Object
    // with KILL_ON_JOB_CLOSE before any child process spawns (Requirement 8).
    let _job_guard = job::JobGuard::bind_current_process();
    if env::var_os("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS").is_none() {
        env::set_var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", "--renderer-process-limit=2");
    }

    unsafe {
        let _ = SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
    }

    let mut cfg = AppLaunchConfig {
        startup_file: None,
        selftest_report: None,
        bench_report: None,
        wv2_recovery_test: None,
        job_hold_file: None,
    };

    let args: Vec<String> = env::args().skip(1).collect();
    let mut i = 0;
    while i < args.len() {
        if args[i].eq_ignore_ascii_case("--self-test") && i + 1 < args.len() {
            cfg.selftest_report = Some(PathBuf::from(&args[i + 1]));
            i += 2;
            continue;
        }
        if args[i].eq_ignore_ascii_case("--bench-1000") && i + 1 < args.len() {
            let secs = args
                .get(i + 2)
                .and_then(|v| v.parse::<u64>().ok())
                .unwrap_or(600);
            cfg.bench_report = Some((PathBuf::from(&args[i + 1]), secs.max(2)));
            i += if args.get(i + 2).and_then(|v| v.parse::<u64>().ok()).is_some() { 3 } else { 2 };
            continue;
        }
        if args[i].eq_ignore_ascii_case("--test-wv2-recovery") && i + 1 < args.len() {
            cfg.wv2_recovery_test = Some(PathBuf::from(&args[i + 1]));
            i += 2;
            continue;
        }
        if args[i].eq_ignore_ascii_case("--test-job-hold") && i + 1 < args.len() {
            cfg.job_hold_file = Some(PathBuf::from(&args[i + 1]));
            i += 2;
            continue;
        }
        if !args[i].starts_with("--") {
            let p = PathBuf::from(&args[i]);
            if p.exists() {
                cfg.startup_file = fs::canonicalize(&p).ok().or(Some(p));
            }
        }
        i += 1;
    }

    let runtime_dir = match bootstrap_runtime() {
        Ok(d) => d,
        Err(e) => {
            if let Some(ref rp) = cfg.selftest_report {
                let _ = fs::write(rp, format!("{{\"passed\":false,\"errors\":[\"{}\"]}}", e.replace('"', "\\\"")));
                unsafe { CoUninitialize() };
                std::process::exit(1);
            }
            unsafe {
                MessageBoxW(Some(HWND::default()), &HSTRING::from(&e), w!("梨想 PearMind"), MB_OK | MB_ICONERROR);
                CoUninitialize();
            }
            std::process::exit(1);
        }
    };

    let www_dir = runtime_dir.join("www");
    let code = window::run_app_window(cfg, runtime_dir, www_dir);
    unsafe {
        CoUninitialize();
    }
    if code != 0 {
        std::process::exit(code);
    }
}
