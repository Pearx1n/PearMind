/* Omnibox Search (No-Yank Input + Undoable Expand), Async Export, Silent Auto-Save & 50/50 Dual-Canvas Split */
import {
  el, state, hooks, activeEntry, activeDoc, invalidateDocIndex, setSelection,
  recordUndo, svgEl, getShapePath, showToast
} from "./state.js";
import {
  saveEntry, saveEntrySilent, guardUnsavedAction, isNativeMindPath, normalizeFilePathKey
} from "./doc-session.js";
import { openUnsavedConfirmModal, openExportModal, escHtml } from "./modals-core.js";
import { openVisioViewerModal } from "./modals-settings.js";
import { renderCanvas, panToNode } from "./renderer.js";
import { showFloatingBarForSelection } from "./floating-bar.js";
import { refreshFileSidebar } from "./file-sidebar.js";
import { svgIcon } from "./icons-svg.js";

const MS = (window.MS = window.MS || {});

const SETTING_SEARCH_ITEMS = [
  { tab: "general", ctrlId: "sg-theme", title: "界面主题外观（跟随系统 / 清新明亮 / 暗夜极光）", keys: "主题 深色 浅色 dark light theme system" },
  { tab: "general", ctrlId: "sg-density", title: "界面控件紧凑密度", keys: "紧凑 密度 density" },
  { tab: "general", ctrlId: "sg-window-zoom", title: "全局窗口缩放比例（80% ~ 150%）", keys: "窗口 缩放 比例 zoom scale 全局" },
  { tab: "general", ctrlId: "sg-ui-font-size", title: "软件页面界面字号（12px ~ 16px）", keys: "字号 界面字体 页面字体 大小 font size ui" },
  { tab: "general", ctrlId: "sg-undo-limit", title: "撤销历史显示与保留上限（10 / 30 / 50 步）", keys: "撤销 历史 步数 上限 undo history limit" },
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
  { tab: "ai_about", ctrlId: "sa-ai-en", title: "AI 智能大纲助手与 API 设置", keys: "ai 助手 模型 api" },
  { tab: "ai_about", ctrlId: "set-check-update", title: "检查软件更新与启动自动更新提醒", keys: "更新 升级 新版本 update upgrade check version" }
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
  if (cntEl) cntEl.textContent = state.searchMatches.length ? (state.searchMatches.length + " 个结果") : "0 / 0";
  if (listEl) {
    listEl.innerHTML = "";
    const showList = q && (state.searchMatches.length > 0 || state.settingSearchMatches.length > 0);
    listEl.classList.toggle("open", !!showList);
    state.searchMatches.slice(0, 12).forEach((m, i) => {
      const row = document.createElement("div");
      row.className = "search-res-item" + (state.searchIdx === i ? " active" : "");
      row.setAttribute("data-search-match-idx", String(i));
      row.innerHTML = '<span style="display:inline-flex;align-items:center;gap:6px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + svgIcon("node", 13) + '<span>' + escHtml(m.title) + '</span></span><span class="search-res-badge">节点定位</span>';
      row.onclick = () => jumpSearch(i);
      listEl.appendChild(row);
    });
    state.settingSearchMatches.slice(0, 8).forEach((s, idx) => {
      const row = document.createElement("div");
      row.className = "search-res-item";
      row.setAttribute("data-setting-idx", String(idx));
      row.innerHTML = '<span style="display:inline-flex;align-items:center;gap:6px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + svgIcon("settings", 13) + '<span>' + escHtml(s.title) + '</span></span><span class="search-res-badge">设置直达</span>';
      row.onclick = () => {
        closeSearchBar();
        if (hooks.openSettingsModalTo) hooks.openSettingsModalTo(s.tab, s.ctrlId);
      };
      listEl.appendChild(row);
    });
  }

  // Highlight first match softly without yanking viewport on every keystroke (F-7)
  if (!state.searchMatches.length) {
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
    const ancestors = (function findAnc(n, target, arr) {
      if (n.id === target) return arr;
      for (const c of (n.children || [])) {
        const res = findAnc(c, target, arr.concat([n]));
        if (res) return res;
      }
      return null;
    })(doc.root, hit.id, []);
    const collapsedAncs = (ancestors || []).filter((a) => !!a.collapsed);
    if (collapsedAncs.length) {
      recordUndo("搜索展开折叠分支");
      collapsedAncs.forEach((a) => { a.collapsed = false; });
      invalidateDocIndex(doc);
      expanded = true;
    }
  }
  state.searchHighlightId = hit.id;
  setSelection([hit.id], hit.id);
  const cntEl = el("search-count");
  if (cntEl) cntEl.textContent = (state.searchIdx + 1) + " / " + len;
  const listEl = el("search-results-list");
  if (listEl && typeof listEl.querySelectorAll === "function") {
    listEl.querySelectorAll("[data-search-match-idx]").forEach((row) => {
      const match = Number(row.getAttribute("data-search-match-idx")) === state.searchIdx;
      row.classList.toggle("active", match);
      if (match && typeof row.scrollIntoView === "function") {
        try { row.scrollIntoView({ block: "nearest" }); } catch (_) {}
      }
    });
  }
  if (hooks.renderAll) hooks.renderAll({ skipHostState: true, skipTabs: true });
  else renderCanvas({ skipHostState: true });
  showFloatingBarForSelection();
  if (state.viewMode === "outline" && typeof document.querySelector === "function") {
    const oRow = document.querySelector('[data-outline-row="' + hit.id + '"]');
    if (oRow && typeof oRow.scrollIntoView === "function") {
      try { oRow.scrollIntoView({ block: "nearest", behavior: "smooth" }); } catch (_) {}
    }
  } else {
    panToNode(hit.id, false);
  }
}

