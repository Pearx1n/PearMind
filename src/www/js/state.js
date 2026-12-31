/* Central Application State, Host IPC, Undo Stack (>=50), 1s Debounced Auto-Save & State Cache */
const MS = (window.MS = window.MS || {});
const pending = {};
const eventListeners = {};
let msgSeq = 1;
export const isTauriHost = !!(window.__TAURI__ && window.__TAURI__.core && typeof window.__TAURI__.core.invoke === "function");
export const isWebViewHost = isTauriHost || !!(window.chrome && window.chrome.webview);

function ipcToTauriCmd(type) {
  return String(type || "").replace(/\./g, "_").replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase();
}

export function el(id) { return document.getElementById(id); }

export const Host = {
  request(type, payload) {
    if (isTauriHost) {
      return window.__TAURI__.core.invoke(ipcToTauriCmd(type), { payload: payload || {} });
    }
    if (!isWebViewHost) {
      return Promise.resolve({ appVersion: "web-preview", settings: {}, recentFiles: [] });
    }
    return new Promise((resolve, reject) => {
      const id = "m-" + (msgSeq++);
      pending[id] = { resolve, reject };
      window.chrome.webview.postMessage({ id, type, payload: payload || {} });
    });
  },
  send(type, payload) {
    if (isTauriHost) {
      window.__TAURI__.core.invoke(ipcToTauriCmd(type), { payload: payload || {} }).catch(() => {});
      return;
    }
    if (!isTauriHost && window.chrome && window.chrome.webview) {
      window.chrome.webview.postMessage({ type, payload: payload || {} });
    }
  },
  on(type, fn) {
    const evName = String(type || "").replace(/\./g, ":");
    eventListeners[type] = fn;
    eventListeners[evName] = fn;
    if (isTauriHost && window.__TAURI__.event && typeof window.__TAURI__.event.listen === "function") {
      window.__TAURI__.event.listen(evName, (ev) => {
        if (eventListeners[evName]) eventListeners[evName]((ev && ev.payload) || {});
      });
    }
  },
  pickImage() {
    if (isWebViewHost) return Host.request("image.pick", {});
    return new Promise((resolve) => {
      const inp = document.createElement("input");
      inp.type = "file";
      inp.accept = "image/*";
      inp.onchange = () => {
        const f = inp.files && inp.files[0];
        if (!f) { resolve({ canceled: true }); return; }
        const r = new FileReader();
        r.onload = () => resolve({ dataUrl: r.result, name: f.name });
        r.readAsDataURL(f);
      };
      inp.click();
    });
  }
};
MS.Host = Host;

if (!isTauriHost && window.chrome && window.chrome.webview) {
  window.chrome.webview.addEventListener("message", (ev) => {
    const msg = ev.data;
    if (!msg) return;
    if (msg.type === "host.reply" && msg.id && pending[msg.id]) {
      const p = pending[msg.id];
      delete pending[msg.id];
      if (msg.ok) p.resolve(msg.data);
      else p.reject(new Error(msg.error || "Host error"));
      return;
    }
    if (msg.type && eventListeners[msg.type]) {
      eventListeners[msg.type](msg.payload || {});
    }
  });
}

export const DEFAULT_SHORTCUTS = {
  addChild: "Tab",
  addSibling: "Enter",
  editNode: "Space",
  deleteNode: "Delete",
  selectAll: "Ctrl+A",
  copy: "Ctrl+C",
  cut: "Ctrl+X",
  paste: "Ctrl+V",
  duplicate: "Ctrl+D",
  commandPaste: "Ctrl+Shift+V",
  toolSelect: "V",
  toolPan: "H",
  undo: "Ctrl+Z",
  redo: "Ctrl+Y",
  save: "Ctrl+S",
  open: "Ctrl+O",
  newDoc: "Ctrl+N",
  search: "Ctrl+F",
  focusMode: "F",
  fitView: "Ctrl+0",
  shortcutsHelp: "Ctrl+/",
  toggleCollapse: "Alt+/",
  toggleTask: "Ctrl+T"
};

