# PearMind（梨想）OpenDesign 设计系统契约 (`v2.7.1`)

> 灵感与规范参考 `nexu-io/open-design`：通过一份人类与 AI Agent 共同遵守的设计契约（`DESIGN.md`）+ 单一语义 Token 源（`src/www/css/tokens.css`）+ 自动化样式门禁，保持「梨想清风 Porcelain / Mint / Hairline」全链路一致性。

---

## 1. 设计理念与色彩比例（90 / 8 / 2）

PearMind 是长时间沉浸式思考与结构梳理工具，界面退后、思维导图本身成为视觉主体。

- **90% 瓷白与极浅薄荷画布（Porcelain Surfaces）**：三层语义表面清晰区分层级
  - 画布底座 `--ms-bg`: `#F4FAF6`（Dark: `#0D1912`）
  - 侧栏 / 顶栏次级面板 `--ms-surface-2`: `#F9FCFA`（Dark: `#122219`）
  - 浮层卡片 / 弹窗 / 控制条主面 `--ms-surface`: `#FFFFFF`（Dark: `#15261D`）
- **8% 薄荷冷调发丝线与柔和底衬（Hairline & Mint Soft）**
  - 默认发丝边框 `--ms-border`: `1px solid #D8EADB`（Dark: `#2A4637`）
  - 悬停 / 强调边框 `--ms-border-strong`: `#BBE7C6`（Dark: `#375B47`）
  - 选中柔和衬底 `--ms-accent-soft`: `rgba(22, 163, 74, 0.12)`
- **2% 焦点薄荷绿与鲜梨青柠（Primary Accent & Lime）**
  - 主强调色 `--ms-accent`: `#16A34A`（悬停 `--ms-accent-hover`: `#15803D`，Dark 主色 `#4ADE80`）
  - 鲜梨点缀渐变终点 `--ms-lime`: `#A3E635`
  - 危险操作 `--ms-danger`: `#EF4444`
- **默认推荐 6 色「梨想清风」节点/字色板**：
  - `#163020`（梨想深绿）、`#16A34A`（薄荷主绿）、`#84CC16`（鲜梨青柠）、`#86EFAC`（浅薄荷青）、`#64748B`（冷静暖灰）、`#FFFFFF`（纯净瓷白）。
  - 多巴胺纯色与流光渐变收拢在 **「更多配色 ▾」** 折叠面板中，保持默认检查器克制高级。

---

## 2. 控件高度、圆角与阴影阶梯

严格收敛为 3 档高度与 3 档圆角，拒绝随手写死任意像素：

| 级别 | 高度 Token | 圆角 Token | 适用组件 |
| --- | --- | --- | --- |
| Compact | `--ms-h-sm` (`28px`) | `--ms-r-sm` (`8px`) | 浮动控制栏按钮、标签页芯片、图标小按钮、`.chip-btn` |
| Standard | `--ms-h-md` (`32px`) | `--ms-r-sm` (`8px`) | 工具栏按钮、下拉框 `.ctrl-select` / `.field-input`、侧栏搜索框 |
| Prominent | `--ms-h-lg` (`36px`) | `--ms-r-sm` (`8px`) | 主/次操作按钮 `.primary-btn` / `.secondary-btn` / `.danger-btn`、安装包主按钮 |
| Card / Popover | — | `--ms-r-md` (`12px`) | 检查器分区卡片、浮动下拉菜单、设置卡片 |
| Modal / Pill | — | `--ms-r-lg` (`16px`) / `--ms-r-pill` (`999px`) | 对话框 `.modal-dialog`、节点浮动控制栏、全能搜索框 |

- **阴影仅用薄荷深绿带色调阴影（禁用冷灰石板阴影）**：
  - 轻量卡片 `--ms-shadow-sm`: `0 2px 8px rgba(22, 48, 32, 0.06)`
  - 浮层与弹窗 `--ms-shadow`: `0 12px 32px rgba(22, 48, 32, 0.11)`

---

## 3. 五类统一按钮契约

1. `.primary-btn`：实心薄荷绿 `#16A34A`，白字加粗，主流程提交（「保存并应用」「生成导图」「开始安装」）。
2. `.secondary-btn`：瓷白底 + `1px` 发丝边框，悬停薄荷绿边框（「取消」「关闭」「高级设置」）。
3. `.danger-btn`：危险红字 + 柔和红悬停底衬 + 红发丝边框（「移至回收站」「确认卸载」）。
4. `.icon-btn` / `.icon-btn-sm`：`28×28`（或紧凑胶囊）无折行 SVG 图标按钮，禁止文字被挤压换行。
5. `.chip-btn` / `.btn-outline`：轻量筛选标签、形状切换、预设示例按钮，激活态填充 `--ms-accent` 或 `--ms-accent-soft`。

---

## 4. 图标与排版规范

- **统一线框 SVG 图标体系**（`src/www/js/icons-svg.js`）：交互铬件与工具栏使用 `stroke-width="1.75"` 的 `lucide` 风格 SVG，**禁止在侧栏头部、浮动栏、设置导航、右键菜单中混用系统 Emoji**。
- **中文与数据排版**：主字体 `"Segoe UI Variable", "Segoe UI", "Microsoft YaHei UI", "PingFang SC", sans-serif`；快捷键/MD5/代码使用 `"JetBrains Mono", "Consolas", monospace`。

---

## 5. Do / Avoid 红线（构建期自动化校验）

- **DO**：所有 UI 颜色、边框、阴影一律引用 `tokens.css` CSS 变量；所有弹窗 HTML 经过官方 `DOMPurify` 白名单清洗。
- **AVOID**：
  - 禁止在 UI 铬件 CSS (`tokens.css` / `styles.css`) 中出现冷蓝 `#2563EB`、`rgba(37, 99, 235, ...)` 或纯石板灰黑阴影 `rgba(15, 23, 42, ...)`；
  - 禁止在 JSX/JS 中拼接未定义的 CSS 类名（如历史遗留的 `ins-section` / `ins-title`）；
  - 禁止使用 `trustedRawHtml` 绕过清理器；
  - 禁止非第三方的 `src/www/js/*.js` 超过 `800` 行；
  - 禁止将 `docs/`（含 `docs/components-preview.html`）或 `其他/` 打入安装包与运行时。
