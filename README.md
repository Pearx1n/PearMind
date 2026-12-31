<div align="center">
  <img src="docs/images/logo.png" width="128" height="128" alt="PearMind Logo" />
  <h1>PearMind（梨想）</h1>
  <p><strong>快使用梨想，把你的想法都展示出来吧！</strong></p>
  <p>使用 <strong>Rust + Tauri 2.x（WebView2 / WKWebView）</strong> 打造的清新轻量跨平台桌面思维导图、大纲与 Visio 兼容创作套件</p>
  <p>
    <img src="https://img.shields.io/badge/Version-v3.0.0-007AFF?style=flat-square" alt="Version v3.0.0" />
    <img src="https://img.shields.io/badge/Core-Rust%20%2B%20Tauri%202.x-orange?style=flat-square" alt="Rust + Tauri 2.x" />
    <img src="https://img.shields.io/badge/Platform-Windows%2011%20%7C%20macOS%20arm64%2Fx64-0078D4?style=flat-square" alt="Windows 11 and macOS arm64/x64" />
    <img src="https://img.shields.io/badge/Size-2.84%20MiB%20NSIS%20%7C%204.02%20MiB%20DMG-10B981?style=flat-square" alt="2.84 MiB NSIS / 4.02 MiB DMG" />
    <img src="https://img.shields.io/badge/License-MIT-blue?style=flat-square" alt="MIT License" />
  </p>
</div>

> *“APP买不起，不是代表开发不起，我有的是时间和精力。”* —— 在 Windows 11 与 macOS 上以轻盈高速、配色清新、功能齐全且无订阅负担为目标打造的桌面思维导图体验。

---

## ✨ 为什么选梨想

思维导图本该轻、快、好看，还不用交月费。梨想就是按这个做的：

- 🪶 **轻到离谱**：基于 **Rust + Tauri 2.x** 调用系统原生浏览器内核（Windows **WebView2** / macOS **WKWebView**），Windows NSIS 安装包只有 **~2.84 MiB**（单文件便携版 **~5.32 MiB**），macOS `.dmg` 仅 **3.97–4.02 MiB**。不装 Electron 那套动辄百兆的浏览器内核，电脑里跑三个也不心疼。
- ⚡ **快**：全栈 **Rust 原生后端** + 纯 ES Modules 增量渲染 + **WeakMap O(1)** 树索引（5,000 节点全选校验仅 **~11.4 ms**），节点拖拽跟手、改一个字不用等整图重画；实测冷启动 Windows **0.42s**、macOS **0.67s**，发布前跑过 Windows 与 macOS 双端 **73 项端到端自动化自检** 与 **30 项契约测试**。
- ✨ **Liquid Glass 原生质感**：全新 Apple 液态玻璃画布优先界面、Freeform 柔光点阵、MindNode 三级导图层次、Finder 可视化文稿库与 Keynote 三标签检查器，并内置 **GitHub Releases 一键检查与下载更新**。
- 🎨 **好看**：**54 款布局**（脑图、逻辑图、组织架构、时间轴、鱼骨图、自由画布……）× **65 款配色**，还有多巴胺纯色和双色渐变，怎么搭都出片。
- 🔌 **跟 Office 互通**：导图能直接导出标准 **Visio（`.vsdx`）** 文件，软件里还内置了 Visio 查看器，没装 Visio 也能打开、预览、一键转回可编辑导图。
- 🔒 **离线优先**：LaTeX 公式、字体、贴纸全部离线可用，文件就存在你自己电脑上，不上传云端、不记账号。
- 🆓 **免费开源**：MIT 协议，没有订阅、没有内购、没有功能锁，下载就能用全功能。

---

## 🗺️ 路线图

