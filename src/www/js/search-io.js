/* Omnibox Search (Nodes + Settings), File/Visio I/O, Silent Auto-Save, Export Spinner & Dual-Map Compare */
import {
  el, state, hooks, activeEntry, activeDoc, syncSelection, setSelection,
  recordUndo, resolveSvgPaint, svgEl, getShapePath, showToast
} from "./state.js";
import { closeModal, openUnsavedConfirmModal, openExportModal, escHtml } from "./modals-core.js";
import { openVisioViewerModal } from "./modals-settings.js";
import { renderCanvas, panToNode, fitToView } from "./renderer.js";
import { showFloatingBarForSelection } from "./floating-bar.js";
import { refreshFileSidebar } from "./file-sidebar.js";

const MS = (window.MS = window.MS || {});

const SETTING_SEARCH_ITEMS = [
  { tab: "general", ctrlId: "sg-theme", title: "界面主题外观（跟随系统 / 清新明亮 / 暗夜极光）", keys: "主题 深色 浅色 dark light theme system" },
  { tab: "general", ctrlId: "sg-density", title: "界面控件紧凑密度", keys: "紧凑 密度 density" },
  { tab: "general", ctrlId: "sg-layout", title: "新建导图默认布局", keys: "布局 脑图 逻辑 组织图 layout" },
  { tab: "general", ctrlId: "sg-palette", title: "新建导图默认配色方案", keys: "配色 主题色 palette" },
  { tab: "general", ctrlId: "sg-grid", title: "默认显示背景网格", keys: "网格 参考线 grid" },
  { tab: "general", ctrlId: "sg-minimap", title: "默认显示缩略小地图", keys: "小地图 缩略图 minimap" },
  { tab: "performance", ctrlId: "sp-autosave", title: "自动保存到本地 .mind（默认开启）", keys: "自动保存 autosave 保存" },
  { tab: "performance", ctrlId: "sp-perf-mode", title: "硬件负载调度模式（性能 / 均衡 / 省电）", keys: "调度 性能 cpu 内存 线程 负载均衡 scheduler" },
  { tab: "interaction", ctrlId: "si-wheel", title: "鼠标滚轮行为（缩放画布 / 平移视角）", keys: "滚轮 缩放 平移 wheel zoom" },
  { tab: "interaction", ctrlId: "si-overlap", title: "自动防节点重叠推挤", keys: "重叠 防碰撞 overlap" },
  { tab: "interaction", ctrlId: "si-guides", title: "拖动时显示对齐参考线", keys: "参考线 对齐 snap guides" },
  { tab: "animations", ctrlId: "sa-all", title: "全局流畅动效开关", keys: "动画 动效 animation" },
  { tab: "animations", ctrlId: "sa-wobble", title: "新建 / 粘贴节点弹性晃动动画", keys: "晃动动画 弹性 晃动 wobble 动效" },
  { tab: "typography", ctrlId: "st-global-font", title: "全局默认节点字体与本机字体库", keys: "字体 font typography" },
  { tab: "shortcuts", ctrlId: "sk-reset", title: "快捷键自定义与恢复默认 (Ctrl+/)", keys: "快捷键 shortcut key" },
  { tab: "ai_about", ctrlId: "sa-ai-en", title: "AI 智能大纲助手与 API 设置", keys: "ai 助手 模型 api" }
];

export function openSearchBar() {
  const bar = el("search-bar");
  const inp = el("search-input");
  if (!bar || !inp) return;
  bar.classList.add("open");
  inp.focus();
  inp.select();
  runSearch(inp.value);
}

export function closeSearchBar() {
  const bar = el("search-bar");
  if (bar) bar.classList.remove("open");
  state.searchHighlightId = null;
  renderCanvas({ skipHostState: true });
}