export const SHORTCUT_LABELS = {
  addChild: "插入子节点",
  addSibling: "插入同级节点",
  editNode: "编辑当前节点文本",
  deleteNode: "删除选中节点",
  selectAll: "全选所有节点",
  copy: "复制选中节点/分支",
  cut: "剪切选中节点/分支",
  paste: "粘贴节点/文本/图片",
  duplicate: "就地克隆选中副本",
  commandPaste: "粘贴思维导图大纲命令",
  toolSelect: "切换到框选多选工具",
  toolPan: "切换到抓手平移工具",
  undo: "撤销操作",
  redo: "重做操作",
  save: "保存思维导图",
  open: "打开 / 导入文件",
  newDoc: "新建思维导图",
  search: "全局搜索（定位与设置）",
  focusMode: "切换聚焦演示模式",
  fitView: "适应画布大小",
  shortcutsHelp: "打开快捷键一览面板",
  toggleCollapse: "展开 / 折叠分支",
  toggleTask: "切换任务复选框"
};

export const PEAR_FRESH_SWATCHES = [
  { name: "天空蓝", value: "#3987F9" },
  { name: "薰衣草紫", value: "#9A60ED" },
  { name: "薄荷绿", value: "#13B480" },
  { name: "杏橙色", value: "#F78C37" },
  { name: "玫瑰粉", value: "#ED597B" },
  { name: "青蓝色", value: "#35AECB" },
  { name: "石墨黑", value: "#1D1D1F" },
  { name: "纯净白", value: "#FFFFFF" }
];

export const DOPAMINE_FILL_SWATCHES = [
  { name: "多巴胺玫红", value: "#FF5D8F" },
  { name: "活力维C橙", value: "#FF7A00" },
  { name: "明媚柠檬黄", value: "#FFD60A" },
  { name: "清新薄荷青", value: "#2EC4B6" },
  { name: "梨想翠绿", value: "#16A34A" },
  { name: "晴空电光蓝", value: "#00BBF9" },
  { name: "多巴胺宝蓝", value: "#4361EE" },
  { name: "梦幻星云紫", value: "#8338EC" },
  { name: "莓果洋红", value: "#FF006E" },
  { name: "青柠苹果绿", value: "#AACC00" },
  { name: "樱花轻粉", value: "#FFE5EC" },
  { name: "奶油暖黄", value: "#FFF3B0" },
  { name: "冰镇薄荷露", value: "#DCFCE7" },
  { name: "云端雾蓝", value: "#E0E7FF" }
];

export const NODE_GRADIENT_PRESETS = [
  { name: "鲜梨青柠", value: "linear-gradient(135deg, #22C55E, #A3E635)" },
  { name: "蜜桃粉橘", value: "linear-gradient(135deg, #FF5D8F, #FF9E00)" },
  { name: "晴空电紫", value: "linear-gradient(135deg, #00BBF9, #8338EC)" },
  { name: "霓虹撞色", value: "linear-gradient(135deg, #FF006E, #3A86FF)" },
  { name: "薄荷冰川", value: "linear-gradient(135deg, #2EC4B6, #80ED99)" },
  { name: "落日柑橘", value: "linear-gradient(135deg, #FF7A00, #FFD60A)" },
  { name: "草莓奶霜", value: "linear-gradient(135deg, #FB7185, #F9A8D4)" },
  { name: "海盐蓝莓", value: "linear-gradient(135deg, #60A5FA, #A78BFA)" },
  { name: "极光翡翠", value: "linear-gradient(135deg, #06D6A0, #118AB2)" },
  { name: "焦糖琥珀", value: "linear-gradient(135deg, #F59E0B, #EF4444)" },
  { name: "深海极夜", value: "linear-gradient(135deg, #1E293B, #4338CA)" },
  { name: "森林墨绿", value: "linear-gradient(135deg, #14532D, #16A34A)" }
];

export const TEXT_COLOR_SWATCHES = [
  "#163020", "#FFFFFF", "#16A34A", "#15803D", "#64748B",
  "#D97706", "#EF4444", "#0D9488", "#84CC16", "#334155"
];

export const BORDER_COLOR_SWATCHES = [
  "transparent", "#BBE7C6", "#16A34A", "#84CC16", "#0D9488",
  "#64748B", "#D97706", "#EF4444", "#163020", "#CBD5E1"
];

