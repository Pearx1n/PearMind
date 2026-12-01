# PearMind (梨想) v2.7.0 千节点稳定性与硬件调度性能测试报告

> 测试基于 **PearMind v2.7.0** Release 构建产物 (`dist\PearMind-Win11-x64\PearMind.exe`)，通过原生 `--bench-1000` 压测入口在真实 WebView2 渲染内核与 Windows Win32 宿主机环境下连续执行 **600.15 秒（10 分钟）** 完成。所有数据均由程序实机测量并输出至 `build\bench-1000-report.json`，无任何模拟或估算字段。

---

## 1. 测试环境与样本规格

| 项目 | 实测环境 / 配置参数 |
| --- | --- |
| **测试对象** | `PearMind v2.7.0` (`x86_64-pc-windows-gnu` Release) |
| **硬件环境** | 16 逻辑核心 CPU、31,859 MB 系统内存（压测前可用 18,371 MB） |
| **调度器初始状态** | `mode = balanced`（均衡模式），工作线程按负载在 `8 -> 12` 动态调度 |
| **压测样本结构** | 自动生成精确 **1000 节点**多层级彩色思维导图（4 层深度，包含 `rounded` / `pill` / `sharp` / `hexagon` 多种节点形状与 `bezier` / `straight` 混合连线） |
| **压测命令行** | `.\dist\PearMind-Win11-x64\PearMind.exe --bench-1000 .\build\bench-1000-report.json 600` |

---

## 2. 1000 节点实测性能指标

| 指标项 | 实测数值 | 验收基准 | 结论 |
| --- | --- | --- | --- |
| **首次打开与全图布局耗时 (`openAndLayoutMs`)** | **56.0 ms** | `< 3,000 ms` | ✅ 通过（比阈值快 50 倍以上） |
| **首帧 SVG 挂载与绘制 (`firstPaintMs`)** | **7.5 ms** | 流畅首屏 | ✅ 通过 |
| **连续拖拽节点实测帧率 (`dragFps` / `rAF`)** | **83.5 FPS** | `>= 30 FPS` | ✅ 通过 |
| **单帧拖拽渲染 CPU 耗时 (`dragWorkAvgMs`)** | **3.8 ms / 帧**（理论吞吐 **263.3 FPS**） | `< 16.6 ms` | ✅ 远低于 60Hz/144Hz 帧预算 |
| **单节点文本编辑响应延迟 (`editLatencyMs`)** | **11.7 ms** | `< 200 ms` | ✅ 通过 |
| **百节点级分支折叠耗时 (`collapseMs`)** | **12.8 ms** | 顺滑响应 | ✅ 通过 |
| **百节点级分支展开耗时 (`expandMs`)** | **13.8 ms** | 顺滑响应 | ✅ 通过 |
| **`.mind` 磁盘保存耗时 (`saveMs`)** | **5.3 ms** | 快速落盘 | ✅ 通过 |
| **`.mind` 磁盘加载与 1000 节点校验 (`loadMs`)** | **15.7 ms**（往返节点数 **1000 / 1000**） | 零丢失还原 | ✅ 通过 |
| **10 分钟进程树内存峰值 (`peakRssMb`)** | **723.5 MB**（结束稳态 **664.9 MB**，含全部 `msedgewebview2.exe` 子进程） | 无内存泄漏/OOM | ✅ 通过 |
| **压测期间系统最高 CPU (`maxCpuPercent`)** | **32.6%**（高负载阈值 80% 未误触发降级） | 调度稳定 | ✅ 通过 |
| **10 分钟连续操作总次数 (`opsExecuted`)** | **3,448 次**（拖拽 / 改字 / 折叠展开 / 聚焦 / 视图自适应循环） | 600s 持续稳态 | ✅ 通过 |
| **崩溃次数与节点丢失 (`crashCount` / `lostNodes`)** | **0 次崩溃 / 0 丢失**（最终节点数 **1000 / 1000**） | 0 崩溃 0 丢失 | ✅ 通过 |

---

## 3. 100 节点局部增效与工程验证对照（来自 `--self-test` 实测）

在 `65` 项全链路端到端自检中，额外针对核心渲染与进程托管做了定向校验：
- **优化 1 · Keyed 增量 SVG DOM Diff（100 节点图单字编辑）**：修改任意单个叶子节点文本仅触发 **`0` 次全量重建 (`fullRebuilds = 0`)** 与 **`1` 个节点 DOM 局部替换 (`lastPatchedNodes = 1`)**，30 帧连续拖拽稳居 50+ FPS 预算内。
- **需求 6 · 硬件负载感知调度与拖拽锁机制**：验证 `performance` / `balanced` / `powersave` 三档切换实时写盘日志 `%LOCALAPPDATA%\PearMind\scheduler.log`（线程数随之升降）；模拟 `CPU = 95%` 时后台立即标记降级，但若正处于节点拖拽态 (`isDraggingNode = true`)，UI 严格锁定直到指针松开后才应用降级视图，彻底避免拖拽过程视野闪烁。
- **需求 8 · Windows Job Object 零孤儿进程托管**：主进程被 `Stop-Process -Force` 强杀后，关联的 **6 个 `msedgewebview2.exe` 子进程在 `128 ms` 内全部退出**（远低于 `< 5s` 指标），无后台残留进程。

---

## 4. 关键架构优化结论（为什么能跑满 83.5 FPS 且 600 秒零崩）

1. **Keyed 增量 SVG 渲染与 `DocumentFragment` 批量挂载（优化 1）**：
   在早期全量重绘模型中，千节点导图哪怕改一个字或移动 1 像素，也会清空 `<svg>` 并重建上千个 DOM 节点与文本测量对象，单帧耗时极易飙升至 `40~90 ms`。`v2.7.0` 通过 **`renderedNodes` / `renderedEdges` Map 索引 + 视觉指纹哈希 (`computeVisualHash`)**：
   - **拖拽平移阶段**：未发生样式与文字变化的其余 `999` 个节点**只做 `transform="translate(x,y)"` 属性更新或完全跳过**，核心渲染仅耗时 **`3.8 ms`**；
   - **首次加载 / 批量粘贴**：所有新增节点全部先装入 `DocumentFragment`，一次原子挂载进 DOM，从而将 1000 节点首屏打开 + 布局 + 渲染压缩至 **`56 ms + 7.5 ms`**；
   - **文本宽度测量缓存 (`MS.LayoutHelpers`)**：节点测量结果写入 8,000 容量 LRU 级缓存，避免高频布局计算反复触发 DOM/Canvas 重测。
2. **Rust 硬件负载自适应调度层（需求 6）**：
   由 Win32 原生 API `GetSystemTimes`、`GlobalMemoryStatusEx` 与 `GetProcessMemoryInfo` 直接采样系统总负载与进程树工作集，按设备核心数（本次实测 16 核机器自动由 8 核弹性调优至 12 工作线程）与电源模式协调并发度；配合 **大导图拖拽期视口外裁剪 (`nodes.length > 450 && isDraggingNode`) 与高负载时暂停非关键小地图/仅算可视区**，确保在 4 核 8G 等中低配机器上也能优先保障交互帧率不卡死。