export function runSearch(query) {
  const doc = activeDoc();
  const q = String(query == null ? (el("search-input") ? el("search-input").value : "") : query).trim().toLowerCase();
  state.searchMatches = [];
  state.settingSearchMatches = [];
  state.searchIdx = -1;

  if (doc && q && state.searchScope !== "settings") {
    const walk = (n) => {
      const hay = ((n.title || "") + " " + (n.note || "")).toLowerCase();
      if (hay.indexOf(q) >= 0) state.searchMatches.push({ id: n.id, title: n.title || "", note: n.note || "" });
      (n.children || []).forEach(walk);
    };
    walk(doc.root);
  }
  if (q && state.searchScope !== "nodes") {
    state.settingSearchMatches = SETTING_SEARCH_ITEMS.filter((it) =>
      (it.title + " " + it.keys).toLowerCase().indexOf(q) >= 0
    );
  }

  const cntEl = el("search-count");
  const listEl = el("search-results-list");
  if (cntEl) cntEl.textContent = state.searchMatches.length ? ("1 / " + state.searchMatches.length) : "0 / 0";
  if (listEl) {
    listEl.innerHTML = "";
    const showList = q && (state.searchMatches.length > 0 || state.settingSearchMatches.length > 0);
    listEl.classList.toggle("open", !!showList);
    state.searchMatches.slice(0, 12).forEach((m, i) => {
      const row = document.createElement("div");
      row.className = "search-res-item" + (i === 0 ? " active" : "");
      row.innerHTML = '<span>🌿 ' + escHtml(m.title) + '</span><span class="search-res-badge">节点定位</span>';
      row.onclick = () => jumpSearch(i);
      listEl.appendChild(row);
    });
    state.settingSearchMatches.slice(0, 8).forEach((s, idx) => {
      const row = document.createElement("div");
      row.className = "search-res-item";
      row.setAttribute("data-setting-idx", String(idx));
      row.innerHTML = '<span>⚙️ ' + escHtml(s.title) + '</span><span class="search-res-badge">设置直达</span>';
      row.onclick = () => {
        closeSearchBar();
        if (hooks.openSettingsModalTo) hooks.openSettingsModalTo(s.tab, s.ctrlId);
      };
      listEl.appendChild(row);
    });
  }

  if (state.searchMatches.length) jumpSearch(0);
  else {
    state.searchHighlightId = null;
    renderCanvas({ skipHostState: true });
  }
}

export function jumpSearch(idx) {
  if (!state.searchMatches.length) {
    if (state.settingSearchMatches.length && hooks.openSettingsModalTo) {
      const s = state.settingSearchMatches[0];
      closeSearchBar();
      hooks.openSettingsModalTo(s.tab, s.ctrlId);
    }
    return;
  }
  const len = state.searchMatches.length;
  state.searchIdx = ((idx % len) + len) % len;
  const hit = state.searchMatches[state.searchIdx];
  const doc = activeDoc();
  let expanded = false;
  if (doc) {
    const ancestors = (MS.App && MS.App.state) ? (function findAnc(n, target, arr) {
      if (n.id === target) return arr;
      for (const c of (n.children || [])) {
        const res = findAnc(c, target, arr.concat([n]));
        if (res) return res;
      }
      return null;
    })(doc.root, hit.id, []) : null;
    (ancestors || []).forEach((a) => {
      if (a.collapsed) { a.collapsed = false; expanded = true; }
    });
  }
  state.searchHighlightId = hit.id;
  setSelection([hit.id], hit.id);
  const cntEl = el("search-count");
  if (cntEl) cntEl.textContent = (state.searchIdx + 1) + " / " + len;
  if (expanded && hooks.renderAll) hooks.renderAll();
  else renderCanvas({ skipHostState: true });
  showFloatingBarForSelection();
  panToNode(hit.id, false);
}

export function openVisioViewer(initialData) {
  const doc = activeDoc();
  let parsed = null;
  if (initialData) parsed = MS.Visio.parseVisioPackage(initialData);
  else if (doc) {
    const layout = hooks.lastLayout || MS.LayoutEngine.computeLayout(doc, state.settings.customLayouts, state.settings.customPalettes);
    const entries = MS.Visio.buildVsdxEntries(doc, layout);
    const xmlMap = {};
    entries.forEach((e) => {
      xmlMap[e.name] = typeof e.data === "string" ? e.data : new TextDecoder().decode(e.data);
    });
    parsed = MS.Visio.parseVisioPackage({ format: "vsdx", fileName: (doc.root.title || "导图") + ".vsdx", xmlEntries: xmlMap });
  }
  openVisioViewerModal({
    parsed: parsed || { fileName: "Visio 预览", pages: [] },
    onPickVisioFile: async () => {
      const res = await MS.Host.request("visio.open");
      return res && !res.canceled ? res : null;
    },
    onExportCurrentVsdx: () => exportDocument("vsdx"),
    onImportToMindMap: (p, pgIdx) => {
      const imported = MS.Visio.toMindMapDoc(p, pgIdx);
      if (imported && hooks.openDocInTab) hooks.openDocInTab(imported, null);
    }
  });
}

