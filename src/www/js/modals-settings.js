/* Settings Center (AutoSave, System Dark Theme, Hardware Scheduler, Font Fix), Startup Modals, Contact & Visio Viewer */
import { state } from "./state.js";
import { escHtml, openModal, closeModal } from "./modals-core.js";
import { svgIcon } from "./icons-svg.js";

const MS = (window.MS = window.MS || {});

export function openFirstLaunchModal(appVersion, changelogText, onStart) {
  const body = openModal("欢迎使用 梨想 PearMind v" + appVersion,
    '<div class="about-slogan-banner">梨想 PearMind v' + escHtml(appVersion) + " 更新日志</div>" +
    '<div class="changelog-md-box" id="first-run-changelog"></div>' +
    '<div style="margin-top:10px;padding:9px 12px;border-radius:8px;background:var(--ms-accent-soft);color:var(--ms-text);font-size:12px;">' +
      '提示：按 <kbd style="padding:1px 6px;border-radius:4px;border:1px solid var(--ms-border);background:var(--ms-surface);font-family:var(--ms-font-mono);">Ctrl+/</kbd> 可查看全部快捷键；按 <kbd style="padding:1px 6px;border-radius:4px;border:1px solid var(--ms-border);background:var(--ms-surface);font-family:var(--ms-font-mono);">Ctrl+Shift+V</kbd> 可一键粘贴大纲生成导图。' +
    "</div>",
    [{ label: "开始使用", primary: true, onClick: () => { if (onStart) onStart(); } }],
    { onEnter: () => { closeModal(); if (onStart) onStart(); } }
  );
  const box = body.querySelector("#first-run-changelog");
  if (box) box.textContent = changelogText || ("## [" + appVersion + "] PearMind · Liquid Glass\n- 全面重构「Liquid Glass」原生质感界面：Canvas First 画布优先布局、Freeform 柔光点阵画布、MindNode 三级导图视觉、底部悬浮工具栏、Finder 文稿库与 Keynote 三标签检查器。");
}

export function openStartupChoiceModal(lastInfo, lastChoice, onChoose) {
  const hasLastFile = !!(lastInfo && (lastInfo.fileName || lastInfo.lastFilePath));
  const lastLabel = (lastInfo && lastInfo.fileName) || "未命名导图（上次会话状态）";
  const pref = (lastChoice === "new" && !hasLastFile) ? "new" : (lastChoice || "reopen");
  let picked = false;
  const finish = (choice) => {
    if (picked) return;
    picked = true;
    closeModal();
    if (onChoose) onChoose(choice);
  };

  const body = openModal("继续上次的创作？",
    '<div style="font-size:12.5px;color:var(--ms-text-muted);margin-bottom:10px;">选择您启动后的起点（已自动默认高亮您上次的习惯选择，按 Enter 可直接确认）：</div>' +
    '<button type="button" class="startup-choice-card' + (pref === "reopen" ? " recommended" : "") + '" id="st-choice-reopen">' +
      '<div>' +
        '<div style="font-size:14px;font-weight:700;margin-bottom:3px;display:flex;align-items:center;gap:6px;">' + svgIcon("folderOpen", 15) + '<span>打开上次关闭的页面（<span id="st-last-name"></span>）</span></div>' +
        '<div style="font-size:11.5px;color:var(--ms-text-muted);" id="st-last-path"></div>' +
      '</div>' +
      (pref === "reopen" ? '<span class="search-res-badge" style="color:var(--ms-accent);">默认选择 ↵</span>' : "") +
    '</button>' +
    '<button type="button" class="startup-choice-card' + (pref === "new" ? " recommended" : "") + '" id="st-choice-new">' +
      '<div>' +
        '<div style="font-size:14px;font-weight:700;margin-bottom:3px;display:flex;align-items:center;gap:6px;">' + svgIcon("sparkles", 15) + '<span>新建空白导图</span></div>' +
        '<div style="font-size:11.5px;color:var(--ms-text-muted);">开启一张干净的思维导图画布</div>' +
      '</div>' +
      (pref === "new" ? '<span class="search-res-badge" style="color:var(--ms-accent);">默认选择 ↵</span>' : "") +
    '</button>' +
    '<button type="button" class="startup-choice-card" id="st-choice-library">' +
      '<div>' +
        '<div style="font-size:14px;font-weight:700;margin-bottom:3px;display:flex;align-items:center;gap:6px;">' + svgIcon("library", 15) + '<span>浏览文稿库与可视化模板</span></div>' +
        '<div style="font-size:11.5px;color:var(--ms-text-muted);">查看缩略图、个人收藏与常用导图模板</div>' +
      '</div>' +
    '</button>',
    [{ label: "确认：" + (pref === "new" ? "新建页面" : "打开上次页面"), primary: true, autoClose: false, onClick: () => finish(pref) }],
    { onEnter: () => finish(pref) }
  );

  body.querySelector("#st-last-name").textContent = lastLabel;
  body.querySelector("#st-last-path").textContent = (lastInfo && lastInfo.lastFilePath) ? lastInfo.lastFilePath : "恢复上次工作区内容、滚动位置与选中节点";
  body.querySelector("#st-choice-reopen").onclick = () => finish("reopen");
  body.querySelector("#st-choice-new").onclick = () => finish("new");
  const libBtn = body.querySelector("#st-choice-library");
  if (libBtn) libBtn.onclick = () => finish("library");
}