export function openVisioViewer(initialData) {
  const doc = activeDoc();
  let parsed = null;
  if (initialData) parsed = MS.Visio.parseVisioPackage(initialData);
  else if (doc) {
    const layout = hooks.lastLayout || MS.LayoutEngine.computeLayout(doc, state.settings.customLayouts, state.settings.customPalettes);
    const entries = MS.Visio.buildVsdxEntries(doc, layout);
    parsed = MS.Visio.parseVisioPackage({ format: "vsdx", name: (doc.root.title || "导图") + ".vsdx", isVisio: true, entries });
  }
  openVisioViewerModal({
    parsed: parsed || { fileName: "Visio 预览", pages: [] },
    isExternalFile: !!initialData,
    onPickVisioFile: async () => {
      const res = await MS.Host.request("visio.open");
      return res && !res.canceled ? res : null;
    },
    onExportCurrentVsdx: () => exportDocument("vsdx"),
    onImportToMindMap: (p, pgIdx) => {
      const imported = MS.Visio.toMindMapDoc(p, pgIdx);
      if (imported && hooks.openDocInTab) hooks.openDocInTab(imported, null, { importedFromVisio: true });
    }
  });
}

export async function openDocumentByPath(path) {
  if (!path) return false;
  const targetKey = normalizeFilePathKey(path);
  const existingIdx = (state.docs || []).findIndex((d) => d && d.path && normalizeFilePathKey(d.path) === targetKey);
  if (existingIdx >= 0) {
    if (hooks.switchDocTab) hooks.switchDocTab(existingIdx);
    return true;
  }
  const ok = await guardUnsavedAction(activeEntry());
  if (!ok) return false;
  try {
    const res = await MS.Host.request("file.openPath", { path });
    if (!res || res.canceled) return false;
    if (res.isVisio || /\.(vsdx|vdx)$/i.test(res.name || res.path || "")) {
      openVisioViewer(res.visioData || res);
      return true;
    }
    const ext = res.ext || ".mind";
    const doc = MS.IO.importByExtension(ext, res.content, res.name);
    if (doc && hooks.openDocInTab) {
      const nativePath = isNativeMindPath(res.path) ? res.path : null;
      const meta = nativePath ? null : { importedFromPath: res.path, importedFormat: ext };
      hooks.openDocInTab(doc, nativePath, meta);
      if (Array.isArray(res.recentFiles)) state.recentFiles = res.recentFiles;
      refreshFileSidebar();
      if (!nativePath) showToast("已导入「" + (res.name || "") + "」副本（请 Ctrl+S 另存为 .mind）");
      return true;
    }
  } catch (err) {
    showToast("打开文件失败：" + (err.message || err));
  }
  return false;
}