export const state = {
  appVersion: "3.0.0",
  updateInfo: null,
  bootStartMs: performance.now(),
  bootElapsedMs: 0,
  docs: [],
  activeDocIdx: 0,
  selectedId: null,
  selectedIds: [],
  floatingBarVisible: false,
  floatingBarOpen: false,
  isDraggingNode: false,
  draggingTopIds: [],
  toolMode: "select",
  editingNodeId: null,
  justCreatedIds: {},
  internalClipboard: null,
  viewMode: "mind",
  inspTab: "style",
  layoutCatFilter: "全部",
  layoutSearchFilter: "",
  paletteCatFilter: "全部",
  focusMode: false,
  autoFollow: true,
  showMinimap: false,
  inspectorOpen: false,
  fileSidebarOpen: false,
  compareOpen: false,
  compareDocIdx: 0,
  compareSide: "right",
  currentFolder: "",
  pinnedFolders: [],
  folderFiles: [],
  panX: 0,
  panY: 0,
  zoom: 1,
  assocSourceId: null,
  searchMatches: [],
  searchIdx: -1,
  searchScope: "all",
  searchHighlightId: null,
  settingSearchMatches: [],
  recentFiles: [],
  systemDark: false,
  localState: {},
  hasStateFile: false,
  changelogSection: "",
  scheduler: {
    mode: "balanced",
    logicalCores: 4,
    activeWorkers: 4,
    targetWorkers: 4,
    cpuPercent: 0,
    memPercent: 0,
    appRssMb: 0,
    appPeakRssMb: 0,
    degraded: false,
    effectiveDegraded: false,
    pendingDegraded: false,
    logs: []
  },
  settings: {
    uiThemeMode: "system",
    uiDensity: "normal",
    uiFontSize: 14,
    windowZoomPercent: 100,
    undoHistoryLimit: 30,
    defaultLayoutId: "classic-bezier",
    defaultPaletteId: "fresh-pear",
    defaultShowGrid: true,
    defaultShowMinimap: false,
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
    customLayouts: [],
    customPalettes: [],
    pinnedFolders: [],
    favoriteFiles: [],
    fileTags: {},
    autoCheckUpdates: true,
    skippedUpdateVersion: "",
    lastUpdateCheckTs: 0,
    shortcuts: Object.assign({}, DEFAULT_SHORTCUTS)
  }
};

export const hooks = {
  lastLayout: null,
  toastTimer: null,
  justCreatedTimer: null,
  autoSaveTimer: null,
  stateSyncTimer: null,
  closeActivePopovers: null,
  renderAll: () => {},
  renderCanvas: () => {},
  renderOutline: () => {},
  renderInspector: () => {},
  updateFloatingBar: () => {},
  onSaveSilent: async () => false,
  onSaveState: () => {},
  onUndoRedoChanged: () => {}
};

export function activeEntry() { return state.docs[state.activeDocIdx]; }
export function activeDoc() { const e = activeEntry(); return e ? e.doc : null; }
export function cloneDoc(doc) { return JSON.parse(JSON.stringify(doc)); }

const docIndexCache = new WeakMap();

export function invalidateDocIndex(doc) {
  if (!doc || typeof doc !== "object") return;
  doc._structVer = (doc._structVer || 0) + 1;
  docIndexCache.delete(doc);
}

function buildDocIndex(doc) {
  const map = new Map();
  if (!doc || !doc.root) return map;
  const stack = [{ node: doc.root, parent: null, depth: 0, isSummary: false }];
  while (stack.length) {
    const item = stack.pop();
    const { node, depth } = item;
    if (!node || !node.id) continue;
    if (!map.has(node.id)) map.set(node.id, item);
    if (!item.isSummary && Array.isArray(node.children)) {
      for (let i = node.children.length - 1; i >= 0; i--) {
        stack.push({ node: node.children[i], parent: node, depth: depth + 1, isSummary: false });
      }
    }
  }
  const sums = doc.summaries || [];
  for (let i = 0; i < sums.length; i++) {
    const s = sums[i];
    if (s && s.summaryNode && s.summaryNode.id && !map.has(s.summaryNode.id)) {
      map.set(s.summaryNode.id, { node: s.summaryNode, parent: null, depth: 1, isSummary: true });
    }
  }
  return map;
}