export function openSettingsModal(settings, defaultShortcuts, shortcutLabels, ctxOrSave, maybeSave) {
  const onSave = typeof ctxOrSave === "function" ? ctxOrSave : maybeSave;
  const ctx = typeof ctxOrSave === "object" && ctxOrSave ? ctxOrSave : {};
  const working = Object.assign({
    uiThemeMode: "system",
    uiDensity: "normal",
    uiFontSize: 14,
    windowZoomPercent: 100,
    undoHistoryLimit: 30,
    defaultLayoutId: "classic-bezier",
    defaultPaletteId: "fresh-pear",
    defaultShowGrid: true,
    defaultShowMinimap: true,
    autoSaveEnabled: true,
    perfMode: "balanced",
    defaultToolMode: "select",
    wheelBehavior: "zoom",
    zoomSensitivity: 1.1,
    autoEditNewNode: true,
    preventNodeOverlap: true,
    safeViewportFollow: true,
    snapGuidesEnabled: true,
    animationsEnabled: true,
    nodeWobbleAnim: true,
    menuTransitionAnim: true,
    smoothViewportAnim: true,
    animationSpeed: "normal",
    defaultFontFamily: "",
    defaultLeadIconEnabled: false,
    defaultLeadIconId: "spark",
    aiEnabled: true,
    aiEndpoint: "https://api.openai.com/v1",
    aiApiKey: "",
    aiModel: "gpt-4o-mini",
    autoCheckUpdates: true
  }, JSON.parse(JSON.stringify(settings || {})));
  working.shortcuts = Object.assign({}, defaultShortcuts, working.shortcuts || {});

  const navTabs = [
    { id: "general", icon: "palette", label: "常规与外观" },
    { id: "performance", icon: "cpu", label: "硬件调度与保存" },
    { id: "interaction", icon: "mouse", label: "画布与交互" },
    { id: "animations", icon: "sparkles", label: "动效与体验" },
    { id: "typography", icon: "type", label: "字体与图标" },
    { id: "shortcuts", icon: "keyboard", label: "快捷键管理" },
    { id: "ai_about", icon: "bot", label: "AI 与关于" },
    { id: "contact", icon: "mail", label: "联系我" }
  ];
  let activeTab = ctx.initialTab || "general";
  let pendingFocusId = ctx.focusControlId || "";
  let kbdFilter = "";
  let showKey = false;
  const origZoom = Math.max(80, Math.min(150, Number(working.windowZoomPercent) || 100));
  const rawOrigFs = Number(working.uiFontSize);
  const origUiFs = [12, 13, 14, 15, 16].indexOf(rawOrigFs) >= 0 ? rawOrigFs : 14;
  let saved = false;

  const body = openModal("梨想 PearMind 偏好设置中心",
    '<div class="settings-shell"><div class="settings-nav" id="set-nav"></div><div class="settings-content" id="set-content"></div></div>',
    [{ label: "取消" }, { label: "保存并应用", primary: true, onClick: () => { saved = true; if (onSave) onSave(working, false); } }],
    {
      wide: true,
      noPad: true,
      onEscape: (_b, close) => close(),
      onClose: () => {
        if (!saved) {
          if (ctx.onWindowZoomPreview) ctx.onWindowZoomPreview(origZoom);
          if (ctx.onUiFontPreview) ctx.onUiFontPreview(origUiFs);
        }
      }
    }
  );

  const navEl = body.querySelector("#set-nav");
  const contentEl = body.querySelector("#set-content");

  function renderNav() {
    navEl.innerHTML = "";
    navTabs.forEach((t) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "settings-nav-btn" + (t.id === activeTab ? " active" : "");
      b.setAttribute("data-set-tab", t.id);
      b.innerHTML = svgIcon(t.icon, 14) + "<span></span>";
      b.querySelector("span").textContent = t.label;
      b.onclick = () => { activeTab = t.id; renderNav(); renderTabWithFocus(); };
      navEl.appendChild(b);
    });
  }

  function buildFontOptionsHtml(selectedVal) {
    const builtins = (MS.Fonts && MS.Fonts.builtinFonts) || [];
    const sysFonts = (MS.Fonts && MS.Fonts.systemFonts) || [];
    let html = '<optgroup label="内置开源字体（离线可用）">';
    builtins.forEach((f) => {
      const val = f.id === "default" ? "" : (f.family || f.id);
      html += '<option value="' + escHtml(val) + '"' + ((selectedVal || "") === val ? " selected" : "") + ">" + escHtml(f.name) + "</option>";
    });
    html += "</optgroup>";
    if (sysFonts.length) {
      html += '<optgroup label="本机已安装字体 (' + sysFonts.length + ' 款)">';
      sysFonts.forEach((name) => {
        html += '<option value="' + escHtml(name) + '"' + (selectedVal === name ? " selected" : "") + ">" + escHtml(name) + "</option>";
      });
      html += "</optgroup>";
    }
    return html;
  }

  function renderTab() {
    if (activeTab === "general") {
      const layoutOpts = MS.LayoutPresets.list.map((l) => '<option value="' + escHtml(l.id) + '"' + (working.defaultLayoutId === l.id ? " selected" : "") + ">" + escHtml(l.name) + "</option>").join("");
      const palOpts = MS.PalettePresets.list.map((p) => '<option value="' + escHtml(p.id) + '"' + (working.defaultPaletteId === p.id ? " selected" : "") + ">" + escHtml(p.name) + "</option>").join("");
      const zoomPct = Math.max(80, Math.min(150, Number(working.windowZoomPercent) || 100));
      const uiFs = [12, 13, 14, 15, 16].indexOf(Number(working.uiFontSize)) >= 0 ? Number(working.uiFontSize) : 14;
      const undoLim = [10, 30, 50].indexOf(Number(working.undoHistoryLimit)) >= 0 ? Number(working.undoHistoryLimit) : 30;
      contentEl.innerHTML = '<div class="settings-pane"><div class="settings-card"><h4>界面主题与视觉密度</h4>' +
        '<div class="field-row"><label>应用界面主题</label><select id="sg-theme" class="ctrl-select">' +
          '<option value="system"' + (working.uiThemeMode === "system" || !working.uiThemeMode ? " selected" : "") + ">跟随系统深浅色（默认）</option>" +
          '<option value="follow"' + (working.uiThemeMode === "follow" ? " selected" : "") + ">跟随当前导图配色</option>" +
          '<option value="light"' + (working.uiThemeMode === "light" ? " selected" : "") + ">始终浅色面板</option>" +
          '<option value="dark"' + (working.uiThemeMode === "dark" ? " selected" : "") + ">始终深色护眼面板</option>" +
        "</select></div>" +
        '<div class="field-row"><label>视觉密度</label><select id="sg-density" class="ctrl-select">' +
          '<option value="normal"' + (working.uiDensity !== "comfortable" ? " selected" : "") + ">标准紧凑</option>" +
          '<option value="comfortable"' + (working.uiDensity === "comfortable" ? " selected" : "") + ">宽松大触控</option>" +
        "</select></div></div>" +
        '<div class="settings-card"><h4>界面缩放、字号与撤销历史</h4>' +
        '<div class="field-row"><label for="sg-window-zoom">全局窗口缩放</label><div class="settings-zoom-ctrl"><input type="range" id="sg-window-zoom" class="ms-range" min="80" max="150" step="5" value="' + zoomPct + '" /><span id="sg-window-zoom-val" class="settings-val-pill">' + zoomPct + '%</span><button type="button" class="chip-btn" id="sg-window-zoom-reset">100%</button></div></div>' +
        '<div class="field-row"><label for="sg-ui-font-size">软件页面字号</label><select id="sg-ui-font-size" class="ctrl-select">' +
          '<option value="12"' + (uiFs === 12 ? " selected" : "") + ">12px（紧凑）</option>" +
          '<option value="13"' + (uiFs === 13 ? " selected" : "") + ">13px（偏小）</option>" +
          '<option value="14"' + (uiFs === 14 ? " selected" : "") + ">14px（标准 · 默认）</option>" +
          '<option value="15"' + (uiFs === 15 ? " selected" : "") + ">15px（偏大）</option>" +
          '<option value="16"' + (uiFs === 16 ? " selected" : "") + ">16px（大字号清晰）</option>" +
        "</select></div>" +
        '<div class="field-row"><label for="sg-undo-limit">撤销历史显示与保留上限</label><select id="sg-undo-limit" class="ctrl-select">' +
          '<option value="10"' + (undoLim === 10 ? " selected" : "") + ">最近 10 步</option>" +
          '<option value="30"' + (undoLim === 30 ? " selected" : "") + ">最近 30 步（默认）</option>" +
          '<option value="50"' + (undoLim === 50 ? " selected" : "") + ">最近 50 步</option>" +
        "</select></div></div>" +
        '<div class="settings-card"><h4>新建导图默认值与全局字体</h4>' +
        '<div class="field-row"><label>全局默认字体</label><select id="sg-quick-font" class="ctrl-select" style="max-width:250px;">' + buildFontOptionsHtml(working.defaultFontFamily) + "</select></div>" +
        '<div class="field-row"><label>默认布局预设</label><select id="sg-layout" class="ctrl-select">' + layoutOpts + "</select></div>" +
        '<div class="field-row"><label>默认配色方案</label><select id="sg-palette" class="ctrl-select">' + palOpts + "</select></div>" +
        '<div class="field-row"><label>默认显示背景点阵网格</label><input type="checkbox" id="sg-grid" ' + (working.defaultShowGrid !== false ? "checked" : "") + "/></div>" +
        '<div class="field-row"><label>默认显示右下角小地图</label><input type="checkbox" id="sg-minimap" ' + (working.defaultShowMinimap !== false ? "checked" : "") + "/></div>" +
      "</div></div>";
      contentEl.querySelector("#sg-theme").onchange = (e) => { working.uiThemeMode = e.target.value; };
      contentEl.querySelector("#sg-density").onchange = (e) => { working.uiDensity = e.target.value; };
      const zoomSlider = contentEl.querySelector("#sg-window-zoom");
      const zoomValEl = contentEl.querySelector("#sg-window-zoom-val");
      const applyZoomPreview = (pct) => {
        const clamped = Math.max(80, Math.min(150, Number(pct) || 100));
        working.windowZoomPercent = clamped;
        if (zoomSlider) zoomSlider.value = String(clamped);
        if (zoomValEl) zoomValEl.textContent = clamped + "%";
        if (ctx.onWindowZoomPreview) ctx.onWindowZoomPreview(clamped);
      };
      if (zoomSlider) zoomSlider.oninput = (e) => applyZoomPreview(e.target.value);
      contentEl.querySelector("#sg-window-zoom-reset").onclick = () => applyZoomPreview(100);
      contentEl.querySelector("#sg-ui-font-size").onchange = (e) => {
        working.uiFontSize = Number(e.target.value) || 14;
        if (ctx.onUiFontPreview) ctx.onUiFontPreview(working.uiFontSize);
      };
      contentEl.querySelector("#sg-undo-limit").onchange = (e) => {
        working.undoHistoryLimit = Number(e.target.value) || 30;
      };
      contentEl.querySelector("#sg-quick-font").onchange = (e) => {
        working.defaultFontFamily = e.target.value;
        if (ctx.applyDocFont) ctx.applyDocFont(working.defaultFontFamily);
      };
      contentEl.querySelector("#sg-layout").onchange = (e) => { working.defaultLayoutId = e.target.value; };
      contentEl.querySelector("#sg-palette").onchange = (e) => { working.defaultPaletteId = e.target.value; };
      contentEl.querySelector("#sg-grid").onchange = (e) => { working.defaultShowGrid = e.target.checked; };
      contentEl.querySelector("#sg-minimap").onchange = (e) => { working.defaultShowMinimap = e.target.checked; };
      return;
    }

    if (activeTab === "performance") {
      const sch = state.scheduler || {};
      const logsTxt = (sch.logs || []).slice(-10).join("\n") || "调度器运行正常";
      contentEl.innerHTML = '<div class="settings-pane">' +
        '<div class="settings-card"><h4>自动保存（防崩溃数据保护）</h4>' +
          '<div class="field-row"><label>编辑后 1 秒自动防抖保存本地文件（默认开启）</label><input type="checkbox" id="sp-autosave" ' + (working.autoSaveEnabled !== false ? "checked" : "") + "/></div>" +
        "</div>" +
        '<div class="settings-card"><h4>硬件负载感知与画布降级调度</h4>' +
          '<div class="field-row"><label>调度模式</label><select id="sp-perf-mode" class="ctrl-select" style="width:min(340px,100%);max-width:100%;">' +
            '<option value="balanced"' + (working.perfMode === "balanced" || !working.perfMode ? " selected" : "") + ">均衡模式（推荐 · CPU>80% 自动降级视口裁剪）</option>" +
            '<option value="performance"' + (working.perfMode === "performance" ? " selected" : "") + ">性能模式（优先画布全量渲染 · 适合千节点大图）</option>" +
            '<option value="powersave"' + (working.perfMode === "powersave" ? " selected" : "") + ">省电模式（提前开启视口裁剪 · 低功耗优先）</option>" +
          "</select></div>" +
          '<div class="field-row"><span>实时系统状态</span><span style="font-weight:600;color:var(--ms-accent);min-width:0;max-width:100%;text-align:right;overflow-wrap:anywhere;">CPU ' + Math.round(sch.cpuPercent || 0) + '% · RAM ' + Math.round(sch.memPercent || 0) + '% · 视口裁剪：' + (sch.degraded ? "已降级启用" : "待命") + "</span></div>" +
          '<pre id="sp-sched-log" style="margin:6px 0 0;padding:8px;border-radius:8px;background:var(--ms-surface);border:1px solid var(--ms-border);font-size:12px;max-width:100%;max-height:140px;overflow:auto;white-space:pre-wrap;word-break:break-all;overflow-wrap:anywhere;"></pre>' +
        "</div></div>";
      contentEl.querySelector("#sp-sched-log").textContent = logsTxt;
      contentEl.querySelector("#sp-autosave").onchange = (e) => { working.autoSaveEnabled = e.target.checked; };
      contentEl.querySelector("#sp-perf-mode").onchange = (e) => {
        working.perfMode = e.target.value;
        if (ctx.onPerfModePreview) ctx.onPerfModePreview(working.perfMode);
      };
      return;
    }

    if (activeTab === "interaction") {
      contentEl.innerHTML = '<div class="settings-pane"><div class="settings-card"><h4>指针工具与框选</h4>' +
        '<div class="field-row"><label>默认鼠标左键工具</label><select id="si-tool" class="ctrl-select"><option value="select"' + (working.defaultToolMode !== "pan" ? " selected" : "") + '>框选与多选 (V)</option><option value="pan"' + (working.defaultToolMode === "pan" ? " selected" : "") + '>抓手平移 (H)</option></select></div>' +
        '<div class="field-row"><label>鼠标滚轮行为</label><select id="si-wheel" class="ctrl-select"><option value="zoom"' + (working.wheelBehavior !== "scroll" ? " selected" : "") + '>缩放视图</option><option value="scroll"' + (working.wheelBehavior === "scroll" ? " selected" : "") + '>上下平移</option></select></div>' +
        '<div class="field-row"><label>缩放灵敏度</label><select id="si-zsens" class="ctrl-select"><option value="1.06"' + (Number(working.zoomSensitivity) === 1.06 ? " selected" : "") + '>柔和</option><option value="1.1"' + (Number(working.zoomSensitivity || 1.1) === 1.1 ? " selected" : "") + '>标准</option><option value="1.18"' + (Number(working.zoomSensitivity) === 1.18 ? " selected" : "") + '>快速</option></select></div>' +
        '</div><div class="settings-card"><h4>节点创建与避让</h4>' +
        '<div class="field-row"><label>新建节点防重叠避让</label><input type="checkbox" id="si-overlap" ' + (working.preventNodeOverlap !== false ? "checked" : "") + "/></div>" +
        '<div class="field-row"><label>新建节点自动编辑文本</label><input type="checkbox" id="si-autoedit" ' + (working.autoEditNewNode !== false ? "checked" : "") + "/></div>" +
        '<div class="field-row"><label>仅超出视口边缘时柔和跟随</label><input type="checkbox" id="si-safefollow" ' + (working.safeViewportFollow !== false ? "checked" : "") + "/></div>" +
        '<div class="field-row"><label>显示中心对齐参考线</label><input type="checkbox" id="si-guides" ' + (working.snapGuidesEnabled !== false ? "checked" : "") + "/></div>" +
      "</div></div>";
      contentEl.querySelector("#si-tool").onchange = (e) => { working.defaultToolMode = e.target.value; };
      contentEl.querySelector("#si-wheel").onchange = (e) => { working.wheelBehavior = e.target.value; };
      contentEl.querySelector("#si-zsens").onchange = (e) => { working.zoomSensitivity = Number(e.target.value) || 1.1; };
      contentEl.querySelector("#si-overlap").onchange = (e) => { working.preventNodeOverlap = e.target.checked; };
      contentEl.querySelector("#si-autoedit").onchange = (e) => { working.autoEditNewNode = e.target.checked; };
      contentEl.querySelector("#si-safefollow").onchange = (e) => { working.safeViewportFollow = e.target.checked; };
      contentEl.querySelector("#si-guides").onchange = (e) => { working.snapGuidesEnabled = e.target.checked; };
      return;
    }

    if (activeTab === "animations") {
      contentEl.innerHTML = '<div class="settings-pane"><div class="settings-card"><h4>微交互与节点动效</h4>' +
        '<div class="field-row"><label>启用全局动效反馈</label><input type="checkbox" id="sa-all" ' + (working.animationsEnabled !== false ? "checked" : "") + "/></div>" +
        '<div class="field-row"><label>新建 / 粘贴节点弹性晃动</label><input type="checkbox" id="sa-wobble" ' + (working.nodeWobbleAnim !== false ? "checked" : "") + "/></div>" +
        '<div class="field-row"><label>菜单与弹窗渐变展开</label><input type="checkbox" id="sa-menu" ' + (working.menuTransitionAnim !== false ? "checked" : "") + "/></div>" +
        '<div class="field-row"><label>视口居中平滑缓动</label><input type="checkbox" id="sa-viewport" ' + (working.smoothViewportAnim !== false ? "checked" : "") + "/></div>" +
        '<div class="field-row"><label>动画节奏速度</label><select id="sa-speed" class="ctrl-select"><option value="fast"' + (working.animationSpeed === "fast" ? " selected" : "") + '>敏捷 (260ms)</option><option value="normal"' + (!working.animationSpeed || working.animationSpeed === "normal" ? " selected" : "") + '>自然 (420ms)</option><option value="relaxed"' + (working.animationSpeed === "relaxed" ? " selected" : "") + '>舒缓 (620ms)</option></select></div>' +
        '</div><div class="settings-card"><h4>实时预览</h4><div style="display:flex;align-items:center;gap:12px;"><div class="anim-demo-pill" id="sa-demo-pill">新建主题节点</div><button type="button" class="secondary-btn" id="sa-replay">播放晃动动画</button></div></div></div>';
      const triggerDemo = () => {
        const pill = contentEl.querySelector("#sa-demo-pill");
        if (!pill) return;
        pill.classList.remove("anim-node-wobble"); void pill.offsetWidth;
        if (working.animationsEnabled !== false && working.nodeWobbleAnim !== false) pill.classList.add("anim-node-wobble");
      };
      contentEl.querySelector("#sa-all").onchange = (e) => { working.animationsEnabled = e.target.checked; };
      contentEl.querySelector("#sa-wobble").onchange = (e) => { working.nodeWobbleAnim = e.target.checked; triggerDemo(); };
      contentEl.querySelector("#sa-menu").onchange = (e) => { working.menuTransitionAnim = e.target.checked; };
      contentEl.querySelector("#sa-viewport").onchange = (e) => { working.smoothViewportAnim = e.target.checked; };
      contentEl.querySelector("#sa-speed").onchange = (e) => { working.animationSpeed = e.target.value; triggerDemo(); };
      contentEl.querySelector("#sa-replay").onclick = triggerDemo;
      contentEl.querySelector("#sa-demo-pill").onclick = triggerDemo;
      return;
    }

    if (activeTab === "typography") {
      const sysCount = (MS.Fonts && MS.Fonts.systemFonts ? MS.Fonts.systemFonts.length : 0);
      contentEl.innerHTML = '<div class="settings-pane"><div class="settings-card"><h4>全局默认字体与本地字体库</h4>' +
        '<div class="field-row"><label>导图默认字体</label><div style="display:flex;gap:6px;align-items:center;"><select id="st-global-font" class="ctrl-select" style="max-width:260px;">' + buildFontOptionsHtml(working.defaultFontFamily) + '</select><button type="button" class="chip-btn" id="st-refresh-fonts">刷新 (' + sysCount + ")</button></div></div>" +
        '<div class="btn-row" style="margin-top:6px;"><button type="button" class="chip-btn" id="st-apply-font-now">立即应用到当前导图</button></div>' +
        '<div class="font-preview-box" id="st-font-preview" style="font-family:' + escHtml(MS.Fonts ? MS.Fonts.resolveCssFamily(working.defaultFontFamily) : "sans-serif") + ';"><div style="font-size:15px;font-weight:700;">梨想 PearMind 字体排版预览 012345</div></div>' +
        '</div><div class="settings-card"><h4>节点前置小图标默认行为</h4>' +
        '<div class="field-row"><label>新建节点默认开启前置图标</label><input type="checkbox" id="st-def-lead-en" ' + (working.defaultLeadIconEnabled === true ? "checked" : "") + "/></div>" +
        "</div></div>";
      contentEl.querySelector("#st-global-font").onchange = (e) => {
        working.defaultFontFamily = e.target.value;
        if (MS.Fonts) contentEl.querySelector("#st-font-preview").style.fontFamily = MS.Fonts.resolveCssFamily(working.defaultFontFamily);
      };
      const doRefresh = ctx.refreshSystemFonts || ctx.onRefreshFonts;
      contentEl.querySelector("#st-refresh-fonts").onclick = async () => { if (doRefresh) { await doRefresh(); renderTab(); } };
      contentEl.querySelector("#st-apply-font-now").onclick = () => {
        if (ctx.applyDocFont) ctx.applyDocFont(working.defaultFontFamily);
        else if (onSave) onSave(working, true);
      };
      contentEl.querySelector("#st-def-lead-en").onchange = (e) => { working.defaultLeadIconEnabled = e.target.checked; };
      return;
    }

    if (activeTab === "shortcuts") {
      contentEl.innerHTML = '<div class="settings-pane"><div class="settings-card"><div style="display:flex;gap:8px;align-items:center;margin-bottom:10px;"><input type="text" id="sk-filter" class="ctrl-input" style="flex:1;" placeholder="筛选快捷键..." value="' + escHtml(kbdFilter) + '"/><button type="button" class="chip-btn" id="sk-reset">恢复默认</button></div><div id="sk-list"></div></div></div>';
      const renderKeys = () => {
        const listEl = contentEl.querySelector("#sk-list"); listEl.innerHTML = "";
        Object.keys(shortcutLabels).forEach((act) => {
          const label = shortcutLabels[act];
          if (kbdFilter && label.toLowerCase().indexOf(kbdFilter.toLowerCase()) < 0) return;
          const row = document.createElement("div"); row.className = "field-row";
          const lbl = document.createElement("label"); lbl.textContent = label;
          const btn = document.createElement("button"); btn.type = "button"; btn.className = "chip-btn"; btn.style.minWidth = "132px";
          btn.textContent = working.shortcuts[act] || "未绑定";
          btn.onclick = () => {
            btn.textContent = "按下新按键...";
            btn.onkeydown = (e) => {
              e.preventDefault(); e.stopPropagation();
              if (e.key === "Control" || e.key === "Shift" || e.key === "Alt") return;
              const parts = []; if (e.ctrlKey) parts.push("Ctrl"); if (e.shiftKey) parts.push("Shift"); if (e.altKey) parts.push("Alt");
              parts.push(e.key === " " ? "Space" : (e.key.length === 1 ? e.key.toUpperCase() : e.key));
              working.shortcuts[act] = parts.join("+");
              btn.onkeydown = null; renderKeys();
            };
          };
          row.appendChild(lbl); row.appendChild(btn); listEl.appendChild(row);
        });
      };
      contentEl.querySelector("#sk-filter").oninput = (e) => { kbdFilter = e.target.value; renderKeys(); };
      contentEl.querySelector("#sk-reset").onclick = () => { working.shortcuts = Object.assign({}, defaultShortcuts); renderKeys(); };
      renderKeys();
      return;
    }

    if (activeTab === "contact") {
      const ver = ctx.appVersion || state.appVersion;
      contentEl.innerHTML = '<div class="settings-pane"><div class="contact-hero"><img class="contact-logo-img" src="icon.png" alt="PearMind" /><div><div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;"><span style="font-size:18px;font-weight:800;">PearMind</span><span style="font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;background:var(--ms-accent-soft);color:var(--ms-accent);">v' + escHtml(ver) + '</span></div><div style="font-size:12px;color:var(--ms-text-muted);">Pear（梨）+ Mind（想）· 清新灵动的跨平台思维导图</div></div></div>' +
        '<div class="about-slogan-banner">快使用梨想，把你的想法都展示出来吧！</div>' +
        '<div class="contact-msg-box">如果你有软件使用的任何想法需要反馈，请邮箱联系我</div>' +
        '<div class="contact-email-card"><div><div style="font-size:11px;color:var(--ms-text-muted);">作者反馈邮箱</div><div class="contact-email-addr">pearmind@icloud.com</div></div><div style="display:flex;gap:8px;"><button type="button" class="secondary-btn" id="set-contact-copy">' + svgIcon("copy", 14) + '<span>复制邮箱</span></button><button type="button" class="primary-btn" id="set-contact-mailto">' + svgIcon("mail", 14) + '<span>发送邮件</span></button></div></div>' +
        '<div class="about-credit-box">本软件由 Google Antigravity 使用 Rust 语言开发，软件参照 Mac Store 中来自于开发者潘佳文的 MindSpace 开发，请支持大佬在 Mac 端订阅使用。</div></div>';
      contentEl.querySelector("#set-contact-copy").onclick = () => { if (ctx.onCopyEmail) ctx.onCopyEmail("pearmind@icloud.com"); };
      contentEl.querySelector("#set-contact-mailto").onclick = () => { if (ctx.onSendMail) ctx.onSendMail("mailto:pearmind@icloud.com?subject=" + encodeURIComponent("PearMind v" + ver + " 使用反馈")); };
      return;
    }

    const ver = ctx.appVersion || state.appVersion;
    contentEl.innerHTML = '<div class="settings-pane"><div class="settings-card"><h4>AI 智能助手配置</h4>' +
      '<div class="field-row"><label>启用 AI 智能助手</label><input type="checkbox" id="sa-ai-en" ' + (working.aiEnabled !== false ? "checked" : "") + "/></div>" +
      '<div class="field-row"><label>API Endpoint</label><input type="text" id="sa-ai-ep" class="ctrl-input" style="width:min(300px,100%);" value="' + escHtml(working.aiEndpoint) + '"/></div>' +
      '<div class="field-row"><label>API Key</label><div style="display:flex;gap:6px;width:min(300px,100%);"><input type="' + (showKey ? "text" : "password") + '" id="sa-ai-key" class="ctrl-input" style="flex:1;min-width:0;" value="' + escHtml(working.aiApiKey) + '"/><button type="button" class="chip-btn" id="sa-toggle-key">' + (showKey ? "隐藏" : "显示") + "</button></div></div>" +
      '<div class="field-row"><label>模型</label><input type="text" id="sa-ai-model" class="ctrl-input" style="width:min(300px,100%);" value="' + escHtml(working.aiModel) + '"/></div>' +
      '</div><div class="settings-card"><h4>软件更新</h4>' +
      '<div class="field-row"><label for="sa-auto-update">启动时自动检查新版本（GitHub Releases）</label><input type="checkbox" id="sa-auto-update" ' + (working.autoCheckUpdates !== false ? "checked" : "") + '/></div>' +
      '<div class="field-row" style="margin-bottom:0;"><span>当前版本：PearMind v' + escHtml(ver) + '</span><button type="button" class="secondary-btn" id="set-check-update">立即检查更新</button></div>' +
      '</div><div class="settings-card"><h4>关于 PearMind</h4><div class="about-slogan-banner" style="margin-bottom:8px;">快使用梨想，把你的想法都展示出来吧！</div>' +
      '<div style="font-size:12px;color:var(--ms-text-muted);">PearMind v' + escHtml(ver) + ' · Rust + Tauri 2.x 跨平台内核 + Liquid Glass 设计系统</div>' +
      '<div class="about-credit-box" style="margin-top:8px;">本软件由 Google Antigravity 使用 Rust 语言开发，软件参照 Mac Store 中来自于开发者潘佳文的 MindSpace 开发，请支持大佬在 Mac 端订阅使用。</div></div></div>';
    contentEl.querySelector("#sa-ai-en").onchange = (e) => { working.aiEnabled = e.target.checked; };
    contentEl.querySelector("#sa-ai-ep").oninput = (e) => { working.aiEndpoint = e.target.value.trim(); };
    contentEl.querySelector("#sa-ai-key").oninput = (e) => { working.aiApiKey = e.target.value.trim(); };
    contentEl.querySelector("#sa-ai-model").oninput = (e) => { working.aiModel = e.target.value.trim(); };
    contentEl.querySelector("#sa-toggle-key").onclick = () => { showKey = !showKey; renderTab(); };
    contentEl.querySelector("#sa-auto-update").onchange = (e) => { working.autoCheckUpdates = e.target.checked; };
    contentEl.querySelector("#set-check-update").onclick = () => { if (ctx.onCheckUpdates) ctx.onCheckUpdates(); };
  }

  function renderTabWithFocus() {
    renderTab();
    if (pendingFocusId) {
      const fid = pendingFocusId; pendingFocusId = "";
      setTimeout(() => {
        const ctrl = contentEl.querySelector("#" + fid);
        if (!ctrl) return;
        const row = ctrl.closest(".field-row") || ctrl.closest(".settings-card") || ctrl;
        try { row.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (_) {}
        row.classList.add("search-target-flash");
        setTimeout(() => row.classList.remove("search-target-flash"), 1800);
        if (ctrl.focus) try { ctrl.focus(); } catch (_) {}
      }, 40);
    }
  }
  renderNav(); renderTabWithFocus();
}

