<div align="center">
  <img src="docs/images/logo.png" width="128" height="128" alt="PearMind Logo" />
  <h1>PearMind（梨想）for Windows 11</h1>
  <p><strong>快使用梨想，把你的想法都展示出来吧！</strong></p>
  <p>使用 <strong>Rust 原生 Win32 + DWM + Edge WebView2</strong> 打造的清新轻量 Windows 11 桌面思维导图、大纲与 Visio 兼容创作套件</p>
  <p>
    <img src="https://img.shields.io/badge/Version-v2.7.0-16A34A?style=flat-square" alt="Version v2.7.0" />
    <img src="https://img.shields.io/badge/Core-Rust%20Native-orange?style=flat-square" alt="Rust Native" />
    <img src="https://img.shields.io/badge/Platform-Windows%2011%20x64-0078D4?style=flat-square" alt="Windows 11 x64" />
    <img src="https://img.shields.io/badge/Portable-2.47%20MB%20Single--EXE-10B981?style=flat-square" alt="2.47 MB Portable" />
    <img src="https://img.shields.io/badge/License-MIT-blue?style=flat-square" alt="MIT License" />
  </p>
</div>

> *“APP买不起，不是代表开发不起，我有的是时间和精力。”* —— 在 Windows 11 上重构打造轻盈高速、配色清新、功能齐全且无订阅负担的桌面思维导图体验。

---

## ✨ 为什么选梨想

思维导图本该轻、快、好看，还不用交月费。梨想就是按这个做的：

- 🪶 **轻到离谱**：便携单文件版只有 **2.36 MB**，双击秒开。不装 Electron 那套动辄百兆的浏览器内核，电脑里跑三个也不心疼。
- ⚡ **快**：全栈 **Rust 原生**（Win32 + DWM + Edge WebView2），节点拖拽 **60fps** 跟手，改一个字不用等整图重画；发布前跑过 **56 项端到端自动化自检**。
- 🎨 **好看**：**54 款布局**（脑图、逻辑图、组织架构、时间轴、鱼骨图、自由画布……）× **64 款配色**，还有多巴胺纯色和双色渐变，怎么搭都出片。
- 🔌 **跟 Office 互通**：导图能直接导出标准 **Visio（`.vsdx`）** 文件，软件里还内置了 Visio 查看器，没装 Visio 也能打开、预览、一键转回可编辑导图。
- 🔒 **离线优先**：LaTeX 公式、字体、贴纸全部离线可用，文件就存在你自己电脑上，不上传云端、不记账号。
- 🆓 **免费开源**：MIT 协议，没有订阅、没有内购、没有功能锁，下载就能用全功能。

---

## 🗺️ 路线图

| 版本 | 状态 | 内容 |
| --- | --- | --- |
| **v2.7** | 进行中 | 8 项新需求 + 7 项优化：安装界面更简洁、启动时可选“接着上次的页面还是新建”、粘贴大纲命令直接成图、选中节点浮出快捷控制栏、Typora 式文件管理、按设备负载调度的硬件机制、1000 节点稳定性测试，以及渲染增量更新、自动保存默认开启等 |
| **v2.8** | 规划中，全版本收官 | **跨平台**：换成 **Tauri 2.x** 框架，一套代码出 **Windows、macOS、iPhone、安卓**，性能第一、颜值第二；手机端先做查看 + 轻度编辑；另有易用性收尾（全局撤销、快捷键面板、节点搜索、深色模式跟随系统、多窗口分屏等）和 CI 全量打包 |
| **v2.9** | 展望 | 手机端全功能编辑、云同步、多人协作分享 |

---

## 📦 安装包下载与 MD5 校验值 (`v2.7.0`)

👉 **[前往 GitHub Releases 下载最新版本 (v2.7.0)](../../releases/latest)**