export function getDocIndex(doc) {
  if (!doc || !doc.root) return new Map();
  const ver = doc._structVer || 0;
  const rootChildrenLen = Array.isArray(doc.root.children) ? doc.root.children.length : 0;
  const sumLen = Array.isArray(doc.summaries) ? doc.summaries.length : 0;
  const cached = docIndexCache.get(doc);
  if (
    cached &&
    cached.rootRef === doc.root &&
    cached.structVer === ver &&
    cached.rootChildrenLen === rootChildrenLen &&
    cached.sumLen === sumLen
  ) {
    return cached.map;
  }
  const map = buildDocIndex(doc);
  docIndexCache.set(doc, { rootRef: doc.root, structVer: ver, rootChildrenLen, sumLen, map });
  return map;
}

function cloneNodeLight(n) {
  if (!n || typeof n !== "object") return n;
  const copy = Object.assign({}, n);
  if (n.style) copy.style = Object.assign({}, n.style);
  if (n.task) copy.task = Object.assign({}, n.task);
  if (n.leadIcon) copy.leadIcon = Object.assign({}, n.leadIcon);
  if (n.layoutOverride) copy.layoutOverride = Object.assign({}, n.layoutOverride);
  if (n.colorOverride) copy.colorOverride = Object.assign({}, n.colorOverride);
  if (n.manualPos) copy.manualPos = Object.assign({}, n.manualPos);
  if (Array.isArray(n.stickers)) copy.stickers = n.stickers.slice();
  if (n.image) copy.image = Object.assign({}, n.image);
  if (n.drawing) copy.drawing = Object.assign({}, n.drawing);
  copy.children = Array.isArray(n.children) ? n.children.map(cloneNodeLight) : [];
  return copy;
}

export function cloneDocLight(doc) {
  if (!doc || typeof doc !== "object") return doc;
  const copy = Object.assign({}, doc);
  if (doc.layoutOverrides) copy.layoutOverrides = Object.assign({}, doc.layoutOverrides);
  if (doc.root) copy.root = cloneNodeLight(doc.root);
  if (Array.isArray(doc.associations)) copy.associations = doc.associations.map((a) => Object.assign({}, a));
  if (Array.isArray(doc.summaries)) {
    copy.summaries = doc.summaries.map((s) => {
      const sc = Object.assign({}, s);
      if (s.summaryNode) sc.summaryNode = cloneNodeLight(s.summaryNode);
      return sc;
    });
  }
  return copy;
}

export function showToast(msg) {
  const t = el("toast");
  if (!t) return;
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(hooks.toastTimer);
  hooks.toastTimer = setTimeout(() => t.classList.remove("show"), 2200);
}

export function findNodeAndParent(root, id, parent, depth = 0) {
  if (!root) return null;
  if (root.id === id) return { node: root, parent: parent || null, depth };
  if (root.children) {
    for (let i = 0; i < root.children.length; i++) {
      const res = findNodeAndParent(root.children[i], id, root, depth + 1);
      if (res) return res;
    }
  }
  return null;
}

export function findNodeInDoc(doc, id) {
  if (!doc || !id) return null;
  return getDocIndex(doc).get(id) || null;
}

export function countDocNodes(root) {
  if (!root) return 0;
  let c = 1;
  const ch = root.children || [];
  for (let i = 0; i < ch.length; i++) c += countDocNodes(ch[i]);
  return c;
}

export function findAncestors(root, targetId, path) {
  if (!root) return null;
  if (root.id === targetId) return path;
  if (root.children) {
    for (let i = 0; i < root.children.length; i++) {
      const found = findAncestors(root.children[i], targetId, path.concat([root]));
      if (found) return found;
    }
  }
  return null;
}

export function isDescendant(root, ancId, targetId) {
  const anc = findNodeAndParent(root, ancId);
  return anc ? !!findNodeAndParent(anc.node, targetId) : false;
}

export function getUndoLimit() {
  const raw = Number(state.settings && state.settings.undoHistoryLimit);
  return (raw === 10 || raw === 30 || raw === 50) ? raw : 30;
}