export function openContactModal(opts) {
  const o = opts || {};
  const ver = o.appVersion || state.appVersion;
  const email = "pearmind@icloud.com";
  const body = openModal("关于与联系我 · PearMind",
    '<div class="contact-hero"><img class="contact-logo-img" src="icon.png" alt="PearMind Logo" /><div><div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;"><span style="font-size:20px;font-weight:800;">PearMind</span><span style="font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;background:var(--ms-accent-soft);color:var(--ms-accent);">v' + escHtml(ver) + '</span></div><div style="font-size:12.5px;color:var(--ms-text-muted);">Pear（梨）+ Mind（想）· 感谢使用 PearMind 思维导图！</div></div></div>' +
    '<div class="about-slogan-banner">快使用梨想，把你的想法都展示出来吧！</div>' +
    '<div class="contact-msg-box" id="contact-welcome-msg">如果你有软件使用的任何想法需要反馈，请邮箱联系我</div>' +
    '<div class="contact-email-card"><div><div style="font-size:11px;color:var(--ms-text-muted);">反馈联系邮箱</div><div class="contact-email-addr" id="contact-email-text">pearmind@icloud.com</div></div><div style="display:flex;gap:8px;"><button type="button" class="secondary-btn" id="contact-copy-btn">' + svgIcon("copy", 14) + '<span>复制邮箱</span></button><button type="button" class="primary-btn" id="contact-mailto-btn">' + svgIcon("mail", 14) + '<span>写邮件</span></button></div></div>' +
    '<div class="about-credit-box">本软件由 Google Antigravity 使用 Rust 语言开发，软件参照 Mac Store 中来自于开发者潘佳文的 MindSpace 开发，请支持大佬在 Mac 端订阅使用。</div>',
    [{ label: "关闭" }]
  );
  body.querySelector("#contact-copy-btn").onclick = () => { if (o.onCopyEmail) o.onCopyEmail(email); };
  body.querySelector("#contact-mailto-btn").onclick = () => { if (o.onSendMail) o.onSendMail("mailto:" + email + "?subject=" + encodeURIComponent("PearMind v" + ver + " 使用反馈")); };
}