export async function openDocumentDialog() {
  try {
    const res = await MS.Host.request("file.open");
    if (!res || res.canceled) return;
    if (res.isVisio || /\.(vsdx|vdx)$/i.test(res.name || "")) {
      openVisioViewer(res.visioData || res);
      return;
    }
    const ext = res.ext || ".mind";
    const doc = MS.IO.importByExtension(ext, res.content, res.name);
    if (doc && hooks.openDocInTab) {
      const nativePath = isNativeMindPath(res.path) ? res.path : null;
      const meta = nativePath ? null : { importedFromPath: res.path, importedFormat: ext };
      hooks.openDocInTab(doc, nativePath, meta);
      if (Array.isArray(res.recentFiles)) state.recentFiles = res.recentFiles;
      refreshFileSidebar();
      if (!nativePath) showToast("已导入「" + (res.name || "") + "」副本（请 Ctrl+S 另存为 .mind）");
    }
  } catch (err) {
    showToast("打开文件失败：" + (err.message || err));
  }
}

export async function saveActiveSilent(targetEntry) {
  return saveEntrySilent(targetEntry);
}

export async function saveActiveDocument(forceSaveAs, targetEntry) {
  return saveEntry(targetEntry || activeEntry(), forceSaveAs);
}

export { saveEntry, saveEntrySilent, guardUnsavedAction };

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