export async function openDocumentByPath(path) {
  if (!path) return false;
  const ok = await guardUnsavedAction(activeEntry());
  if (!ok) return false;
  try {
    const res = await MS.Host.request("file.openPath", { path });
    if (!res || res.canceled) return false;
    if (res.isVisio || /\.(vsdx|vdx)$/i.test(res.name || res.path || "")) {
      openVisioViewer(res.visioData || res);
      return true;
    }
    const doc = MS.IO.importByExtension(res.ext || ".mind", res.content, res.name);
    if (doc && hooks.openDocInTab) {
      hooks.openDocInTab(doc, res.path);
      if (Array.isArray(res.recentFiles)) state.recentFiles = res.recentFiles;
      refreshFileSidebar();
      return true;
    }
  } catch (err) {
    showToast("打开文件失败：" + (err.message || err));
  }
  return false;
}

export async function openDocumentDialog() {
  const res = await MS.Host.request("file.open");
  if (!res || res.canceled) return;
  if (res.isVisio || /\.(vsdx|vdx)$/i.test(res.name || "")) {
    openVisioViewer(res.visioData || res);
    return;
  }
  const doc = MS.IO.importByExtension(res.ext || ".mind", res.content, res.name);
  if (doc && hooks.openDocInTab) {
    hooks.openDocInTab(doc, res.path);
    if (Array.isArray(res.recentFiles)) state.recentFiles = res.recentFiles;
    refreshFileSidebar();
  }
}

export async function saveActiveSilent() {
  const entry = activeEntry();
  if (!entry || !entry.path || !entry.dirty || state.settings.autoSaveEnabled === false) return false;
  try {
    await MS.Host.request("file.saveSilent", {
      path: entry.path,
      content: MS.IO.toMindSpaceJson(entry.doc),
      title: entry.doc.root.title || entry.doc.title
    });
    entry.dirty = false;
    if (hooks.renderTabs) hooks.renderTabs();
    refreshFileSidebar();
    return true;
  } catch (_) {
    return false;
  }
}