export function openPasteChoiceModal(info, onChoose) {
  const inf = info || {};
  const roots = inf.rootCount || 1, total = inf.totalCount || 1, childCount = Math.max(0, total - roots);
  const body = openModal("选择粘贴方式",
    '<div style="font-size:13px;line-height:1.55;margin-bottom:8px;">剪贴板包含 <strong>' + childCount + "</strong> 个下级子节点（共 " + total + ' 个节点），请选择粘贴方式：</div>' +
    '<div class="paste-choice-grid">' +
      '<button type="button" class="paste-choice-card" id="paste-choice-all"><div class="paste-choice-title">' + svgIcon("node", 15) + '<span>全部粘贴（含子节点）</span></div><div class="paste-choice-desc">完整保留所有子分支，共 ' + total + " 个节点。</div></button>" +
      '<button type="button" class="paste-choice-card" id="paste-choice-single"><div class="paste-choice-title">' + svgIcon("fileText", 15) + '<span>仅粘贴单个节点</span></div><div class="paste-choice-desc">剥离下属子分支，仅粘贴 ' + roots + " 个顶层节点。</div></button>" +
    "</div>",
    [{ label: "取消" }]
  );
  body.querySelector("#paste-choice-all").onclick = () => { closeModal(); if (onChoose) onChoose(false); };
  body.querySelector("#paste-choice-single").onclick = () => { closeModal(); if (onChoose) onChoose(true); };
}