export function trimUndoStacks(limit) {
  const raw = Number(limit);
  const max = (raw === 10 || raw === 30 || raw === 50) ? raw : getUndoLimit();
  (state.docs || []).forEach((d) => {
    if (d && Array.isArray(d.undo) && d.undo.length > max) {
      d.undo.splice(0, d.undo.length - max);
    }
  });
  updateUndoStatusLabel();
}

export function updateUndoStatusLabel() {
  const entry = activeEntry();
  const pill = el("undo-status-label");
  if (!pill) return;
  const limit = getUndoLimit();
  const count = (entry && entry.undo && entry.undo.length) || 0;
  if (count > 0) {
    const top = entry.undo[count - 1];
    const lbl = (top && top.label) || "上一步修改";
    pill.textContent = count + "/" + limit;
    pill.title = "可撤销：" + lbl + "（共 " + count + "/" + limit + " 步，点击查看历史）";
    pill.classList.add("has-undo");
  } else {
    pill.textContent = "0/" + limit;
    pill.title = "撤销历史记录（上限 " + limit + " 步，点击查看）";
    pill.classList.remove("has-undo");
  }
  const btnUndo = el("btn-undo");
  const btnRedo = el("btn-redo");
  if (btnUndo) btnUndo.disabled = count === 0;
  if (btnRedo) btnRedo.disabled = !(entry && entry.redo && entry.redo.length > 0);
}

export function scheduleAutoSave(targetEntry) {
  const target = targetEntry || activeEntry();
  if (target && target._autoSaveTimer) {
    clearTimeout(target._autoSaveTimer);
    target._autoSaveTimer = null;
  } else {
    clearTimeout(hooks.autoSaveTimer);
  }
  clearTimeout(hooks.stateSyncTimer);
  hooks.stateSyncTimer = setTimeout(() => { hooks.onSaveState(); }, 400);
  if (state.settings.autoSaveEnabled === false) return;
  const timerId = setTimeout(() => {
    if (target && target._autoSaveTimer === timerId) target._autoSaveTimer = null;
    if (hooks.autoSaveTimer === timerId) hooks.autoSaveTimer = null;
    hooks.onSaveSilent(target);
  }, 1000);
  if (target) target._autoSaveTimer = timerId;
  hooks.autoSaveTimer = timerId;
}

export function recordUndo(actionLabel) {
  const entry = activeEntry();
  if (!entry) return;
  invalidateDocIndex(entry.doc);
  const maxUndo = getUndoLimit();
  entry.undo.push({ label: actionLabel || "编辑导图", snapshot: cloneDocLight(entry.doc), ts: Date.now() });
  while (entry.undo.length > maxUndo) entry.undo.shift();
  entry.redo = [];
  entry.revision = Math.max(entry.revision || 0, entry.savedRevision || 0) + 1;
  entry.dirty = true;
  updateUndoStatusLabel();
  scheduleAutoSave(entry);
}

export function undoSteps(count) {
  const entry = activeEntry();
  const n = Math.max(0, Math.min(Math.floor(Number(count) || 0), (entry && entry.undo.length) || 0));
  if (!entry || n <= 0) return 0;
  let lastLabel = "编辑导图";
  for (let i = 0; i < n; i++) {
    const item = entry.undo.pop();
    const prevDoc = item && item.snapshot ? item.snapshot : item;
    lastLabel = (item && item.label) || "编辑导图";
    entry.redo.push({ label: lastLabel, snapshot: cloneDocLight(entry.doc), ts: Date.now() });
    entry.doc = prevDoc;
  }
  invalidateDocIndex(entry.doc);
  entry.revision = Math.max(entry.revision || 0, entry.savedRevision || 0) + 1;
  entry.dirty = true;
  syncSelection(entry.doc);
  hooks.renderAll();
  scheduleAutoSave(entry);
  showToast(n === 1 ? ("已撤销：" + lastLabel) : ("已连续撤销 " + n + " 步（回退至「" + lastLabel + "」前）"));
  return n;
}

export function undo() {
  return undoSteps(1) > 0;
}

