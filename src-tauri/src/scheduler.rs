use serde_json::{json, Value};
use std::collections::VecDeque;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum PerfMode {
    Performance,
    Balanced,
    Powersave,
}

impl PerfMode {
    pub fn from_str(s: &str) -> Self {
        match s.trim().to_ascii_lowercase().as_str() {
            "performance" => Self::Performance,
            "powersave" => Self::Powersave,
            _ => Self::Balanced,
        }
    }

    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Performance => "performance",
            Self::Balanced => "balanced",
            Self::Powersave => "powersave",
        }
    }
}

struct MetricsState {
    mode: PerfMode,
    logical_cores: usize,
    target_workers: usize,
    cpu_percent: f32,
    mem_percent: f32,
    avail_ram_mb: u64,
    total_ram_mb: u64,
    app_rss_mb: f64,
    app_peak_rss_mb: f64,
    degraded: bool,
    simulated_cpu: Option<f32>,
    logs: VecDeque<String>,
    log_path: Option<PathBuf>,
}

#[derive(Clone)]
pub struct HardwareScheduler {
    metrics: Arc<Mutex<MetricsState>>,
    shutting_down: Arc<AtomicBool>,
    dragging: Arc<AtomicBool>,
    app: AppHandle,
}

#[cfg(target_os = "windows")]
mod sampler_imp {
    use crate::job::collect_descendant_pids;
    use windows::Win32::Foundation::{CloseHandle, FILETIME};
    use windows::Win32::System::ProcessStatus::{GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS};
    use windows::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
    use windows::Win32::System::Threading::{
        GetCurrentProcess, GetSystemTimes, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION,
        PROCESS_VM_READ,
    };

    pub struct CpuSampler {
        prev_idle: u64,
        prev_kern: u64,
        prev_user: u64,
    }

    fn filetime_to_u64(ft: FILETIME) -> u64 {
        ((ft.dwHighDateTime as u64) << 32) | (ft.dwLowDateTime as u64)
    }

    impl CpuSampler {
        pub fn new() -> Self {
            let mut s = Self {
                prev_idle: 0,
                prev_kern: 0,
                prev_user: 0,
            };
            unsafe {
                let (mut ft_i, mut ft_k, mut ft_u) =
                    (FILETIME::default(), FILETIME::default(), FILETIME::default());
                if GetSystemTimes(Some(&mut ft_i), Some(&mut ft_k), Some(&mut ft_u)).is_ok() {
                    s.prev_idle = filetime_to_u64(ft_i);
                    s.prev_kern = filetime_to_u64(ft_k);
                    s.prev_user = filetime_to_u64(ft_u);
                }
            }
            s
        }