export function openVisioViewerModal(opts) {
  const o = opts || {};
  let parsed = o.parsed || { fileName: "预览", pages: [] }, activePageIdx = 0, showGrid = true, zoom = 1, panX = 24, panY = 24;
  const body = openModal("内置 Visio (.vsdx / .vdx) 查看器 — " + (parsed.fileName || "预览"),
    '<div class="vv-shell"><div class="vv-bar"><div style="display:flex;gap:6px;flex-wrap:wrap;"><button type="button" class="secondary-btn" id="vv-open-file">' + svgIcon("folderOpen", 14) + '<span>打开 .vsdx/.vdx</span></button><button type="button" class="chip-btn" id="vv-export-vsdx">' + svgIcon("save", 13) + '<span>' + (o.isExternalFile ? "导出当前导图 .vsdx" : "导出 .vsdx") + '</span></button><button type="button" class="primary-btn" id="vv-to-mindmap">' + svgIcon("node", 14) + '<span>转为思维导图</span></button></div><div style="display:flex;gap:4px;align-items:center;"><button type="button" class="chip-btn" id="vv-zoom-out">−</button><span id="vv-zoom-lbl" style="min-width:44px;text-align:center;font-size:12px;">100%</span><button type="button" class="chip-btn" id="vv-zoom-in">+</button><button type="button" class="chip-btn" id="vv-fit">适应</button><button type="button" class="chip-btn active" id="vv-grid-btn">网格</button></div></div><div class="vv-pages" id="vv-pages"></div><div class="vv-stage" id="vv-stage"><div class="vv-canvas-wrap" id="vv-wrap"><svg id="vv-svg"></svg></div></div><div class="vv-status"><span id="vv-stat-left">就绪</span><span id="vv-stat-right">提示：拖拽平移 · 滚轮缩放</span></div></div>',
    [{ label: "关闭查看器" }],
    { wide: true }
  );
  const stageEl = body.querySelector("#vv-stage"), wrapEl = body.querySelector("#vv-wrap"), svgEl = body.querySelector("#vv-svg"), pagesEl = body.querySelector("#vv-pages"), zoomLbl = body.querySelector("#vv-zoom-lbl"), statLeft = body.querySelector("#vv-stat-left");
  const applyTransform = () => { wrapEl.style.transform = "translate(" + panX.toFixed(1) + "px," + panY.toFixed(1) + "px) scale(" + zoom.toFixed(3) + ")"; zoomLbl.textContent = Math.round(zoom * 100) + "%"; };
  const fitPage = () => {
    const page = parsed.pages && parsed.pages[activePageIdx]; if (!page) return;
    const sr = stageEl.getBoundingClientRect(), sw = sr.width > 40 ? sr.width : 760, sh = sr.height > 40 ? sr.height : 420;
    zoom = Math.max(0.2, Math.min(1.4, Math.min((sw - 32) / page.widthPx, (sh - 32) / page.heightPx)));
    panX = (sw - page.widthPx * zoom) / 2; panY = (sh - page.heightPx * zoom) / 2; applyTransform();
  };
  const renderPage = (shouldFit) => {
    pagesEl.innerHTML = "";
    (parsed.pages || []).forEach((pg, i) => {
      const pb = document.createElement("button"); pb.type = "button"; pb.className = "chip-btn" + (i === activePageIdx ? " active" : ""); pb.textContent = pg.name || ("页面 " + (i + 1));
      pb.onclick = () => { activePageIdx = i; renderPage(true); }; pagesEl.appendChild(pb);
    });
    const page = parsed.pages && parsed.pages[activePageIdx];
    if (!page) { statLeft.textContent = "未检测到 Visio 页面"; return; }
    MS.Visio.renderVisioPageSvg(page, svgEl, { showGrid });
    statLeft.textContent = "页面: " + page.name + " · 图形: " + page.shapes.length + " · 连接线: " + page.connectors.length;
    if (shouldFit) setTimeout(fitPage, 10);
  };
  let panning = false, pStart = null, pOrig = null;
  stageEl.onpointerdown = (e) => { panning = true; pStart = { x: e.clientX, y: e.clientY }; pOrig = { x: panX, y: panY }; };
  stageEl.onpointermove = (e) => { if (!panning || !pStart) return; panX = pOrig.x + e.clientX - pStart.x; panY = pOrig.y + e.clientY - pStart.y; applyTransform(); };
  stageEl.onpointerup = () => { panning = false; };
  body.querySelector("#vv-zoom-in").onclick = () => { zoom = Math.min(3.5, zoom * 1.18); applyTransform(); };
  body.querySelector("#vv-zoom-out").onclick = () => { zoom = Math.max(0.15, zoom / 1.18); applyTransform(); };
  body.querySelector("#vv-fit").onclick = fitPage;
  body.querySelector("#vv-grid-btn").onclick = (e) => { showGrid = !showGrid; e.currentTarget.classList.toggle("active", showGrid); renderPage(false); };
  body.querySelector("#vv-open-file").onclick = async () => { if (o.onPickVisioFile) { const nd = await o.onPickVisioFile(); if (nd) { parsed = MS.Visio.parseVisioPackage(nd); activePageIdx = 0; renderPage(true); } } };
  body.querySelector("#vv-export-vsdx").onclick = () => { if (o.onExportCurrentVsdx) o.onExportCurrentVsdx(); };
  body.querySelector("#vv-to-mindmap").onclick = () => { if (o.onImportToMindMap) { o.onImportToMindMap(parsed, activePageIdx); closeModal(); } };
  renderPage(true);
}

