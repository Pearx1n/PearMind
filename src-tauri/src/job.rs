#[cfg(target_os = "windows")]
mod imp {
    use std::collections::{HashMap, HashSet};
    use windows::Win32::Foundation::{CloseHandle, HANDLE};
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    };
    use windows::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
        SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
        JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    };
    use windows::Win32::System::Threading::{
        GetCurrentProcess, OpenProcess, TerminateProcess, WaitForSingleObject,
        PROCESS_SYNCHRONIZE, PROCESS_TERMINATE,
    };

    /// Keeps the root Win32 Job Object alive for the lifetime of `PearMind.exe`.
    /// Because `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE` is active without breakaway flags,
    /// Windows automatically reclaims all spawned `msedgewebview2.exe` child processes
    /// whenever `PearMind.exe` exits normally or is forcefully terminated via Task Manager.
    pub struct JobGuard {
        handle: HANDLE,
    }

    impl JobGuard {
        pub fn bind_current_process() -> Option<Self> {
            unsafe {
                let job = CreateJobObjectW(None, None).ok()?;
                let mut info = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
                info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
                let res = SetInformationJobObject(
                    job,
                    JobObjectExtendedLimitInformation,
                    &info as *const _ as *const _,
                    std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
                );
                if res.is_err() {
                    let _ = CloseHandle(job);
                    return None;
                }
                if AssignProcessToJobObject(job, GetCurrentProcess()).is_err() {
                    let _ = CloseHandle(job);
                    return None;
                }
                Some(Self { handle: job })
            }
        }
    }

    impl Drop for JobGuard {
        fn drop(&mut self) {
            if !self.handle.is_invalid() {
                unsafe {
                    let _ = CloseHandle(self.handle);
                }
            }
        }
    }

    pub fn collect_descendant_pids(root_pid: u32) -> Vec<(u32, String)> {
        let mut children_map: HashMap<u32, Vec<(u32, String)>> = HashMap::new();
        unsafe {
            let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
                return Vec::new();
            };
            let mut entry = PROCESSENTRY32W {
                dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
                ..Default::default()
            };
            if Process32FirstW(snap, &mut entry).is_ok() {
                loop {
                    let pid = entry.th32ProcessID;
                    let ppid = entry.th32ParentProcessID;
                    let len = entry
                        .szExeFile
                        .iter()
                        .position(|&c| c == 0)
                        .unwrap_or(entry.szExeFile.len());
                    let exe = String::from_utf16_lossy(&entry.szExeFile[..len]);
                    children_map.entry(ppid).or_default().push((pid, exe));
                    if Process32NextW(snap, &mut entry).is_err() {
                        break;
                    }
                }
            }
            let _ = CloseHandle(snap);
        }

        let mut visited = HashSet::new();
        visited.insert(root_pid);
        let mut stack = vec![root_pid];
        let mut out = Vec::new();
        while let Some(parent) = stack.pop() {
            if let Some(kids) = children_map.get(&parent) {
                for (pid, exe) in kids {
                    if visited.insert(*pid) {
                        out.push((*pid, exe.clone()));
                        stack.push(*pid);
                    }
                }
            }
        }
        out
    }

    pub fn terminate_descendant_webview_processes() {
        let root_pid = std::process::id();
        for (pid, exe) in collect_descendant_pids(root_pid) {
            if exe.eq_ignore_ascii_case("msedgewebview2.exe") {
                unsafe {
                    if let Ok(proc_h) = OpenProcess(PROCESS_TERMINATE | PROCESS_SYNCHRONIZE, false, pid) {
                        let _ = TerminateProcess(proc_h, 0);
                        let _ = WaitForSingleObject(proc_h, 500);
                        let _ = CloseHandle(proc_h);
                    }
                }
            }
        }
    }
}

#[cfg(not(target_os = "windows"))]
mod imp {
    pub struct JobGuard;

    impl JobGuard {
        pub fn bind_current_process() -> Option<Self> {
            Some(Self)
        }
    }

    pub fn collect_descendant_pids(_root_pid: u32) -> Vec<(u32, String)> {
        Vec::new()
    }

    pub fn terminate_descendant_webview_processes() {}
}

pub use imp::{collect_descendant_pids, terminate_descendant_webview_processes, JobGuard};