| 版本 | 状态 | 内容 |
| --- | --- | --- |
| **v2.7** | 已发布 | 8 项新需求 + 7 项优化：安装界面更简洁、启动时可选“接着上次的页面还是新建”、粘贴大纲命令直接成图、选中节点浮出快捷控制栏、Typora 式文件管理、按设备负载调度的硬件机制、1000 节点稳定性测试，以及渲染增量更新、自动保存默认开启等 |
| **v2.8** | 桌面端已发布 | **跨平台（Tauri 2.x）**：`v2.8.0` 已切换至 **Tauri 2.x** 框架，一套 Rust + ES Modules 代码同步产出 **Windows x64**（NSIS 安装包 + 单文件便携版）与 **macOS（Apple Silicon `arm64` + Intel `x86_64` `.dmg`）**，通过双端 **70 项**自动化自检与 `< 1.5s` 冷启动验收；iPhone / 安卓移动端规划延续 |
| **v2.9** | 桌面端已发布 | **多文档可靠性与安全体验全面升级（`v2.9.0`）**：引入 `doc-session.js` 独立文档保存队列与退出多标签确认流；模态框键盘 `inert` 隔离与自定义快捷键热切换；修复 Visio 查看器、AI 配置映射与 SVG 插图往返；建立 `fs_safe.rs` 原子落盘与严格 CSP 边界；节点查找升级为 `WeakMap` O(1) 索引并优化双图 50/50 对照与菜单布局 |
| **v3.0** | 桌面端已发布 | **「PearMind · Liquid Glass」全面重塑与内置一键更新（`v3.0.0`）**：Canvas First 60px 透明顶栏与底部悬浮胶囊 Dock、Freeform 柔光点阵、MindNode 三级导图美学、Finder 全屏文稿库与实时 SVG 模板缩略图、Keynote 样式/文本/布局三标签检查器，以及零依赖 Rust 原生 GitHub Releases 在线更新 |
| **v3.1+** | 展望 | 手机端全功能编辑、云同步、多人协作分享 |

---

## 📦 安装包下载与校验值 (`v3.0.0`)

👉 **[前往 GitHub Releases 下载最新版本 (v3.0.0)](../../releases/latest)**

| 分发包文件名 | 适用平台与说明 | 文件大小 | MD5 校验值 | SHA256 校验值 |
| --- | --- | --- | --- | --- |
| **`PearMind-Win11-Setup-v3.0.0-x64.exe`** | **Windows 10/11 (x64) NSIS 安装包**（自动关联 `.mind` / `.pearmind` 文件与桌面/开始菜单快捷方式） | `2.84 MiB` | `EC17B9A5CAD2AC90C51E978B8AEF62F8` | `40D4D20BE82FABC93DE8122410E72905C1FB179C369EC3DD64E69B17E1DA2D72` |
| **`PearMind-Win11-Portable-v3.0.0-x64.exe`** | **Windows 10/11 (x64) 单文件便携版**（静态自包含，任意目录双击直接运行） | `5.32 MiB` | `033623F783A01A607309525F549D69CA` | `6ED6CC3AEB43F17D0C01F2A93E1525A6A7B99229A98F263F97CC4456FA092EEB` |
| **`PearMind-macOS-v3.0.0-arm64.dmg`** | **macOS Apple Silicon (M1/M2/M3/M4, `arm64`) 磁盘映像**（拖拽 `PearMind.app` 至 `Applications`） | `4.02 MiB` | `E06A98305979B0F2B4FB70E476AFC986` | `0FF1A06C0C4431F0066671A9C3A50A68FF5E1ABB47AF522174AD2DFE3CE605C9` |
| **`PearMind-macOS-v3.0.0-x64.dmg`** | **macOS Intel (`x86_64`) 磁盘映像**（拖拽 `PearMind.app` 至 `Applications`） | `3.97 MiB` | `D3BA8452002F7E40E2C68E2900B2E12C` | `A929542DB5E579326C7138ACFB3DE433006BB8D10BB79FD3576ED441087A3364` |

> **macOS 首次打开提示**：开源版本暂未购买 Apple 开发者签名公证；如首次双击提示“无法打开 / 无法验证开发者”，在「访达」中对 `PearMind.app` **右键 → 打开**，或在终端执行一次 `xattr -cr /Applications/PearMind.app` 即可正常启动。

完整的哈希清单保存于仓库根目录 [CHECKSUMS-MD5.txt](CHECKSUMS-MD5.txt)。下载后可快速校验文件完整性：

```powershell
# Windows PowerShell
Get-FileHash .\PearMind-Win11-Setup-v3.0.0-x64.exe -Algorithm SHA256
Get-FileHash .\PearMind-Win11-Portable-v3.0.0-x64.exe -Algorithm SHA256
```

```bash
# macOS 终端
shasum -a 256 PearMind-macOS-v3.0.0-arm64.dmg PearMind-macOS-v3.0.0-x64.dmg
```

---

## ✨ 核心功能