        pub fn sample(&mut self) -> (f32, f32, u64, u64, f64, f64) {
            let mut raw_cpu = 0.0f32;
            unsafe {
                let (mut ft_i, mut ft_k, mut ft_u) =
                    (FILETIME::default(), FILETIME::default(), FILETIME::default());
                if GetSystemTimes(Some(&mut ft_i), Some(&mut ft_k), Some(&mut ft_u)).is_ok() {
                    let i = filetime_to_u64(ft_i);
                    let k = filetime_to_u64(ft_k);
                    let u = filetime_to_u64(ft_u);
                    let di = i.saturating_sub(self.prev_idle);
                    let dk = k.saturating_sub(self.prev_kern);
                    let du = u.saturating_sub(self.prev_user);
                    self.prev_idle = i;
                    self.prev_kern = k;
                    self.prev_user = u;
                    let total = dk + du;
                    if total > 0 {
                        raw_cpu = ((total.saturating_sub(di)) as f32 / total as f32 * 100.0)
                            .clamp(0.0, 100.0);
                    }
                }
            }

            let mut mem_pct = 0.0f32;
            let mut avail_mb = 0u64;
            let mut total_mb = 0u64;
            unsafe {
                let mut st = MEMORYSTATUSEX {
                    dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32,
                    ..Default::default()
                };
                if GlobalMemoryStatusEx(&mut st).is_ok() {
                    total_mb = st.ullTotalPhys / (1024 * 1024);
                    avail_mb = st.ullAvailPhys / (1024 * 1024);
                    mem_pct = st.dwMemoryLoad as f32;
                }
            }

            let mut rss_bytes: u64 = 0;
            let mut peak_bytes: u64 = 0;
            unsafe {
                let mut pmc = PROCESS_MEMORY_COUNTERS {
                    cb: std::mem::size_of::<PROCESS_MEMORY_COUNTERS>() as u32,
                    ..Default::default()
                };
                if GetProcessMemoryInfo(GetCurrentProcess(), &mut pmc, pmc.cb).is_ok() {
                    rss_bytes += pmc.WorkingSetSize as u64;
                    peak_bytes += pmc.PeakWorkingSetSize as u64;
                }
                for (pid, exe) in collect_descendant_pids(std::process::id()) {
                    if exe.eq_ignore_ascii_case("msedgewebview2.exe") {
                        if let Ok(h) =
                            OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_VM_READ, false, pid)
                        {
                            let mut c = PROCESS_MEMORY_COUNTERS {
                                cb: std::mem::size_of::<PROCESS_MEMORY_COUNTERS>() as u32,
                                ..Default::default()
                            };
                            if GetProcessMemoryInfo(h, &mut c, c.cb).is_ok() {
                                rss_bytes += c.WorkingSetSize as u64;
                                peak_bytes += c.PeakWorkingSetSize as u64;
                            }
                            let _ = CloseHandle(h);
                        }
                    }
                }
            }
            (
                raw_cpu,
                mem_pct,
                avail_mb,
                total_mb,
                rss_bytes as f64 / (1024.0 * 1024.0),
                peak_bytes as f64 / (1024.0 * 1024.0),
            )
        }
    }
}

#[cfg(not(target_os = "windows"))]
mod sampler_imp {
    use sysinfo::{
        CpuRefreshKind, MemoryRefreshKind, Pid, ProcessRefreshKind, ProcessesToUpdate, RefreshKind,
        System,
    };

    pub struct CpuSampler {
        sys: System,
        pid: Pid,
    }

    impl CpuSampler {
        pub fn new() -> Self {
            let sys = System::new_with_specifics(
                RefreshKind::nothing()
                    .with_cpu(CpuRefreshKind::everything())
                    .with_memory(MemoryRefreshKind::everything())
                    .with_processes(ProcessRefreshKind::everything()),
            );
            Self {
                sys,
                pid: Pid::from_u32(std::process::id()),
            }
        }

        pub fn sample(&mut self) -> (f32, f32, u64, u64, f64, f64) {
            self.sys.refresh_cpu_usage();
            self.sys.refresh_memory();
            self.sys
                .refresh_processes(ProcessesToUpdate::Some(&[self.pid]), true);
            let cpu = self.sys.global_cpu_usage().clamp(0.0, 100.0);
            let total_bytes = self.sys.total_memory();
            let avail_bytes = self.sys.available_memory();
            let used_bytes = total_bytes.saturating_sub(avail_bytes);
            let mem_pct = if total_bytes > 0 {
                (used_bytes as f32 / total_bytes as f32 * 100.0).clamp(0.0, 100.0)
            } else {
                0.0
            };
            let rss_mb = self
                .sys
                .process(self.pid)
                .map(|p| p.memory() as f64 / (1024.0 * 1024.0))
                .unwrap_or(0.0);
            (
                cpu,
                mem_pct,
                avail_bytes / (1024 * 1024),
                total_bytes / (1024 * 1024),
                rss_mb,
                rss_mb,
            )
        }
    }
}