| 分发包文件名 | 说明与适用场景 | 文件大小 | MD5 校验值 | SHA256 校验值 |
| --- | --- | --- | --- | --- |
| **`PearMind-Win11-Setup-v2.7.0-x64.exe`** | **Windows 11 安装与升级向导**（极简一页安装、支持自动创建 `PearMind` 子目录，以及旧版升级 / 修复 / 卸载） | `4,736,512` B (`4.52 MB`) | `4c1053c8c2825271afcca7272329bb12` | `485ff848fac62980172345b71a97ac290f0a06d03111500d267b37a011f394f0` |
| **`PearMind-Win11-Portable-v2.7.0-x64.exe`** | **单文件绿色免安装版**（零外部 DLL 静态依赖，任意目录双击直接运行） | `2,591,232` B (`2.47 MB`) | `3bf115029aba6d79c3453b01ed307aab` | `5f46c7175b173db684ddb4ad7b0d24c2dcd32181e773e350482931da0016b624` |
| **`PearMind-Win11-Portable-v2.7.0-x64.zip`** | **绿色便携压缩包**（解压包含 `PearMind.exe`、`Uninstall.exe` 与离线前端资源） | `4,164,845` B (`3.97 MB`) | `dd671489d152cb946e49e2f4c7ddccac` | `eb1d297e7e66a63ff5b9ad8d7c373f7f918b1b626e1883c8da9c2d2bcab5b1c9` |

完整的哈希清单亦保存于仓库根目录 [CHECKSUMS-MD5.txt](CHECKSUMS-MD5.txt)。下载后可在 PowerShell 中快速校验文件完整性：

```powershell
Get-FileHash .\PearMind-Win11-Setup-v2.7.0-x64.exe -Algorithm MD5
Get-FileHash .\PearMind-Win11-Portable-v2.7.0-x64.exe -Algorithm MD5
```

---

## ✨ 核心功能

### 1. Rust 原生内核 · 极速冷启与超低占用
- 摒弃动辄百兆以上的托管/Electron 框架，全栈使用 **Rust (`Win32 API + DWM + Edge WebView2`)** 从零编写。
- 静态 Import 表仅含 Windows 系统原生 DLL，便携单文件版仅 **`2.36 MB`**；支持多标签页与 `60fps` 框选拖拽。
- 内置纯 Rust 安装器与卸载器：选择 `D:\Software` 自动部署至 `D:\Software\PearMind`，再次打开安装器自动检测本机旧版并提供 **升级 / 修复 / 卸载**。

### 2. 64 款氛围配色 × 多巴胺与线性渐变 × 暗夜护眼画布
- 内置清新、商务、暗夜、复古四大分类共 **64 款完整导图配色**，并与 Win11 DWM 原生标题栏联动深浅色。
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
- **本地与开源字体试染**：通过 Win32 GDI `EnumFontFamiliesExW` 枚举全部 Windows 本地字体，并离线内置 **得意黑 (Smiley Sans)**、**Inter**、**JetBrains Mono**、**Lora**、**Caveat**，字体列表悬停即可实时预览画布字体效果。
- **富文本与标记**：内置离线 **LaTeX 数学公式渲染**、**84 款线性双色前置小图标**、**122 款矢量贴纸**、任务复选与进度自动汇总、括弧概括及手绘草稿板。
- **自适应全能搜索 (`Ctrl+F`)**：宽面板同步检索全图（含折叠分支）节点与全软件设置项，一键定位直达并闪烁高亮。

---

## 🛡️ WebView2 多进程架构与 Job Object 托管机制

在 Windows 任务管理器中观察到 `PearMind.exe` 下存在多个 `msedgewebview2.exe` 属于 Chromium 内核正常的沙箱多进程隔离机制（分别负责 `Browser` 主控、`Renderer` 页面渲染、`GPU` 加速、`Network` 与 `Storage` 服务），共享同一份用户数据目录且默认限制并发数（`--renderer-process-limit=2`）。`PearMind.exe` 启动即绑定 Win32 **Job Object (`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`)**，无论正常退出还是意外强杀，Windows 内核均会级联销毁全部 WebView2 子进程，确保 **0 孤儿进程残留**。