### 1. Rust + Tauri 2.x 跨平台内核 · 极速冷启与超低占用
- 摒弃动辄百兆以上的 Electron 运行时，基于 **Rust + Tauri 2.x** 原生驱动 Windows **Edge WebView2** 与 macOS **WKWebView**。
- Windows NSIS 安装包仅 **`2.84 MiB`**（便携单文件 **`5.32 MiB`**）、macOS `.dmg` 仅 **`3.97–4.02 MiB`**；支持多标签页、`80%–150%` 原生级窗口缩放、界面字号与 `10/30/50` 步撤销历史定制，冷启动耗时仅 `420 ms`（Windows）/ `668 ms`（macOS）。
- Windows 下保留 DWM 深浅色标题栏同步与 `PrintToPdf` 导出；macOS 下原生支持 `Cmd` 快捷键、`WKWebView` 矢量 PDF 导出、系统深色模式联动及废纸篓删除。

### 2. 65 款氛围配色 × 多巴胺与线性渐变 × 暗夜护眼画布
- 内置清新、商务、暗夜、复古四大分类共 **65 款完整导图配色**，并与 Win11 DWM 原生标题栏联动深浅色。
- 节点与画布均支持 **14 款多巴胺纯色**、**渐变预设** 及 **自定义双色四角度 (`45°/90°/135°/180°`) 线性渐变**（SVG / PNG / PDF 导出全链路保留渐变）。
- **画布设置卡片化重构**：实时微缩预览 + `点阵 / 方格 / 十字 / 无网格` 四种背景参考线自由切换。

### 3. 54 款专业布局 × 同图混合分支结构
- 涵盖双向脑图、单向逻辑图、上下组织架构图、缩进目录树、水平/垂直时间轴、鱼骨因果图与自由画布共 **54 款布局**。
- 每张布局卡片均配有直观的 **大图 SVG 结构示意图** 与「结构 / 形状」标签分层，支持搜索筛选与单分支混排结构覆写。

### 4. 支持导出 Visio (`.vsdx`) & 内置 Visio 查看器
- 直接将当前思维导图导出为标准 **Microsoft Visio 文档 (`.vsdx`)**（含圆角/胶囊/六边形几何、渐变填充及 `1D` 动态连接线）。
- 工具栏内置 **Visio (`.vsdx` / `.vdx`) 查看器**：无需重度安装 Visio 即可打开预览、多页切换、拖拽缩放并 **一键转换为可编辑 PearMind 导图**。

### 5. 双击形状自适应居中编辑 · 导图 × 大纲分屏 · 粘贴选项
- **双击编辑升级**：双击节点自动在原位弹出外框贴合（圆角、胶囊、锐角、下划线、六边形与填充渐变同步匹配）的内联编辑器，文字默认**水平+垂直居中**并随输入动态扩展。
- **复制粘贴分支选项**：复制包含多个子节点的分支并在粘贴时可自主选择 **「全部粘贴（含子节点）」** 或 **「仅粘贴单个节点」**，同时自动防重叠避让。
- **导图 / 分屏 / 大纲三视图**：大纲键盘快速缩进排序与右侧节点双向高亮同步。

### 6. 离线 LaTeX 公式 · 84 款统一小图标 · 悬停实时字体试染 · 全能搜索
- **本地与开源字体试染**：Windows 通过 Win32 GDI `EnumFontFamiliesExW`、macOS 通过 `fontdb` 枚举系统全部本地字体，并离线内置 **得意黑 (Smiley Sans)**、**Inter**、**JetBrains Mono**、**Lora**、**Caveat**，字体列表悬停即可实时预览画布字体效果。
- **富文本与标记**：内置离线 **LaTeX 数学公式渲染**、**84 款线性双色前置小图标**、**122 款矢量贴纸**、任务复选与进度自动汇总、括弧概括及手绘草稿板。
- **自适应全能搜索 (`Ctrl+F`)**：宽面板同步检索全图（含折叠分支）节点与全软件设置项，一键定位直达并闪烁高亮。

---

## 🛡️ WebView2 多进程架构与 Job Object 托管机制

在 Windows 任务管理器中观察到 `PearMind.exe` 下存在多个 `msedgewebview2.exe` 属于 Chromium 内核正常的沙箱多进程隔离机制（分别负责 `Browser` 主控、`Renderer` 页面渲染、`GPU` 加速、`Network` 与 `Storage` 服务），共享同一份用户数据目录且默认限制并发数（`--renderer-process-limit=2`）。`PearMind.exe` 启动即绑定 Win32 **Job Object (`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`)**，无论正常退出还是意外强杀，Windows 内核均会级联销毁全部 WebView2 子进程，确保 **0 孤儿进程残留**。

---

## ⚡ Rust + Tauri 2.x 工程架构