fn compute_policy(mode: PerfMode, cores: usize, cpu: f32, mem: f32, was_degraded: bool) -> (usize, bool) {
    match mode {
        PerfMode::Performance => {
            let w = cores.clamp(2, 16);
            let deg = if was_degraded {
                cpu > 84.0 || mem > 88.0
            } else {
                cpu > 92.0 || mem > 92.0
            };
            (w, deg)
        }
        PerfMode::Powersave => {
            let deg = if was_degraded {
                cpu > 52.0 || mem > 74.0
            } else {
                cpu > 60.0 || mem > 80.0
            };
            let w = if deg { 1 } else { 2.min(cores.max(1)) };
            (w, deg)
        }
        PerfMode::Balanced => {
            let deg = if was_degraded {
                cpu > 70.0 || mem > 80.0
            } else {
                cpu > 80.0 || mem > 85.0
            };
            let w = if deg {
                (cores / 4).max(1)
            } else if cpu < 45.0 && mem < 75.0 {
                cores.clamp(2, 12)
            } else {
                (cores / 2).max(2)
            };
            (w, deg)
        }
    }
}

impl HardwareScheduler {
    pub fn start(log_dir: PathBuf, app: AppHandle) -> Self {
        let cores = thread::available_parallelism().map(|n| n.get()).unwrap_or(4);
        let init_workers = (cores / 2).max(2).min(12);
        let log_path = log_dir.join("scheduler.log");
        let _ = fs::create_dir_all(&log_dir);

        let sched = Self {
            metrics: Arc::new(Mutex::new(MetricsState {
                mode: PerfMode::Balanced,
                logical_cores: cores,
                target_workers: init_workers,
                cpu_percent: 0.0,
                mem_percent: 0.0,
                avail_ram_mb: 0,
                total_ram_mb: 0,
                app_rss_mb: 0.0,
                app_peak_rss_mb: 0.0,
                degraded: false,
                simulated_cpu: None,
                logs: VecDeque::with_capacity(64),
                log_path: Some(log_path),
            })),
            shutting_down: Arc::new(AtomicBool::new(false)),
            dragging: Arc::new(AtomicBool::new(false)),
            app,
        };

        sched.append_log(&format!(
            "[Scheduler] init cores={} mode=balanced advisory_budget={}",
            cores, init_workers
        ));
        sched.spawn_sampler();
        sched
    }

    pub fn set_dragging(&self, is_dragging: bool) {
        self.dragging.store(is_dragging, Ordering::Relaxed);
    }

    pub fn set_mode(&self, mode: PerfMode) {
        let log_line = {
            let mut m = self.metrics.lock().unwrap();
            let cpu = m.simulated_cpu.unwrap_or(m.cpu_percent);
            let old_mode = m.mode;
            let old_w = m.target_workers;
            let (new_w, new_deg) = compute_policy(mode, m.logical_cores, cpu, m.mem_percent, m.degraded);
            m.mode = mode;
            m.target_workers = new_w;
            m.degraded = new_deg;
            format!(
                "[Scheduler] mode_switch {}->{} cpu={:.1}% mem={:.0}% budget={}->{} degraded={}",
                old_mode.as_str(),
                mode.as_str(),
                cpu,
                m.mem_percent,
                old_w,
                new_w,
                new_deg
            )
        };
        self.append_log(&log_line);
        self.push_tick_to_ui();
    }

    pub fn set_simulated_cpu(&self, sim: Option<f32>) {
        let log_line = {
            let mut m = self.metrics.lock().unwrap();
            m.simulated_cpu = sim;
            let eff_cpu = sim.unwrap_or(12.0);
            let old_w = m.target_workers;
            let (new_w, new_deg) = compute_policy(m.mode, m.logical_cores, eff_cpu, m.mem_percent, m.degraded);
            m.cpu_percent = eff_cpu;
            m.target_workers = new_w;
            m.degraded = new_deg;
            format!(
                "[Scheduler] load_sample sim={:?} cpu={:.1}% budget={}->{} degraded={}",
                sim, eff_cpu, old_w, new_w, new_deg
            )
        };
        self.append_log(&log_line);
        self.push_tick_to_ui();
    }

