#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::env;
use std::fs;
use std::path::PathBuf;

fn main() {
    // Bind PearMind and all WebView2 child processes into a single Win32 Job Object
    // with KILL_ON_JOB_CLOSE before any child process spawns on Windows.
    let _job_guard = pearmind_lib::job::JobGuard::bind_current_process();

    #[cfg(target_os = "windows")]
    if env::var_os("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS").is_none() {
        env::set_var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", "--renderer-process-limit=2");
    }

    let mut cfg = pearmind_lib::AppLaunchConfig::default();
    let args: Vec<String> = env::args().skip(1).collect();
    let mut i = 0usize;
    while i < args.len() {
        if args[i].eq_ignore_ascii_case("--self-test") && i + 1 < args.len() {
            cfg.selftest_report = Some(PathBuf::from(&args[i + 1]));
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

    pearmind_lib::run(cfg);
}