```text
├── src-tauri/                 # Tauri 2.x 跨平台 Rust 宿主与业务桥接
│   ├── src/
│   │   ├── main.rs            # Windows Job Object 绑定与 CLI 启动参数解析
│   │   ├── lib.rs             # Tauri Builder、窗口管理、DWM 标题栏、事件与退出清理
│   │   ├── commands.rs        # 42 个 Tauri IPC Command（文档、目录、Visio、导出、设置、在线更新与自检）
│   │   ├── bridge.rs          # Windows / macOS 文件、废纸篓、字体枚举与系统深色桥接
│   │   ├── fs_safe.rs         # 原子落盘替换、单文件名安全校验与 AI HTTPS/环回边界
│   │   ├── updater.rs         # 原生 GitHub Releases HTTPS 检查更新与安全下载启动引擎
│   │   ├── pdf.rs             # Windows WebView2 PrintToPdf / macOS WKWebView createPDF
│   │   ├── scheduler.rs       # 硬件负载自适应调度（Win32 / sysinfo 采样与拖拽锁）
│   │   └── job.rs             # Windows Job Object 子进程树托管与兜底清理
│   ├── capabilities/          # Tauri 2.x 最小权限声明 (default.json)
│   ├── icons/                 # .ico / .icns / 多分辨率 PNG 图标资产
│   └── tauri.conf.json        # Tauri 应用配置、严格 CSP、文件关联与 NSIS / macOS DMG 打包设定
├── crates/icon-gen/           # 纯 Rust 4x SSAA 矢量歪梨图标渲染器（输出 .ico / .icns / PNG / SVG）
├── src/www/                   # Liquid Glass UI + 纯 ES Modules 模块化前端（doc-library.js / updater.js 等，全量 <= 800 行）
├── DESIGN.md                  # 「PearMind · Liquid Glass」设计系统规范
├── tests/contract-checks.mjs  # Node 22+ 自动化契约测试（多文档保存、模态隔离、Visio、AI、更新校验与 5000 节点索引）
├── .github/workflows/         # 三端并行 CI 与契约检查工作流 (ci.yml)
├── CHECKSUMS-MD5.txt          # 跨平台发布包 MD5 / SHA256 校验清单
├── build.ps1                  # Windows MSVC 本地/CI 一键构建、NSIS 打包与端到端自检脚本
└── VERSION                    # 统一版本源 (当前: 3.0.0)
```

---

## 🛠️ 从源码一键构建与自动化自检

前置环境：Rust `stable`、Node.js `22+`（通过 `npx @tauri-apps/cli@2` 驱动打包）；Windows 需 MSVC 工具链与系统内置 WebView2 Runtime，macOS 需 Xcode Command Line Tools。

```powershell
# Windows x64：一键生成图标、门禁检查、编译 NSIS 安装包并运行 73 项 E2E / Job Object / 单文件自检
powershell -ExecutionPolicy Bypass -File .\build.ps1
```

```bash
# macOS (Apple Silicon / Intel)：生成多平台图标并构建 .app 与 .dmg
cargo run --release -p icon-gen -- src-tauri/icons/icon.ico src/www/icon.png "" --tauri-icons src-tauri/icons
npx --yes @tauri-apps/cli@2 build --target aarch64-apple-darwin --bundles app,dmg
```

---

## ⌨️ 常用快捷键

| 快捷键 | 功能 | 快捷键 | 功能 |
| --- | --- | --- | --- |
| `Tab` | 添加子节点并进入编辑 | `Enter` | 添加同级节点 |
| `双击节点` / `Space` / `F2` | 节点形状自适应居中编辑 | `V` / `H` | 切换框选多选 / 抓手平移 |
| `Ctrl/Cmd+A/C/V` | 全选 / 复制 / 选择全部或单节点粘贴 | `Ctrl/Cmd+F` | 打开全能搜索（节点 + 设置） |
| `Ctrl/Cmd+Z/Y` | 撤销 / 重做 | `F` / `Ctrl/Cmd+0` | 聚焦演示分支 / 适应画布居中 |

---

## 💌 联系反馈与致谢声明

- 如果你有软件使用的任何想法需要反馈，欢迎通过邮箱联系：**`pearmind@icloud.com`**
- **声明与致谢**：本软件由 **Google Antigravity** 使用 **Rust** 语言开发，软件参照 Mac Store 中来自于开发者 **潘佳文** 的 **MindSpace** 开发，请支持大佬在 Mac 端订阅使用。
- 本项目基于 [MIT License](LICENSE) 开源分享，历史迭代细节请参阅 [CHANGELOG.md](CHANGELOG.md)。