    pub fn status_json(&self) -> Value {
        let m = self.metrics.lock().unwrap();
        let logs: Vec<String> = m.logs.iter().cloned().collect();
        json!({
            "mode": m.mode.as_str(),
            "logicalCores": m.logical_cores,
            "targetWorkers": m.target_workers,
            "activeWorkers": if m.degraded { 1 } else { m.target_workers },
            "cpuPercent": (m.cpu_percent * 10.0).round() / 10.0,
            "memPercent": m.mem_percent.round(),
            "availRamMb": m.avail_ram_mb,
            "totalRamMb": m.total_ram_mb,
            "appRssMb": (m.app_rss_mb * 10.0).round() / 10.0,
            "appPeakRssMb": (m.app_peak_rss_mb * 10.0).round() / 10.0,
            "degraded": m.degraded,
            "logs": logs
        })
    }

    pub fn sample_memory_now(&self) -> f64 {
        let mut sampler = sampler_imp::CpuSampler::new();
        let (_, _, _, _, rss_mb, peak_mb) = sampler.sample();
        let mut m = self.metrics.lock().unwrap();
        m.app_rss_mb = rss_mb;
        if peak_mb > m.app_peak_rss_mb {
            m.app_peak_rss_mb = peak_mb;
        }
        rss_mb
    }

    pub fn shutdown(&self) {
        self.shutting_down.store(true, Ordering::Relaxed);
    }

    fn append_log(&self, line: &str) {
        let ts = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        let full = format!("[{}] {}", ts, line);
        let path_opt = {
            let mut m = self.metrics.lock().unwrap();
            if m.logs.len() >= 60 {
                m.logs.pop_front();
            }
            m.logs.push_back(full.clone());
            m.log_path.clone()
        };
        if let Some(p) = path_opt {
            if let Ok(mut f) = OpenOptions::new().create(true).append(true).open(p) {
                let _ = writeln!(f, "{}", full);
            }
        }
    }

    fn push_tick_to_ui(&self) {
        let _ = self.app.emit("scheduler:tick", self.status_json());
    }

    fn spawn_sampler(&self) {
        let sched = self.clone();
        thread::spawn(move || {
            let mut sampler = sampler_imp::CpuSampler::new();
            loop {
                thread::sleep(Duration::from_millis(1400));
                if sched.shutting_down.load(Ordering::Relaxed) {
                    break;
                }
                let (raw_cpu, mem_pct, avail_mb, total_mb, rss_mb, peak_mb) = sampler.sample();

                let transition_log = {
                    let mut m = sched.metrics.lock().unwrap();
                    let cpu = m.simulated_cpu.unwrap_or(raw_cpu);
                    m.cpu_percent = cpu;
                    m.mem_percent = mem_pct;
                    m.avail_ram_mb = avail_mb;
                    m.total_ram_mb = total_mb;
                    m.app_rss_mb = rss_mb;
                    if peak_mb > m.app_peak_rss_mb {
                        m.app_peak_rss_mb = peak_mb;
                    }
                    if sched.dragging.load(Ordering::Relaxed) {
                        None
                    } else {
                        let old_w = m.target_workers;
                        let old_deg = m.degraded;
                        let (new_w, new_deg) =
                            compute_policy(m.mode, m.logical_cores, cpu, mem_pct, old_deg);
                        m.target_workers = new_w;
                        m.degraded = new_deg;
                        if new_w != old_w || new_deg != old_deg {
                            Some(format!(
                                "[Scheduler] auto mode={} cpu={:.1}% mem={:.0}% budget={}->{} degraded={}",
                                m.mode.as_str(),
                                cpu,
                                mem_pct,
                                old_w,
                                new_w,
                                new_deg
                            ))
                        } else {
                            None
                        }
                    }
                };
                if let Some(log_line) = transition_log {
                    sched.append_log(&log_line);
                }
                sched.push_tick_to_ui();
            }
        });
    }
}