export function redo() {
  const entry = activeEntry();
  if (!entry || !entry.redo.length) return false;
  const item = entry.redo.pop();
  const nextDoc = item && item.snapshot ? item.snapshot : item;
  const label = (item && item.label) || "编辑导图";
  entry.undo.push({ label, snapshot: cloneDocLight(entry.doc), ts: Date.now() });
  const maxUndo = getUndoLimit();
  while (entry.undo.length > maxUndo) entry.undo.shift();
  entry.doc = nextDoc;
  invalidateDocIndex(entry.doc);
  entry.revision = Math.max(entry.revision || 0, entry.savedRevision || 0) + 1;
  entry.dirty = true;
  syncSelection(entry.doc);
  hooks.renderAll();
  scheduleAutoSave(entry);
  showToast("已重做：" + label);
  return true;
}

export function updateSelectionHud() {
  const badge = el("hud-selection-count");
  if (!badge) return;
  const c = state.selectedIds.length;
  badge.textContent = "已选 " + c;
  badge.classList.toggle("show", c > 1);
}

export function syncSelection(doc) {
  const d = doc || activeDoc();
  if (!d || !d.root) {
    state.selectedId = null;
    state.selectedIds = [];
    return;
  }
  const valid = [];
  const seen = {};
  (state.selectedIds || []).forEach((id) => {
    if (id && !seen[id] && findNodeInDoc(d, id)) {
      seen[id] = true;
      valid.push(id);
    }
  });
  if (!valid.length) {
    const fb = (state.selectedId && findNodeInDoc(d, state.selectedId)) ? state.selectedId : d.root.id;
    valid.push(fb);
  }
  state.selectedIds = valid;
  state.selectedId = valid.indexOf(state.selectedId) >= 0 ? state.selectedId : valid[0];
  updateSelectionHud();
}

export function setSelection(ids, primaryId) {
  const d = activeDoc();
  if (!d || !d.root) return;
  const valid = [];
  const seen = {};
  (Array.isArray(ids) ? ids : []).forEach((id) => {
    if (id && !seen[id] && findNodeInDoc(d, id)) {
      seen[id] = true;
      valid.push(id);
    }
  });
  if (!valid.length) valid.push(d.root.id);
  state.selectedIds = valid;
  state.selectedId = (primaryId && valid.indexOf(primaryId) >= 0) ? primaryId : valid[0];
  updateSelectionHud();
}

export function getSelectedNodes() {
  const doc = activeDoc();
  if (!doc) return [];
  const out = [];
  state.selectedIds.forEach((id) => {
    const res = findNodeInDoc(doc, id);
    if (res) out.push(res.node);
  });
  if (!out.length && doc.root) out.push(doc.root);
  return out;
}

export function getTopLevelSelectedIds(doc, ids) {
  const set = {};
  (ids || []).forEach((id) => { if (id) set[id] = true; });
  return Object.keys(set).filter((id) => {
    const ancs = findAncestors(doc.root, id, []) || [];
    return !ancs.some((a) => set[a.id]);
  });
}

export function setToolMode(mode) {
  state.toolMode = mode === "pan" ? "pan" : "select";
  const svg = el("mindmap-svg");
  if (svg) svg.classList.toggle("tool-pan", state.toolMode === "pan");
  const bs = el("btn-tool-select");
  const bp = el("btn-tool-pan");
  if (bs) bs.classList.toggle("active", state.toolMode === "select");
  if (bp) bp.classList.toggle("active", state.toolMode === "pan");
}

export function resolveUiDark(palette) {
  const mode = state.settings.uiThemeMode || "system";
  if (mode === "dark") return true;
  if (mode === "light") return false;
  if (mode === "follow") return !!(palette && palette.isDark);
  const mediaDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  return !!(state.systemDark || mediaDark);
}

export function applyUiFontVars(sz) {
  const rawFs = Number(sz);
  const uiFs = [12, 13, 14, 15, 16].indexOf(rawFs) >= 0 ? rawFs : 14;
  document.documentElement.style.setProperty("--ms-ui-font-size", uiFs + "px");
  document.documentElement.style.setProperty("--ms-font-delta", (uiFs - 14) + "px");
  return uiFs;
}