export async function saveActiveDocument(forceSaveAs) {
  const entry = activeEntry();
  if (!entry) return false;
  const payload = {
    path: forceSaveAs ? "" : (entry.path || ""),
    suggestedName: (entry.doc.root.title || entry.doc.title || "未命名导图").replace(/[\\/:*?"<>|]/g, "_"),
    content: MS.IO.toMindSpaceJson(entry.doc),
    title: entry.doc.root.title || entry.doc.title
  };
  const cmd = forceSaveAs || !entry.path ? "file.saveAs" : "file.save";
  const res = await MS.Host.request(cmd, payload);
  if (res && !res.canceled && res.path) {
    entry.path = res.path;
    entry.dirty = false;
    if (Array.isArray(res.recentFiles)) state.recentFiles = res.recentFiles;
    if (hooks.renderTabs) hooks.renderTabs();
    if (hooks.onSaveState) hooks.onSaveState();
    refreshFileSidebar();
    showToast("已保存至 " + res.path.split(/[\\/]/).pop());
    return true;
  }
  return false;
}

export async function guardUnsavedAction(entry) {
  if (!entry || !entry.dirty) return true;
  const choice = await openUnsavedConfirmModal(entry.doc.root.title || entry.doc.title);
  if (choice === "discard") return true;
  if (choice === "save") return await saveActiveDocument(false);
  return false;
}

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

export async function exportDocument(fmt) {
  const doc = activeDoc();
  if (!doc) return;
  const pill = el("export-progress-pill");
  const pillTxt = el("export-progress-text");
  if (pill && pillTxt) {
    pillTxt.textContent = "正在准备导出 " + String(fmt || "").toUpperCase() + "...";
    pill.classList.add("open");
  }
  try {
    await nextFrame();
    const layout = hooks.lastLayout || MS.LayoutEngine.computeLayout(doc, state.settings.customLayouts, state.settings.customPalettes);
    const title = (doc.root.title || doc.title || "PearMind").replace(/[\\/:*?"<>|]/g, "_");
    if (fmt === "pdf") {
      const stage = el("print-stage");
      stage.innerHTML = MS.IO.buildStandaloneSvg(el("mindmap-svg"), layout.bounds, doc.customBackground || layout.palette.bg);
      if (pill) pill.classList.remove("open");
      window.print();
      return;
    }
    if (fmt === "vsdx") {
      const entries = MS.Visio.buildVsdxEntries(doc, layout);
      const res = await MS.Host.request("file.export", { format: "vsdx", suggestedName: title, entries });
      if (res && !res.canceled) showToast("已导出 Visio (.vsdx) 文件");
      return;
    }
    if (fmt === "png" || fmt === "jpg") {
      const bg = doc.customBackground || layout.palette.bg;
      const svgMarkup = MS.IO.buildStandaloneSvg(el("mindmap-svg"), layout.bounds, bg);
      const mime = fmt === "jpg" ? "image/jpeg" : "image/png";
      const dataUrl = await MS.IO.svgToRasterDataUrl(svgMarkup, layout.bounds.width + 64, layout.bounds.height + 64, mime, bg);
      const res = await MS.Host.request("file.export", { format: fmt, suggestedName: title, dataUrl });
      if (res && !res.canceled) showToast("已导出 " + fmt.toUpperCase() + " 高清图");
      return;
    }
    const contentMap = {
      svg: MS.IO.buildStandaloneSvg(el("mindmap-svg"), layout.bounds, doc.customBackground || layout.palette.bg),
      md: MS.IO.toMarkdown(doc),
      opml: MS.IO.toOpml(doc),
      mm: MS.IO.toFreeMind(doc),
      txt: MS.IO.toPlainText(doc),
      mind: MS.IO.toMindSpaceJson(doc)
    };
    const content = contentMap[fmt] || MS.IO.toMindSpaceJson(doc);
    const res = await MS.Host.request("file.export", { format: fmt, suggestedName: title, content });
    if (res && !res.canceled) showToast("已导出 ." + fmt + " 文件");
  } finally {
    if (pill) pill.classList.remove("open");
  }
}

// Dual-Map Side-by-Side Compare View
const cmpView = { panX: 24, panY: 24, zoom: 0.72, docIdx: 0 };

function applyCompareTransform() {
  const vp = el("compare-viewport");
  if (vp) vp.setAttribute("transform", "translate(" + cmpView.panX + "," + cmpView.panY + ") scale(" + cmpView.zoom + ")");
}

export function renderComparePane() {
  const pane = el("compare-pane");
  if (!pane) return;
  pane.classList.toggle("open", !!state.compareOpen);
  const cmpBtn = el("btn-compare");
  if (cmpBtn) cmpBtn.classList.toggle("active", !!state.compareOpen);
  if (!state.compareOpen || !state.docs.length) return;

  const sel = el("compare-doc-select");
  if (sel) {
    sel.innerHTML = "";
    state.docs.forEach((d, idx) => {
      const opt = new Option((idx + 1) + ". " + (d.doc.root.title || d.doc.title || "导图"), String(idx), false, idx === cmpView.docIdx);
      sel.appendChild(opt);
    });
    if (cmpView.docIdx >= state.docs.length) cmpView.docIdx = 0;
  }
  const entry = state.docs[cmpView.docIdx] || state.docs[0];
  const cmpSvg = el("compare-svg");
  if (!entry || !cmpSvg) return;
  const layout = MS.LayoutEngine.computeLayout(entry.doc, state.settings.customLayouts, state.settings.customPalettes);
  el("compare-stage").style.background = entry.doc.customBackground || layout.palette.bg;

  const vp = el("compare-viewport");
  vp.innerHTML = "";
  const frag = document.createDocumentFragment();
  layout.edges.forEach((e) => {
    if (!e.hidden && e.d) frag.appendChild(svgEl("path", { d: e.taperedPath || e.d, fill: e.taperedPath ? e.color : "none", stroke: e.taperedPath ? "none" : e.color, "stroke-width": e.strokeWidth }));
  });
  layout.nodes.forEach((info) => {
    const g = svgEl("g", { transform: "translate(" + info.x + "," + info.y + ")" });
    const st = info.node.style || {};
    const fill = st.fill || (info.depth === 0 ? layout.palette.rootFill : layout.palette.nodeFill);
    const stroke = st.border || (info.depth === 0 ? layout.palette.rootFill : info.branchColor);
    const tc = st.textColor || (info.depth === 0 ? layout.palette.rootText : layout.palette.nodeText);
    if (info.shape === "hexagon") g.appendChild(svgEl("path", { d: getShapePath(0, 0, info.w, info.h, "hexagon"), fill, stroke, "stroke-width": 1.4 }));
    else g.appendChild(svgEl("rect", { x: 0, y: 0, width: info.w, height: info.h, rx: info.shape === "pill" ? info.h / 2 : 9, fill, stroke, "stroke-width": 1.4 }));
    const t = svgEl("text", { x: info.w / 2, y: info.h / 2 + 4, "text-anchor": "middle", "font-size": info.m.fontSize, fill: tc });
    t.textContent = info.node.title || "";
    g.appendChild(t);
    frag.appendChild(g);
  });
  vp.appendChild(frag);
  fitCompareView(layout);
}

function fitCompareView(layout) {
  const st = el("compare-stage");
  if (!st || !layout) return;
  const r = st.getBoundingClientRect();
  if (r.width < 30) return;
  const b = layout.bounds;
  cmpView.zoom = Math.max(0.2, Math.min(1.2, Math.min((r.width - 28) / b.width, (r.height - 28) / b.height)));
  cmpView.panX = r.width / 2 - (b.minX + b.width / 2) * cmpView.zoom;
  cmpView.panY = r.height / 2 - (b.minY + b.height / 2) * cmpView.zoom;
  applyCompareTransform();
}

export function toggleComparePane(force) {
  state.compareOpen = typeof force === "boolean" ? force : !state.compareOpen;
  if (state.compareOpen && state.docs.length > 1) {
    cmpView.docIdx = state.activeDocIdx === 0 ? 1 : 0;
  }
  renderComparePane();
}

export function setupCompareStage() {
  const st = el("compare-stage");
  const sel = el("compare-doc-select");
  if (sel) sel.onchange = (e) => { cmpView.docIdx = Number(e.target.value) || 0; renderComparePane(); };
  if (el("btn-compare-close")) el("btn-compare-close").onclick = () => toggleComparePane(false);
  if (el("btn-compare-fit")) el("btn-compare-fit").onclick = () => renderComparePane();
  if (!st) return;
  let dragging = false, sx = 0, sy = 0, ox = 0, oy = 0;
  st.onpointerdown = (e) => { dragging = true; sx = e.clientX; sy = e.clientY; ox = cmpView.panX; oy = cmpView.panY; };
  window.addEventListener("pointermove", (e) => { if (!dragging) return; cmpView.panX = ox + e.clientX - sx; cmpView.panY = oy + e.clientY - sy; applyCompareTransform(); });
  window.addEventListener("pointerup", () => { dragging = false; });
  st.onwheel = (e) => {
    e.preventDefault();
    cmpView.zoom = Math.max(0.15, Math.min(2.8, e.deltaY < 0 ? cmpView.zoom * 1.12 : cmpView.zoom / 1.12));
    applyCompareTransform();
  };
}

export function updatePerfBadge() {
  const badge = el("hud-perf-badge");
  if (!badge) return;
  const sc = state.scheduler || {};
  const modeLabel = sc.mode === "performance" ? "性能" : (sc.mode === "powersave" ? "省电" : "均衡");
  badge.classList.toggle("degraded", !!sc.effectiveDegraded);
  if (sc.effectiveDegraded) {
    badge.textContent = "🔥 高载省流 · CPU " + Math.round(sc.cpuPercent || 0) + "% (" + (sc.activeWorkers || 1) + "核)";
  } else {
    badge.textContent = "⚡ " + modeLabel + " · " + (sc.activeWorkers || sc.logicalCores || 4) + "线程 · CPU " + Math.round(sc.cpuPercent || 0) + "%";
  }
}