export async function exportDocument(fmt) {
  const doc = activeDoc();
  if (!doc) return;
  const pill = el("export-progress-pill");
  const pillTxt = el("export-progress-text");
  const setStage = (txt) => {
    if (pill && pillTxt) {
      pillTxt.textContent = txt;
      pill.classList.add("open");
    }
  };
  setStage("正在准备导出 " + String(fmt || "").toUpperCase() + "...");
  try {
    await nextFrame();
    const layout = hooks.lastLayout || MS.LayoutEngine.computeLayout(doc, state.settings.customLayouts, state.settings.customPalettes);
    const title = (doc.root.title || doc.title || "PearMind").replace(/[\\/:*?"<>|]/g, "_");
    if (fmt === "pdf" || fmt === "pdf-portrait") {
      setStage("正在排版矢量 PDF...");
      const stage = el("print-stage");
      stage.innerHTML = MS.IO.buildStandaloneSvg(el("mindmap-svg"), layout.bounds, doc.customBackground || layout.palette.bg);
      await nextFrame();
      const res = await MS.Host.request("file.export", {
        format: "pdf",
        suggestedName: title,
        landscape: fmt !== "pdf-portrait"
      });
      stage.innerHTML = "";
      if (res && !res.canceled) showToast("已导出高清矢量 PDF 文档");
      return;
    }
    if (fmt === "vsdx") {
      setStage("正在打包 Visio (.vsdx) 结构...");
      await nextFrame();
      const entries = MS.Visio.buildVsdxEntries(doc, layout);
      const res = await MS.Host.request("file.export", { format: "vsdx", suggestedName: title, entries });
      if (res && !res.canceled) showToast("已导出 Visio (.vsdx) 文件");
      return;
    }
    if (fmt === "png" || fmt === "jpg") {
      setStage("正在离线光栅化 " + fmt.toUpperCase() + " 图像...");
      await nextFrame();
      const bg = doc.customBackground || layout.palette.bg;
      const svgMarkup = MS.IO.buildStandaloneSvg(el("mindmap-svg"), layout.bounds, bg);
      const mime = fmt === "jpg" ? "image/jpeg" : "image/png";
      const dataUrl = await MS.IO.svgToRasterDataUrl(svgMarkup, layout.bounds.width + 64, layout.bounds.height + 64, mime, bg);
      setStage("正在写入本地文件...");
      const res = await MS.Host.request("file.export", { format: fmt, suggestedName: title, dataUrl });
      if (res && !res.canceled) showToast("已导出 " + fmt.toUpperCase() + " 高清图");
      return;
    }
    setStage("正在转换 " + String(fmt || "").toUpperCase() + " 大纲...");
    await nextFrame();
    const builders = {
      svg: () => MS.IO.buildStandaloneSvg(el("mindmap-svg"), layout.bounds, doc.customBackground || layout.palette.bg),
      md: () => MS.IO.toMarkdown(doc),
      opml: () => MS.IO.toOpml(doc),
      mm: () => MS.IO.toFreeMind(doc),
      txt: () => MS.IO.toPlainText(doc),
      mind: () => MS.IO.toMindSpaceJson(doc)
    };
    const content = (builders[fmt] || builders.mind)();
    const res = await MS.Host.request("file.export", { format: fmt, suggestedName: title, content });
    if (res && !res.canceled) showToast("已导出 ." + fmt + " 文件");
  } finally {
    if (pill) pill.classList.remove("open");
  }
}

// Dual-Canvas 50/50 Side-by-Side Split Editing
const cmpView = { panX: 24, panY: 24, zoom: 0.72, docIdx: 0, fittedKey: "" };

function applyCompareTransform() {
  const vp = el("compare-viewport");
  if (vp) vp.setAttribute("transform", "translate(" + cmpView.panX + "," + cmpView.panY + ") scale(" + cmpView.zoom + ")");
}

export function renderComparePane(forceFit) {
  const pane = el("compare-pane");
  const ws = el("main-workspace");
  const mainStage = el("canvas-stage");
  if (!pane) return;
  pane.classList.toggle("open", !!state.compareOpen);
  if (ws) {
    ws.classList.toggle("compare-active", !!state.compareOpen);
    ws.classList.toggle("has-left-panel", !!state.fileSidebarOpen);
    ws.classList.toggle("has-right-panel", !!state.inspectorOpen);
    ws.classList.toggle("compare-swap", !!state.compareOpen && state.compareSide === "left");
  }
  if (mainStage) mainStage.classList.toggle("split-active", !!state.compareOpen);
  const cmpBtn = el("btn-compare");
  if (cmpBtn) cmpBtn.classList.toggle("active", !!state.compareOpen);
  if (!state.compareOpen || !state.docs.length) {
    cmpView.fittedKey = "";
    return;
  }

  const sel = el("compare-doc-select");
  if (cmpView.docIdx >= state.docs.length || cmpView.docIdx < 0) cmpView.docIdx = 0;
  state.compareDocIdx = cmpView.docIdx;
  if (sel) {
    sel.innerHTML = "";
    state.docs.forEach((d, idx) => {
      const suffix = idx === state.activeDocIdx ? " [当前编辑]" : "";
      const opt = new Option((idx + 1) + ". " + (d.doc.root.title || d.doc.title || "导图") + suffix, String(idx), false, idx === cmpView.docIdx);
      sel.appendChild(opt);
    });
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
    const g = svgEl("g", { "data-cmp-node-id": info.id, transform: "translate(" + info.x + "," + info.y + ")", style: "cursor:pointer;" });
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
  const fitKey = cmpView.docIdx + "|" + (entry.doc.id || "");
  if (forceFit || cmpView.fittedKey !== fitKey) {
    cmpView.fittedKey = fitKey;
    requestAnimationFrame(() => fitCompareView(layout));
  } else {
    applyCompareTransform();
  }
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
  if (state.compareOpen) {
    cmpView.docIdx = state.docs.length > 1 ? (state.activeDocIdx === 0 ? 1 : 0) : 0;
  } else {
    state.compareSide = "right";
  }
  renderComparePane();
}

export function setupCompareStage() {
  const st = el("compare-stage");
  const sel = el("compare-doc-select");
  if (sel) sel.onchange = (e) => { cmpView.docIdx = Number(e.target.value) || 0; renderComparePane(true); };
  if (el("btn-compare-close")) el("btn-compare-close").onclick = () => toggleComparePane(false);
  if (el("btn-compare-fit")) el("btn-compare-fit").onclick = () => renderComparePane(true);
  if (el("btn-compare-activate")) {
    el("btn-compare-activate").onclick = () => {
      if (hooks.activateDocFromSplit) hooks.activateDocFromSplit(cmpView.docIdx, null);
    };
  }
  if (!st) return;
  let dragging = false, moved = false, sx = 0, sy = 0, ox = 0, oy = 0, downNodeId = null;
  st.onpointerdown = (e) => {
    dragging = true; moved = false;
    sx = e.clientX; sy = e.clientY; ox = cmpView.panX; oy = cmpView.panY;
    const ng = e.target.closest("[data-cmp-node-id]");
    downNodeId = ng ? ng.getAttribute("data-cmp-node-id") : null;
  };
  window.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    if (Math.hypot(e.clientX - sx, e.clientY - sy) > 5) {
      moved = true;
      st.classList.add("panning");
    }
    if (moved) {
      cmpView.panX = ox + e.clientX - sx;
      cmpView.panY = oy + e.clientY - sy;
      applyCompareTransform();
    }
  });
  window.addEventListener("pointerup", () => {
    if (!dragging) return;
    dragging = false;
    st.classList.remove("panning");
    if (!moved && state.compareOpen && hooks.activateDocFromSplit) {
      hooks.activateDocFromSplit(cmpView.docIdx, downNodeId);
    }
    downNodeId = null;
  });
  st.onwheel = (e) => {
    e.preventDefault();
    cmpView.zoom = Math.max(0.15, Math.min(2.8, e.deltaY < 0 ? cmpView.zoom * 1.12 : cmpView.zoom / 1.12));
    applyCompareTransform();
  };
}

export function updatePerfBadge() {
  const badge = el("hud-perf-badge");
  const sc = state.scheduler || {};
  if (document.body && document.body.classList) {
    document.body.classList.toggle("perf-degraded", !!sc.effectiveDegraded);
  }
  if (!badge) return;
  const modeLabel = sc.mode === "performance" ? "性能" : (sc.mode === "powersave" ? "省电" : "均衡");
  badge.classList.toggle("degraded", !!sc.effectiveDegraded);
  if (sc.effectiveDegraded) {
    badge.textContent = "省流 · CPU " + Math.round(sc.cpuPercent || 0) + "%";
  } else {
    badge.textContent = modeLabel + " · " + (sc.activeWorkers || sc.logicalCores || 4) + "线程 · CPU " + Math.round(sc.cpuPercent || 0) + "%";
  }
}

export function closeAllDropdowns() {
  if (typeof document.querySelectorAll !== "function") return;
  document.querySelectorAll(".lg-dropdown.open").forEach((m) => m.classList.remove("open"));
  document.querySelectorAll("[aria-expanded='true']").forEach((b) => b.setAttribute("aria-expanded", "false"));
}

export function openDropdownAnchored(menuEl, triggerEl, preferAbove) {
  if (!menuEl || !triggerEl) return false;
  const wasOpen = menuEl.classList.contains("open");
  closeAllDropdowns();
  if (wasOpen) return false;
  menuEl.classList.add("open");
  triggerEl.setAttribute("aria-expanded", "true");
  const r = triggerEl.getBoundingClientRect();
  const mw = Math.max(menuEl.offsetWidth || 216, 180);
  const mh = Math.min(menuEl.offsetHeight || 280, window.innerHeight - 24);
  let left = Math.round(r.left);
  if (left + mw > window.innerWidth - 10) left = Math.round(r.right - mw);
  left = Math.max(10, Math.min(window.innerWidth - mw - 10, left));
  let top = preferAbove ? Math.round(r.top - mh - 10) : Math.round(r.bottom + 8);
  if (preferAbove && top < 10) top = Math.min(window.innerHeight - mh - 10, Math.round(r.bottom + 8));
  if (!preferAbove && top + mh > window.innerHeight - 10) top = Math.max(10, Math.round(r.top - mh - 8));
  menuEl.style.left = left + "px";
  menuEl.style.top = top + "px";
  menuEl.style.maxHeight = Math.max(140, window.innerHeight - 24) + "px";
  menuEl.style.overflowY = "auto";
  return true;
}

export function updateToolbarResponsiveLayout() {
  const ws = el("main-workspace");
  if (ws) {
    ws.classList.toggle("has-left-panel", !!state.fileSidebarOpen);
    ws.classList.toggle("has-right-panel", !!state.inspectorOpen);
  }
  const nav = el("main-toolbar");
  if (nav) {
    nav.classList.toggle("is-narrow", (window.innerWidth || 1280) < 980);
  }
}

export function setupToolbarMenus(onResizeExtra) {
  updateToolbarResponsiveLayout();
  window.addEventListener("resize", () => {
    closeAllDropdowns();
    updateToolbarResponsiveLayout();
    if (onResizeExtra) onResizeExtra();
  });

  const bindMenu = (triggerId, menuId, preferAbove) => {
    const trig = el(triggerId);
    const menu = el(menuId);
    if (!trig || !menu) return;
    trig.addEventListener("click", (e) => {
      e.stopPropagation();
      openDropdownAnchored(menu, trig, preferAbove);
    });
    menu.addEventListener("click", (e) => {
      if (e.target.closest(".lg-menu-item")) closeAllDropdowns();
    });
  };
  bindMenu("doc-menu-trigger", "doc-dropdown-menu", false);
  bindMenu("btn-top-more", "top-more-menu", false);
  bindMenu("dock-btn-more", "dock-more-menu", true);

  window.addEventListener("click", (e) => {
    if (!e.target.closest(".lg-dropdown") && !e.target.closest("#doc-menu-trigger") && !e.target.closest("#btn-top-more") && !e.target.closest("#dock-btn-more") && !e.target.closest("#dock-btn-palette")) {
      closeAllDropdowns();
    }
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeAllDropdowns();
  });
}