export function applySettingsToDom() {
  const s = state.settings || {};
  if (document.body && document.body.classList) {
    document.body.classList.toggle("ui-comfortable", s.uiDensity === "comfortable");
    document.body.classList.toggle("reduce-motion", s.animationsEnabled === false);
    document.body.classList.remove("anim-fast", "anim-relaxed");
    if (s.animationSpeed === "fast") document.body.classList.add("anim-fast");
    else if (s.animationSpeed === "relaxed") document.body.classList.add("anim-relaxed");
  }
  applyUiFontVars(s.uiFontSize);
}

export function markNodesCreated(ids) {
  if (!Array.isArray(ids) || !ids.length) return;
  const next = {};
  ids.forEach((id) => { next[id] = true; });
  state.justCreatedIds = next;
  clearTimeout(hooks.justCreatedTimer);
  const dur = state.settings.animationSpeed === "relaxed" ? 680 : (state.settings.animationSpeed === "fast" ? 320 : 480);
  hooks.justCreatedTimer = setTimeout(() => { state.justCreatedIds = {}; }, dur);
}

export function persistSettings() {
  if (location.search.indexOf("selftest=1") >= 0) return;
  Host.send("settings.save", { settings: state.settings });
}

export function parseLinearGradientSpec(val) {
  if (!val || typeof val !== "string") return null;
  const m = val.trim().match(/^linear-gradient\(\s*(\d+(?:\.\d+)?)deg\s*,\s*(#[0-9a-fA-F]{3,8})\s*,\s*(#[0-9a-fA-F]{3,8})\s*\)$/i);
  return m ? { angle: Number(m[1]) || 135, c1: m[2], c2: m[3] } : null;
}

export function extractFirstHexColor(val, fallback) {
  if (!val || typeof val !== "string") return fallback || "#16A34A";
  const m = val.match(/#[0-9a-fA-F]{3,8}/);
  return m ? m[0] : (val.startsWith("transparent") ? (fallback || "#16A34A") : val);
}

export function svgEl(tag, attrs) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  if (attrs) Object.keys(attrs).forEach((k) => node.setAttribute(k, String(attrs[k])));
  return node;
}

export function resolveSvgPaint(paintVal, defsEl, keyHint) {
  const spec = parseLinearGradientSpec(paintVal);
  if (!spec || !defsEl) return paintVal;
  const rad = ((spec.angle - 90) * Math.PI) / 180;
  const x1 = (50 - Math.cos(rad) * 50).toFixed(1) + "%";
  const y1 = (50 - Math.sin(rad) * 50).toFixed(1) + "%";
  const x2 = (50 + Math.cos(rad) * 50).toFixed(1) + "%";
  const y2 = (50 + Math.sin(rad) * 50).toFixed(1) + "%";
  const gid = "grad-" + String(keyHint || "n").replace(/[^a-zA-Z0-9_-]/g, "_");
  const lg = svgEl("linearGradient", { id: gid, x1, y1, x2, y2 });
  lg.appendChild(svgEl("stop", { offset: "0%", "stop-color": spec.c1 }));
  lg.appendChild(svgEl("stop", { offset: "100%", "stop-color": spec.c2 }));
  defsEl.appendChild(lg);
  return "url(#" + gid + ")";
}

export function getShapePath(x, y, w, h, shape) {
  if (shape !== "hexagon") return null;
  const cut = Math.min(14, h * 0.34);
  return "M " + (x + cut) + " " + y + " L " + (x + w - cut) + " " + y +
    " L " + (x + w) + " " + (y + h / 2) + " L " + (x + w - cut) + " " + (y + h) +
    " L " + (x + cut) + " " + (y + h) + " L " + x + " " + (y + h / 2) + " Z";
}

export function createBlankDoc() {
  const tpl = MS.Templates[MS.Templates.length - 1];
  const doc = tpl.build();
  if (state.settings.defaultLayoutId) doc.layoutId = state.settings.defaultLayoutId;
  if (state.settings.defaultPaletteId) doc.paletteId = state.settings.defaultPaletteId;
  if (typeof state.settings.defaultShowGrid === "boolean") doc.showGrid = state.settings.defaultShowGrid;
  if (state.settings.defaultFontFamily) doc.defaultFontFamily = state.settings.defaultFontFamily;
  return doc;
}