---

## ⚡ 纯 Rust 工程架构

```text
├── crates/
│   ├── mindspace-app/         # PearMind 主桌面宿主 (Win32 窗口/恢复面板, DWM 深浅标题栏, Job Object 托管, 硬件负载调度, WebView2 IPC)
│   ├── mindspace-installer/   # PearMind Windows 11 安装与升级维护向导 (<=5 初始可见控件, 高级选项折叠, 旧版检测)
│   ├── mindspace-uninstaller/ # 独立卸载器 (保留用户文档，清理 .mind 关联、注册表与自启项)
│   ├── icon-gen/              # 纯 Rust 4x SSAA 矢量歪梨图标渲染器 (生成 PearMind.ico、PNG 及可编辑 SVG)
│   └── winres-coff/           # 原生 COFF 资源编译与 PE VS_VERSION_INFO / 清单 / 图标注入
├── src/www/                   # 纯正 ES Modules 模块化前端 (全量 28 模块 <= 782 行，Keyed 增量 SVG 渲染与 XSS 防护)
├── docs/images/               # GitHub 展示图标与素材
├── perf-report.md             # 1000 节点 10 分钟实机压测数据报告
├── CHECKSUMS-MD5.txt          # v2.7.0 发布包 MD5 / SHA256 校验清单
├── build.ps1                  # 一键代码规范门禁、编译打包与 65 项端到端自动化自检脚本
└── VERSION                    # 统一版本源 (当前: 2.7.0)
```

---

## 🛠️ 从源码一键构建与自动化自检

前置环境：Windows 10/11 (x64) + Rust `stable-x86_64-pc-windows-gnu`（含 `x86_64-pc-windows-gnullvm` target）+ Edge WebView2 Runtime（Win11 系统内置）。

```powershell
# 克隆仓库并执行一键全量构建、打包与 65 项 WebView2 自检
powershell -ExecutionPolicy Bypass -File .\build.ps1
```

构建脚本将自动完成：
1. 调用 `icon-gen` 生成官方歪梨 `.ico`、`icon.png` 及高清研究大图 (`dist\PearMind-Icons-HD\`)；
2. 打包前端资源为自包含运行时并编译 `PearMind.exe`、`Uninstall.exe` 与 `PearMind-Win11-Setup-v2.7.0-x64.exe`；
3. 自动运行 **安装目录形态** 与 **独立单文件便携版** 全部 **65 项端到端自动化自检**，以及 WebView2 恢复面板、Job Object 强杀回收与安装器极简 UI / 升级维护校验。

---

## ⌨️ 常用快捷键

| 快捷键 | 功能 | 快捷键 | 功能 |
| --- | --- | --- | --- |
| `Tab` | 添加子节点并进入编辑 | `Enter` | 添加同级节点 |
| `双击节点` / `Space` / `F2` | 节点形状自适应居中编辑 | `V` / `H` | 切换框选多选 / 抓手平移 |
| `Ctrl+A` / `Ctrl+C` / `Ctrl+V` | 全选 / 复制 / 选择全部或单节点粘贴 | `Ctrl+F` | 打开全能搜索（节点 + 设置） |
| `Ctrl+Z` / `Ctrl+Y` | 撤销 / 重做 | `F` / `Ctrl+0` | 聚焦演示分支 / 适应画布居中 |

---

## 💌 联系反馈与致谢声明

- 如果你有软件使用的任何想法需要反馈，欢迎通过邮箱联系：**`pearmind@icloud.com`**
- **声明与致谢**：本软件由 **Google Antigravity** 使用 **Rust** 语言开发，软件参照 Mac Store 中来自于开发者 **潘佳文** 的 **MindSpace** 开发，请支持大佬在 Mac 端订阅使用。
- 本项目基于 [MIT License](LICENSE) 开源分享，历史迭代细节请参阅 [CHANGELOG.md](CHANGELOG.md)。