function formatHistoryTime(ts) {
  if (!ts) return "历史快照";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "历史快照";
  const pad = (n) => (n < 10 ? "0" + n : String(n));
  return pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds());
}

export function openUndoHistoryModal(undoList, limit, handlers) {
  const h = handlers || {};
  const rawLim = Number(limit);
  const lim = (rawLim === 10 || rawLim === 30 || rawLim === 50) ? rawLim : 30;
  const list = Array.isArray(undoList) ? undoList.slice(-lim) : [];
  let rowsHtml = "";
  if (!list.length) {
    rowsHtml = '<div class="undo-history-empty">当前文档暂无可撤销历史记录</div>';
  } else {
    rowsHtml = '<div class="undo-history-list">';
    for (let i = list.length - 1; i >= 0; i--) {
      const item = list[i] || {};
      const stepBack = list.length - i;
      const lbl = item.label || "编辑导图";
      rowsHtml += '<button type="button" class="undo-history-item" data-undo-steps="' + stepBack + '">' +
        '<span class="undo-history-step">-' + stepBack + " 步</span>" +
        '<span class="undo-history-label">' + escHtml(lbl) + "</span>" +
        '<span class="undo-history-time">' + escHtml(formatHistoryTime(item.ts)) + "</span>" +
        "</button>";
    }
    rowsHtml += "</div>";
  }
  const btns = [
    { label: "调整步数上限", autoClose: false, onClick: () => { closeModal(); if (h.onOpenSettings) h.onOpenSettings(); } }
  ];
  if (list.length > 0) {
    btns.push({ label: "撤销最近 1 步", primary: true, onClick: () => { if (h.onUndoSteps) h.onUndoSteps(1); } });
  }
  btns.push({ label: "关闭" });
  const body = openModal("撤销历史记录（最近 " + lim + " 步）",
    '<div class="undo-history-meta">当前已记录 ' + list.length + " / " + lim + " 步 · 点击任意步骤即可一键回退至该操作之前</div>" + rowsHtml,
    btns
  );
  body.querySelectorAll("[data-undo-steps]").forEach((btn) => {
    btn.onclick = () => {
      const steps = Number(btn.getAttribute("data-undo-steps")) || 1;
      closeModal();
      if (h.onUndoSteps) h.onUndoSteps(steps);
    };
  });
}

MS.Modals = Object.assign(MS.Modals || {}, {
  openFirstLaunchModal, openStartupChoiceModal, openSettingsModal,
  openContactModal, openPasteChoiceModal, openVisioViewerModal, openUndoHistoryModal
});
