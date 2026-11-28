/* MindSpace for Windows 11 - Core Application Controller */
(function (global) {
  "use strict";
  const MS = (global.MS = global.MS || {});

  // --- Host IPC Bridge ---
  const pending = {};
  let msgSeq = 1;
  const isWebViewHost = !!(global.chrome && global.chrome.webview);

  const Host = {
    request: function (type, payload) {
      if (!isWebViewHost) {
        return Promise.resolve({ appVersion: "web-preview", settings: {}, recentFiles: [] });
      }
      return new Promise(function (resolve, reject) {
        const id = "m-" + (msgSeq++);
        pending[id] = { resolve: resolve, reject: reject };
        global.chrome.webview.postMessage({ id: id, type: type, payload: payload || {} });
      });
    },
    send: function (type, payload) {
      if (isWebViewHost) {
        global.chrome.webview.postMessage({ type: type, payload: payload || {} });
      }
    },
    pickImage: function () {
      if (isWebViewHost) return Host.request("image.pick", {});
      return new Promise(function (resolve) {
        const inp = document.createElement("input");
        inp.type = "file";
        inp.accept = "image/*";
        inp.onchange = function () {
          const f = inp.files && inp.files[0];
          if (!f) { resolve({ canceled: true }); return; }
          const r = new FileReader();
          r.onload = function () { resolve({ dataUrl: r.result, name: f.name }); };
          r.readAsDataURL(f);
        };
        inp.click();
      });
    }
  };
  MS.Host = Host;

  if (isWebViewHost) {
    global.chrome.webview.addEventListener("message", function (ev) {
      const msg = ev.data;
      if (!msg) return;
      if (msg.type === "host.reply" && msg.id && pending[msg.id]) {
        const p = pending[msg.id];
        delete pending[msg.id];
        if (msg.ok) p.resolve(msg.data);
        else p.reject(new Error(msg.error || "Host error"));
      } else if (msg.type === "host.saveAndClose") {
        saveActiveDocument(false).then(function (ok) {
          if (ok) Host.send("window.confirmClose", {});
        });
      }
    });
  }

  // --- Shortcuts & Default Settings ---
  const DEFAULT_SHORTCUTS = {
    addChild: "Tab",
    addSibling: "Enter",
    editNode: "Space",
    deleteNode: "Delete",
    selectAll: "Ctrl+A",
    copy: "Ctrl+C",
    cut: "Ctrl+X",
    paste: "Ctrl+V",
    duplicate: "Ctrl+D",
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
    toggleCollapse: "Ctrl+/",
    toggleTask: "Ctrl+T"
  };

  const SHORTCUT_LABELS = {
    addChild: "插入子节点",
    addSibling: "插入同级节点",
    editNode: "编辑当前节点文本",
    deleteNode: "删除选中节点",
    selectAll: "全选所有节点",
    copy: "复制选中节点/分支",
    cut: "剪切选中节点/分支",
    paste: "粘贴节点/文本/图片",
    duplicate: "就地克隆选中副本",
    toolSelect: "切换到框选多选工具",
    toolPan: "切换到抓手平移工具",
    undo: "撤销操作",
    redo: "重做操作",
    save: "保存思维导图",
    open: "打开 / 导入文件",
    newDoc: "新建思维导图",
    search: "全局搜索（含折叠节点）",
    focusMode: "切换聚焦演示模式",
    fitView: "适应画布大小",
    toggleCollapse: "展开 / 折叠分支",
    toggleTask: "切换任务复选框"
  };

  // --- App State ---
  const state = {
    docs: [],
    activeDocIdx: 0,
    selectedId: null,
    selectedIds: [],
    toolMode: "select", // select | pan
    editingNodeId: null,
    justCreatedIds: {},
    internalClipboard: null,
    viewMode: "mind", // mind | split | outline
    inspTab: "style",
    layoutCatFilter: "全部",
    layoutSearchFilter: "",
    paletteCatFilter: "全部",
    focusMode: false,
    autoFollow: true,
    showMinimap: true,
    inspectorOpen: true,
    panX: 0,
    panY: 0,
    zoom: 1,
    assocSourceId: null,
    searchMatches: [],
    searchIdx: -1,
    searchScope: "all",
    settingSearchMatches: [],
    recentFiles: [],
    settings: {
      uiThemeMode: "follow",
      uiDensity: "normal",
      defaultLayoutId: "classic-bezier",
      defaultPaletteId: "fresh-pear",
      defaultShowGrid: true,
      defaultShowMinimap: true,
      autoSaveEnabled: false,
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
      shortcuts: Object.assign({}, DEFAULT_SHORTCUTS)
    }
  };

  let lastLayoutResult = null;
  let toastTimer = null;
  let justCreatedTimer = null;
  let viewportAnimFrame = null;
  let closeActivePopoversFn = null;

  function el(id) { return document.getElementById(id); }
  function activeEntry() { return state.docs[state.activeDocIdx]; }
  function activeDoc() { return activeEntry() ? activeEntry().doc : null; }

  function showToast(msg) {
    const t = el("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2200);
  }

  function cloneDoc(doc) { return JSON.parse(JSON.stringify(doc)); }

  function findNodeAndParent(root, id, parent) {
    if (!root) return null;
    if (root.id === id) return { node: root, parent: parent || null };
    if (root.children) {
      for (let i = 0; i < root.children.length; i++) {
        const res = findNodeAndParent(root.children[i], id, root);
        if (res) return res;
      }
    }
    return null;
  }

  function findNodeInDoc(doc, id) {
    if (!doc || !id) return null;
    const inTree = findNodeAndParent(doc.root, id, null);
    if (inTree) return inTree;
    const sums = doc.summaries || [];
    for (let i = 0; i < sums.length; i++) {
      if (sums[i].summaryNode && sums[i].summaryNode.id === id) {
        return { node: sums[i].summaryNode, parent: null, isSummary: true };
      }
    }
    return null;
  }

  function findAncestors(root, targetId, path) {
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

  function isDescendant(root, ancId, targetId) {
    const anc = findNodeAndParent(root, ancId);
    if (!anc) return false;
    return !!findNodeAndParent(anc.node, targetId);
  }

  function recordUndo() {
    const entry = activeEntry();
    if (!entry) return;
    entry.undo.push(cloneDoc(entry.doc));
    if (entry.undo.length > 50) entry.undo.shift();
    entry.redo = [];
    entry.dirty = true;
  }

  function undo() {
    const entry = activeEntry();
    if (!entry || !entry.undo.length) return false;
    entry.redo.push(cloneDoc(entry.doc));
    entry.doc = entry.undo.pop();
    entry.dirty = true;
    syncSelection(entry.doc);
    renderAll();
    return true;
  }

  function redo() {
    const entry = activeEntry();
    if (!entry || !entry.redo.length) return false;
    entry.undo.push(cloneDoc(entry.doc));
    entry.doc = entry.redo.pop();
    entry.dirty = true;
    syncSelection(entry.doc);
    renderAll();
    return true;
  }

  // --- Multi-Selection, Tool Mode & Creation Animation Helpers ---
  function syncSelection(doc) {
    const d = doc || activeDoc();
    if (!d || !d.root) {
      state.selectedId = null;
      state.selectedIds = [];
      return;
    }
    const valid = [];
    const seen = {};
    (state.selectedIds || []).forEach(function (id) {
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

  function setSelection(ids, primaryId) {
    const d = activeDoc();
    if (!d || !d.root) return;
    const valid = [];
    const seen = {};
    (Array.isArray(ids) ? ids : []).forEach(function (id) {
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

  function updateSelectionHud() {
    const badge = el("hud-selection-count");
    if (!badge) return;
    const cnt = (state.selectedIds || []).length;
    badge.classList.toggle("show", cnt > 1);
    if (cnt > 1) badge.textContent = "已选 " + cnt + " 项";
  }

  function getSelectedNodes() {
    const d = activeDoc();
    if (!d || !d.root) return [];
    syncSelection(d);
    const out = [];
    state.selectedIds.forEach(function (id) {
      const r = findNodeInDoc(d, id);
      if (r) out.push(r.node);
    });
    return out.length ? out : [d.root];
  }

  function getTopLevelSelectedIds(doc, ids) {
    const list = (ids && ids.length) ? ids : (state.selectedIds || []);
    const set = {};
    list.forEach(function (id) { set[id] = true; });
    return list.filter(function (id) {
      const ancs = findAncestors(doc.root, id, []) || [];
      for (let i = 0; i < ancs.length; i++) {
        if (set[ancs[i].id]) return false;
      }
      return true;
    });
  }

  function setToolMode(mode) {
    state.toolMode = mode === "pan" ? "pan" : "select";
    const svg = el("mindmap-svg");
    if (svg) svg.classList.toggle("tool-pan", state.toolMode === "pan");
    const bs = el("btn-tool-select");
    const bp = el("btn-tool-pan");
    if (bs) bs.classList.toggle("active", state.toolMode === "select");
    if (bp) bp.classList.toggle("active", state.toolMode === "pan");
  }

  function applySettingsToDom() {
    const s = state.settings || {};
    document.body.classList.toggle("reduce-motion", s.animationsEnabled === false);
    document.body.classList.toggle("anim-fast", s.animationSpeed === "fast");
    document.body.classList.toggle("anim-relaxed", s.animationSpeed === "relaxed");
    document.body.classList.toggle("ui-comfortable", s.uiDensity === "comfortable");
    const logoImg = el("brand-logo-img");
    if (logoImg) {
      logoImg.style.display = "";
      logoImg.src = "icon.png";
    }
  }

  function markNodesCreated(ids) {
    const arr = Array.isArray(ids) ? ids : [ids];
    arr.forEach(function (id) { if (id) state.justCreatedIds[id] = true; });
    clearTimeout(justCreatedTimer);
    const dur = state.settings.animationSpeed === "relaxed" ? 680 : (state.settings.animationSpeed === "fast" ? 340 : 500);
    justCreatedTimer = setTimeout(function () {
      state.justCreatedIds = {};
      document.querySelectorAll("#nodes-layer .anim-node-wobble").forEach(function (el) {
        el.classList.remove("anim-node-wobble");
      });
    }, dur);
  }

  // --- Document Tabs ---
  function openDocInTab(doc, filePath) {
    state.docs.push({
      doc: doc,
      path: filePath || null,
      dirty: false,
      undo: [],
      redo: []
    });
    state.activeDocIdx = state.docs.length - 1;
    setSelection([doc.root.id], doc.root.id);
    state.focusMode = false;
    renderAll();
    fitToView(true);
  }

  function closeTab(idx) {
    if (state.docs.length <= 1) {
      state.docs[0] = { doc: MS.Templates[MS.Templates.length - 1].build(), path: null, dirty: false, undo: [], redo: [] };
      setSelection([state.docs[0].doc.root.id], state.docs[0].doc.root.id);
      renderAll();
      fitToView(true);
      return;
    }
    state.docs.splice(idx, 1);
    if (state.activeDocIdx >= state.docs.length) state.activeDocIdx = state.docs.length - 1;
    setSelection([activeDoc().root.id], activeDoc().root.id);
    renderAll();
    fitToView(true);
  }

  function renderTabs() {
    const tabsEl = el("doc-tabs");
    tabsEl.innerHTML = "";
    state.docs.forEach(function (entry, idx) {
      const tab = document.createElement("div");
      tab.className = "doc-tab" + (idx === state.activeDocIdx ? " active" : "");
      const title = document.createElement("span");
      title.className = "doc-tab-title";
      title.textContent = entry.doc.title || entry.doc.root.title || "未命名导图";
      tab.appendChild(title);

      if (entry.dirty) {
        const dot = document.createElement("span");
        dot.className = "doc-tab-dot";
        tab.appendChild(dot);
      }

      const close = document.createElement("span");
      close.className = "doc-tab-close";
      close.textContent = "×";
      close.onclick = function (e) { e.stopPropagation(); closeTab(idx); };
      tab.appendChild(close);

      tab.onclick = function () {
        if (idx === state.activeDocIdx) return;
        state.activeDocIdx = idx;
        setSelection([entry.doc.root.id], entry.doc.root.id);
        renderAll();
        fitToView();
      };
      tabsEl.appendChild(tab);
    });
  }

  const DOPAMINE_FILL_SWATCHES = [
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

  const NODE_GRADIENT_PRESETS = [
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

  const TEXT_COLOR_SWATCHES = [
    "#0F172A", "#FFFFFF", "#14532D", "#1E40AF", "#6B21A8",
    "#BE123C", "#C2410C", "#FF006E", "#4361EE", "#475569"
  ];

  const BORDER_COLOR_SWATCHES = [
    "transparent", "#CBD5E1", "#16A34A", "#2EC4B6", "#00BBF9",
    "#4361EE", "#8338EC", "#FF5D8F", "#FF7A00", "#0F172A"
  ];

  function parseLinearGradientSpec(val) {
    if (!val || typeof val !== "string") return null;
    const m = val.trim().match(/^linear-gradient\(\s*(\d+(?:\.\d+)?)deg\s*,\s*(#[0-9a-fA-F]{3,8})\s*,\s*(#[0-9a-fA-F]{3,8})\s*\)$/i);
    if (!m) return null;
    return { angle: Number(m[1]) || 135, c1: m[2], c2: m[3] };
  }

  function extractFirstHexColor(val, fallback) {
    if (!val || typeof val !== "string") return fallback || "#16A34A";
    const m = val.match(/#[0-9a-fA-F]{3,8}/);
    return m ? m[0] : (val.startsWith("transparent") ? (fallback || "#16A34A") : val);
  }

  function resolveSvgPaint(paintVal, defsEl, keyHint) {
    const spec = parseLinearGradientSpec(paintVal);
    if (!spec || !defsEl) return paintVal;
    const rad = ((spec.angle - 90) * Math.PI) / 180;
    const x1 = (50 - Math.cos(rad) * 50).toFixed(1) + "%";
    const y1 = (50 - Math.sin(rad) * 50).toFixed(1) + "%";
    const x2 = (50 + Math.cos(rad) * 50).toFixed(1) + "%";
    const y2 = (50 + Math.sin(rad) * 50).toFixed(1) + "%";
    const gid = "grad-" + String(keyHint || "n").replace(/[^a-zA-Z0-9_-]/g, "_");
    const lg = svgEl("linearGradient", { id: gid, x1: x1, y1: y1, x2: x2, y2: y2 });
    lg.appendChild(svgEl("stop", { offset: "0%", "stop-color": spec.c1 }));
    lg.appendChild(svgEl("stop", { offset: "100%", "stop-color": spec.c2 }));
    defsEl.appendChild(lg);
    return "url(#" + gid + ")";
  }

  // --- SVG Helpers ---
  function svgEl(tag, attrs) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) { node.setAttribute(k, String(attrs[k])); });
    }
    return node;
  }

  function getShapePath(x, y, w, h, shape) {
    if (shape === "hexagon") {
      const cut = Math.min(14, h * 0.34);
      return "M " + (x + cut) + " " + y + " L " + (x + w - cut) + " " + y +
        " L " + (x + w) + " " + (y + h / 2) + " L " + (x + w - cut) + " " + (y + h) +
        " L " + (x + cut) + " " + (y + h) + " L " + x + " " + (y + h / 2) + " Z";
    }
    return null;
  }

  function renderCanvas() {
    const doc = activeDoc();
    if (!doc) return;
    syncSelection(doc);
    applySettingsToDom();
    const layout = MS.LayoutEngine.computeLayout(doc, state.settings.customLayouts, state.settings.customPalettes);
    lastLayoutResult = layout;

    const palette = layout.palette;
    const bgColor = doc.customBackground || palette.bg;
    const uiDark = state.settings.uiThemeMode === "dark" ? true : (state.settings.uiThemeMode === "light" ? false : !!palette.isDark);
    document.body.classList.toggle("theme-dark", uiDark);
    el("canvas-stage").style.background = bgColor;

    // Sync native Win11 DWM title bar
    Host.send("window.setState", {
      title: doc.title || doc.root.title,
      isDirty: !!(activeEntry() && activeEntry().dirty),
      isDark: uiDark,
      captionColor: uiDark ? "#15261D" : "#EEF7EF",
      textColor: uiDark ? "#ECFDF5" : "#163020"
    });

    // Defs (arrow marker + grid pattern)
    const defs = el("svg-defs");
    defs.innerHTML = "";
    const marker = svgEl("marker", { id: "assoc-arrow", viewBox: "0 0 10 10", refX: 8, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse" });
    marker.appendChild(svgEl("path", { d: "M 1 1 L 9 5 L 1 9 z", fill: palette.assocColor || "#6366F1" }));
    defs.appendChild(marker);

    if (doc.showGrid !== false) {
      const gStyle = doc.gridStyle || "dot";
      const gCol = palette.grid || "#CBD5E1";
      const pat = svgEl("pattern", { id: "dot-grid", width: 24, height: 24, patternUnits: "userSpaceOnUse" });
      if (gStyle === "line") {
        pat.appendChild(svgEl("path", { d: "M 24 0 L 0 0 0 24", fill: "none", stroke: gCol, "stroke-width": 0.85, opacity: 0.55 }));
      } else if (gStyle === "cross") {
        pat.appendChild(svgEl("path", { d: "M 9 12 H 15 M 12 9 V 15", fill: "none", stroke: gCol, "stroke-width": 1.1, "stroke-linecap": "round", opacity: 0.78 }));
      } else {
        pat.appendChild(svgEl("circle", { cx: 2, cy: 2, r: 1.05, fill: gCol }));
      }
      defs.appendChild(pat);
    }

    const gridLayer = el("grid-layer");
    gridLayer.innerHTML = "";
    if (doc.showGrid !== false) {
      gridLayer.appendChild(svgEl("rect", { x: -12000, y: -12000, width: 24000, height: 24000, fill: "url(#dot-grid)" }));
    }

    // Focus set computation
    let litIds = null;
    if (state.focusMode && state.selectedId) {
      litIds = {};
      const ancs = findAncestors(doc.root, state.selectedId, []) || [];
      ancs.forEach(function (a) { litIds[a.id] = true; });
      const sel = findNodeAndParent(doc.root, state.selectedId);
      if (sel) {
        (function markDown(n) {
          litIds[n.id] = true;
          if (n.children) n.children.forEach(markDown);
        })(sel.node);
      }
    }

    // Edges
    const edgesLayer = el("edges-layer");
    edgesLayer.innerHTML = "";
    layout.edges.forEach(function (e) {
      const dim = litIds && (!litIds[e.parentId] || !litIds[e.childId]);
      if (e.taperedPath) {
        edgesLayer.appendChild(svgEl("path", {
          d: e.taperedPath,
          fill: e.color,
          opacity: dim ? 0.16 : 0.92
        }));
      } else {
        edgesLayer.appendChild(svgEl("path", {
          d: e.d,
          fill: "none",
          stroke: e.color,
          "stroke-width": e.strokeWidth,
          "stroke-linecap": "round",
          opacity: dim ? 0.16 : 0.92
        }));
      }
    });

    // Summaries
    const sumLayer = el("summaries-layer");
    sumLayer.innerHTML = "";
    layout.summaries.forEach(function (s) {
      if (s.box) {
        sumLayer.appendChild(svgEl("rect", {
          x: s.box.x, y: s.box.y, width: s.box.w, height: s.box.h, rx: 12,
          fill: s.color, "fill-opacity": 0.08,
          stroke: s.color, "stroke-width": 1.8, "stroke-dasharray": "5 3"
        }));
      } else if (s.pathD) {
        sumLayer.appendChild(svgEl("path", {
          d: s.pathD, fill: "none", stroke: s.color, "stroke-width": 2.2, "stroke-linecap": "round"
        }));
      }
    });

    // Nodes
    const nodesLayer = el("nodes-layer");
    nodesLayer.innerHTML = "";
    const wobbleOn = state.settings.animationsEnabled !== false && state.settings.nodeWobbleAnim !== false;
    layout.nodes.forEach(function (info) {
      const n = info.node;
      const st = n.style || {};
      const isPrimarySel = n.id === state.selectedId;
      const isSelected = isPrimarySel || state.selectedIds.indexOf(n.id) >= 0;
      const dim = litIds && !litIds[n.id];

      const outerG = svgEl("g", {
        "data-node-id": info.id,
        transform: "translate(" + info.x + "," + info.y + ")",
        opacity: dim ? 0.22 : 1,
        style: "cursor:pointer;"
      });
      const g = svgEl("g", {
        class: "node-visual" + (wobbleOn && state.justCreatedIds[info.id] ? " anim-node-wobble" : "")
      });
      outerG.appendChild(g);

      const rawFill = st.fill || (info.depth === 0 ? palette.rootFill : (info.shape === "underline" || info.shape === "borderless" ? "transparent" : palette.nodeFill));
      const rawStroke = st.border || (info.depth === 0 ? palette.rootFill : (info.depth === 1 ? info.branchColor : palette.nodeBorder));
      const fill = resolveSvgPaint(rawFill, defs, info.id + "-f");
      const stroke = resolveSvgPaint(rawStroke, defs, info.id + "-s");
      const strokeW = Number(st.borderWidth) || (info.depth <= 1 ? 1.8 : 1.2);
      const textCol = st.textColor || (info.depth === 0 ? palette.rootText : palette.nodeText);

      // Node container shape
      if (info.shape === "underline") {
        g.appendChild(svgEl("rect", { x: 0, y: 0, width: info.w, height: info.h, rx: 6, fill: st.fill ? fill : "transparent" }));
        g.appendChild(svgEl("line", { x1: 4, y1: info.h - 2, x2: info.w - 4, y2: info.h - 2, stroke: st.border ? stroke : info.branchColor, "stroke-width": Math.max(2, strokeW + 0.5), "stroke-linecap": "round" }));
      } else if (info.shape === "borderless") {
        g.appendChild(svgEl("rect", { x: 0, y: 0, width: info.w, height: info.h, rx: 6, fill: st.fill ? fill : (isSelected ? "rgba(22,163,74,0.09)" : "transparent") }));
      } else if (info.shape === "hexagon") {
        g.appendChild(svgEl("path", {
          d: getShapePath(0, 0, info.w, info.h, "hexagon"),
          fill: fill,
          stroke: stroke,
          "stroke-width": st.border === "transparent" ? 0 : (info.depth === 0 ? Math.max(2, strokeW) : strokeW)
        }));
      } else {
        const rx = info.shape === "pill" ? info.h / 2 : (info.shape === "sharp" ? 3 : 10);
        g.appendChild(svgEl("rect", {
          x: 0, y: 0, width: info.w, height: info.h, rx: rx,
          fill: fill,
          stroke: stroke,
          "stroke-width": st.border === "transparent" ? 0 : strokeW
        }));
      }

      if (isSelected) {
        const selRx = info.shape === "pill" ? (info.h + 8) / 2 : 12;
        g.appendChild(svgEl("rect", {
          class: "selected-outline",
          x: -4, y: -4, width: info.w + 8, height: info.h + 8, rx: selRx,
          fill: isPrimarySel ? "none" : "rgba(22,163,74,0.07)",
          stroke: "#16A34A",
          "stroke-width": isPrimarySel ? 2.4 : 1.8,
          "stroke-dasharray": isPrimarySel ? "none" : "5 3"
        }));
      }

      // Compute inner content coordinates (supporting image alignment top/bottom/left/right)
      const m = info.m;
      let contentLeft = m.padX;
      let contentTop = m.padY;

      if (n.image && n.image.dataUrl) {
        let ix = m.padX, iy = m.padY;
        if (m.imgAlign === "left") {
          contentLeft += m.imgW + 10;
        } else if (m.imgAlign === "right") {
          ix = info.w - m.padX - m.imgW;
        } else if (m.imgAlign === "bottom") {
          iy = info.h - m.padY - m.imgH;
        } else {
          contentTop += m.imgH + 8;
        }
        const imgEl = svgEl("image", {
          href: n.image.dataUrl,
          x: ix, y: iy, width: m.imgW, height: m.imgH,
          preserveAspectRatio: "xMidYMid meet"
        });
        g.appendChild(imgEl);
      }

      // Task checkbox / Parent aggregated progress ring
      let curX = contentLeft;
      const textStartY = contentTop;
      const midRowY = textStartY + m.lineHeight * 0.52;

      if (n.task && n.task.enabled) {
        const tg = svgEl("g", { "data-task-toggle": info.id, style: "cursor:pointer;" });
        tg.appendChild(svgEl("rect", {
          x: curX, y: midRowY - 8, width: 16, height: 16, rx: 4,
          fill: n.task.done ? "#10B981" : "#FFFFFF",
          stroke: n.task.done ? "#10B981" : info.branchColor,
          "stroke-width": 1.8
        }));
        if (n.task.done) {
          tg.appendChild(svgEl("path", {
            d: "M " + (curX + 3.5) + " " + midRowY + " L " + (curX + 6.8) + " " + (midRowY + 3.5) + " L " + (curX + 12.5) + " " + (midRowY - 3.5),
            fill: "none", stroke: "#FFFFFF", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round"
          }));
        }
        g.appendChild(tg);
        curX += 22;
      } else if (m.taskStats.total > 0) {
        const pct = m.taskStats.done / m.taskStats.total;
        const r = 7;
        const circ = 2 * Math.PI * r;
        const pg = svgEl("g", {});
        pg.appendChild(svgEl("circle", { cx: curX + 8, cy: midRowY, r: r, fill: "none", stroke: "#CBD5E1", "stroke-width": 2.4 }));
        pg.appendChild(svgEl("circle", {
          cx: curX + 8, cy: midRowY, r: r, fill: "none", stroke: "#10B981", "stroke-width": 2.6,
          "stroke-dasharray": (pct * circ).toFixed(1) + " " + circ.toFixed(1),
          transform: "rotate(-90 " + (curX + 8) + " " + midRowY + ")"
        }));
        g.appendChild(pg);
        curX += 22;
      }

      // Unified Node Lead Icon (default OFF; pure SVG elements when enabled)
      if (m.hasLeadIcon && n.leadIcon && n.leadIcon.enabled && MS.NodeIcons) {
        const iconCol = n.leadIcon.color || (info.depth === 0 ? textCol : info.branchColor);
        const iconHit = svgEl("g", { "data-lead-icon": info.id, class: "node-lead-icon-hitbox" });
        iconHit.appendChild(svgEl("rect", { x: curX - 2, y: midRowY - 10, width: 20, height: 20, rx: 4, fill: "transparent" }));
        const iconGrp = MS.NodeIcons.createSvgGroup(n.leadIcon.id, curX, midRowY - 8, 16, iconCol);
        if (iconGrp) iconHit.appendChild(iconGrp);
        g.appendChild(iconHit);
        curX += 22;
      }

      // Stickers
      if (n.stickers && n.stickers.length) {
        n.stickers.forEach(function (sid) {
          const stk = MS.Stickers.byId(sid);
          if (!stk) return;
          const fo = svgEl("foreignObject", { x: curX, y: midRowY - 10, width: 20, height: 20 });
          const div = document.createElement("div");
          div.style.width = "20px";
          div.style.height = "20px";
          div.innerHTML = stk.svg;
          fo.appendChild(div);
          g.appendChild(fo);
          curX += 22;
        });
      }

      // Multi-line Text (uses node/doc custom font family and hides cleanly while inline-editing)
      const textAttrs = {
        class: "node-title-text",
        x: curX,
        y: textStartY + m.fontSize,
        fill: textCol,
        "font-size": m.fontSize,
        "font-weight": m.fontWeight,
        "font-style": m.fontStyle || "normal",
        "font-family": m.fontFamily
      };
      if (state.editingNodeId === info.id) {
        textAttrs.opacity = "0";
        textAttrs["data-editing-hidden"] = "true";
      }
      const textEl = svgEl("text", textAttrs);
      if (n.task && n.task.enabled && n.task.done) {
        textEl.setAttribute("text-decoration", "line-through");
        if (state.editingNodeId !== info.id) textEl.setAttribute("opacity", "0.72");
      }
      m.lines.forEach(function (line, li) {
        const tsp = svgEl("tspan", { x: curX, dy: li === 0 ? 0 : m.lineHeight });
        tsp.textContent = line;
        textEl.appendChild(tsp);
      });
      g.appendChild(textEl);

      // Note & Link interactive badges at right
      let badgeX = info.w - m.padX - 14;
      if (n.link) {
        const lg = svgEl("g", { "data-link-badge": info.id, style: "cursor:pointer;" });
        lg.appendChild(svgEl("circle", { cx: badgeX + 7, cy: midRowY, r: 8, fill: "rgba(37,99,235,0.16)" }));
        const lt = svgEl("text", { x: badgeX + 7, y: midRowY + 4, "text-anchor": "middle", "font-size": 10, fill: info.depth === 0 ? "#FFFFFF" : "#2563EB" });
        lt.textContent = "↗";
        lg.appendChild(lt);
        g.appendChild(lg);
        badgeX -= 18;
      }
      if (n.note) {
        const ng = svgEl("g", { "data-note-badge": info.id, style: "cursor:pointer;" });
        ng.appendChild(svgEl("circle", { cx: badgeX + 7, cy: midRowY, r: 8, fill: "rgba(245,158,11,0.2)" }));
        const nt = svgEl("text", { x: badgeX + 7, y: midRowY + 4, "text-anchor": "middle", "font-size": 10, fill: info.depth === 0 ? "#FFFFFF" : "#D97706" });
        nt.textContent = "注";
        ng.appendChild(nt);
        g.appendChild(ng);
      }

      // LaTeX block inside node
      let extraY = textStartY + m.lines.length * m.lineHeight + 4;
      if (n.latex) {
        const lx = MS.Latex.measureApproxSize(n.latex);
        const fo = svgEl("foreignObject", { x: contentLeft, y: extraY, width: Math.max(lx.width, 160), height: lx.height + 6 });
        const div = document.createElement("div");
        div.style.color = textCol;
        div.style.fontSize = "13px";
        div.innerHTML = MS.Latex.renderHtml(n.latex);
        fo.appendChild(div);
        g.appendChild(fo);
        extraY += lx.height + 6;
      }

      // Drawing preview inside node
      if (n.drawing && n.drawing.dataUrl) {
        g.appendChild(svgEl("image", {
          href: n.drawing.dataUrl,
          x: contentLeft, y: extraY,
          width: n.drawing.width || 140, height: n.drawing.height || 74,
          preserveAspectRatio: "xMidYMid meet"
        }));
      }

      // Collapse/expand pill badge when node has children
      if (n.children && n.children.length > 0 && !info.isSummaryNode) {
        const bx = info.dir < 0 ? -12 : info.w + 12;
        const by = info.h / 2;
        const cg = svgEl("g", { "data-collapse-id": info.id, style: "cursor:pointer;" });
        cg.appendChild(svgEl("circle", {
          cx: bx, cy: by, r: 9,
          fill: n.collapsed ? info.branchColor : palette.nodeFill,
          stroke: info.branchColor, "stroke-width": 1.6
        }));
        const ct = svgEl("text", {
          x: bx, y: by + 3.5, "text-anchor": "middle",
          "font-size": 10, "font-weight": 700,
          fill: n.collapsed ? "#FFFFFF" : info.branchColor
        });
        ct.textContent = n.collapsed ? String(n.children.length) : "−";
        cg.appendChild(ct);
        g.appendChild(cg);
      }

      nodesLayer.appendChild(outerG);
    });

    // Associations
    const assocsLayer = el("assocs-layer");
    assocsLayer.innerHTML = "";
    layout.associations.forEach(function (a) {
      const g = svgEl("g", { "data-assoc-id": a.assoc.id });
      g.appendChild(svgEl("path", {
        d: a.d, fill: "none", stroke: a.color, "stroke-width": 2,
        "stroke-dasharray": "6 4", "marker-end": "url(#assoc-arrow)",
        style: "cursor:pointer;"
      }));
      if (a.assoc.label) {
        const lw = Math.max(44, a.assoc.label.length * 13 + 16);
        g.appendChild(svgEl("rect", {
          x: a.midX - lw / 2, y: a.midY - 12, width: lw, height: 22, rx: 6,
          fill: palette.nodeFill, stroke: a.color, "stroke-width": 1.2
        }));
        const lt = svgEl("text", {
          x: a.midX, y: a.midY + 3, "text-anchor": "middle",
          "font-size": 11, fill: palette.nodeText
        });
        lt.textContent = a.assoc.label;
        g.appendChild(lt);
      }
      // Draggable Bezier control handles when either endpoint is selected
      if (state.selectedIds.indexOf(a.assoc.fromId) >= 0 || state.selectedIds.indexOf(a.assoc.toId) >= 0) {
        g.appendChild(svgEl("line", { class: "assoc-handle", x1: a.x1, y1: a.y1, x2: a.cp1x, y2: a.cp1y, stroke: a.color, "stroke-opacity": 0.4, "stroke-dasharray": "2 2" }));
        g.appendChild(svgEl("line", { class: "assoc-handle", x1: a.x2, y1: a.y2, x2: a.cp2x, y2: a.cp2y, stroke: a.color, "stroke-opacity": 0.4, "stroke-dasharray": "2 2" }));
        g.appendChild(svgEl("circle", { class: "assoc-handle", "data-assoc-handle": a.assoc.id + ":c1", cx: a.cp1x, cy: a.cp1y, r: 5.5, fill: "#FFFFFF", stroke: a.color, "stroke-width": 2, style: "cursor:move;" }));
        g.appendChild(svgEl("circle", { class: "assoc-handle", "data-assoc-handle": a.assoc.id + ":c2", cx: a.cp2x, cy: a.cp2y, r: 5.5, fill: "#FFFFFF", stroke: a.color, "stroke-width": 2, style: "cursor:move;" }));
      }
      assocsLayer.appendChild(g);
    });

    applyViewportTransform();
    renderMinimap(layout);
  }

  function applyViewportTransform() {
    el("viewport-layer").setAttribute("transform", "translate(" + state.panX + "," + state.panY + ") scale(" + state.zoom + ")");
    el("zoom-label").textContent = Math.round(state.zoom * 100) + "%";
  }

  function renderMinimap(layout) {
    const mmBox = el("minimap-box");
    mmBox.classList.toggle("hidden", !state.showMinimap || state.viewMode === "outline");
    if (!state.showMinimap || !layout) return;
    const mm = el("minimap-svg");
    const b = layout.bounds;
    mm.setAttribute("viewBox", b.minX + " " + b.minY + " " + b.width + " " + b.height);
    mm.innerHTML = "";
    layout.edges.forEach(function (e) {
      mm.appendChild(svgEl("path", { d: e.d, fill: "none", stroke: e.color, "stroke-width": Math.max(2, b.width / 160), opacity: 0.6 }));
    });
    layout.nodes.forEach(function (n) {
      const sel = state.selectedIds.indexOf(n.id) >= 0;
      const fillHex = n.node && n.node.style && n.node.style.fill ? extractFirstHexColor(n.node.style.fill, n.branchColor) : n.branchColor;
      mm.appendChild(svgEl("rect", {
        x: n.x, y: n.y, width: n.w, height: n.h, rx: 4,
        fill: sel ? "#16A34A" : fillHex
      }));
    });
    const stage = el("canvas-stage").getBoundingClientRect();
    if (stage.width > 0 && stage.height > 0) {
      const vx = -state.panX / state.zoom;
      const vy = -state.panY / state.zoom;
      const vw = stage.width / state.zoom;
      const vh = stage.height / state.zoom;
      mm.appendChild(svgEl("rect", {
        x: vx, y: vy, width: vw, height: vh,
        fill: "rgba(22,163,74,0.12)", stroke: "#16A34A", "stroke-width": Math.max(2, b.width / 120)
      }));
    }
  }

  function animateViewportTo(targetPanX, targetPanY, targetZoom, immediate) {
    if (viewportAnimFrame) {
      cancelAnimationFrame(viewportAnimFrame);
      viewportAnimFrame = null;
    }
    const isSelfTest = global.location.search.indexOf("selftest=1") >= 0;
    const smooth = !immediate && !isSelfTest && state.settings.animationsEnabled !== false && state.settings.smoothViewportAnim !== false;
    if (!smooth) {
      state.panX = targetPanX;
      state.panY = targetPanY;
      state.zoom = targetZoom;
      applyViewportTransform();
      renderMinimap(lastLayoutResult);
      return;
    }
    const startPanX = state.panX;
    const startPanY = state.panY;
    const startZoom = state.zoom;
    const t0 = performance.now();
    const dur = state.settings.animationSpeed === "relaxed" ? 300 : (state.settings.animationSpeed === "fast" ? 130 : 210);
    function step(now) {
      const raw = Math.min(1, (now - t0) / dur);
      const ease = 1 - Math.pow(1 - raw, 3);
      state.panX = startPanX + (targetPanX - startPanX) * ease;
      state.panY = startPanY + (targetPanY - startPanY) * ease;
      state.zoom = startZoom + (targetZoom - startZoom) * ease;
      applyViewportTransform();
      if (raw < 1) {
        viewportAnimFrame = requestAnimationFrame(step);
      } else {
        viewportAnimFrame = null;
        renderMinimap(lastLayoutResult);
      }
    }
    viewportAnimFrame = requestAnimationFrame(step);
  }

  function fitToView(immediate) {
    if (!lastLayoutResult) return;
    const rect = el("canvas-stage").getBoundingClientRect();
    if (rect.width < 40 || rect.height < 40) return;
    const b = lastLayoutResult.bounds;
    const scaleX = (rect.width - 48) / b.width;
    const scaleY = (rect.height - 48) / b.height;
    const tz = Math.max(0.25, Math.min(1.35, Math.min(scaleX, scaleY)));
    const tx = rect.width / 2 - (b.minX + b.width / 2) * tz;
    const ty = rect.height / 2 - (b.minY + b.height / 2) * tz;
    animateViewportTo(tx, ty, tz, immediate);
  }

  function panToNode(nodeId, immediate) {
    if (!lastLayoutResult) return;
    const info = lastLayoutResult.nodeMap[nodeId];
    if (!info) return;
    const rect = el("canvas-stage").getBoundingClientRect();
    if (rect.width < 40) return;
    const tx = rect.width / 2 - info.cx * state.zoom;
    const ty = rect.height / 2 - info.cy * state.zoom;
    animateViewportTo(tx, ty, state.zoom, immediate);
  }

  function ensureNodeInSafeViewport(nodeId, immediate) {
    if (!lastLayoutResult) return;
    const info = lastLayoutResult.nodeMap[nodeId];
    if (!info) return;
    const rect = el("canvas-stage").getBoundingClientRect();
    if (rect.width < 80 || rect.height < 80) return;
    if (state.settings.safeViewportFollow === false) {
      panToNode(nodeId, immediate);
      return;
    }
    const sx = state.panX + info.x * state.zoom;
    const sy = state.panY + info.y * state.zoom;
    const sw = info.w * state.zoom;
    const sh = info.h * state.zoom;
    const padL = 56, padR = 56, padT = 56, padB = 82;
    let dx = 0, dy = 0;
    if (sx < padL) dx = padL - sx;
    else if (sx + sw > rect.width - padR) dx = (rect.width - padR) - (sx + sw);
    if (sy < padT) dy = padT - sy;
    else if (sy + sh > rect.height - padB) dy = (rect.height - padB) - (sy + sh);
    if (dx !== 0 || dy !== 0) {
      animateViewportTo(state.panX + dx, state.panY + dy, state.zoom, immediate);
    }
  }

  // --- Inspector Panel (Style / 54 Layouts / 64 Palettes / Canvas) ---
  function renderInspector() {
    const insp = el("inspector");
    insp.classList.toggle("collapsed", !state.inspectorOpen);
    if (!state.inspectorOpen) return;

    document.querySelectorAll(".insp-tab").forEach(function (t) {
      t.classList.toggle("active", t.getAttribute("data-insp") === state.inspTab);
    });

    const doc = activeDoc();
    if (!doc) return;
    syncSelection(doc);
    const body = el("inspector-body");
    body.innerHTML = "";
    const targetIds = state.selectedIds.slice();
    const targetPrimaryId = state.selectedId;
    const selRes = findNodeInDoc(doc, targetPrimaryId);
    const selNode = selRes ? selRes.node : doc.root;
    const isSummarySel = !!(selRes && selRes.isSummary);
    const selNodes = getSelectedNodes();
    const isBatch = selNodes.length > 1;

    if (state.inspTab === "style") {
      const st = selNode.style || {};
      const globalCfg = MS.LayoutPresets.getById(doc.layoutId, state.settings.customLayouts);
      const curPal = MS.PalettePresets.getById(doc.paletteId, state.settings.customPalettes);
      const curOverride = typeof selNode.layoutOverride === "string" ? selNode.layoutOverride : (selNode.layoutOverride && selNode.layoutOverride.structure) || "";
      const curFont = st.fontFamily || "";
      const curSize = Number(st.fontSize) || (selNode.id === doc.root.id ? 18 : 13);
      const leadEn = !!(selNode.leadIcon && selNode.leadIcon.enabled);
      const leadId = (selNode.leadIcon && selNode.leadIcon.id) || state.settings.defaultLeadIconId || "spark";
      const quickIconIds = ["spark", "star", "flag", "check-circle", "bulb", "code", "clock", "target"];

      const builtins = (MS.Fonts && MS.Fonts.builtinFonts) || [];
      const sysFonts = (MS.Fonts && MS.Fonts.systemFonts) || [];

      const quickIconBtns = quickIconIds.map(function (id) {
        const active = leadEn && leadId === id;
        return '<button class="lead-icon-mini' + (active ? " active" : "") + '" type="button" data-quick-lead="' + id + '" title="' + ((MS.NodeIcons && MS.NodeIcons.byId(id) && MS.NodeIcons.byId(id).name) || id) + '">' +
          (MS.NodeIcons ? MS.NodeIcons.toHtmlSvg(id, 15, "currentColor") : "") + "</button>";
      }).join("");

      const escAttr = function (v) {
        return String(v || "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
      };

      const parsedGrad = parseLinearGradientSpec(st.fill);
      let fillMode = parsedGrad ? "gradient" : "solid";
      let gradAngle = parsedGrad ? parsedGrad.angle : 135;
      let gradC1 = parsedGrad ? parsedGrad.c1 : "#22C55E";
      let gradC2 = parsedGrad ? parsedGrad.c2 : "#A3E635";

      const fillSwatchesHtml = DOPAMINE_FILL_SWATCHES.map(function (c) {
        const active = st.fill && st.fill.toLowerCase() === c.value.toLowerCase();
        return '<button class="swatch-chip' + (active ? " active" : "") + '" type="button" data-fill-swatch="' + c.value + '" title="' + c.name + ' (' + c.value + ')" style="background:' + c.value + ';"></button>';
      }).join("");

      const gradPresetsHtml = NODE_GRADIENT_PRESETS.map(function (g) {
        const active = st.fill && st.fill.replace(/\s+/g, "").toLowerCase() === g.value.replace(/\s+/g, "").toLowerCase();
        return '<button class="grad-chip' + (active ? " active" : "") + '" type="button" data-grad-preset="' + escAttr(g.value) + '" title="' + g.name + '" style="background:' + g.value + ';">' + g.name + "</button>";
      }).join("");

      const textSwatchesHtml = TEXT_COLOR_SWATCHES.map(function (c) {
        const active = st.textColor && st.textColor.toLowerCase() === c.toLowerCase();
        return '<button class="swatch-chip' + (active ? " active" : "") + '" type="button" data-text-swatch="' + c + '" title="' + c + '" style="background:' + c + ';"></button>';
      }).join("");

      const borderSwatchesHtml = BORDER_COLOR_SWATCHES.map(function (c) {
        const isNone = c === "transparent";
        const active = st.border && st.border.toLowerCase() === c.toLowerCase();
        if (isNone) {
          return '<button class="swatch-chip is-none' + (active ? " active" : "") + '" type="button" data-border-swatch="transparent" title="隐藏边框 (transparent)">╱</button>';
        }
        return '<button class="swatch-chip' + (active ? " active" : "") + '" type="button" data-border-swatch="' + c + '" title="' + c + '" style="background:' + c + ';"></button>';
      }).join("");

      const curFillHex = extractFirstHexColor(st.fill, selNode.id === doc.root.id ? curPal.rootFill : curPal.nodeFill);
      const curTextHex = extractFirstHexColor(st.textColor, selNode.id === doc.root.id ? curPal.rootText : curPal.nodeText);
      const curBorderHex = extractFirstHexColor(st.border, curPal.nodeBorder || "#CBD5E1");
      const curBorderW = Number(st.borderWidth) || 0;

      body.innerHTML =
        (isBatch ? (
          '<div class="batch-banner">' +
            "<span>已框选 " + selNodes.length + " 个节点（批量调整）</span>" +
            '<div style="display:flex;gap:4px;">' +
              '<button class="chip-btn" type="button" id="st-batch-clear">单选</button>' +
              '<button class="chip-btn" type="button" id="st-batch-del" style="color:var(--ms-danger)">删选</button>' +
            "</div>" +
          "</div>"
        ) : "") +
        '<div class="style-card" id="st-typo-section">' +
          '<div class="style-card-hdr"><span>🔤 字体排版与实时试染</span><span id="st-sel-tag" style="font-size:10px;color:var(--ms-text-muted);font-weight:500;">' + (isBatch ? "批量 " + selNodes.length + " 项" : (selNode.id === doc.root.id ? "中心主题" : (isSummarySel ? "概括节点" : "当前节点"))) + "</span></div>" +
          '<div class="node-live-preview-wrap"><div class="node-live-preview-pill" id="st-live-preview"></div></div>' +
          '<div class="font-picker-wrap">' +
            '<button type="button" class="font-picker-btn" id="st-font-trigger" title="点击打开字体试染列表（悬停可实时预览效果）">' +
              '<span id="st-font-trigger-label" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"></span>' +
              '<span style="font-size:10px;opacity:0.72;flex-shrink:0;">悬停试染 ▾</span>' +
            "</button>" +
            '<div class="font-picker-popover" id="st-font-popover">' +
              '<div class="font-popover-top"><input type="text" id="st-font-search" class="font-search-inp" placeholder="搜索内置或本地字体名称..." /></div>' +
              '<div class="font-list-box" id="st-font-list"></div>' +
            "</div>" +
          "</div>" +
          '<div class="btn-row" style="margin-bottom:9px;">' +
            '<button class="chip-btn" type="button" id="st-apply-font-doc">将此字体应用到全图</button>' +
          "</div>" +
          '<div class="fsize-slider-row">' +
            '<label style="font-size:12px;white-space:nowrap;">字号</label>' +
            '<input id="st-fsize-range" class="ms-range" type="range" min="10" max="42" step="1" value="' + curSize + '"/>' +
            '<input id="st-fsize" type="number" min="10" max="42" class="ctrl-input" style="width:54px;text-align:center;" value="' + curSize + '"/>' +
          "</div>" +
          '<div class="field-row" style="margin-bottom:0;">' +
            '<div style="display:flex;gap:6px;align-items:center;">' +
              '<button type="button" class="style-toggle-pill' + (st.bold ? " active" : "") + '" id="st-bold-btn"><strong>B</strong> 粗体</button>' +
              '<button type="button" class="style-toggle-pill' + (st.italic ? " active" : "") + '" id="st-italic-btn"><em>I</em> 斜体</button>' +
            "</div>" +
            '<select id="st-shape" class="ctrl-select" style="max-width:118px;">' +
              '<option value="">形状·随布局</option>' +
              '<option value="rounded">圆角卡片</option>' +
              '<option value="pill">胶囊椭圆</option>' +
              '<option value="underline">极简下划线</option>' +
              '<option value="borderless">无边框纯文</option>' +
              '<option value="sharp">商务方角</option>' +
              '<option value="hexagon">六边形棱柱</option>' +
            "</select>" +
          "</div>" +
        "</div>" +

        '<div class="style-card" id="st-fill-section">' +
          '<div class="style-card-hdr">' +
            "<span>🎨 节点填充色</span>" +
            '<div class="mini-actions">' +
              '<label class="color-well-label" title="自定义纯色填充"><input type="color" id="st-fill" value="' + escAttr(curFillHex) + '"/><span>调色</span></label>' +
              '<button class="chip-btn" type="button" id="st-fill-clear" style="padding:3px 7px;font-size:11px;">默认</button>' +
            "</div>" +
          "</div>" +
          '<div class="fill-mode-tabs">' +
            '<button type="button" class="fill-mode-btn' + (fillMode === "solid" ? " active" : "") + '" data-fill-tab="solid">多巴胺纯色</button>' +
            '<button type="button" class="fill-mode-btn' + (fillMode === "gradient" ? " active" : "") + '" data-fill-tab="gradient">绚丽渐变色</button>' +
          "</div>" +
          '<div id="st-fill-solid-pane" style="display:' + (fillMode === "solid" ? "block" : "none") + ';">' +
            '<div class="swatch-grid">' + fillSwatchesHtml + "</div>" +
          "</div>" +
          '<div id="st-fill-grad-pane" style="display:' + (fillMode === "gradient" ? "block" : "none") + ';">' +
            '<div class="grad-grid">' + gradPresetsHtml + "</div>" +
            '<div class="grad-composer">' +
              '<label class="color-well-label" title="渐变起点色"><input type="color" id="st-grad-c1" value="' + escAttr(gradC1) + '"/><span>起</span></label>' +
              '<span style="font-size:11px;color:var(--ms-text-muted);">→</span>' +
              '<label class="color-well-label" title="渐变终点色"><input type="color" id="st-grad-c2" value="' + escAttr(gradC2) + '"/><span>止</span></label>' +
              '<div style="display:flex;gap:3px;">' +
                [90, 135, 180, 45].map(function (ang) {
                  return '<button type="button" class="chip-btn' + (gradAngle === ang ? " active" : "") + '" data-grad-angle="' + ang + '" style="padding:3px 5px;font-size:10px;">' + ang + "°</button>";
                }).join("") +
              "</div>" +
            "</div>" +
          "</div>" +
        "</div>" +

        '<div class="style-card" id="st-text-section">' +
          '<div class="style-card-hdr">' +
            "<span>✒️ 文字颜色</span>" +
            '<div class="mini-actions">' +
              '<label class="color-well-label" title="自定义文字颜色"><input type="color" id="st-text" value="' + escAttr(curTextHex) + '"/><span>调色</span></label>' +
              '<button class="chip-btn" type="button" id="st-text-clear" style="padding:3px 7px;font-size:11px;">默认</button>' +
            "</div>" +
          "</div>" +
          '<div class="swatch-grid" style="margin-bottom:0;">' + textSwatchesHtml + "</div>" +
        "</div>" +

        '<div class="style-card" id="st-border-section">' +
          '<div class="style-card-hdr">' +
            "<span>🔲 边框颜色与粗细</span>" +
            '<div class="mini-actions">' +
              '<label class="color-well-label" title="自定义边框颜色"><input type="color" id="st-border" value="' + escAttr(curBorderHex) + '"/><span>调色</span></label>' +
              '<button class="chip-btn" type="button" id="st-border-clear" style="padding:3px 7px;font-size:11px;">默认</button>' +
            "</div>" +
          "</div>" +
          '<div class="swatch-grid">' + borderSwatchesHtml + "</div>" +
          '<div class="btn-row" style="align-items:center;">' +
            '<span style="font-size:11px;color:var(--ms-text-muted);">粗细</span>' +
            [
              { w: 0, label: "默认" },
              { w: 1, label: "细 1px" },
              { w: 2, label: "中 2px" },
              { w: 3, label: "粗 3px" }
            ].map(function (bw) {
              return '<button type="button" class="chip-btn' + (curBorderW === bw.w ? " active" : "") + '" data-border-w="' + bw.w + '" style="padding:3px 8px;font-size:11px;">' + bw.label + "</button>";
            }).join("") +
          "</div>" +
        "</div>" +

        '<div class="btn-row" style="margin-bottom:12px;">' +
          '<button class="chip-btn" type="button" id="st-reset-color">恢复主题默认配色</button>' +
          '<button class="chip-btn" type="button" id="st-reset-pos">' + (isBatch ? "批量重置位置" : "重置节点位置") + "</button>" +
        "</div>" +

        '<div class="style-card">' +
          '<div class="style-card-hdr"><span>✨ 节点前置小图标</span></div>' +
          '<div class="field-row"><label>显示前置小图标（默认关闭）</label><input id="st-lead-enabled" type="checkbox" ' + (leadEn ? "checked" : "") + "/></div>" +
          '<div class="lead-icon-quick">' + quickIconBtns + "</div>" +
          '<div class="btn-row" style="margin-top:8px;">' +
            '<button class="chip-btn" type="button" id="st-lead-pick">浏览全部 ' + ((MS.NodeIcons && MS.NodeIcons.list.length) || 84) + " 款图标...</button>" +
          "</div>" +
        "</div>" +

        '<div class="style-card">' +
          '<div class="style-card-hdr"><span>🌿 混合结构：分支独立布局</span></div>' +
          '<div class="field-row"><label>分支结构</label><select id="st-branch-layout" class="ctrl-select">' +
            '<option value="">跟随全图 (' + MS.LayoutPresets.STRUCTURE_LABELS[globalCfg.structure] + ")</option>" +
            '<option value="mind-right">向右发散脑图</option>' +
            '<option value="mind-left">向左发散脑图</option>' +
            '<option value="logic-right">向右逻辑图</option>' +
            '<option value="logic-left">向左逻辑图</option>' +
            '<option value="org-down">向下组织架构</option>' +
            '<option value="org-up">向上组织架构</option>' +
            '<option value="tree-right">向右缩进目录树</option>' +
            '<option value="timeline-h">水平时间轴</option>' +
            '<option value="timeline-v">垂直时间轴</option>' +
            '<option value="fishbone-right">鱼骨因果图</option>' +
          "</select></div>" +
          '<div style="font-size:11px;color:var(--ms-text-muted);line-height:1.45;">可在同一张导图的不同分支设置截然不同的布局结构！</div>' +
        "</div>" +
        (!isBatch && selNode.image ? (
          '<div class="style-card">' +
            '<div class="style-card-hdr"><span>🖼️ 节点图片对齐</span></div>' +
            '<div class="btn-row">' +
              '<button class="chip-btn' + (selNode.image.align === "top" || !selNode.image.align ? " active" : "") + '" type="button" data-imgalign="top">置顶</button>' +
              '<button class="chip-btn' + (selNode.image.align === "bottom" ? " active" : "") + '" type="button" data-imgalign="bottom">置底</button>' +
              '<button class="chip-btn' + (selNode.image.align === "left" ? " active" : "") + '" type="button" data-imgalign="left">居左</button>' +
              '<button class="chip-btn' + (selNode.image.align === "right" ? " active" : "") + '" type="button" data-imgalign="right">居右</button>' +
              '<button class="chip-btn" type="button" id="st-del-img" style="color:var(--ms-danger)">删除图片</button>' +
            "</div>" +
          "</div>"
        ) : "");

      body.querySelector("#st-shape").value = st.shape || "";
      body.querySelector("#st-branch-layout").value = curOverride;

      function getLockedTargetNodes() {
        const list = [];
        targetIds.forEach(function (id) {
          const r = findNodeInDoc(doc, id);
          if (r) list.push(r.node);
        });
        return list.length ? list : [selNode];
      }

      function syncLivePreviewCard() {
        const pill = body.querySelector("#st-live-preview");
        if (!pill) return;
        const primary = (findNodeInDoc(doc, targetPrimaryId) || {}).node || selNode;
        const nst = primary.style || {};
        const depthGuess = primary.id === doc.root.id ? 0 : 1;
        const fSize = Number(nst.fontSize) || (depthGuess === 0 ? 18 : 13);
        const fFam = (MS.Fonts && MS.Fonts.resolveCssFamily(nst.fontFamily || doc.defaultFontFamily)) ||
          '"Segoe UI Variable", "Segoe UI", "Microsoft YaHei UI", sans-serif';
        const pFill = nst.fill || (depthGuess === 0 ? curPal.rootFill : curPal.nodeFill);
        const pText = nst.textColor || (depthGuess === 0 ? curPal.rootText : curPal.nodeText);
        const pBorder = nst.border || (depthGuess === 0 ? curPal.rootFill : curPal.nodeBorder);
        const pBorderW = Number(nst.borderWidth) || 1.5;

        pill.textContent = primary.title || "主题样式实时预览";
        pill.style.fontFamily = fFam;
        pill.style.fontSize = Math.min(24, Math.max(11, fSize)) + "px";
        pill.style.fontWeight = nst.bold ? "700" : (depthGuess === 0 ? "700" : "500");
        pill.style.fontStyle = nst.italic ? "italic" : "normal";
        pill.style.background = pFill;
        pill.style.color = pText;
        pill.style.borderStyle = nst.border === "transparent" ? "none" : "solid";
        pill.style.borderColor = nst.border === "transparent" ? "transparent" : pBorder;
        pill.style.borderWidth = nst.border === "transparent" ? "0px" : pBorderW + "px";
        pill.style.borderRadius = nst.shape === "pill" ? "999px" : (nst.shape === "sharp" ? "3px" : "9px");
      }

      function updateFontTriggerLabel(famVal) {
        const lbl = body.querySelector("#st-font-trigger-label");
        if (!lbl) return;
        const famDisp = famVal
          ? (MS.Fonts ? MS.Fonts.displayName(famVal) : famVal)
          : ("跟随全图 (" + (MS.Fonts ? MS.Fonts.displayName(doc.defaultFontFamily || state.settings.defaultFontFamily) : "默认") + ")");
        lbl.textContent = famDisp;
        lbl.style.fontFamily = (MS.Fonts && MS.Fonts.resolveCssFamily(famVal || doc.defaultFontFamily)) || "inherit";
      }

      syncLivePreviewCard();
      updateFontTriggerLabel(curFont);

      function applyStylePatch(patchFn, opts) {
        const o = opts || {};
        // Restore & lock selection explicitly so focus never jumps back to root
        setSelection(targetIds, targetPrimaryId);
        if (o.record !== false) recordUndo();
        getLockedTargetNodes().forEach(patchFn);
        const entry = activeEntry();
        if (entry) entry.dirty = true;
        el("btn-undo").disabled = !(entry && entry.undo.length);
        renderCanvas();
        renderOutlinePane();
        syncLivePreviewCard();
        if (o.rerenderInspector) renderInspector();
      }

      function refreshFillSwatchUI(fillVal) {
        const norm = String(fillVal || "").replace(/\s+/g, "").toLowerCase();
        body.querySelectorAll("[data-fill-swatch]").forEach(function (b) {
          b.classList.toggle("active", b.getAttribute("data-fill-swatch").toLowerCase() === norm);
        });
        body.querySelectorAll("[data-grad-preset]").forEach(function (b) {
          b.classList.toggle("active", b.getAttribute("data-grad-preset").replace(/\s+/g, "").toLowerCase() === norm);
        });
        const fInput = body.querySelector("#st-fill");
        if (fInput && fillVal) fInput.value = extractFirstHexColor(fillVal, fInput.value);
      }

      function refreshTextSwatchUI(textVal) {
        const norm = String(textVal || "").toLowerCase();
        body.querySelectorAll("[data-text-swatch]").forEach(function (b) {
          b.classList.toggle("active", b.getAttribute("data-text-swatch").toLowerCase() === norm);
        });
        const tInput = body.querySelector("#st-text");
        if (tInput && textVal) tInput.value = extractFirstHexColor(textVal, tInput.value);
      }

      function refreshBorderSwatchUI(borderVal, borderWVal) {
        const norm = String(borderVal || "").toLowerCase();
        body.querySelectorAll("[data-border-swatch]").forEach(function (b) {
          b.classList.toggle("active", b.getAttribute("data-border-swatch").toLowerCase() === norm);
        });
        const bInput = body.querySelector("#st-border");
        if (bInput && borderVal && borderVal !== "transparent") bInput.value = extractFirstHexColor(borderVal, bInput.value);
        if (typeof borderWVal === "number") {
          body.querySelectorAll("[data-border-w]").forEach(function (b) {
            b.classList.toggle("active", Number(b.getAttribute("data-border-w")) === borderWVal);
          });
        }
      }

      if (isBatch) {
        body.querySelector("#st-batch-clear").onclick = function () { setSelection([selNode.id], selNode.id); renderAll(); };
        body.querySelector("#st-batch-del").onclick = function () { deleteNode(); };
      }

      // Live Hover-Tryout Font Picker
      const fontTrigger = body.querySelector("#st-font-trigger");
      const fontPopover = body.querySelector("#st-font-popover");
      const fontSearch = body.querySelector("#st-font-search");
      const fontListEl = body.querySelector("#st-font-list");
      let fontOrigSnapshot = null;
      let committedFontVal = curFont;

      function restoreFontPreviewIfNeeded() {
        if (!fontOrigSnapshot) return;
        getLockedTargetNodes().forEach(function (n) {
          const orig = fontOrigSnapshot[n.id];
          n.style = Object.assign({}, n.style || {});
          if (orig) n.style.fontFamily = orig;
          else delete n.style.fontFamily;
        });
        renderCanvas();
        syncLivePreviewCard();
        updateFontTriggerLabel(committedFontVal);
      }

      function closeFontPopover(commitDone) {
        if (!fontPopover.classList.contains("open")) return;
        if (!commitDone) restoreFontPreviewIfNeeded();
        fontOrigSnapshot = null;
        fontPopover.classList.remove("open");
        fontTrigger.classList.remove("open");
        if (closeActivePopoversFn === closeFontPopover) closeActivePopoversFn = null;
      }

      function buildFontListItems(q) {
        const ql = String(q || "").trim().toLowerCase();
        fontListEl.innerHTML = "";

        function appendGroup(title, items) {
          if (!items.length) return;
          const gl = document.createElement("div");
          gl.className = "font-group-lbl";
          gl.textContent = title;
          fontListEl.appendChild(gl);
          items.forEach(function (it) {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "font-opt-item" + ((committedFontVal || "") === it.val ? " active" : "");
            btn.setAttribute("data-font-val", it.val);
            btn.style.fontFamily = it.css;
            btn.innerHTML = '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + escAttr(it.label) + '</span><span class="font-opt-tag">' + escAttr(it.tag) + "</span>";
            btn.onmouseenter = function () {
              if (!fontOrigSnapshot) return;
              const val = btn.getAttribute("data-font-val");
              getLockedTargetNodes().forEach(function (n) {
                n.style = Object.assign({}, n.style, { fontFamily: val || undefined });
              });
              renderCanvas();
              syncLivePreviewCard();
              updateFontTriggerLabel(val);
            };
            btn.onclick = function (ev) {
              ev.stopPropagation();
              const val = btn.getAttribute("data-font-val");
              restoreFontPreviewIfNeeded();
              fontOrigSnapshot = null;
              committedFontVal = val;
              applyStylePatch(function (n) {
                n.style = Object.assign({}, n.style, { fontFamily: val || undefined });
              }, { record: true });
              updateFontTriggerLabel(committedFontVal);
              fontPopover.classList.remove("open");
              fontTrigger.classList.remove("open");
              if (closeActivePopoversFn === closeFontPopover) closeActivePopoversFn = null;
            };
            fontListEl.appendChild(btn);
          });
        }

        const followLabel = "跟随全图 (" + (MS.Fonts ? MS.Fonts.displayName(doc.defaultFontFamily || state.settings.defaultFontFamily) : "默认") + ")";
        const followArr = !ql || followLabel.toLowerCase().indexOf(ql) >= 0 ? [{ val: "", label: followLabel, tag: "默认", css: "var(--ms-font)" }] : [];
        appendGroup("默认继承", followArr);

        const bItems = builtins.filter(function (f) { return f.id !== "default"; }).map(function (f) {
          return { val: f.family || f.id, label: f.name, tag: "内置开源", css: f.css };
        }).filter(function (x) {
          return !ql || x.label.toLowerCase().indexOf(ql) >= 0 || x.val.toLowerCase().indexOf(ql) >= 0;
        });
        appendGroup("内置开源字体（离线）", bItems);

        const sItems = sysFonts.map(function (fn) {
          return { val: fn, label: fn, tag: "本地", css: '"' + fn.replace(/"/g, "") + '", sans-serif' };
        }).filter(function (x) {
          return !ql || x.label.toLowerCase().indexOf(ql) >= 0;
        });
        appendGroup("Windows 本地字体 (" + sysFonts.length + " 款)", sItems);
      }

      fontListEl.onmouseleave = restoreFontPreviewIfNeeded;
      fontSearch.oninput = function (e) { buildFontListItems(e.target.value); };
      fontSearch.onclick = function (e) { e.stopPropagation(); };

      fontTrigger.onclick = function (e) {
        e.stopPropagation();
        if (fontPopover.classList.contains("open")) {
          closeFontPopover(false);
          return;
        }
        if (closeActivePopoversFn) closeActivePopoversFn(false);
        fontOrigSnapshot = {};
        getLockedTargetNodes().forEach(function (n) {
          fontOrigSnapshot[n.id] = (n.style && n.style.fontFamily) || undefined;
        });
        buildFontListItems(fontSearch.value);
        const rect = fontTrigger.getBoundingClientRect();
        const popW = 286;
        const left = Math.max(8, Math.min(window.innerWidth - popW - 8, rect.left));
        const spaceBelow = window.innerHeight - rect.bottom - 12;
        fontPopover.style.left = left + "px";
        if (spaceBelow >= 240 || spaceBelow >= rect.top) {
          fontPopover.style.top = (rect.bottom + 6) + "px";
          fontPopover.style.bottom = "auto";
        } else {
          fontPopover.style.top = "auto";
          fontPopover.style.bottom = (window.innerHeight - rect.top + 6) + "px";
        }
        fontPopover.classList.add("open");
        fontTrigger.classList.add("open");
        closeActivePopoversFn = closeFontPopover;
        setTimeout(function () { fontSearch.focus(); }, 20);
      };

      body.querySelector("#st-apply-font-doc").onclick = function () {
        recordUndo();
        setSelection(targetIds, targetPrimaryId);
        doc.defaultFontFamily = committedFontVal || "";
        (function clearNodeFont(n) {
          if (n.style) delete n.style.fontFamily;
          if (n.children) n.children.forEach(clearNodeFont);
        })(doc.root);
        renderCanvas();
        renderOutlinePane();
        syncLivePreviewCard();
        showToast("已将所选字体应用到整张导图");
      };

      // Font size range slider + number sync
      const fRange = body.querySelector("#st-fsize-range");
      const fNum = body.querySelector("#st-fsize");
      let fSizeNeedUndo = true;
      fRange.oninput = function (e) {
        const sz = Math.max(10, Math.min(42, Number(e.target.value) || 13));
        fNum.value = sz;
        applyStylePatch(function (n) { n.style = Object.assign({}, n.style, { fontSize: sz }); }, { record: fSizeNeedUndo });
        fSizeNeedUndo = false;
      };
      fRange.onchange = function () { fSizeNeedUndo = true; };
      fNum.onchange = function (e) {
        const sz = Math.max(10, Math.min(42, Number(e.target.value) || 13));
        fNum.value = sz;
        fRange.value = sz;
        applyStylePatch(function (n) { n.style = Object.assign({}, n.style, { fontSize: sz }); }, { record: true });
      };

      body.querySelector("#st-bold-btn").onclick = function (e) {
        const curBold = !!(getLockedTargetNodes()[0].style && getLockedTargetNodes()[0].style.bold);
        const nextBold = !curBold;
        e.currentTarget.classList.toggle("active", nextBold);
        applyStylePatch(function (n) { n.style = Object.assign({}, n.style, { bold: nextBold }); }, { record: true });
      };
      body.querySelector("#st-italic-btn").onclick = function (e) {
        const curIt = !!(getLockedTargetNodes()[0].style && getLockedTargetNodes()[0].style.italic);
        const nextIt = !curIt;
        e.currentTarget.classList.toggle("active", nextIt);
        applyStylePatch(function (n) { n.style = Object.assign({}, n.style, { italic: nextIt }); }, { record: true });
      };
      body.querySelector("#st-shape").onchange = function (e) {
        const sh = e.target.value || undefined;
        applyStylePatch(function (n) { n.style = Object.assign({}, n.style, { shape: sh }); }, { record: true });
      };

      // Section 2: Node Fill Color (Solid Dopamine & Linear Gradients)
      body.querySelectorAll("[data-fill-tab]").forEach(function (tabBtn) {
        tabBtn.onclick = function () {
          fillMode = tabBtn.getAttribute("data-fill-tab");
          body.querySelectorAll("[data-fill-tab]").forEach(function (x) {
            x.classList.toggle("active", x.getAttribute("data-fill-tab") === fillMode);
          });
          body.querySelector("#st-fill-solid-pane").style.display = fillMode === "solid" ? "block" : "none";
          body.querySelector("#st-fill-grad-pane").style.display = fillMode === "gradient" ? "block" : "none";
        };
      });

      body.querySelectorAll("[data-fill-swatch]").forEach(function (sw) {
        sw.onclick = function () {
          const col = sw.getAttribute("data-fill-swatch");
          applyStylePatch(function (n) { n.style = Object.assign({}, n.style, { fill: col }); }, { record: true });
          refreshFillSwatchUI(col);
        };
      });

      let fillColorNeedUndo = true;
      const fillInp = body.querySelector("#st-fill");
      fillInp.oninput = function (e) {
        const col = e.target.value;
        applyStylePatch(function (n) { n.style = Object.assign({}, n.style, { fill: col }); }, { record: fillColorNeedUndo });
        fillColorNeedUndo = false;
        refreshFillSwatchUI(col);
      };
      fillInp.onchange = function () { fillColorNeedUndo = true; };

      body.querySelector("#st-fill-clear").onclick = function () {
        applyStylePatch(function (n) { if (n.style) delete n.style.fill; }, { record: true });
        refreshFillSwatchUI("");
      };

      const gC1Inp = body.querySelector("#st-grad-c1");
      const gC2Inp = body.querySelector("#st-grad-c2");
      function applyCustomGradient(recordHist) {
        const gStr = "linear-gradient(" + gradAngle + "deg, " + gradC1 + ", " + gradC2 + ")";
        applyStylePatch(function (n) { n.style = Object.assign({}, n.style, { fill: gStr }); }, { record: recordHist });
        refreshFillSwatchUI(gStr);
      }

      body.querySelectorAll("[data-grad-preset]").forEach(function (gp) {
        gp.onclick = function () {
          const val = gp.getAttribute("data-grad-preset");
          const spec = parseLinearGradientSpec(val);
          if (spec) {
            gradAngle = spec.angle;
            gradC1 = spec.c1;
            gradC2 = spec.c2;
            gC1Inp.value = gradC1;
            gC2Inp.value = gradC2;
            body.querySelectorAll("[data-grad-angle]").forEach(function (a) {
              a.classList.toggle("active", Number(a.getAttribute("data-grad-angle")) === gradAngle);
            });
          }
          applyStylePatch(function (n) { n.style = Object.assign({}, n.style, { fill: val }); }, { record: true });
          refreshFillSwatchUI(val);
        };
      });

      let g1Undo = true, g2Undo = true;
      gC1Inp.oninput = function (e) { gradC1 = e.target.value; applyCustomGradient(g1Undo); g1Undo = false; };
      gC1Inp.onchange = function () { g1Undo = true; };
      gC2Inp.oninput = function (e) { gradC2 = e.target.value; applyCustomGradient(g2Undo); g2Undo = false; };
      gC2Inp.onchange = function () { g2Undo = true; };

      body.querySelectorAll("[data-grad-angle]").forEach(function (ab) {
        ab.onclick = function () {
          gradAngle = Number(ab.getAttribute("data-grad-angle")) || 135;
          body.querySelectorAll("[data-grad-angle]").forEach(function (a) {
            a.classList.toggle("active", Number(a.getAttribute("data-grad-angle")) === gradAngle);
          });
          applyCustomGradient(true);
        };
      });

      // Section 3: Text Color
      body.querySelectorAll("[data-text-swatch]").forEach(function (tw) {
        tw.onclick = function () {
          const col = tw.getAttribute("data-text-swatch");
          applyStylePatch(function (n) { n.style = Object.assign({}, n.style, { textColor: col }); }, { record: true });
          refreshTextSwatchUI(col);
        };
      });
      let textColorNeedUndo = true;
      const textInp = body.querySelector("#st-text");
      textInp.oninput = function (e) {
        const col = e.target.value;
        applyStylePatch(function (n) { n.style = Object.assign({}, n.style, { textColor: col }); }, { record: textColorNeedUndo });
        textColorNeedUndo = false;
        refreshTextSwatchUI(col);
      };
      textInp.onchange = function () { textColorNeedUndo = true; };
      body.querySelector("#st-text-clear").onclick = function () {
        applyStylePatch(function (n) { if (n.style) delete n.style.textColor; }, { record: true });
        refreshTextSwatchUI("");
      };

      // Section 4: Border Color & Stroke Width
      body.querySelectorAll("[data-border-swatch]").forEach(function (bwBtn) {
        bwBtn.onclick = function () {
          const col = bwBtn.getAttribute("data-border-swatch");
          applyStylePatch(function (n) { n.style = Object.assign({}, n.style, { border: col }); }, { record: true });
          refreshBorderSwatchUI(col);
        };
      });
      let borderColorNeedUndo = true;
      const borderInp = body.querySelector("#st-border");
      borderInp.oninput = function (e) {
        const col = e.target.value;
        applyStylePatch(function (n) { n.style = Object.assign({}, n.style, { border: col }); }, { record: borderColorNeedUndo });
        borderColorNeedUndo = false;
        refreshBorderSwatchUI(col);
      };
      borderInp.onchange = function () { borderColorNeedUndo = true; };
      body.querySelectorAll("[data-border-w]").forEach(function (bwb) {
        bwb.onclick = function () {
          const wVal = Number(bwb.getAttribute("data-border-w")) || 0;
          applyStylePatch(function (n) {
            n.style = Object.assign({}, n.style);
            if (wVal > 0) n.style.borderWidth = wVal;
            else delete n.style.borderWidth;
          }, { record: true });
          refreshBorderSwatchUI(getLockedTargetNodes()[0].style && getLockedTargetNodes()[0].style.border, wVal);
        };
      });
      body.querySelector("#st-border-clear").onclick = function () {
        applyStylePatch(function (n) {
          if (n.style) {
            delete n.style.border;
            delete n.style.borderWidth;
          }
        }, { record: true });
        refreshBorderSwatchUI("", 0);
      };

      body.querySelector("#st-reset-color").onclick = function () {
        applyStylePatch(function (n) {
          if (n.style) {
            delete n.style.fill;
            delete n.style.textColor;
            delete n.style.border;
            delete n.style.borderWidth;
          }
        }, { record: true, rerenderInspector: true });
      };
      body.querySelector("#st-reset-pos").onclick = function () {
        resetNodeOffset(isBatch ? null : selNode.id);
      };
      body.querySelector("#st-lead-enabled").onchange = function (e) {
        const en = e.target.checked;
        applyStylePatch(function (n) {
          const curId = (n.leadIcon && n.leadIcon.id) || state.settings.defaultLeadIconId || "spark";
          const curCol = (n.leadIcon && n.leadIcon.color) || "";
          n.leadIcon = { enabled: en, id: curId, color: curCol };
        }, { record: true, rerenderInspector: true });
      };
      body.querySelectorAll("[data-quick-lead]").forEach(function (btn) {
        btn.onclick = function () {
          const icId = btn.getAttribute("data-quick-lead");
          applyStylePatch(function (n) {
            const curCol = (n.leadIcon && n.leadIcon.color) || "";
            n.leadIcon = { enabled: true, id: icId, color: curCol };
          }, { record: true, rerenderInspector: true });
        };
      });
      body.querySelector("#st-lead-pick").onclick = function () {
        openLeadIconPickerForSelection();
      };
      body.querySelector("#st-branch-layout").onchange = function (e) {
        const stVal = e.target.value ? { structure: e.target.value } : null;
        applyStylePatch(function (n) { n.layoutOverride = stVal ? Object.assign({}, stVal) : null; }, { record: true });
      };
      body.querySelectorAll("[data-imgalign]").forEach(function (b) {
        b.onclick = function () {
          recordUndo();
          selNode.image.align = b.getAttribute("data-imgalign");
          renderAll();
        };
      });
      const delImgBtn = body.querySelector("#st-del-img");
      if (delImgBtn) {
        delImgBtn.onclick = function () { recordUndo(); selNode.image = null; renderAll(); };
      }
      return;
    }

    if (state.inspTab === "layout") {
      const allLayouts = MS.LayoutPresets.list.concat(state.settings.customLayouts || []);
      const curCfg = Object.assign({}, MS.LayoutPresets.getById(doc.layoutId, state.settings.customLayouts), doc.layoutOverrides || {});
      const cats = ["全部"];
      allLayouts.forEach(function (l) { if (cats.indexOf(l.category || "自定义") < 0) cats.push(l.category || "自定义"); });
      const lQuery = String(state.layoutSearchFilter || "").trim().toLowerCase();

      body.innerHTML =
        '<div class="style-card">' +
          '<div class="style-card-hdr"><span>🎛️ 布局精细微调</span><button class="chip-btn" id="ly-save-custom">存为我的布局</button></div>' +
          '<div class="field-row"><label>生长结构</label><select id="ly-struct" class="ctrl-select"></select></div>' +
          '<div class="field-row"><label>连线风格</label><select id="ly-line" class="ctrl-select"></select></div>' +
          '<div class="field-row"><label>节点形态</label><select id="ly-shape" class="ctrl-select"></select></div>' +
          '<div class="fsize-slider-row"><label style="font-size:12px;white-space:nowrap;">水平</label><input class="ms-range" type="range" id="ly-hgap" min="20" max="110" value="' + curCfg.hGap + '"/><span style="font-size:11px;min-width:34px;text-align:right;">' + curCfg.hGap + 'px</span></div>' +
          '<div class="fsize-slider-row"><label style="font-size:12px;white-space:nowrap;">垂直</label><input class="ms-range" type="range" id="ly-vgap" min="6" max="50" value="' + curCfg.vGap + '"/><span style="font-size:11px;min-width:34px;text-align:right;">' + curCfg.vGap + 'px</span></div>' +
          '<div class="field-row" style="margin-bottom:0;"><label>分支彩虹色</label><input type="checkbox" id="ly-rainbow" ' + (curCfg.rainbow !== false ? "checked" : "") + '/></div>' +
        "</div>" +
        '<div class="style-card" style="margin-bottom:0;">' +
          '<div class="style-card-hdr"><span>📐 预设布局库 (' + allLayouts.length + ' 款)</span></div>' +
          '<input type="text" id="ly-search" class="font-search-inp" style="margin-bottom:8px;" placeholder="搜索布局名称 / 鱼骨 / 逻辑 / 时间轴..." value="' + String(state.layoutSearchFilter || "").replace(/"/g, "&quot;") + '" />' +
          '<div class="preset-filter" id="ly-cats"></div>' +
          '<div class="preset-grid" id="ly-grid"></div>' +
        "</div>";

      const sSel = body.querySelector("#ly-struct");
      Object.keys(MS.LayoutPresets.STRUCTURE_LABELS).forEach(function (k) {
        const o = document.createElement("option");
        o.value = k; o.textContent = MS.LayoutPresets.STRUCTURE_LABELS[k];
        sSel.appendChild(o);
      });
      sSel.value = curCfg.structure;

      const lSel = body.querySelector("#ly-line");
      Object.keys(MS.LayoutPresets.LINE_LABELS).forEach(function (k) {
        const o = document.createElement("option");
        o.value = k; o.textContent = MS.LayoutPresets.LINE_LABELS[k];
        lSel.appendChild(o);
      });
      lSel.value = curCfg.lineStyle;

      const shSel = body.querySelector("#ly-shape");
      Object.keys(MS.LayoutPresets.SHAPE_LABELS).forEach(function (k) {
        const o = document.createElement("option");
        o.value = k; o.textContent = MS.LayoutPresets.SHAPE_LABELS[k];
        shSel.appendChild(o);
      });
      shSel.value = curCfg.nodeShape;

      function applyOverride(patch) {
        recordUndo();
        doc.layoutOverrides = Object.assign({}, doc.layoutOverrides || {}, patch);
        renderAll();
      }
      sSel.onchange = function (e) { applyOverride({ structure: e.target.value }); };
      lSel.onchange = function (e) { applyOverride({ lineStyle: e.target.value, tapered: e.target.value === "tapered" }); };
      shSel.onchange = function (e) { applyOverride({ nodeShape: e.target.value }); };
      body.querySelector("#ly-hgap").onchange = function (e) { applyOverride({ hGap: Number(e.target.value) }); };
      body.querySelector("#ly-vgap").onchange = function (e) { applyOverride({ vGap: Number(e.target.value) }); };
      body.querySelector("#ly-rainbow").onchange = function (e) { applyOverride({ rainbow: e.target.checked }); };

      body.querySelector("#ly-save-custom").onclick = function () {
        const name = "自定义布局 " + ((state.settings.customLayouts || []).length + 1);
        const item = Object.assign({}, curCfg, { id: "custom-ly-" + Date.now(), name: name, category: "自定义" });
        state.settings.customLayouts = (state.settings.customLayouts || []).concat([item]);
        doc.layoutId = item.id;
        doc.layoutOverrides = {};
        persistSettings();
        renderAll();
        showToast("已保存为个人布局：" + name);
      };

      const lySearch = body.querySelector("#ly-search");
      lySearch.oninput = function (e) {
        state.layoutSearchFilter = e.target.value;
        renderLayoutCards();
      };

      const catEl = body.querySelector("#ly-cats");
      cats.forEach(function (c) {
        const b = document.createElement("button");
        b.className = "chip-btn" + (c === state.layoutCatFilter ? " active" : "");
        b.textContent = c;
        b.onclick = function () { state.layoutCatFilter = c; renderInspector(); };
        catEl.appendChild(b);
      });

      const grid = body.querySelector("#ly-grid");
      function renderLayoutCards() {
        grid.innerHTML = "";
        const q = String(state.layoutSearchFilter || "").trim().toLowerCase();
        allLayouts.filter(function (l) {
          const catOk = state.layoutCatFilter === "全部" || (l.category || "自定义") === state.layoutCatFilter;
          if (!catOk) return false;
          if (!q) return true;
          const stLbl = (MS.LayoutPresets.STRUCTURE_LABELS[l.structure] || "").toLowerCase();
          const shLbl = (MS.LayoutPresets.SHAPE_LABELS[l.nodeShape] || "").toLowerCase();
          return l.name.toLowerCase().indexOf(q) >= 0 || stLbl.indexOf(q) >= 0 || shLbl.indexOf(q) >= 0;
        }).forEach(function (ly) {
          const isAct = doc.layoutId === ly.id;
          const card = document.createElement("button");
          card.type = "button";
          card.className = "preset-card layout-preset-card" + (isAct ? " active" : "");
          const thumbHtml = MS.LayoutPresets.renderPreviewSvg ? MS.LayoutPresets.renderPreviewSvg(ly) : "";
          card.innerHTML =
            '<div class="layout-thumb-box">' +
              thumbHtml +
              (isAct ? '<span class="layout-active-badge">✓ 当前</span>' : "") +
            "</div>" +
            '<div class="layout-card-title">' + ly.name + "</div>" +
            '<div class="layout-card-tags">' +
              '<span class="layout-tag-chip">' + (MS.LayoutPresets.STRUCTURE_LABELS[ly.structure] || ly.structure) + "</span>" +
              '<span class="layout-tag-chip is-muted">' + (MS.LayoutPresets.SHAPE_LABELS[ly.nodeShape] || ly.nodeShape) + "</span>" +
            "</div>";
          card.onclick = function () {
            recordUndo();
            doc.layoutId = ly.id;
            doc.layoutOverrides = {};
            renderAll();
            fitToView();
          };
          grid.appendChild(card);
        });
      }
      renderLayoutCards();
      return;
    }

    if (state.inspTab === "palette") {
      const allPalettes = MS.PalettePresets.list.concat(state.settings.customPalettes || []);
      const curPal = MS.PalettePresets.getById(doc.paletteId, state.settings.customPalettes);
      const cats = ["全部"];
      allPalettes.forEach(function (p) { if (cats.indexOf(p.category || "自定义") < 0) cats.push(p.category || "自定义"); });

      body.innerHTML =
        '<div class="insp-section">' +
          '<div class="insp-title"><span>自定义配色方案</span><button class="chip-btn" id="pl-save-custom">保存配色</button></div>' +
          '<div class="field-row"><label>画布底色 / 中心色</label><div><input type="color" id="pl-bg" value="' + curPal.bg + '"/> <input type="color" id="pl-root" value="' + curPal.rootFill + '"/></div></div>' +
          '<div class="field-row"><label>分支调色板</label><div class="color-dots" id="pl-branch-inputs"></div></div>' +
        "</div>" +
        '<div class="insp-section">' +
          '<div class="insp-title"><span>配色方案库 (' + allPalettes.length + ' 款)</span></div>' +
          '<div class="preset-filter" id="pl-cats"></div>' +
          '<div class="preset-grid" id="pl-grid"></div>' +
        "</div>";

      const branchInputs = body.querySelector("#pl-branch-inputs");
      const draftColors = curPal.branchColors.slice(0, 6);
      draftColors.forEach(function (col, idx) {
        const inp = document.createElement("input");
        inp.type = "color";
        inp.value = col;
        inp.style.width = "26px";
        inp.style.height = "22px";
        inp.onchange = function (e) { draftColors[idx] = e.target.value; };
        branchInputs.appendChild(inp);
      });

      body.querySelector("#pl-save-custom").onclick = function () {
        const bg = body.querySelector("#pl-bg").value;
        const rootFill = body.querySelector("#pl-root").value;
        const name = "自定义配色 " + ((state.settings.customPalettes || []).length + 1);
        const item = Object.assign({}, curPal, {
          id: "custom-pl-" + Date.now(),
          name: name,
          category: "自定义",
          bg: bg,
          rootFill: rootFill,
          branchColors: draftColors
        });
        state.settings.customPalettes = (state.settings.customPalettes || []).concat([item]);
        doc.paletteId = item.id;
        doc.customBackground = "";
        persistSettings();
        renderAll();
        showToast("已保存配色方案：" + name);
      };

      const catEl = body.querySelector("#pl-cats");
      cats.forEach(function (c) {
        const b = document.createElement("button");
        b.className = "chip-btn" + (c === state.paletteCatFilter ? " active" : "");
        b.textContent = c;
        b.onclick = function () { state.paletteCatFilter = c; renderInspector(); };
        catEl.appendChild(b);
      });

      const grid = body.querySelector("#pl-grid");
      allPalettes.filter(function (p) {
        return state.paletteCatFilter === "全部" || (p.category || "自定义") === state.paletteCatFilter;
      }).forEach(function (pl) {
        const card = document.createElement("button");
        card.className = "preset-card" + (doc.paletteId === pl.id ? " active" : "");
        const swatches = [pl.bg, pl.rootFill].concat(pl.branchColors.slice(0, 4)).map(function (c) {
          return '<span style="background:' + c + '"></span>';
        }).join("");
        card.innerHTML =
          '<div class="palette-swatches">' + swatches + "</div>" +
          '<div class="preset-card-title">' + pl.name + "</div>" +
          '<div class="preset-card-sub">' + pl.category + (pl.isDark ? " · 暗夜" : "") + "</div>";
        card.onclick = function () {
          recordUndo();
          doc.paletteId = pl.id;
          doc.customBackground = "";
          renderAll();
        };
        grid.appendChild(card);
      });
      return;
    }

    // Canvas Tab (Modern Card Architecture Matching Node Style Panel)
    const curPalCv = MS.PalettePresets.getById(doc.paletteId, state.settings.customPalettes);
    const activeBg = doc.customBackground || curPalCv.bg || "#F6FBF6";
    const parsedCvGrad = parseLinearGradientSpec(activeBg);
    let cvBgMode = parsedCvGrad ? "gradient" : "solid";
    let cvGradAngle = parsedCvGrad ? parsedCvGrad.angle : 135;
    let cvGradC1 = parsedCvGrad ? parsedCvGrad.c1 : "#F0FDF4";
    let cvGradC2 = parsedCvGrad ? parsedCvGrad.c2 : "#E0F2FE";
    const curGridMode = doc.showGrid === false ? "none" : (doc.gridStyle || "dot");

    const CANVAS_SOLID_SWATCHES = [
      { name: "梨想极浅绿", value: "#F6FBF6" },
      { name: "纯白画纸", value: "#FFFFFF" },
      { name: "晨露薄荷", value: "#ECFDF5" },
      { name: "青柠奶霜", value: "#F7FEE7" },
      { name: "晴空淡蓝", value: "#F0F9FF" },
      { name: "莫兰迪灰", value: "#F8FAFC" },
      { name: "暖杏米白", value: "#FFFBEB" },
      { name: "樱粉柔光", value: "#FFF1F2" },
      { name: "薰衣草雾", value: "#F5F3FF" },
      { name: "牛皮复古纸", value: "#F5EFE6" },
      { name: "护眼浅豆沙", value: "#E8F5E9" },
      { name: "静谧松林夜", value: "#0D1912" },
      { name: "深空极夜", value: "#0F172A" },
      { name: "午夜星云", value: "#1E1B4B" }
    ];
    const CANVAS_GRADIENT_PRESETS = [
      { name: "清风梨雾", value: "linear-gradient(135deg, #F0FDF4, #DCFCE7)" },
      { name: "海盐晨光", value: "linear-gradient(135deg, #F0F9FF, #E0E7FF)" },
      { name: "初夏蜜桃", value: "linear-gradient(135deg, #FFF1F2, #FEF3C7)" },
      { name: "青柠薄荷", value: "linear-gradient(135deg, #ECFDF5, #ECFCCB)" },
      { name: "云端梦幻", value: "linear-gradient(135deg, #F5F3FF, #FCE7F3)" },
      { name: "极昼奶油", value: "linear-gradient(135deg, #FFFBEB, #F8FAFC)" },
      { name: "暗夜翠谷", value: "linear-gradient(135deg, #0D1912, #15261D)" },
      { name: "深海极光", value: "linear-gradient(135deg, #0F172A, #1E1B4B)" }
    ];

    const cvSwatchesHtml = CANVAS_SOLID_SWATCHES.map(function (c) {
      const act = activeBg.toLowerCase() === c.value.toLowerCase();
      return '<button class="swatch-chip' + (act ? " active" : "") + '" type="button" data-cv-swatch="' + c.value + '" title="' + c.name + '" style="background:' + c.value + ';"></button>';
    }).join("");
    const cvGradsHtml = CANVAS_GRADIENT_PRESETS.map(function (g) {
      const act = activeBg.replace(/\s+/g, "").toLowerCase() === g.value.replace(/\s+/g, "").toLowerCase();
      return '<button class="grad-chip' + (act ? " active" : "") + '" type="button" data-cv-grad="' + g.value.replace(/"/g, "&quot;") + '" title="' + g.name + '" style="background:' + g.value + ';color:#163020;text-shadow:none;">' + g.name + "</button>";
    }).join("");
    const curBgHex = extractFirstHexColor(activeBg, curPalCv.bg || "#F6FBF6");

    body.innerHTML =
      '<div class="style-card" id="cv-preview-section">' +
        '<div class="style-card-hdr"><span>🖼️ 画布预览与背景网格</span><label style="display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:500;cursor:pointer;"><input type="checkbox" id="cv-grid" ' + (doc.showGrid !== false ? "checked" : "") + '/> 显示网格</label></div>' +
        '<div class="canvas-mini-preview" id="cv-mini-preview" style="background:' + activeBg.replace(/"/g, "&quot;") + ';">' +
          '<div class="canvas-mini-preview-node" style="background:' + curPalCv.rootFill + ";color:" + curPalCv.rootText + ';">PearMind</div>' +
          '<div class="canvas-mini-preview-node" style="background:' + curPalCv.nodeFill + ";color:" + curPalCv.nodeText + ";border:1.5px solid " + curPalCv.nodeBorder + ';">分支灵感</div>' +
        "</div>" +
        '<div class="grid-mode-pills">' +
          '<button type="button" class="chip-btn' + (curGridMode === "dot" ? " active" : "") + '" data-grid-mode="dot">点阵</button>' +
          '<button type="button" class="chip-btn' + (curGridMode === "line" ? " active" : "") + '" data-grid-mode="line">方格</button>' +
          '<button type="button" class="chip-btn' + (curGridMode === "cross" ? " active" : "") + '" data-grid-mode="cross">十字</button>' +
          '<button type="button" class="chip-btn' + (curGridMode === "none" ? " active" : "") + '" data-grid-mode="none">无网格</button>' +
        "</div>" +
      "</div>" +

      '<div class="style-card" id="cv-bg-section">' +
        '<div class="style-card-hdr">' +
          "<span>🎨 画布背景色彩</span>" +
          '<div class="mini-actions">' +
            '<label class="color-well-label" title="自定义纯色画布背景"><input type="color" id="cv-bg" value="' + curBgHex + '"/><span>调色</span></label>' +
            '<button class="chip-btn" type="button" id="cv-reset-bg" style="padding:3px 7px;font-size:11px;">默认</button>' +
          "</div>" +
        "</div>" +
        '<div class="fill-mode-tabs">' +
          '<button type="button" class="fill-mode-btn' + (cvBgMode === "solid" ? " active" : "") + '" data-cv-tab="solid">清透纯色</button>' +
          '<button type="button" class="fill-mode-btn' + (cvBgMode === "gradient" ? " active" : "") + '" data-cv-tab="gradient">柔光渐变</button>' +
        "</div>" +
        '<div id="cv-solid-pane" style="display:' + (cvBgMode === "solid" ? "block" : "none") + ';">' +
          '<div class="swatch-grid" style="margin-bottom:0;">' + cvSwatchesHtml + "</div>" +
        "</div>" +
        '<div id="cv-grad-pane" style="display:' + (cvBgMode === "gradient" ? "block" : "none") + ';">' +
          '<div class="grad-grid" style="grid-template-columns:repeat(2,minmax(0,1fr));">' + cvGradsHtml + "</div>" +
          '<div class="grad-composer">' +
            '<label class="color-well-label"><input type="color" id="cv-grad-c1" value="' + cvGradC1 + '"/><span>起</span></label>' +
            '<span style="font-size:11px;color:var(--ms-text-muted);">→</span>' +
            '<label class="color-well-label"><input type="color" id="cv-grad-c2" value="' + cvGradC2 + '"/><span>止</span></label>' +
            '<div style="display:flex;gap:3px;">' +
              [90, 135, 180, 45].map(function (ang) {
                return '<button type="button" class="chip-btn' + (cvGradAngle === ang ? " active" : "") + '" data-cv-angle="' + ang + '" style="padding:3px 5px;font-size:10px;">' + ang + "°</button>";
              }).join("") +
            "</div>" +
          "</div>" +
        "</div>" +
      "</div>" +

      '<div class="style-card" id="cv-assist-section">' +
        '<div class="style-card-hdr"><span>🧭 视图导览与交互辅助</span></div>' +
        '<div class="field-row"><label>显示右下角导航小地图</label><input type="checkbox" id="cv-minimap" ' + (state.showMinimap ? "checked" : "") + '/></div>' +
        '<div class="field-row"><label>自动跟随选中节点居中</label><input type="checkbox" id="cv-follow" ' + (state.autoFollow ? "checked" : "") + '/></div>' +
        '<div class="field-row"><label>拖拽中心对齐参考线</label><input type="checkbox" id="cv-snap" ' + (state.settings.snapGuidesEnabled !== false ? "checked" : "") + '/></div>' +
        '<div class="field-row" style="margin-bottom:0;"><label>新建节点防重叠避让</label><input type="checkbox" id="cv-no-overlap" ' + (state.settings.preventNodeOverlap !== false ? "checked" : "") + '/></div>' +
      "</div>" +

      '<div class="style-card" id="cv-actions-section" style="margin-bottom:0;">' +
        '<div class="style-card-hdr"><span>⚡ 画布快捷整理</span></div>' +
        '<div class="cv-action-grid">' +
          '<button type="button" class="chip-btn" id="cv-expand-all">展开全部节点</button>' +
          '<button type="button" class="chip-btn" id="cv-collapse-all">折叠一级以下</button>' +
          '<button type="button" class="chip-btn" id="cv-reset-offsets">重置全图偏移</button>' +
          '<button type="button" class="chip-btn" id="cv-fit-now">适应画布居中</button>' +
        "</div>" +
      "</div>";

    function syncCvMiniPreview(bgVal) {
      const mini = body.querySelector("#cv-mini-preview");
      if (mini) mini.style.background = bgVal || curPalCv.bg || "#F6FBF6";
    }
    function applyCanvasBg(bgVal) {
      recordUndo();
      doc.customBackground = bgVal;
      el("canvas-stage").style.background = bgVal || curPalCv.bg;
      syncCvMiniPreview(bgVal || curPalCv.bg);
      renderCanvas();
    }

    body.querySelector("#cv-grid").onchange = function (e) {
      recordUndo();
      doc.showGrid = e.target.checked;
      renderAll();
    };
    body.querySelectorAll("[data-grid-mode]").forEach(function (btn) {
      btn.onclick = function () {
        const mode = btn.getAttribute("data-grid-mode");
        recordUndo();
        if (mode === "none") {
          doc.showGrid = false;
        } else {
          doc.showGrid = true;
          doc.gridStyle = mode;
        }
        renderAll();
      };
    });
    body.querySelectorAll("[data-cv-tab]").forEach(function (tab) {
      tab.onclick = function () {
        const m = tab.getAttribute("data-cv-tab");
        body.querySelectorAll("[data-cv-tab]").forEach(function (b) { b.classList.toggle("active", b === tab); });
        body.querySelector("#cv-solid-pane").style.display = m === "solid" ? "block" : "none";
        body.querySelector("#cv-grad-pane").style.display = m === "gradient" ? "block" : "none";
      };
    });
    body.querySelectorAll("[data-cv-swatch]").forEach(function (btn) {
      btn.onclick = function () {
        applyCanvasBg(btn.getAttribute("data-cv-swatch"));
        renderInspector();
      };
    });
    body.querySelectorAll("[data-cv-grad]").forEach(function (btn) {
      btn.onclick = function () {
        applyCanvasBg(btn.getAttribute("data-cv-grad"));
        renderInspector();
      };
    });
    body.querySelector("#cv-bg").onchange = function (e) { applyCanvasBg(e.target.value); renderInspector(); };
    body.querySelector("#cv-reset-bg").onclick = function () { applyCanvasBg(""); renderInspector(); };

    function applyCustomCvGradient() {
      const gradStr = "linear-gradient(" + cvGradAngle + "deg, " + cvGradC1 + ", " + cvGradC2 + ")";
      applyCanvasBg(gradStr);
    }
    const cvG1 = body.querySelector("#cv-grad-c1");
    const cvG2 = body.querySelector("#cv-grad-c2");
    if (cvG1) cvG1.onchange = function (e) { cvGradC1 = e.target.value; applyCustomCvGradient(); };
    if (cvG2) cvG2.onchange = function (e) { cvGradC2 = e.target.value; applyCustomCvGradient(); };
    body.querySelectorAll("[data-cv-angle]").forEach(function (ab) {
      ab.onclick = function () {
        cvGradAngle = Number(ab.getAttribute("data-cv-angle")) || 135;
        body.querySelectorAll("[data-cv-angle]").forEach(function (x) { x.classList.toggle("active", x === ab); });
        applyCustomCvGradient();
      };
    });

    body.querySelector("#cv-minimap").onchange = function (e) { state.showMinimap = e.target.checked; renderMinimap(lastLayoutResult); };
    body.querySelector("#cv-follow").onchange = function (e) { state.autoFollow = e.target.checked; el("btn-follow").classList.toggle("active", state.autoFollow); };
    body.querySelector("#cv-snap").onchange = function (e) { state.settings.snapGuidesEnabled = e.target.checked; persistSettings(); };
    body.querySelector("#cv-no-overlap").onchange = function (e) { state.settings.preventNodeOverlap = e.target.checked; persistSettings(); };
    body.querySelector("#cv-reset-offsets").onclick = resetAllOffsets;
    body.querySelector("#cv-fit-now").onclick = function () { fitToView(); };
    body.querySelector("#cv-expand-all").onclick = function () { setAllCollapsed(doc.root, false); renderAll(); fitToView(); };
    body.querySelector("#cv-collapse-all").onclick = function () {
      if (doc.root.children) doc.root.children.forEach(function (c) { setAllCollapsed(c, true); });
      renderAll(); fitToView();
    };
  }

  function setAllCollapsed(node, val) {
    if (node.children && node.children.length) {
      node.collapsed = val;
      node.children.forEach(function (c) { setAllCollapsed(c, val); });
    }
  }

  // --- Outline View Synchronization ---
  function renderOutlinePane() {
    const pane = el("outline-pane");
    const stage = el("canvas-stage");
    pane.classList.toggle("visible", state.viewMode !== "mind");
    pane.classList.toggle("full", state.viewMode === "outline");
    stage.classList.toggle("hidden", state.viewMode === "outline");

    el("mode-mind").classList.toggle("active", state.viewMode === "mind");
    el("mode-split").classList.toggle("active", state.viewMode === "split");
    el("mode-outline").classList.toggle("active", state.viewMode === "outline");

    if (state.viewMode === "mind") return;
    const doc = activeDoc();
    const palette = MS.PalettePresets.getById(doc.paletteId, state.settings.customPalettes);
    MS.OutlineView.render(el("outline-list"), doc, state.selectedId, palette, {
      selectNode: function (id, shouldPan) {
        setSelection([id], id);
        renderAll();
        if (shouldPan && state.viewMode === "split") ensureNodeInSafeViewport(id);
      },
      renameNodeLive: function (id, val) {
        const res = findNodeAndParent(doc.root, id);
        if (!res) return;
        res.node.title = val;
        if (id === doc.root.id) doc.title = val;
        activeEntry().dirty = true;
        renderCanvas();
        renderTabs();
      },
      toggleCollapse: toggleCollapseNode,
      toggleTaskDone: toggleTaskDone,
      addChild: function (id, focusEdit) { addChildNode(id, !focusEdit); },
      addSibling: function (id, focusEdit) { addSiblingNode(id, !focusEdit); },
      indentNode: indentNode,
      outdentNode: outdentNode,
      deleteNode: deleteNode,
      moveNode: moveSiblingNode
    }, state.selectedIds);
  }

  function renderAll() {
    const doc = activeDoc();
    if (!doc) return;
    syncSelection(doc);
    applySettingsToDom();
    el("btn-undo").disabled = !(activeEntry() && activeEntry().undo.length);
    el("btn-redo").disabled = !(activeEntry() && activeEntry().redo.length);
    el("btn-ai").style.display = state.settings.aiEnabled === false ? "none" : "inline-flex";
    el("btn-focus").classList.toggle("active", state.focusMode);
    el("focus-banner").classList.toggle("open", state.focusMode);
    el("btn-follow").classList.toggle("active", state.autoFollow);
    el("btn-toggle-inspector").classList.toggle("active", state.inspectorOpen);
    setToolMode(state.toolMode);
    updateSelectionHud();

    renderTabs();
    renderCanvas();
    renderOutlinePane();
    renderInspector();
    if (typeof updateToolbarResponsiveLayout === "function") updateToolbarResponsiveLayout();
  }

  // --- Collision-Free Placement, Tree Editing & Clipboard ---
  function makeNewNodeWithDefaults(title) {
    const node = MS.IO.makeBasicNode(title);
    if (state.settings.defaultLeadIconEnabled === true) {
      node.leadIcon = { enabled: true, id: state.settings.defaultLeadIconId || "spark", color: "" };
    }
    return node;
  }

  function ensureNoOverlapForNodes(doc, targetIds) {
    if (!doc || !Array.isArray(targetIds) || !targetIds.length) return;
    if (state.settings.preventNodeOverlap === false) return;
    let layout = MS.LayoutEngine.computeLayout(doc, state.settings.customLayouts, state.settings.customPalettes);
    const isManual = layout.globalCfg && layout.globalCfg.structure === "manual";

    targetIds.forEach(function (nid) {
      let info = layout.nodeMap[nid];
      if (!info) return;
      if (isManual && !info.node.manualPos) {
        info.node.manualPos = { x: info.x, y: info.y };
      }
      for (let attempt = 0; attempt < 40; attempt++) {
        info = layout.nodeMap[nid];
        if (!info) break;
        const collider = layout.nodes.find(function (other) {
          if (other.isSummaryNode || other.id === nid) return false;
          if (isDescendant(doc.root, nid, other.id)) return false;
          return MS.LayoutEngine.boxesOverlap(info, other, 8);
        });
        if (!collider) break;

        const pRes = findNodeAndParent(doc.root, nid);
        const pInfo = (pRes && pRes.parent) ? layout.nodeMap[pRes.parent.id] : null;
        const pStruct = (pInfo && pInfo.cfg && pInfo.cfg.structure) || layout.globalCfg.structure;
        const horizontal = pStruct === "org-down" || pStruct === "org-up" || pStruct === "timeline-h";

        let stepX = 0, stepY = 0;
        if (horizontal) {
          stepX = Math.max(24, (collider.x + collider.w + 18) - info.x);
        } else {
          stepY = Math.max(20, (collider.y + collider.h + 14) - info.y);
        }

        if (isManual) {
          const cur = info.node.manualPos || { x: info.x, y: info.y };
          info.node.manualPos = { x: cur.x + stepX, y: cur.y + stepY };
        } else {
          info.node.dx = (info.node.dx || 0) + stepX;
          info.node.dy = (info.node.dy || 0) + stepY;
        }
        layout = MS.LayoutEngine.computeLayout(doc, state.settings.customLayouts, state.settings.customPalettes);
      }
    });
  }

  function selectNode(id, shouldFollow) {
    setSelection([id], id);
    renderAll();
    if (shouldFollow && state.autoFollow) ensureNodeInSafeViewport(id);
  }

  function addChildNode(parentId, startInlineEdit) {
    const doc = activeDoc();
    const res = findNodeAndParent(doc.root, parentId || state.selectedId || doc.root.id);
    if (!res) return null;
    recordUndo();
    res.node.collapsed = false;
    const child = makeNewNodeWithDefaults("新分支主题");
    res.node.children = res.node.children || [];
    res.node.children.push(child);
    ensureNoOverlapForNodes(doc, [child.id]);
    markNodesCreated([child.id]);
    setSelection([child.id], child.id);
    renderAll();
    if (state.autoFollow) ensureNodeInSafeViewport(child.id, true);
    if (startInlineEdit && state.settings.autoEditNewNode !== false) {
      setTimeout(function () { beginInlineEdit(child.id); }, 25);
    }
    return child;
  }

  function addSiblingNode(nodeId, startInlineEdit) {
    const doc = activeDoc();
    const targetId = nodeId || state.selectedId || doc.root.id;
    if (targetId === doc.root.id) return addChildNode(doc.root.id, startInlineEdit);
    const res = findNodeAndParent(doc.root, targetId);
    if (!res || !res.parent) return null;
    recordUndo();
    const siblings = res.parent.children;
    const idx = siblings.indexOf(res.node);
    const sib = makeNewNodeWithDefaults("新主题");
    if (res.node.side) sib.side = res.node.side;
    siblings.splice(idx + 1, 0, sib);
    ensureNoOverlapForNodes(doc, [sib.id]);
    markNodesCreated([sib.id]);
    setSelection([sib.id], sib.id);
    renderAll();
    if (state.autoFollow) ensureNodeInSafeViewport(sib.id, true);
    if (startInlineEdit && state.settings.autoEditNewNode !== false) {
      setTimeout(function () { beginInlineEdit(sib.id); }, 25);
    }
    return sib;
  }

  function removeNodeById(doc, targetId) {
    const res = findNodeAndParent(doc.root, targetId);
    if (!res || !res.parent) return null;
    const siblings = res.parent.children;
    const idx = siblings.indexOf(res.node);
    siblings.splice(idx, 1);
    const removedSet = {};
    (function collect(n) {
      removedSet[n.id] = true;
      if (n.children) n.children.forEach(collect);
    })(res.node);
    doc.associations = (doc.associations || []).filter(function (a) {
      return !removedSet[a.fromId] && !removedSet[a.toId];
    });
    return siblings.length ? siblings[Math.max(0, idx - 1)].id : res.parent.id;
  }

  function deleteNode(nodeId) {
    const doc = activeDoc();
    const targets = nodeId ? [nodeId] : getTopLevelSelectedIds(doc, state.selectedIds);
    const deletable = targets.filter(function (id) { return id && id !== doc.root.id; });
    if (!deletable.length) {
      showToast("中心主题不可删除");
      return;
    }
    recordUndo();
    let fallbackId = doc.root.id;
    deletable.forEach(function (id) {
      const fb = removeNodeById(doc, id);
      if (fb) fallbackId = fb;
    });
    if (!findNodeAndParent(doc.root, fallbackId)) fallbackId = doc.root.id;
    setSelection([fallbackId], fallbackId);
    renderAll();
  }

  function indentNode(nodeId) {
    const doc = activeDoc();
    const res = findNodeAndParent(doc.root, nodeId);
    if (!res || !res.parent) return;
    const sibs = res.parent.children;
    const idx = sibs.indexOf(res.node);
    if (idx <= 0) return;
    recordUndo();
    sibs.splice(idx, 1);
    const newParent = sibs[idx - 1];
    newParent.collapsed = false;
    newParent.children = newParent.children || [];
    newParent.children.push(res.node);
    renderAll();
  }

  function outdentNode(nodeId) {
    const doc = activeDoc();
    const res = findNodeAndParent(doc.root, nodeId);
    if (!res || !res.parent || res.parent.id === doc.root.id) return;
    const grand = findNodeAndParent(doc.root, res.parent.id);
    if (!grand || !grand.parent) return;
    recordUndo();
    const oldSibs = res.parent.children;
    oldSibs.splice(oldSibs.indexOf(res.node), 1);
    const grandSibs = grand.parent.children;
    grandSibs.splice(grandSibs.indexOf(res.parent) + 1, 0, res.node);
    renderAll();
  }

  function moveSiblingNode(nodeId, delta) {
    const doc = activeDoc();
    const res = findNodeAndParent(doc.root, nodeId);
    if (!res || !res.parent) return;
    const sibs = res.parent.children;
    const idx = sibs.indexOf(res.node);
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= sibs.length) return;
    recordUndo();
    sibs.splice(idx, 1);
    sibs.splice(nextIdx, 0, res.node);
    renderAll();
  }

  function toggleCollapseNode(nodeId) {
    const doc = activeDoc();
    const res = findNodeAndParent(doc.root, nodeId || state.selectedId);
    if (!res || !res.node.children || !res.node.children.length) return;
    recordUndo();
    res.node.collapsed = !res.node.collapsed;
    renderAll();
  }

  function toggleTaskOnNode(nodeId) {
    const doc = activeDoc();
    const targets = nodeId ? [findNodeAndParent(doc.root, nodeId)].filter(Boolean).map(function (r) { return r.node; }) : getSelectedNodes();
    if (!targets.length) return;
    recordUndo();
    const shouldDisable = targets.every(function (n) { return n.task && n.task.enabled; });
    targets.forEach(function (n) {
      n.task = shouldDisable ? null : { enabled: true, done: false };
    });
    renderAll();
  }

  function toggleTaskDone(nodeId) {
    const doc = activeDoc();
    const res = findNodeAndParent(doc.root, nodeId);
    if (!res || !res.node.task) return;
    recordUndo();
    res.node.task.done = !res.node.task.done;
    renderAll();
  }

  function resetNodeOffset(nodeId) {
    const doc = activeDoc();
    const targets = nodeId ? [findNodeAndParent(doc.root, nodeId)].filter(Boolean).map(function (r) { return r.node; }) : getSelectedNodes();
    if (!targets.length) return;
    recordUndo();
    targets.forEach(function (n) {
      n.dx = 0;
      n.dy = 0;
      delete n.manualPos;
    });
    renderAll();
    showToast(targets.length > 1 ? "已批量重置 " + targets.length + " 个节点位置" : "已重置节点位置");
  }

  function openLeadIconPickerForSelection() {
    const nodes = getSelectedNodes();
    const primary = nodes[0];
    MS.Modals.openNodeIconModal(primary.leadIcon, function (iconId, color, keepOpen) {
      recordUndo();
      getSelectedNodes().forEach(function (n) {
        n.leadIcon = { enabled: true, id: iconId, color: color || "" };
      });
      renderAll();
      if (!keepOpen) showToast("已更新前置图标");
    }, function () {
      recordUndo();
      getSelectedNodes().forEach(function (n) {
        if (n.leadIcon) n.leadIcon.enabled = false;
        else n.leadIcon = null;
      });
      renderAll();
      showToast("已关闭前置图标");
    });
  }

  // --- Select All, Copy, Cut, Paste, Duplicate ---
  function regenerateSubtreeIds(node, idMap, resetRootPos, manualShiftPx) {
    const clone = JSON.parse(JSON.stringify(node));
    function walk(n, isRoot) {
      const oldId = n.id;
      const nextId = MS.IO.genId("node");
      idMap[oldId] = nextId;
      n.id = nextId;
      if (isRoot && resetRootPos) {
        n.dx = 0;
        n.dy = 0;
        delete n.manualPos;
      } else if (manualShiftPx && n.manualPos && typeof n.manualPos.x === "number") {
        n.manualPos = { x: n.manualPos.x + manualShiftPx, y: n.manualPos.y + manualShiftPx };
      }
      if (n.children) {
        n.children.forEach(function (c) { walk(c, false); });
      }
    }
    walk(clone, true);
    return clone;
  }

  function remapSubtreeLinks(nodes, idMap) {
    function walk(n) {
      if (n.link && n.link.startsWith("node://")) {
        const oldTarget = n.link.slice(7);
        if (idMap[oldTarget]) n.link = "node://" + idMap[oldTarget];
      }
      if (n.children) n.children.forEach(walk);
    }
    nodes.forEach(walk);
  }

  function serializeNodesToOutline(nodes) {
    const lines = [];
    function walk(n, depth) {
      lines.push("  ".repeat(depth) + (n.task && n.task.enabled ? (n.task.done ? "[x] " : "[ ] ") : "") + String(n.title || "").replace(/\r?\n/g, " "));
      if (n.children) n.children.forEach(function (c) { walk(c, depth + 1); });
    }
    nodes.forEach(function (n) { walk(n, 0); });
    return lines.join("\n");
  }

  function selectAllNodes() {
    const doc = activeDoc();
    if (!doc) return;
    if (!lastLayoutResult) renderCanvas();
    const allIds = [];
    (lastLayoutResult ? lastLayoutResult.nodes : []).forEach(function (info) {
      if (!info.isSummaryNode && info.id) allIds.push(info.id);
    });
    if (!allIds.length) {
      (function walk(n) {
        allIds.push(n.id);
        if (!n.collapsed && n.children) n.children.forEach(walk);
      })(doc.root);
    }
    setSelection(allIds, state.selectedId && allIds.indexOf(state.selectedId) >= 0 ? state.selectedId : allIds[0]);
    renderAll();
    showToast("已全选 " + state.selectedIds.length + " 个节点");
  }

  function copySelectedNodes(quiet) {
    const doc = activeDoc();
    if (!doc) return 0;
    const topIds = getTopLevelSelectedIds(doc, state.selectedIds);
    const cloned = [];
    topIds.forEach(function (id) {
      const r = findNodeAndParent(doc.root, id);
      if (r) cloned.push(JSON.parse(JSON.stringify(r.node)));
    });
    if (!cloned.length) return 0;
    const textSig = serializeNodesToOutline(cloned);
    state.internalClipboard = {
      textSignature: textSig,
      pasteCount: 0,
      nodes: cloned
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(textSig).catch(function () {});
    }
    if (!quiet) showToast("已复制 " + cloned.length + " 个节点分支");
    return cloned.length;
  }

  function cutSelectedNodes() {
    const doc = activeDoc();
    if (!doc) return 0;
    const count = copySelectedNodes(true);
    if (!count) return 0;
    const topIds = getTopLevelSelectedIds(doc, state.selectedIds).filter(function (id) { return id !== doc.root.id; });
    if (topIds.length) {
      recordUndo();
      let fallback = doc.root.id;
      topIds.forEach(function (id) {
        const fb = removeNodeById(doc, id);
        if (fb) fallback = fb;
      });
      setSelection([fallback], fallback);
      renderAll();
      showToast("已剪切 " + topIds.length + " 个节点分支");
    } else {
      showToast("中心主题不可剪切（已复制到剪贴板）");
    }
    return count;
  }

  function peekClipboardSourceNodes(externalText) {
    let sourceNodes = null;
    let fromInternal = false;
    const extTrim = String(externalText || "").trim();
    if (state.internalClipboard && state.internalClipboard.nodes && state.internalClipboard.nodes.length &&
        (!extTrim || extTrim === state.internalClipboard.textSignature.trim())) {
      sourceNodes = state.internalClipboard.nodes;
      fromInternal = true;
    } else if (extTrim) {
      const parsed = MS.IO.parsePlainText(extTrim, "粘贴内容");
      if (parsed && parsed.root) {
        sourceNodes = [parsed.root];
      }
    }
    return { sourceNodes: sourceNodes, fromInternal: fromInternal };
  }

  function countSubtreeNodes(nodes) {
    let count = 0;
    (function walk(list) {
      if (!list) return;
      for (let i = 0; i < list.length; i++) {
        count += 1;
        if (list[i].children && list[i].children.length) walk(list[i].children);
      }
    })(nodes);
    return count;
  }

  function pasteNodes(externalText, opts) {
    const doc = activeDoc();
    if (!doc) return [];
    const options = opts || {};
    const onlyRootNode = !!options.onlyRootNode;
    const targetRes = findNodeAndParent(doc.root, state.selectedId || doc.root.id);
    const parentNode = targetRes ? targetRes.node : doc.root;
    const parentInfo = lastLayoutResult && lastLayoutResult.nodeMap[parentNode.id];
    const cfg = MS.LayoutPresets.getById(doc.layoutId, state.settings.customLayouts);
    const effStruct = (doc.layoutOverrides && doc.layoutOverrides.structure) || cfg.structure;
    const isManual = effStruct === "manual";

    const resolved = peekClipboardSourceNodes(externalText);
    const sourceNodes = resolved.sourceNodes;
    if (!sourceNodes || !sourceNodes.length) return [];
    if (resolved.fromInternal && state.internalClipboard) {
      state.internalClipboard.pasteCount = (state.internalClipboard.pasteCount || 0) + 1;
    }

    recordUndo();
    parentNode.collapsed = false;
    parentNode.children = parentNode.children || [];

    const idMap = {};
    const pasteShift = isManual ? ((state.internalClipboard ? state.internalClipboard.pasteCount : 1) * 32) : 0;
    const createdNodes = [];
    const createdIds = [];
    const allAnimIds = [];

    sourceNodes.forEach(function (src, idx) {
      const srcPrepared = onlyRootNode ? Object.assign({}, src, { children: [] }) : src;
      const fresh = regenerateSubtreeIds(srcPrepared, idMap, !isManual, pasteShift);
      if (parentNode.id === doc.root.id && effStruct === "mind-balanced" && !fresh.side) {
        if (parentInfo && lastLayoutResult) {
          fresh.side = (parentNode.children.length % 2 === 1) ? "left" : "right";
        }
      } else if (parentNode.id !== doc.root.id) {
        delete fresh.side;
      }
      if (isManual && !fresh.manualPos && parentInfo) {
        fresh.manualPos = { x: parentInfo.x + parentInfo.w + 56, y: parentInfo.y + idx * 54 };
      }
      parentNode.children.push(fresh);
      createdNodes.push(fresh);
      createdIds.push(fresh.id);
      (function collectIds(n) {
        allAnimIds.push(n.id);
        if (n.children) n.children.forEach(collectIds);
      })(fresh);
    });

    remapSubtreeLinks(createdNodes, idMap);
    ensureNoOverlapForNodes(doc, createdIds);
    markNodesCreated(allAnimIds);
    setSelection(createdIds, createdIds[0]);
    renderAll();
    if (createdIds.length) ensureNodeInSafeViewport(createdIds[0]);
    showToast(onlyRootNode ? ("已仅粘贴 " + createdIds.length + " 个单节点") : ("已粘贴 " + createdIds.length + " 个节点分支"));
    return createdNodes;
  }

  function pasteInteractive(externalText) {
    const resolved = peekClipboardSourceNodes(externalText);
    const sourceNodes = resolved.sourceNodes;
    if (!sourceNodes || !sourceNodes.length) return [];
    const totalCount = countSubtreeNodes(sourceNodes);
    if (totalCount > sourceNodes.length && MS.Modals && MS.Modals.openPasteChoiceModal) {
      MS.Modals.openPasteChoiceModal({
        rootCount: sourceNodes.length,
        totalCount: totalCount,
        previewTitle: sourceNodes[0] && sourceNodes[0].title
      }, function (onlyRoot) {
        pasteNodes(externalText, { onlyRootNode: !!onlyRoot });
      });
      return [];
    }
    return pasteNodes(externalText, { onlyRootNode: false });
  }

  function duplicateSelectedNodes() {
    const doc = activeDoc();
    if (!doc) return [];
    const topIds = getTopLevelSelectedIds(doc, state.selectedIds).filter(function (id) { return id !== doc.root.id; });
    if (!topIds.length) {
      showToast("中心主题不可直接克隆，请选中子分支后操作");
      return [];
    }
    const cfg = MS.LayoutPresets.getById(doc.layoutId, state.settings.customLayouts);
    const isManual = ((doc.layoutOverrides && doc.layoutOverrides.structure) || cfg.structure) === "manual";
    recordUndo();
    const idMap = {};
    const createdNodes = [];
    const createdIds = [];
    const allAnimIds = [];

    topIds.forEach(function (id) {
      const res = findNodeAndParent(doc.root, id);
      if (!res || !res.parent) return;
      const fresh = regenerateSubtreeIds(res.node, idMap, !isManual, isManual ? 30 : 0);
      const idx = res.parent.children.indexOf(res.node);
      res.parent.children.splice(idx + 1, 0, fresh);
      createdNodes.push(fresh);
      createdIds.push(fresh.id);
      (function collectIds(n) {
        allAnimIds.push(n.id);
        if (n.children) n.children.forEach(collectIds);
      })(fresh);
    });
    remapSubtreeLinks(createdNodes, idMap);
    ensureNoOverlapForNodes(doc, createdIds);
    markNodesCreated(allAnimIds);
    setSelection(createdIds, createdIds[0]);
    renderAll();
    if (createdIds.length) ensureNodeInSafeViewport(createdIds[0]);
    showToast("已克隆 " + createdIds.length + " 个节点副本");
    return createdNodes;
  }

  function resetAllOffsets() {
    const doc = activeDoc();
    recordUndo();
    (function walk(n) {
      n.dx = 0;
      n.dy = 0;
      delete n.manualPos;
      if (n.children) n.children.forEach(walk);
    })(doc.root);
    renderAll();
    showToast("已重置全图节点偏移");
  }

  function addSummaryForNode(nodeId) {
    const doc = activeDoc();
    const res = findNodeAndParent(doc.root, nodeId || state.selectedId);
    if (!res) return;
    recordUndo();
    doc.summaries = doc.summaries || [];
    if (res.parent) {
      const idx = res.parent.children.indexOf(res.node);
      doc.summaries.push({
        id: MS.IO.genId("sum"),
        parentId: res.parent.id,
        startIdx: idx,
        endIdx: idx,
        style: "curly",
        summaryNode: MS.IO.makeBasicNode("概括主题")
      });
    } else if (res.node.children && res.node.children.length) {
      doc.summaries.push({
        id: MS.IO.genId("sum"),
        parentId: res.node.id,
        startIdx: 0,
        endIdx: res.node.children.length - 1,
        style: "curly",
        summaryNode: MS.IO.makeBasicNode("总览概括")
      });
    }
    renderAll();
  }

  // --- Inline Editor (aligned accurately to node box, hides underlying SVG text, auto-expands cleanly) ---
  let editorMeasureCtx = null;
  function beginInlineEdit(nodeId) {
    const doc = activeDoc();
    const targetId = nodeId || state.selectedId;
    if (state.editingNodeId === targetId && el("inline-editor-shell").style.display === "flex") return;
    const res = findNodeInDoc(doc, targetId);
    const info = lastLayoutResult && lastLayoutResult.nodeMap[targetId];
    if (!res || !info) return;

    state.editingNodeId = targetId;
    const svgText = document.querySelector('#nodes-layer [data-node-id="' + targetId + '"] .node-title-text');
    if (svgText) {
      svgText.setAttribute("opacity", "0");
      svgText.setAttribute("data-editing-hidden", "true");
    }

    const palette = (lastLayoutResult && lastLayoutResult.palette) || MS.PalettePresets.getById(doc.paletteId, state.settings.customPalettes);
    const st = res.node.style || {};
    const shape = info.shape || "rounded";
    const stageRect = el("canvas-stage").getBoundingClientRect();
    const baseW = Math.max(64, Math.round(info.w * state.zoom));
    const baseH = Math.max(30, Math.round(info.h * state.zoom));
    const screenCx = stageRect.left + state.panX + (info.x + info.w / 2) * state.zoom;
    const screenCy = stageRect.top + state.panY + (info.y + info.h / 2) * state.zoom;
    const fontSizePx = Math.max(12, Math.round(info.m.fontSize * state.zoom));

    const rawFill = st.fill || (info.depth === 0 ? palette.rootFill : (shape === "underline" || shape === "borderless" ? "transparent" : palette.nodeFill));
    const rawStroke = st.border || (info.depth === 0 ? palette.rootFill : (info.depth === 1 ? info.branchColor : palette.nodeBorder));
    const strokeW = Math.max(1.5, Number(st.borderWidth) || (info.depth <= 1 ? 1.8 : 1.4));
    const textCol = st.textColor || (info.depth === 0 ? palette.rootText : palette.nodeText);
    const bgCanvasHex = extractFirstHexColor(doc.customBackground || palette.bg, "#FFFFFF");
    const resolvedBg = rawFill === "transparent" ? bgCanvasHex : rawFill;

    const shell = el("inline-editor-shell");
    const editor = el("inline-editor");
    shell.style.background = resolvedBg;
    shell.style.color = textCol;
    shell.style.clipPath = "none";
    shell.style.boxShadow = "0 0 0 3px var(--ms-accent-soft), var(--ms-shadow)";
    shell.style.filter = "none";

    if (shape === "pill") {
      shell.style.borderRadius = "999px";
      shell.style.border = Math.max(1.5, Math.round(strokeW)) + "px solid " + (rawStroke === "transparent" ? "var(--ms-accent)" : rawStroke);
    } else if (shape === "sharp") {
      shell.style.borderRadius = Math.max(2, Math.round(3 * state.zoom)) + "px";
      shell.style.border = Math.max(1.5, Math.round(strokeW)) + "px solid " + (rawStroke === "transparent" ? "var(--ms-accent)" : rawStroke);
    } else if (shape === "underline") {
      shell.style.borderRadius = "6px 6px 0 0";
      shell.style.border = "none";
      shell.style.borderBottom = Math.max(2.5, Math.round(strokeW + 1)) + "px solid " + (st.border ? rawStroke : (info.branchColor || "#16A34A"));
    } else if (shape === "borderless") {
      shell.style.borderRadius = "6px";
      shell.style.border = "1.5px dashed var(--ms-accent)";
    } else if (shape === "hexagon") {
      shell.style.borderRadius = "0px";
      shell.style.border = "2px solid " + (rawStroke === "transparent" ? "var(--ms-accent)" : rawStroke);
      shell.style.boxShadow = "none";
      shell.style.filter = "drop-shadow(0 3px 10px rgba(22, 163, 74, 0.30))";
    } else {
      shell.style.borderRadius = Math.max(6, Math.round(10 * state.zoom)) + "px";
      shell.style.border = Math.max(1.5, Math.round(strokeW)) + "px solid " + (rawStroke === "transparent" ? "var(--ms-accent)" : rawStroke);
    }

    editor.value = res.node.title;
    editor.style.fontFamily = info.m.fontFamily;
    editor.style.fontSize = fontSizePx + "px";
    editor.style.fontWeight = info.m.fontWeight;
    editor.style.fontStyle = info.m.fontStyle || "normal";
    editor.style.textAlign = "center";
    editor.style.color = textCol;

    function syncEditorGeometry() {
      if (!editorMeasureCtx) {
        editorMeasureCtx = document.createElement("canvas").getContext("2d");
      }
      editorMeasureCtx.font = (info.m.fontStyle === "italic" ? "italic " : "") + info.m.fontWeight + " " + fontSizePx + "px " + info.m.fontFamily;
      const lines = String(editor.value || " ").split(/\r?\n/);
      let maxLineW = 0;
      lines.forEach(function (l) { maxLineW = Math.max(maxLineW, editorMeasureCtx.measureText(l).width); });
      const extraPadW = shape === "hexagon" ? Math.round(36 * state.zoom) : Math.round(28 * state.zoom);
      const desiredW = Math.max(baseW, Math.ceil(maxLineW) + extraPadW);
      const maxW = Math.max(200, Math.min(480, stageRect.width - 28));
      const boxW = Math.min(maxW, desiredW);
      shell.style.padding = shape === "hexagon" ? ("4px " + Math.max(14, Math.round(16 * state.zoom)) + "px") : "4px 10px";
      shell.style.width = boxW + "px";

      editor.style.height = "auto";
      const textH = Math.max(Math.round(fontSizePx * 1.4), editor.scrollHeight);
      editor.style.height = textH + "px";
      const boxH = Math.max(baseH, Math.min(240, textH + 12));
      shell.style.height = boxH + "px";

      const clampedX = Math.max(stageRect.left + 8, Math.min(stageRect.right - boxW - 8, Math.round(screenCx - boxW / 2)));
      const clampedY = Math.max(stageRect.top + 8, Math.min(stageRect.bottom - boxH - 8, Math.round(screenCy - boxH / 2)));
      shell.style.left = clampedX + "px";
      shell.style.top = clampedY + "px";

      if (shape === "hexagon") {
        const cut = Math.min(Math.round(14 * state.zoom), Math.round(boxH * 0.36));
        shell.style.clipPath = "polygon(" + cut + "px 0%, calc(100% - " + cut + "px) 0%, 100% 50%, calc(100% - " + cut + "px) 100%, " + cut + "px 100%, 0% 50%)";
      }
    }

    shell.style.display = "flex";
    syncEditorGeometry();
    editor.focus();
    editor.select();

    let finished = false;
    function cleanup() {
      shell.style.display = "none";
      editor.onblur = null;
      editor.onkeydown = null;
      editor.oninput = null;
      state.editingNodeId = null;
    }

    function commit() {
      if (finished) return;
      finished = true;
      const val = editor.value.trim();
      cleanup();
      if (val && val !== res.node.title) {
        recordUndo();
        res.node.title = val;
        if (res.node.id === doc.root.id) doc.title = val;
        ensureNoOverlapForNodes(doc, [res.node.id]);
        renderAll();
      } else {
        renderCanvas();
      }
    }

    editor.oninput = syncEditorGeometry;
    editor.onblur = commit;
    editor.onkeydown = function (e) {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        commit();
      } else if (e.key === "Escape") {
        e.preventDefault();
        if (finished) return;
        finished = true;
        cleanup();
        renderCanvas();
      }
    };
  }

  // --- Unified Search Index (Mindmap Nodes + Application Settings & Actions) ---
  const SEARCHABLE_SETTINGS_INDEX = [
    { id: "cfg-theme", label: "应用界面主题 / 深色暗黑护眼模式", category: "设置 · 常规与外观", keywords: "theme dark light 主题 深色 浅色 暗夜 护眼 外观", action: "settings", settingsTab: "general", controlId: "sg-theme" },
    { id: "cfg-density", label: "工具栏与面板视觉密度（紧凑 / 宽松大触控）", category: "设置 · 常规与外观", keywords: "density 密度 紧凑 宽松 界面 尺寸", action: "settings", settingsTab: "general", controlId: "sg-density" },
    { id: "cfg-def-layout", label: "新建导图默认布局预设", category: "设置 · 常规与外观", keywords: "default layout 默认 布局 新建", action: "settings", settingsTab: "general", controlId: "sg-layout" },
    { id: "cfg-def-pal", label: "新建导图默认配色方案", category: "设置 · 常规与外观", keywords: "default palette 默认 配色 梨想清风 颜色", action: "settings", settingsTab: "general", controlId: "sg-palette" },
    { id: "cfg-def-grid", label: "默认显示画布点阵网格", category: "设置 · 常规与外观", keywords: "grid 网格 点阵 默认", action: "settings", settingsTab: "general", controlId: "sg-grid" },
    { id: "cfg-def-minimap", label: "默认显示右下角导航小地图", category: "设置 · 常规与外观", keywords: "minimap 小地图 导航 默认", action: "settings", settingsTab: "general", controlId: "sg-minimap" },
    { id: "cfg-tool-mode", label: "默认左键工具模式（框选多选 / 抓手平移）", category: "设置 · 画布与交互", keywords: "tool select pan 框选 多选 抓手 平移 工具", action: "settings", settingsTab: "interaction", controlId: "si-tool" },
    { id: "cfg-wheel", label: "鼠标滚轮缩放或上下滚动行为", category: "设置 · 画布与交互", keywords: "wheel scroll zoom 滚轮 缩放 灵敏度 滚动", action: "settings", settingsTab: "interaction", controlId: "si-wheel" },
    { id: "cfg-overlap", label: "新建节点防重叠自动避让", category: "设置 · 画布与交互", keywords: "overlap 重叠 避让 新建", action: "settings", settingsTab: "interaction", controlId: "si-overlap" },
    { id: "cfg-guides", label: "拖拽对齐参考线与视口安全跟随", category: "设置 · 画布与交互", keywords: "guides snap follow 对齐 参考线 跟随", action: "settings", settingsTab: "interaction", controlId: "si-guides" },
    { id: "cfg-anim-all", label: "全局微交互与点击水波纹动效开关", category: "设置 · 动效与体验", keywords: "animation ripple 动效 动画 水波纹 反馈 速度", action: "settings", settingsTab: "animations", controlId: "sa-all" },
    { id: "cfg-anim-wobble", label: "新建 / 粘贴节点弹性晃动动画", category: "设置 · 动效与体验", keywords: "wobble 晃动 抖动 新建节点 动画 弹性", action: "settings", settingsTab: "animations", controlId: "sa-wobble" },
    { id: "cfg-anim-viewport", label: "适应画布与节点聚焦平滑缓动", category: "设置 · 动效与体验", keywords: "smooth viewport 平滑 缓动 聚焦 动画", action: "settings", settingsTab: "animations", controlId: "sa-viewport" },
    { id: "cfg-font", label: "全局默认字体与 Windows 本地字体库刷新", category: "设置 · 字体与图标", keywords: "font typography 字体 本地 得意黑 开源字体 字号", action: "settings", settingsTab: "typography", controlId: "st-global-font" },
    { id: "cfg-lead-icon", label: "节点前置统一小图标默认开关与选择", category: "设置 · 字体与图标", keywords: "lead icon 小图标 节点图标 默认", action: "settings", settingsTab: "typography", controlId: "st-def-lead-en" },
    { id: "cfg-shortcuts", label: "快捷键管理与自定义键位", category: "设置 · 快捷键管理", keywords: "shortcut hotkey keybinding 快捷键 键位 ctrl+v", action: "settings", settingsTab: "shortcuts", controlId: "sk-filter" },
    { id: "cfg-ai", label: "AI 智能助手开关、API Key 与模型配置", category: "设置 · AI 与关于", keywords: "ai openai deepseek qwen ollama api key 模型 智能助手", action: "settings", settingsTab: "ai_about", controlId: "sa-ai-en" },
    { id: "cfg-contact", label: "关于 PearMind、作者反馈邮箱与 MindSpace 致谢", category: "设置 · 联系我", keywords: "about contact email pearmind@icloud.com 关于 联系 反馈 潘佳文 mindspace", action: "settings", settingsTab: "contact", controlId: "set-contact-copy" },
    { id: "insp-canvas", label: "当前画布背景色、渐变壁纸与网格风格设置", category: "右侧面板 · 画布", keywords: "canvas background grid 画布 背景 渐变 点阵 方格 十字 小地图", action: "inspector", inspTab: "canvas" },
    { id: "insp-layout", label: "54 款预设布局库与图形微调", category: "右侧面板 · 布局", keywords: "layout structure fishbone 布局 鱼骨 逻辑 时间轴 组织图", action: "inspector", inspTab: "layout" },
    { id: "insp-palette", label: "64 款精选视觉配色方案库", category: "右侧面板 · 配色", keywords: "palette color 配色 色彩 梨想 主题色", action: "inspector", inspTab: "palette" },
    { id: "insp-style", label: "选中节点填充色、渐变色、边框、文字与字号滑块", category: "右侧面板 · 节点样式", keywords: "node style dopamine gradient size 节点样式 多巴胺 渐变 边框 字号", action: "inspector", inspTab: "style" },
    { id: "tool-visio", label: "内置 Visio (.vsdx / .vdx) 图纸查看器", category: "工作区工具", keywords: "visio vsdx vdx viewer 流程图 查看器 导出", action: "visio" },
    { id: "tool-export", label: "导出为 Visio / PDF / PNG / SVG / Markdown", category: "工作区工具", keywords: "export pdf png svg markdown opml vsdx 导出", action: "export" }
  ];

  let searchFocusIdx = -1;
  let searchRenderEntries = [];

  function escapeSearchHtml(str) {
    return String(str || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  function highlightMatchHtml(text, query) {
    const raw = String(text || "");
    if (!query) return escapeSearchHtml(raw);
    const low = raw.toLowerCase();
    const qLow = query.toLowerCase();
    const idx = low.indexOf(qLow);
    if (idx < 0) return escapeSearchHtml(raw);
    return escapeSearchHtml(raw.slice(0, idx)) + "<mark>" + escapeSearchHtml(raw.slice(idx, idx + query.length)) + "</mark>" + escapeSearchHtml(raw.slice(idx + query.length));
  }

  function activateSearchSettingItem(item) {
    if (!item) return;
    el("search-bar").classList.remove("open");
    if (item.action === "settings") {
      openSettingsModalTo(item.settingsTab || "general", item.controlId || "");
    } else if (item.action === "inspector") {
      state.inspectorOpen = true;
      state.inspTab = item.inspTab || "style";
      renderAll();
    } else if (item.action === "visio") {
      openVisioViewer(null);
    } else if (item.action === "export") {
      MS.Modals.openExportModal(activeDoc(), exportDocument);
    }
  }

  function renderSearchDropdown(qRaw) {
    const listEl = el("search-results-list");
    if (!listEl) return;
    listEl.innerHTML = "";
    searchRenderEntries = [];
    const doc = activeDoc();
    const showNodes = state.searchScope !== "settings";
    const showSettings = state.searchScope !== "nodes";

    if (showSettings && state.settingSearchMatches.length) {
      const hdr = document.createElement("div");
      hdr.className = "search-sec-hdr";
      hdr.textContent = "⚙️ 软件设置与功能直达 (" + state.settingSearchMatches.length + ")";
      listEl.appendChild(hdr);
      state.settingSearchMatches.forEach(function (item, sIdx) {
        const entryIdx = searchRenderEntries.length;
        searchRenderEntries.push({ type: "setting", item: item });
        const row = document.createElement("button");
        row.type = "button";
        row.className = "search-res-item" + (entryIdx === searchFocusIdx ? " active" : "");
        row.setAttribute("data-setting-idx", String(sIdx));
        row.innerHTML =
          '<div class="search-res-main">' +
            '<div class="search-res-title">' + highlightMatchHtml(item.label, qRaw) + "</div>" +
            '<div class="search-res-sub">' + escapeSearchHtml(item.category) + "</div>" +
          "</div>" +
          '<span class="search-res-badge">直达设置 ↗</span>';
        row.onclick = function () { activateSearchSettingItem(item); };
        listEl.appendChild(row);
      });
    }

    if (showNodes && state.searchMatches.length && doc) {
      const hdr = document.createElement("div");
      hdr.className = "search-sec-hdr";
      hdr.textContent = "🌿 当前导图节点 (" + state.searchMatches.length + ")";
      listEl.appendChild(hdr);
      state.searchMatches.slice(0, 24).forEach(function (nid, nIdx) {
        const res = findNodeInDoc(doc, nid);
        if (!res) return;
        const n = res.node;
        const entryIdx = searchRenderEntries.length;
        searchRenderEntries.push({ type: "node", matchIdx: nIdx, nodeId: nid });
        const pathNames = (findAncestors(doc.root, nid, []) || []).map(function (a) { return a.title; }).join(" › ");
        const subParts = [];
        if (pathNames) subParts.push(pathNames);
        if (n.collapsed) subParts.push("当前已折叠");
        if (n.note) subParts.push("备注: " + String(n.note).replace(/\s+/g, " ").slice(0, 40));
        const row = document.createElement("button");
        row.type = "button";
        row.className = "search-res-item" + (entryIdx === searchFocusIdx ? " active" : "");
        row.setAttribute("data-search-node", nid);
        row.innerHTML =
          '<div class="search-res-main">' +
            '<div class="search-res-title">' + highlightMatchHtml(n.title || "未命名节点", qRaw) + "</div>" +
            '<div class="search-res-sub">' + escapeSearchHtml(subParts.join(" · ") || "根节点") + "</div>" +
          "</div>" +
          '<span class="search-res-badge">定位节点</span>';
        row.onclick = function () { jumpSearch(nIdx); };
        listEl.appendChild(row);
      });
    }

    if (qRaw && !searchRenderEntries.length) {
      const empty = document.createElement("div");
      empty.className = "search-empty-hint";
      empty.textContent = "未找到匹配的节点或软件设置，请更换关键词试试";
      listEl.appendChild(empty);
    }
  }

  // --- Search Including Collapsed Nodes + Settings Spotlight ---
  function runSearch(query) {
    const doc = activeDoc();
    const qRaw = String(query || "").trim();
    const q = qRaw.toLowerCase();
    state.searchMatches = [];
    state.searchIdx = -1;
    state.settingSearchMatches = [];
    searchFocusIdx = -1;

    if (!q) {
      el("search-count").textContent = "0 / 0";
      renderSearchDropdown("");
      return;
    }

    if (doc && doc.root) {
      (function walk(n) {
        if ((n.title && n.title.toLowerCase().indexOf(q) >= 0) || (n.note && n.note.toLowerCase().indexOf(q) >= 0)) {
          state.searchMatches.push(n.id);
        }
        if (n.children) n.children.forEach(walk);
      })(doc.root);
    }

    const qTokens = q.split(/\s+/).filter(Boolean);
    state.settingSearchMatches = SEARCHABLE_SETTINGS_INDEX.filter(function (item) {
      const hay = (item.label + " " + item.category + " " + item.keywords).toLowerCase();
      return qTokens.every(function (tok) { return hay.indexOf(tok) >= 0; });
    });

    if (state.searchScope !== "settings" && state.searchMatches.length > 0) {
      jumpSearch(0);
    } else if (state.searchScope !== "nodes" && state.settingSearchMatches.length > 0) {
      searchFocusIdx = 0;
      el("search-count").textContent = "设置 " + state.settingSearchMatches.length;
    } else {
      el("search-count").textContent = "0 / 0";
    }
    renderSearchDropdown(qRaw);
  }

  function jumpSearch(idx) {
    if (!state.searchMatches.length) return;
    state.searchIdx = (idx + state.searchMatches.length) % state.searchMatches.length;
    const targetId = state.searchMatches[state.searchIdx];
    const doc = activeDoc();
    // Auto-expand any collapsed ancestor!
    const ancs = findAncestors(doc.root, targetId, []) || [];
    ancs.forEach(function (a) { a.collapsed = false; });
    setSelection([targetId], targetId);
    el("search-count").textContent = (state.searchIdx + 1) + " / " + state.searchMatches.length;
    renderAll();
    panToNode(targetId);
  }

  // --- File Open / Save / Export / Visio ---
  function openVisioViewer(initialData) {
    let parsed;
    if (initialData && (initialData.entries || initialData.xmlContent)) {
      parsed = MS.Visio.parseVisioPackage(initialData);
    } else {
      const curDoc = activeDoc();
      const entries = MS.Visio.buildVsdxEntries(curDoc, lastLayoutResult);
      parsed = MS.Visio.parseVisioPackage({
        fileName: ((curDoc && (curDoc.title || (curDoc.root && curDoc.root.title))) || "PearMind") + ".vsdx (当前导图预览)",
        entries: entries
      });
    }
    MS.Modals.openVisioViewerModal({
      parsed: parsed,
      onPickVisioFile: async function () {
        try {
          const res = await Host.request("visio.open", {});
          if (!res || res.canceled) return null;
          if (res.recentFiles) state.recentFiles = res.recentFiles;
          return res;
        } catch (err) {
          showToast("打开 Visio 文件失败：" + err.message);
          return null;
        }
      },
      onExportCurrentVsdx: function () {
        exportDocument("vsdx");
      },
      onImportToMindMap: function (parsedVisio, pageIdx) {
        const doc = MS.Visio.toMindMapDoc(parsedVisio, pageIdx);
        openDocInTab(doc, null);
        showToast("已将 Visio 图纸转为可编辑思维导图");
      }
    });
  }

  async function openDocumentDialog() {
    try {
      const res = await Host.request("file.open", {});
      if (!res || res.canceled) return;
      if (res.recentFiles) state.recentFiles = res.recentFiles;
      if (res.isVisio || res.ext === ".vsdx" || res.ext === ".vdx") {
        openVisioViewer(res);
        showToast("已在内置 Visio 查看器中打开：" + (res.name || "Visio 图纸"));
        return;
      }
      const doc = MS.IO.importByExtension(res.ext, res.content, res.name);
      openDocInTab(doc, (res.ext === ".pearmind" || res.ext === ".pearmin" || res.ext === ".mindspace") ? res.path : null);
      showToast("已打开：" + (res.name || doc.title));
    } catch (err) {
      showToast("打开失败：" + err.message);
    }
  }

  async function saveActiveDocument(forceAs) {
    const entry = activeEntry();
    if (!entry) return false;
    const json = MS.IO.toMindSpaceJson(entry.doc);
    if (!isWebViewHost) {
      const blob = new Blob([json], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = (entry.doc.title || "PearMind") + ".pearmind";
      a.click();
      entry.dirty = false;
      renderAll();
      return true;
    }
    const res = await Host.request(forceAs ? "file.saveAs" : "file.save", {
      path: entry.path,
      suggestedName: entry.doc.title || entry.doc.root.title,
      content: json
    });
    if (!res || res.canceled) return false;
    entry.path = res.path;
    entry.dirty = false;
    if (res.recentFiles) state.recentFiles = res.recentFiles;
    renderAll();
    showToast("已保存：" + res.name);
    return true;
  }

  async function exportDocument(formatChoice) {
    const doc = activeDoc();
    const layout = lastLayoutResult;
    if (!doc || !layout) return;
    const palette = layout.palette;
    const bgColor = doc.customBackground || palette.bg;
    const name = doc.title || doc.root.title || "MindSpace";

    try {
      if (formatChoice === "vsdx") {
        const entries = MS.Visio.buildVsdxEntries(doc, layout);
        if (!isWebViewHost) {
          showToast("已生成 Visio (.vsdx) 结构（请在 Windows 桌面端导出文件）");
          return;
        }
        const res = await Host.request("file.export", {
          format: "vsdx",
          suggestedName: name,
          entries: entries
        });
        if (res && !res.canceled) showToast("已导出 Visio (.vsdx)：" + (res.name || res.path));
        return;
      }

      if (formatChoice === "pdf" || formatChoice === "pdf-portrait") {
        const svgStr = MS.IO.buildStandaloneSvg(el("mindmap-svg"), layout.bounds, bgColor);
        const ps = el("print-stage");
        ps.innerHTML = svgStr;
        await new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(r); }); });
        const res = await Host.request("file.export", {
          format: "pdf",
          suggestedName: name,
          landscape: formatChoice === "pdf"
        });
        ps.innerHTML = "";
        if (res && !res.canceled) showToast("已导出 PDF：" + res.path);
        return;
      }

      if (formatChoice === "svg") {
        const svgStr = MS.IO.buildStandaloneSvg(el("mindmap-svg"), layout.bounds, bgColor);
        const res = await Host.request("file.export", { format: "svg", suggestedName: name, content: svgStr });
        if (res && !res.canceled) showToast("已导出 SVG");
        return;
      }

      if (formatChoice === "png" || formatChoice === "jpg") {
        const svgStr = MS.IO.buildStandaloneSvg(el("mindmap-svg"), layout.bounds, bgColor);
        const mime = formatChoice === "jpg" ? "image/jpeg" : "image/png";
        const dataUrl = await MS.IO.svgToRasterDataUrl(svgStr, layout.bounds.width, layout.bounds.height, mime, bgColor);
        const res = await Host.request("file.export", { format: formatChoice, suggestedName: name, dataUrl: dataUrl });
        if (res && !res.canceled) showToast("已导出 " + formatChoice.toUpperCase());
        return;
      }

      let textContent = "";
      if (formatChoice === "md") textContent = MS.IO.toMarkdown(doc);
      else if (formatChoice === "opml") textContent = MS.IO.toOpml(doc);
      else if (formatChoice === "mm") textContent = MS.IO.toFreeMind(doc);
      else textContent = MS.IO.toPlainText(doc);

      const res = await Host.request("file.export", { format: formatChoice, suggestedName: name, content: textContent });
      if (res && !res.canceled) showToast("已导出 " + formatChoice.toUpperCase());
    } catch (err) {
      showToast("导出失败：" + err.message);
    }
  }

  function persistSettings() {
    Host.send("settings.save", { settings: state.settings });
  }

  // --- SVG Canvas Pointer Interactions (Marquee Select, Pan, Zoom, Batch/Single Drag, Snap Guides, Reparent/Reorder) ---
  function setupCanvasEvents() {
    const svg = el("mindmap-svg");
    let dragMode = null; // null | pan | rightPan | marquee | node | assocHandle
    let dragStart = null;
    let dragNodeId = null;
    let dragMoveIds = [];
    let dragOrigMap = {};
    let dragCollapseToSingle = false;
    let dragAssocTarget = null;
    let dragOrig = null;
    let dragPreSnapshot = null;
    let dropAction = null;
    let marqueeStartWorld = null;
    let marqueeBaseIds = [];
    let marqueePrevIds = [];
    let marqueePrevPrimary = null;
    let marqueeHadModifier = false;
    let suppressNextCtxMenu = false;
    let moved = false;
    let lastNodeTap = { id: null, time: 0, x: 0, y: 0 };

    function tryCapture(pid) {
      if (pid) {
        try { svg.setPointerCapture(pid); } catch (_) {}
      }
    }

    function screenToWorld(clientX, clientY) {
      const rect = svg.getBoundingClientRect();
      return {
        x: (clientX - rect.left - state.panX) / state.zoom,
        y: (clientY - rect.top - state.panY) / state.zoom
      };
    }

    function updateMarqueeVisualSelection() {
      if (!lastLayoutResult) return;
      const selSet = {};
      state.selectedIds.forEach(function (id) { selSet[id] = true; });
      lastLayoutResult.nodes.forEach(function (info) {
        const gEl = svg.querySelector('[data-node-id="' + info.id + '"] .node-visual');
        if (!gEl) return;
        let outEl = gEl.querySelector(".selected-outline");
        const isSel = !!selSet[info.id];
        const isPrim = info.id === state.selectedId;
        if (isSel && !outEl) {
          const selRx = info.shape === "pill" ? (info.h + 8) / 2 : 12;
          outEl = svgEl("rect", {
            class: "selected-outline",
            x: -4, y: -4, width: info.w + 8, height: info.h + 8, rx: selRx,
            fill: isPrim ? "none" : "rgba(22,163,74,0.07)",
            stroke: "#16A34A",
            "stroke-width": isPrim ? 2.4 : 1.8,
            "stroke-dasharray": isPrim ? "none" : "5 3"
          });
          gEl.insertBefore(outEl, gEl.children[1] || null);
        } else if (!isSel && outEl) {
          outEl.remove();
        }
      });
    }

    svg.addEventListener("pointerdown", function (e) {
      if (closeActivePopoversFn) closeActivePopoversFn(false);
      closeAllToolbarMenus();
      moved = false;
      if (e.button === 2) {
        dragMode = "rightPan";
        dragStart = { x: e.clientX, y: e.clientY };
        dragOrig = { panX: state.panX, panY: state.panY };
        tryCapture(e.pointerId);
        return;
      }
      if (e.button === 1) {
        e.preventDefault();
        dragMode = "pan";
        dragStart = { x: e.clientX, y: e.clientY };
        dragOrig = { panX: state.panX, panY: state.panY };
        svg.classList.add("panning");
        tryCapture(e.pointerId);
        return;
      }

      const assocHandle = e.target.closest("[data-assoc-handle]");
      if (assocHandle) {
        e.stopPropagation();
        const parts = assocHandle.getAttribute("data-assoc-handle").split(":");
        dragMode = "assocHandle";
        dragAssocTarget = { id: parts[0], cp: parts[1] };
        dragStart = { x: e.clientX, y: e.clientY };
        const a = (activeDoc().associations || []).find(function (x) { return x.id === parts[0]; });
        dragOrig = a ? JSON.parse(JSON.stringify(a[parts[1]] || { dx: 0, dy: -60 })) : { dx: 0, dy: -60 };
        recordUndo();
        tryCapture(e.pointerId);
        return;
      }

      const taskEl = e.target.closest("[data-task-toggle]");
      if (taskEl) { e.stopPropagation(); toggleTaskDone(taskEl.getAttribute("data-task-toggle")); return; }

      const colEl = e.target.closest("[data-collapse-id]");
      if (colEl) { e.stopPropagation(); toggleCollapseNode(colEl.getAttribute("data-collapse-id")); return; }

      const leadIconEl = e.target.closest("[data-lead-icon]");
      if (leadIconEl) {
        e.stopPropagation();
        const nid = leadIconEl.getAttribute("data-lead-icon");
        setSelection([nid], nid);
        renderAll();
        openLeadIconPickerForSelection();
        return;
      }

      const linkEl = e.target.closest("[data-link-badge]");
      if (linkEl) {
        e.stopPropagation();
        const res = findNodeAndParent(activeDoc().root, linkEl.getAttribute("data-link-badge"));
        if (res && res.node.link) {
          const url = res.node.link;
          if (url.startsWith("node://")) {
            const targetId = url.slice(7);
            const ancs = findAncestors(activeDoc().root, targetId, []) || [];
            ancs.forEach(function (a) { a.collapsed = false; });
            setSelection([targetId], targetId);
            renderAll();
            panToNode(targetId);
            showToast("已跳转到目标节点");
          } else if (/^https?:\/\//i.test(url)) {
            Host.send("shell.openExternal", { url: url });
          } else {
            Host.send("shell.openLocal", { path: url });
          }
        }
        return;
      }

      const nodeEl = e.target.closest("[data-node-id]");
      if (nodeEl) {
        const nid = nodeEl.getAttribute("data-node-id");
        if (state.assocSourceId) {
          if (state.assocSourceId !== nid) {
            recordUndo();
            activeDoc().associations = activeDoc().associations || [];
            activeDoc().associations.push({
              id: MS.IO.genId("assoc"),
              fromId: state.assocSourceId,
              toId: nid,
              label: "关联",
              c1: { dx: 0, dy: -50 },
              c2: { dx: 0, dy: -50 }
            });
          }
          state.assocSourceId = null;
          svg.classList.remove("connecting");
          el("btn-assoc").classList.remove("active");
          renderAll();
          return;
        }

        const doc = activeDoc();
        const isToggleMod = e.ctrlKey || e.metaKey || e.shiftKey;
        if (!isToggleMod && e.button === 0) {
          const nowTs = Date.now();
          if (lastNodeTap.id === nid && (nowTs - lastNodeTap.time) < 420 && Math.hypot(e.clientX - lastNodeTap.x, e.clientY - lastNodeTap.y) < 14) {
            lastNodeTap = { id: null, time: 0, x: 0, y: 0 };
            dragMode = null;
            e.preventDefault();
            beginInlineEdit(nid);
            return;
          }
          lastNodeTap = { id: nid, time: nowTs, x: e.clientX, y: e.clientY };
        } else {
          lastNodeTap.id = null;
        }
        if (isToggleMod) {
          const cur = state.selectedIds.slice();
          const idx = cur.indexOf(nid);
          if (idx >= 0 && cur.length > 1) {
            cur.splice(idx, 1);
            setSelection(cur, cur[0]);
            renderAll();
            return;
          } else if (idx < 0) {
            cur.push(nid);
            setSelection(cur, nid);
          } else {
            setSelection([nid], nid);
          }
          renderAll();
          dragCollapseToSingle = false;
        } else if (state.selectedIds.indexOf(nid) < 0) {
          setSelection([nid], nid);
          renderAll();
          dragCollapseToSingle = false;
        } else {
          dragCollapseToSingle = state.selectedIds.length > 1;
          state.selectedId = nid;
          updateSelectionVisualsSafe();
        }

        const cfg = MS.LayoutPresets.getById(doc.layoutId, state.settings.customLayouts);
        const effStruct = (doc.layoutOverrides && doc.layoutOverrides.structure) || cfg.structure;
        const isManual = effStruct === "manual";

        dragMode = "node";
        dragNodeId = nid;
        dragStart = { x: e.clientX, y: e.clientY };
        dragPreSnapshot = cloneDoc(doc);
        dropAction = { type: "offset" };

        dragMoveIds = isManual ? state.selectedIds.slice() : getTopLevelSelectedIds(doc, state.selectedIds);
        dragOrigMap = {};
        dragMoveIds.forEach(function (id) {
          const info = lastLayoutResult && lastLayoutResult.nodeMap[id];
          const res = findNodeAndParent(doc.root, id);
          dragOrigMap[id] = {
            x: info ? info.x : 0,
            y: info ? info.y : 0,
            dx: (res && res.node.dx) || 0,
            dy: (res && res.node.dy) || 0
          };
        });
        dragOrig = dragOrigMap[nid] || { x: 0, y: 0, dx: 0, dy: 0 };
        tryCapture(e.pointerId);
        return;
      }

      if (state.toolMode === "pan") {
        dragMode = "pan";
        dragStart = { x: e.clientX, y: e.clientY };
        dragOrig = { panX: state.panX, panY: state.panY };
        svg.classList.add("panning");
        tryCapture(e.pointerId);
      } else {
        dragMode = "marquee";
        dragStart = { x: e.clientX, y: e.clientY };
        marqueeStartWorld = screenToWorld(e.clientX, e.clientY);
        marqueeHadModifier = !!(e.ctrlKey || e.metaKey || e.shiftKey);
        marqueePrevIds = state.selectedIds.slice();
        marqueePrevPrimary = state.selectedId;
        marqueeBaseIds = marqueeHadModifier ? state.selectedIds.slice() : [];
        svg.classList.add("marquee");
        tryCapture(e.pointerId);
      }
    });

    function updateSelectionVisualsSafe() {
      updateSelectionHud();
      updateMarqueeVisualSelection();
    }

    svg.addEventListener("pointermove", function (e) {
      // Hover note badge preview
      if (!dragMode) {
        const nb = e.target.closest("[data-note-badge]");
        const pop = el("note-popover");
        if (nb) {
          const res = findNodeAndParent(activeDoc().root, nb.getAttribute("data-note-badge"));
          if (res && res.node.note) {
            pop.textContent = res.node.note;
            pop.style.left = (e.clientX + 12) + "px";
            pop.style.top = (e.clientY + 12) + "px";
            pop.style.display = "block";
          }
        } else {
          pop.style.display = "none";
        }
        return;
      }

      const dxScreen = e.clientX - dragStart.x;
      const dyScreen = e.clientY - dragStart.y;
      if (Math.hypot(dxScreen, dyScreen) > 4) {
        moved = true;
        lastNodeTap.id = null;
      }

      if (dragMode === "rightPan") {
        if (!moved) return;
        suppressNextCtxMenu = true;
        svg.classList.add("panning");
        state.panX = dragOrig.panX + dxScreen;
        state.panY = dragOrig.panY + dyScreen;
        applyViewportTransform();
        renderMinimap(lastLayoutResult);
      } else if (dragMode === "pan") {
        state.panX = dragOrig.panX + dxScreen;
        state.panY = dragOrig.panY + dyScreen;
        applyViewportTransform();
        renderMinimap(lastLayoutResult);
      } else if (dragMode === "marquee" && marqueeStartWorld && lastLayoutResult) {
        if (!moved) return;
        const curW = screenToWorld(e.clientX, e.clientY);
        const rx = Math.min(marqueeStartWorld.x, curW.x);
        const ry = Math.min(marqueeStartWorld.y, curW.y);
        const rw = Math.abs(curW.x - marqueeStartWorld.x);
        const rh = Math.abs(curW.y - marqueeStartWorld.y);

        const guidesLayer = el("guides-layer");
        guidesLayer.innerHTML = "";
        guidesLayer.appendChild(svgEl("rect", {
          class: "marquee-rect",
          x: rx, y: ry, width: rw, height: rh, rx: 4
        }));

        const mBox = { x: rx, y: ry, w: rw, h: rh };
        const hits = marqueeBaseIds.slice();
        lastLayoutResult.nodes.forEach(function (n) {
          if (n.isSummaryNode) return;
          if (MS.LayoutEngine.boxesOverlap(n, mBox, 0)) {
            if (hits.indexOf(n.id) < 0) hits.push(n.id);
          }
        });
        if (hits.length) {
          setSelection(hits, hits[0]);
        } else {
          state.selectedIds = [];
          updateSelectionHud();
        }
        updateMarqueeVisualSelection();
      } else if (dragMode === "assocHandle" && dragAssocTarget) {
        const a = (activeDoc().associations || []).find(function (x) { return x.id === dragAssocTarget.id; });
        if (a) {
          a[dragAssocTarget.cp] = {
            dx: dragOrig.dx + dxScreen / state.zoom,
            dy: dragOrig.dy + dyScreen / state.zoom
          };
          renderCanvas();
        }
      } else if (dragMode === "node" && moved && dragNodeId) {
        const doc = activeDoc();
        const cfg = MS.LayoutPresets.getById(doc.layoutId, state.settings.customLayouts);
        const effStruct = (doc.layoutOverrides && doc.layoutOverrides.structure) || cfg.structure;
        const isManual = effStruct === "manual";
        const res = findNodeAndParent(doc.root, dragNodeId);
        if (!res) return;

        // Move single or ALL batch-selected nodes smoothly in real time
        const dxWorld = dxScreen / state.zoom;
        const dyWorld = dyScreen / state.zoom;
        dragMoveIds.forEach(function (id) {
          const orig = dragOrigMap[id];
          const r = findNodeAndParent(doc.root, id);
          if (!orig || !r) return;
          if (isManual) {
            r.node.manualPos = { x: orig.x + dxWorld, y: orig.y + dyWorld };
          } else {
            r.node.dx = orig.dx + dxWorld;
            r.node.dy = orig.dy + dyWorld;
          }
        });
        renderCanvas();

        const guidesLayer = el("guides-layer");
        guidesLayer.innerHTML = "";
        dropAction = { type: "offset" };

        const wPos = screenToWorld(e.clientX, e.clientY);
        const wx = wPos.x, wy = wPos.y;
        const curInfo = lastLayoutResult && lastLayoutResult.nodeMap[dragNodeId];

        // Reparent / Reorder drop targets in structured layouts
        if (!isManual && !e.altKey && dragMoveIds.indexOf(doc.root.id) < 0 && lastLayoutResult) {
          const reparentTarget = lastLayoutResult.nodes.find(function (other) {
            if (other.isSummaryNode || state.selectedIds.indexOf(other.id) >= 0) return false;
            for (let k = 0; k < dragMoveIds.length; k++) {
              if (dragMoveIds[k] === other.id || isDescendant(doc.root, dragMoveIds[k], other.id)) return false;
            }
            if (dragMoveIds.length === 1 && res.parent && other.id === res.parent.id && effStruct !== "mind-balanced") return false;
            return wx >= other.x && wx <= other.x + other.w && wy >= other.y && wy <= other.y + other.h;
          });

          if (reparentTarget) {
            dropAction = { type: "reparent", targetId: reparentTarget.id, wx: wx };
            guidesLayer.appendChild(svgEl("rect", {
              x: reparentTarget.x - 4, y: reparentTarget.y - 4,
              width: reparentTarget.w + 8, height: reparentTarget.h + 8, rx: 10,
              fill: "rgba(22,163,74,0.12)", stroke: "#16A34A", "stroke-width": 2.4, "stroke-dasharray": "5 3"
            }));
            const lbl = (dragMoveIds.length > 1 ? "批量移入「" : "放入「") + reparentTarget.node.title.slice(0, 12) + "」";
            const lw = Math.max(72, lbl.length * 12 + 16);
            guidesLayer.appendChild(svgEl("rect", {
              x: reparentTarget.cx - lw / 2, y: reparentTarget.y - 26, width: lw, height: 20, rx: 6, fill: "#16A34A"
            }));
            const lt = svgEl("text", { x: reparentTarget.cx, y: reparentTarget.y - 12, "text-anchor": "middle", "font-size": 11, fill: "#FFFFFF", "font-weight": 600 });
            lt.textContent = lbl;
            guidesLayer.appendChild(lt);
            return;
          }

          if (dragMoveIds.length === 1 && res.parent && res.parent.children && res.parent.children.length > 1) {
            const pInfo = lastLayoutResult.nodeMap[res.parent.id];
            const pStruct = (pInfo && pInfo.cfg && pInfo.cfg.structure) || effStruct;
            const isHorizSiblings = pStruct === "org-down" || pStruct === "org-up" || pStruct === "timeline-h";
            for (let si = 0; si < res.parent.children.length; si++) {
              const sib = res.parent.children[si];
              if (sib.id === dragNodeId) continue;
              const sInfo = lastLayoutResult.nodeMap[sib.id];
              if (!sInfo) continue;
              if (!isHorizSiblings && wx >= sInfo.x - 24 && wx <= sInfo.x + sInfo.w + 24) {
                if (Math.abs(wy - sInfo.y) <= 13) {
                  dropAction = { type: "reorder", parentId: res.parent.id, targetId: sib.id, position: "before" };
                  guidesLayer.appendChild(svgEl("line", { x1: sInfo.x, y1: sInfo.y - 5, x2: sInfo.x + sInfo.w, y2: sInfo.y - 5, stroke: "#16A34A", "stroke-width": 3, "stroke-linecap": "round" }));
                  guidesLayer.appendChild(svgEl("circle", { cx: sInfo.x, cy: sInfo.y - 5, r: 4, fill: "#16A34A" }));
                  return;
                }
                if (Math.abs(wy - (sInfo.y + sInfo.h)) <= 13) {
                  dropAction = { type: "reorder", parentId: res.parent.id, targetId: sib.id, position: "after" };
                  guidesLayer.appendChild(svgEl("line", { x1: sInfo.x, y1: sInfo.y + sInfo.h + 5, x2: sInfo.x + sInfo.w, y2: sInfo.y + sInfo.h + 5, stroke: "#16A34A", "stroke-width": 3, "stroke-linecap": "round" }));
                  guidesLayer.appendChild(svgEl("circle", { cx: sInfo.x, cy: sInfo.y + sInfo.h + 5, r: 4, fill: "#16A34A" }));
                  return;
                }
              } else if (isHorizSiblings && wy >= sInfo.y - 24 && wy <= sInfo.y + sInfo.h + 24) {
                if (Math.abs(wx - sInfo.x) <= 13) {
                  dropAction = { type: "reorder", parentId: res.parent.id, targetId: sib.id, position: "before" };
                  guidesLayer.appendChild(svgEl("line", { x1: sInfo.x - 5, y1: sInfo.y, x2: sInfo.x - 5, y2: sInfo.y + sInfo.h, stroke: "#16A34A", "stroke-width": 3, "stroke-linecap": "round" }));
                  return;
                }
                if (Math.abs(wx - (sInfo.x + sInfo.w)) <= 13) {
                  dropAction = { type: "reorder", parentId: res.parent.id, targetId: sib.id, position: "after" };
                  guidesLayer.appendChild(svgEl("line", { x1: sInfo.x + sInfo.w + 5, y1: sInfo.y, x2: sInfo.x + sInfo.w + 5, y2: sInfo.y + sInfo.h, stroke: "#16A34A", "stroke-width": 3, "stroke-linecap": "round" }));
                  return;
                }
              }
            }
          }
        }

        // Center alignment snap & red reference guides
        if (state.settings.snapGuidesEnabled !== false && curInfo && lastLayoutResult) {
          let snapDx = 0, snapDy = 0;
          const w = curInfo.w, h = curInfo.h;
          const myCx = curInfo.cx, myCy = curInfo.cy;
          for (let i = 0; i < lastLayoutResult.nodes.length; i++) {
            const other = lastLayoutResult.nodes[i];
            if (state.selectedIds.indexOf(other.id) >= 0 || isDescendant(doc.root, dragNodeId, other.id)) continue;
            if (snapDx === 0 && Math.abs(other.cx - myCx) < 6) {
              snapDx = other.cx - myCx;
              guidesLayer.appendChild(svgEl("line", {
                x1: other.cx, y1: Math.min(other.y, curInfo.y) - 24,
                x2: other.cx, y2: Math.max(other.y + other.h, curInfo.y + h) + 24,
                stroke: "#EF4444", "stroke-width": 1.2, "stroke-dasharray": "4 3"
              }));
            }
            if (snapDy === 0 && Math.abs(other.cy - myCy) < 6) {
              snapDy = other.cy - myCy;
              guidesLayer.appendChild(svgEl("line", {
                x1: Math.min(other.x, curInfo.x) - 24, y1: other.cy,
                x2: Math.max(other.x + other.w, curInfo.x + w) + 24, y2: other.cy,
                stroke: "#EF4444", "stroke-width": 1.2, "stroke-dasharray": "4 3"
              }));
            }
          }
          if (snapDx !== 0 || snapDy !== 0) {
            dragMoveIds.forEach(function (id) {
              const r = findNodeAndParent(doc.root, id);
              if (!r) return;
              if (isManual && r.node.manualPos) {
                r.node.manualPos = { x: r.node.manualPos.x + snapDx, y: r.node.manualPos.y + snapDy };
              } else {
                r.node.dx = (r.node.dx || 0) + snapDx;
                r.node.dy = (r.node.dy || 0) + snapDy;
              }
            });
            renderCanvas();
          }
        }
      }
    });

    svg.addEventListener("pointerup", function () {
      if (dragMode === "marquee") {
        el("guides-layer").innerHTML = "";
        svg.classList.remove("marquee");
        const doc = activeDoc();
        if (doc && !moved && !marqueeHadModifier) {
          const keepId = (marqueePrevPrimary && findNodeInDoc(doc, marqueePrevPrimary)) ? marqueePrevPrimary : doc.root.id;
          setSelection([keepId], keepId);
        } else if (doc && !state.selectedIds.length) {
          const validPrev = marqueePrevIds.filter(function (id) { return !!findNodeInDoc(doc, id); });
          const fb = validPrev.length ? validPrev : [doc.root.id];
          setSelection(fb, (marqueePrevPrimary && fb.indexOf(marqueePrevPrimary) >= 0) ? marqueePrevPrimary : fb[0]);
        }
        renderAll();
      } else if (dragMode === "node") {
        if (!moved && dragCollapseToSingle && dragNodeId) {
          setSelection([dragNodeId], dragNodeId);
          renderAll();
        } else if (moved && dragNodeId) {
          el("guides-layer").innerHTML = "";
          const entry = activeEntry();
          const doc = activeDoc();
          if (entry && dragPreSnapshot) {
            entry.undo.push(dragPreSnapshot);
            if (entry.undo.length > 50) entry.undo.shift();
            entry.redo = [];
            entry.dirty = true;
          }

          if (dropAction && dropAction.type === "reparent") {
            const dstRes = findNodeAndParent(doc.root, dropAction.targetId);
            const cfg = MS.LayoutPresets.getById(doc.layoutId, state.settings.customLayouts);
            const effStruct = (doc.layoutOverrides && doc.layoutOverrides.structure) || cfg.structure;
            getTopLevelSelectedIds(doc, state.selectedIds).forEach(function (srcId) {
              if (srcId === doc.root.id) return;
              const srcRes = findNodeAndParent(doc.root, srcId);
              if (srcRes && srcRes.parent && dstRes && !isDescendant(doc.root, srcId, dropAction.targetId)) {
                srcRes.parent.children.splice(srcRes.parent.children.indexOf(srcRes.node), 1);
                srcRes.node.dx = 0;
                srcRes.node.dy = 0;
                if (dstRes.node.id === doc.root.id && effStruct === "mind-balanced" && lastLayoutResult && lastLayoutResult.nodeMap[doc.root.id]) {
                  srcRes.node.side = dropAction.wx < lastLayoutResult.nodeMap[doc.root.id].cx ? "left" : "right";
                } else {
                  delete srcRes.node.side;
                }
                dstRes.node.collapsed = false;
                dstRes.node.children = dstRes.node.children || [];
                dstRes.node.children.push(srcRes.node);
              }
            });
          } else if (dropAction && dropAction.type === "reorder") {
            const srcRes = findNodeAndParent(doc.root, dragNodeId);
            const pRes = findNodeAndParent(doc.root, dropAction.parentId);
            if (srcRes && pRes && pRes.node.children) {
              const arr = pRes.node.children;
              const oldIdx = arr.indexOf(srcRes.node);
              if (oldIdx >= 0) {
                arr.splice(oldIdx, 1);
                let tgtIdx = arr.findIndex(function (c) { return c.id === dropAction.targetId; });
                if (tgtIdx < 0) tgtIdx = arr.length;
                else if (dropAction.position === "after") tgtIdx += 1;
                srcRes.node.dx = 0;
                srcRes.node.dy = 0;
                arr.splice(tgtIdx, 0, srcRes.node);
              }
            }
          }
          renderAll();
        }
      }
      dragMode = null;
      dragNodeId = null;
      dragMoveIds = [];
      dragOrigMap = {};
      dragCollapseToSingle = false;
      dragAssocTarget = null;
      dragPreSnapshot = null;
      dropAction = null;
      marqueeStartWorld = null;
      marqueeBaseIds = [];
      svg.classList.remove("panning");
      svg.classList.remove("marquee");
    });

    svg.addEventListener("dblclick", function (e) {
      let nodeEl = e.target && e.target.closest ? e.target.closest("[data-node-id]") : null;
      let hitId = nodeEl ? nodeEl.getAttribute("data-node-id") : null;
      if (!hitId) {
        const ptEl = document.elementFromPoint(e.clientX, e.clientY);
        const ptNode = ptEl && ptEl.closest ? ptEl.closest("[data-node-id]") : null;
        if (ptNode) hitId = ptNode.getAttribute("data-node-id");
      }
      if (!hitId && lastLayoutResult) {
        const wPt = screenToWorld(e.clientX, e.clientY);
        const hitInfo = lastLayoutResult.nodes.find(function (info) {
          return wPt.x >= info.x && wPt.x <= info.x + info.w && wPt.y >= info.y && wPt.y <= info.y + info.h;
        });
        if (hitInfo) hitId = hitInfo.id;
      }
      if (hitId) beginInlineEdit(hitId);
    });

    svg.addEventListener("wheel", function (e) {
      e.preventDefault();
      if (state.settings.wheelBehavior === "scroll" && !e.ctrlKey) {
        state.panX -= e.deltaX;
        state.panY -= e.deltaY;
        applyViewportTransform();
        renderMinimap(lastLayoutResult);
        return;
      }
      const sens = Number(state.settings.zoomSensitivity) || 1.1;
      const factor = e.deltaY < 0 ? sens : (1 / sens);
      const nextZoom = Math.max(0.2, Math.min(2.6, state.zoom * factor));
      const rect = svg.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      state.panX = mx - (mx - state.panX) * (nextZoom / state.zoom);
      state.panY = my - (my - state.panY) * (nextZoom / state.zoom);
      state.zoom = nextZoom;
      applyViewportTransform();
      renderMinimap(lastLayoutResult);
    }, { passive: false });

    // Context Menu
    svg.addEventListener("contextmenu", function (e) {
      e.preventDefault();
      if (suppressNextCtxMenu) {
        suppressNextCtxMenu = false;
        return;
      }
      const nodeEl = e.target.closest("[data-node-id]");
      if (nodeEl) {
        const nid = nodeEl.getAttribute("data-node-id");
        if (state.selectedIds.indexOf(nid) < 0) {
          setSelection([nid], nid);
          renderAll();
        }
      }
      const menu = el("ctx-menu");
      const selCount = state.selectedIds.length;
      const items = [
        { label: "编辑文本", kbd: "Space", fn: function () { beginInlineEdit(state.selectedId); } },
        { label: "添加子节点", kbd: "Tab", fn: function () { addChildNode(state.selectedId, true); } },
        { label: "添加同级节点", kbd: "Enter", fn: function () { addSiblingNode(state.selectedId, true); } },
        { sep: true },
        { label: "复制" + (selCount > 1 ? " (" + selCount + " 项)" : ""), kbd: "Ctrl+C", fn: function () { copySelectedNodes(); } },
        { label: "剪切", kbd: "Ctrl+X", fn: function () { cutSelectedNodes(); } },
        { label: "粘贴为子节点", kbd: "Ctrl+V", fn: function () { pasteInteractive(); } },
        { label: "仅粘贴单个节点", fn: function () { pasteNodes(null, { onlyRootNode: true }); } },
        { label: "就地克隆副本", kbd: "Ctrl+D", fn: function () { duplicateSelectedNodes(); } },
        { label: "全选全部节点", kbd: "Ctrl+A", fn: function () { selectAllNodes(); } },
        { sep: true },
        { label: "设置前置小图标...", fn: function () { openLeadIconPickerForSelection(); } },
        { label: "添加 / 切换任务", fn: function () { toggleTaskOnNode(); } },
        { label: "编辑备注", fn: function () { el("btn-note").click(); } },
        { label: "插入 LaTeX 公式", fn: function () { el("btn-latex").click(); } },
        { label: "添加概括", fn: function () { addSummaryForNode(state.selectedId); } },
        { label: "✨ AI 扩展此节点", fn: function () { el("btn-ai").click(); } },
        { sep: true },
        { label: "重置节点位置", fn: function () { resetNodeOffset(); } },
        { label: "聚焦此分支", kbd: "F", fn: function () { state.focusMode = !state.focusMode; renderAll(); } },
        { label: selCount > 1 ? "删除选中 (" + selCount + " 项)" : "删除节点", kbd: "Del", danger: true, fn: function () { deleteNode(); } }
      ];
      menu.innerHTML = "";
      items.forEach(function (it) {
        if (it.sep) {
          const s = document.createElement("div"); s.className = "ctx-sep"; menu.appendChild(s);
          return;
        }
        const row = document.createElement("div");
        row.className = "ctx-item" + (it.danger ? " danger" : "");
        row.innerHTML = "<span>" + it.label + "</span>" + (it.kbd ? '<span class="ctx-kbd">' + it.kbd + "</span>" : "");
        row.onclick = function () { menu.classList.remove("open"); it.fn(); };
        menu.appendChild(row);
      });
      menu.style.left = Math.min(window.innerWidth - 220, e.clientX) + "px";
      menu.style.top = Math.min(window.innerHeight - 420, Math.max(12, e.clientY)) + "px";
      menu.classList.remove("open");
      void menu.offsetWidth;
      menu.classList.add("open");
    });

    document.addEventListener("click", function (e) {
      el("ctx-menu").classList.remove("open");
      if (closeActivePopoversFn && !e.target.closest("#st-font-popover") && !e.target.closest("#st-font-trigger")) {
        closeActivePopoversFn(false);
      }
      if (!e.target.closest(".tb-collapsible")) {
        closeAllToolbarMenus();
      }
    });

    // Minimap jump
    el("minimap-box").addEventListener("pointerdown", function (e) {
      if (!lastLayoutResult) return;
      const rect = el("minimap-box").getBoundingClientRect();
      const b = lastLayoutResult.bounds;
      const rx = (e.clientX - rect.left) / rect.width;
      const ry = (e.clientY - rect.top) / rect.height;
      const wx = b.minX + rx * b.width;
      const wy = b.minY + ry * b.height;
      const stage = el("canvas-stage").getBoundingClientRect();
      animateViewportTo(stage.width / 2 - wx * state.zoom, stage.height / 2 - wy * state.zoom, state.zoom, false);
    });
  }

  // --- Global Keyboard & Clipboard ---
  function matchShortcut(e, combo) {
    if (!combo) return false;
    const parts = combo.split("+");
    const needCtrl = parts.indexOf("Ctrl") >= 0;
    const needShift = parts.indexOf("Shift") >= 0;
    const needAlt = parts.indexOf("Alt") >= 0;
    const key = parts[parts.length - 1];
    if (e.ctrlKey !== needCtrl || e.shiftKey !== needShift || e.altKey !== needAlt) return false;
    const ek = e.key === " " ? "Space" : (e.key.length === 1 ? e.key.toUpperCase() : e.key);
    return ek.toLowerCase() === key.toLowerCase();
  }

  function setupKeyboardAndPaste() {
    document.addEventListener("keydown", function (e) {
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
        if (e.key === "Escape" && el("search-bar").classList.contains("open")) {
          el("search-bar").classList.remove("open");
        }
        return;
      }

      const sc = Object.assign({}, DEFAULT_SHORTCUTS, state.settings.shortcuts || {});
      if (matchShortcut(e, sc.undo)) { e.preventDefault(); undo(); return; }
      if (matchShortcut(e, sc.redo)) { e.preventDefault(); redo(); return; }
      if (matchShortcut(e, sc.save)) { e.preventDefault(); saveActiveDocument(false); return; }
      if (matchShortcut(e, sc.open)) { e.preventDefault(); openDocumentDialog(); return; }
      if (matchShortcut(e, sc.newDoc)) { e.preventDefault(); createBlankDocumentInTab(); return; }
      if (matchShortcut(e, sc.search)) { e.preventDefault(); el("search-bar").classList.add("open"); el("search-input").focus(); return; }
      if (matchShortcut(e, sc.fitView)) { e.preventDefault(); fitToView(); return; }
      if (matchShortcut(e, sc.selectAll)) { e.preventDefault(); selectAllNodes(); return; }
      if (matchShortcut(e, sc.copy)) { e.preventDefault(); copySelectedNodes(); return; }
      if (matchShortcut(e, sc.cut)) { e.preventDefault(); cutSelectedNodes(); return; }
      if (matchShortcut(e, sc.paste)) { e.preventDefault(); pasteInteractive(); return; }
      if (matchShortcut(e, sc.duplicate)) { e.preventDefault(); duplicateSelectedNodes(); return; }
      if (matchShortcut(e, sc.toolSelect)) { e.preventDefault(); setToolMode("select"); showToast("已切换：框选与多选工具 (V)"); return; }
      if (matchShortcut(e, sc.toolPan)) { e.preventDefault(); setToolMode("pan"); showToast("已切换：抓手平移画布工具 (H)"); return; }
      if (matchShortcut(e, sc.addChild)) { e.preventDefault(); addChildNode(state.selectedId, true); return; }
      if (matchShortcut(e, sc.addSibling)) { e.preventDefault(); addSiblingNode(state.selectedId, true); return; }
      if (matchShortcut(e, sc.editNode) || e.key === "F2") { e.preventDefault(); beginInlineEdit(state.selectedId); return; }
      if (matchShortcut(e, sc.deleteNode) || e.key === "Backspace") { e.preventDefault(); deleteNode(); return; }
      if (matchShortcut(e, sc.focusMode)) { e.preventDefault(); state.focusMode = !state.focusMode; renderAll(); return; }
      if (matchShortcut(e, sc.toggleCollapse)) { e.preventDefault(); toggleCollapseNode(state.selectedId); return; }
      if (matchShortcut(e, sc.toggleTask)) { e.preventDefault(); toggleTaskOnNode(); return; }
      if (e.key === "Escape") {
        if (state.focusMode) { state.focusMode = false; renderAll(); }
        else if (state.selectedIds.length > 1) { setSelection([state.selectedId || activeDoc().root.id], state.selectedId); renderAll(); }
      }
    });

    document.addEventListener("copy", function (e) {
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (copySelectedNodes()) e.preventDefault();
    });

    document.addEventListener("cut", function (e) {
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (cutSelectedNodes()) e.preventDefault();
    });

    // Clipboard Paste: Images OR MindSpace nodes/subtrees OR external text outline
    document.addEventListener("paste", function (e) {
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const items = e.clipboardData && e.clipboardData.items;
      if (items) {
        for (let i = 0; i < items.length; i++) {
          if (items[i].type.indexOf("image/") === 0) {
            const blob = items[i].getAsFile();
            const reader = new FileReader();
            reader.onload = function () {
              const res = findNodeAndParent(activeDoc().root, state.selectedId || activeDoc().root.id);
              if (!res) return;
              recordUndo();
              res.node.image = { dataUrl: reader.result, displayWidth: 160, displayHeight: 110, align: "top" };
              renderAll();
              showToast("已粘贴剪贴板图片到节点");
            };
            reader.readAsDataURL(blob);
            e.preventDefault();
            return;
          }
        }
      }
      const txt = e.clipboardData && e.clipboardData.getData("text/plain");
      if (txt || state.internalClipboard) {
        e.preventDefault();
        pasteInteractive(txt);
      }
    });
  }

  function createBlankDocumentInTab() {
    const doc = MS.Templates[MS.Templates.length - 1].build();
    if (state.settings.defaultLayoutId) doc.layoutId = state.settings.defaultLayoutId;
    if (state.settings.defaultPaletteId) doc.paletteId = state.settings.defaultPaletteId;
    if (typeof state.settings.defaultShowGrid === "boolean") doc.showGrid = state.settings.defaultShowGrid;
    if (state.settings.defaultFontFamily) doc.defaultFontFamily = state.settings.defaultFontFamily;
    openDocInTab(doc);
  }

  function closeAllToolbarMenus() {
    document.querySelectorAll("#main-toolbar .tb-collapsible.menu-open").forEach(function (g) {
      g.classList.remove("menu-open");
    });
  }

  function updateToolbarResponsiveLayout() {
    const tb = el("main-toolbar");
    if (!tb) return;
    closeAllToolbarMenus();
    const groups = Array.prototype.slice.call(tb.querySelectorAll(".tb-collapsible"));
    groups.forEach(function (g) { g.classList.remove("is-collapsed"); });

    const priority = ["insert", "view", "node", "file"];
    for (let i = 0; i < priority.length; i++) {
      if (tb.scrollWidth <= tb.clientWidth + 2) break;
      const g = tb.querySelector('.tb-collapsible[data-cat="' + priority[i] + '"]');
      if (g) g.classList.add("is-collapsed");
    }
  }

  function setupResponsiveToolbar() {
    const tb = el("main-toolbar");
    if (!tb) return;
    tb.querySelectorAll("[data-cat-toggle]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        const grp = btn.closest(".tb-collapsible");
        if (!grp || !grp.classList.contains("is-collapsed")) return;
        const wasOpen = grp.classList.contains("menu-open");
        closeAllToolbarMenus();
        if (!wasOpen) {
          grp.classList.add("menu-open");
          const panel = grp.querySelector(".tb-group-items");
          if (panel) {
            const bRect = btn.getBoundingClientRect();
            const pw = panel.offsetWidth || 180;
            const left = Math.max(8, Math.min(window.innerWidth - pw - 8, bRect.left));
            panel.style.left = left + "px";
            panel.style.top = (bRect.bottom + 6) + "px";
          }
        }
      });
    });

    tb.querySelectorAll(".tb-group-items .tb-btn").forEach(function (itemBtn) {
      itemBtn.addEventListener("click", function () {
        const grp = itemBtn.closest(".tb-collapsible");
        if (grp && grp.classList.contains("is-collapsed")) {
          closeAllToolbarMenus();
        }
      });
    });

    if (typeof ResizeObserver === "function") {
      const ro = new ResizeObserver(function () { updateToolbarResponsiveLayout(); });
      ro.observe(tb);
    }
    window.addEventListener("resize", updateToolbarResponsiveLayout);
    updateToolbarResponsiveLayout();
  }

  function setupButtonClickFeedback() {
    document.addEventListener("pointerdown", function (e) {
      if (e.button !== 0) return;
      if (state.settings && state.settings.animationsEnabled === false) return;
      const target = e.target.closest("button, .brand-pill, .doc-tab, .preset-card, .sticker-item, .ctx-item");
      if (!target || target.disabled) return;
      const rect = target.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const sz = Math.max(24, Math.max(rect.width, rect.height) * 1.35);
      const rip = document.createElement("span");
      rip.className = "ms-click-ripple";
      rip.style.width = sz + "px";
      rip.style.height = sz + "px";
      rip.style.left = (e.clientX ? (e.clientX - rect.left) : rect.width / 2) + "px";
      rip.style.top = (e.clientY ? (e.clientY - rect.top) : rect.height / 2) + "px";
      target.appendChild(rip);
      setTimeout(function () { if (rip.parentNode) rip.remove(); }, 380);
    }, { passive: true });
  }

  function copyTextToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(function () {});
    } else {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch (e) {}
      document.body.removeChild(ta);
    }
    showToast("已复制邮箱：" + text);
  }

  function sendContactMail(mailtoUrl) {
    if (isWebViewHost) {
      Host.send("shell.openExternal", { url: mailtoUrl });
    } else {
      window.location.href = mailtoUrl;
    }
    showToast("正在调起默认邮件客户端...");
  }

  function openSettingsModalTo(initialTab, focusControlId) {
    MS.Modals.openSettingsModal(state.settings, DEFAULT_SHORTCUTS, SHORTCUT_LABELS, {
      appVersion: state.appVersion || "2.6.0",
      initialTab: initialTab || "general",
      focusControlId: focusControlId || "",
      onCopyEmail: copyTextToClipboard,
      onSendMail: sendContactMail,
      refreshSystemFonts: async function () {
        try {
          const res = await Host.request("fonts.list", {});
          if (res && Array.isArray(res.fonts) && MS.Fonts) {
            MS.Fonts.setSystemFonts(res.fonts);
            showToast("已刷新本地字体：" + MS.Fonts.systemFonts.length + " 款");
          }
        } catch (err) {}
      },
      applyDocFont: function (fontSpec) {
        const doc = activeDoc();
        if (!doc) return;
        recordUndo();
        doc.defaultFontFamily = fontSpec || "";
        (function clearNodeFont(n) {
          if (n.style) delete n.style.fontFamily;
          if (n.children) n.children.forEach(clearNodeFont);
        })(doc.root);
        renderAll();
        showToast("已将选中字体应用到当前导图");
      }
    }, function (nextSettings) {
      state.settings = Object.assign({}, state.settings, nextSettings);
      state.toolMode = state.settings.defaultToolMode || "select";
      state.showMinimap = state.settings.defaultShowMinimap !== false;
      applySettingsToDom();
      persistSettings();
      renderAll();
      showToast("偏好设置已保存并应用");
    });
  }

  function openContactDialog() {
    MS.Modals.openContactModal({
      appVersion: state.appVersion || "2.6.0",
      onCopyEmail: copyTextToClipboard,
      onSendMail: sendContactMail
    });
  }

  // --- Wire UI Buttons ---
  function bindToolbarEvents() {
    el("brand-btn").onclick = openContactDialog;
    el("btn-contact").onclick = openContactDialog;
    el("btn-new-doc").onclick = createBlankDocumentInTab;
    el("btn-templates").onclick = function () { MS.Modals.openTemplatesModal(function (doc) { openDocInTab(doc); }); };
    el("btn-recent").onclick = function () {
      MS.Modals.openRecentModal(state.recentFiles, async function (path) {
        try {
          const res = await Host.request("file.openPath", { path: path });
          if (res.recentFiles) state.recentFiles = res.recentFiles;
          if (res.isVisio || res.ext === ".vsdx" || res.ext === ".vdx") {
            openVisioViewer(res);
            return;
          }
          const doc = MS.IO.importByExtension(res.ext, res.content, res.name);
          openDocInTab(doc, (res.ext === ".pearmind" || res.ext === ".pearmin" || res.ext === ".mindspace") ? res.path : null);
        } catch (err) { showToast("无法打开：" + err.message); }
      });
    };
    el("btn-settings").onclick = function () {
      openSettingsModalTo("general", "");
    };

    el("btn-open").onclick = openDocumentDialog;
    el("btn-save").onclick = function () { saveActiveDocument(false); };
    el("btn-export").onclick = function () { MS.Modals.openExportModal(activeDoc(), exportDocument); };
    const btnVisio = el("btn-visio-viewer");
    if (btnVisio) btnVisio.onclick = function () { openVisioViewer(null); };

    el("btn-undo").onclick = undo;
    el("btn-redo").onclick = redo;
    el("btn-add-child").onclick = function () { addChildNode(state.selectedId, true); };
    el("btn-add-sibling").onclick = function () { addSiblingNode(state.selectedId, true); };

    el("btn-task").onclick = function () { toggleTaskOnNode(); };
    el("btn-note").onclick = function () {
      const res = findNodeAndParent(activeDoc().root, state.selectedId || activeDoc().root.id);
      if (!res) return;
      MS.Modals.openNoteModal(res.node, function (txt) {
        recordUndo(); res.node.note = txt; renderAll();
      });
    };
    el("btn-link").onclick = function () {
      const doc = activeDoc();
      const res = findNodeAndParent(doc.root, state.selectedId || doc.root.id);
      if (!res) return;
      MS.Modals.openLinkModal(res.node, doc, function (lnk) {
        recordUndo(); res.node.link = lnk; renderAll();
      });
    };
    el("btn-image").onclick = async function () {
      const picked = await Host.pickImage();
      if (!picked || picked.canceled) return;
      const res = findNodeAndParent(activeDoc().root, state.selectedId || activeDoc().root.id);
      if (!res) return;
      recordUndo();
      let dw = 160, dh = 110;
      if (picked.width && picked.height) {
        const ratio = Math.min(180 / picked.width, 130 / picked.height, 1);
        dw = Math.max(48, Math.round(picked.width * ratio));
        dh = Math.max(36, Math.round(picked.height * ratio));
      }
      res.node.image = { dataUrl: picked.dataUrl, displayWidth: dw, displayHeight: dh, align: "top" };
      renderAll();
    };
    el("btn-draw").onclick = function () {
      const res = findNodeAndParent(activeDoc().root, state.selectedId || activeDoc().root.id);
      if (!res) return;
      MS.Modals.openDrawModal(res.node, function (drawing) {
        recordUndo(); res.node.drawing = drawing; renderAll();
      });
    };
    el("btn-latex").onclick = function () {
      const res = findNodeAndParent(activeDoc().root, state.selectedId || activeDoc().root.id);
      if (!res) return;
      MS.Modals.openLatexModal(res.node, function (tex) {
        recordUndo(); res.node.latex = tex; renderAll();
      });
    };
    el("btn-lead-icon").onclick = openLeadIconPickerForSelection;
    el("btn-sticker").onclick = function () {
      const res = findNodeAndParent(activeDoc().root, state.selectedId || activeDoc().root.id);
      if (!res) return;
      MS.Modals.openStickerModal(res.node, function (sid) {
        recordUndo();
        res.node.stickers = res.node.stickers || [];
        const idx = res.node.stickers.indexOf(sid);
        if (idx >= 0) res.node.stickers.splice(idx, 1);
        else res.node.stickers.push(sid);
        renderAll();
      }, function () {
        recordUndo(); res.node.stickers = []; renderAll();
      });
    };
    el("btn-assoc").onclick = function () {
      if (state.assocSourceId) {
        state.assocSourceId = null;
        el("mindmap-svg").classList.remove("connecting");
        el("btn-assoc").classList.remove("active");
        return;
      }
      state.assocSourceId = state.selectedId || activeDoc().root.id;
      el("mindmap-svg").classList.add("connecting");
      el("btn-assoc").classList.add("active");
      showToast("请点击另一个目标节点以创建关联线");
    };
    el("btn-summary").onclick = function () { addSummaryForNode(state.selectedId); };

    el("btn-ai").onclick = function () {
      const doc = activeDoc();
      const res = findNodeAndParent(doc.root, state.selectedId || doc.root.id);
      MS.Modals.openAiModal(doc, res ? res.node : doc.root, state.settings, {
        openSettings: function () { el("btn-settings").click(); },
        appendChildren: function (targetId, children) {
          const target = findNodeAndParent(doc.root, targetId);
          if (!target) return;
          recordUndo();
          target.node.collapsed = false;
          target.node.children = (target.node.children || []).concat(children);
          ensureNoOverlapForNodes(doc, children.map(function (c) { return c.id; }));
          markNodesCreated(children.map(function (c) { return c.id; }));
          renderAll();
          fitToView();
        },
        openGeneratedMap: function (root) {
          openDocInTab({
            id: MS.IO.genId("doc"),
            title: root.title,
            layoutId: "classic-bezier",
            paletteId: doc.paletteId || "fresh-pear",
            layoutOverrides: {},
            defaultFontFamily: state.settings.defaultFontFamily || "",
            showGrid: true,
            root: root,
            associations: [],
            summaries: []
          });
        },
        renameNode: function (id, newText) {
          const target = findNodeAndParent(doc.root, id);
          if (!target) return;
          recordUndo();
          target.node.title = newText;
          renderAll();
        }
      });
    };

    el("mode-mind").onclick = function () { state.viewMode = "mind"; renderAll(); setTimeout(fitToView, 20); };
    el("mode-split").onclick = function () { state.viewMode = "split"; renderAll(); setTimeout(fitToView, 20); };
    el("mode-outline").onclick = function () { state.viewMode = "outline"; renderAll(); };

    el("btn-focus").onclick = function () { state.focusMode = !state.focusMode; renderAll(); };
    el("btn-exit-focus").onclick = function () { state.focusMode = false; renderAll(); };
    el("btn-follow").onclick = function () { state.autoFollow = !state.autoFollow; renderAll(); };
    el("btn-search").onclick = function () {
      el("search-bar").classList.add("open");
      const inp = el("search-input");
      inp.focus();
      inp.select();
    };
    el("search-input").oninput = function (e) { runSearch(e.target.value); };
    el("search-input").onkeydown = function (e) {
      if (e.key === "ArrowDown" && searchRenderEntries.length) {
        e.preventDefault();
        searchFocusIdx = (searchFocusIdx + 1) % searchRenderEntries.length;
        renderSearchDropdown(e.target.value.trim());
      } else if (e.key === "ArrowUp" && searchRenderEntries.length) {
        e.preventDefault();
        searchFocusIdx = (searchFocusIdx - 1 + searchRenderEntries.length) % searchRenderEntries.length;
        renderSearchDropdown(e.target.value.trim());
      } else if (e.key === "Enter") {
        e.preventDefault();
        const chosen = searchRenderEntries[searchFocusIdx];
        if (chosen && chosen.type === "setting") {
          activateSearchSettingItem(chosen.item);
        } else if (state.searchMatches.length) {
          jumpSearch(e.shiftKey ? state.searchIdx - 1 : state.searchIdx + 1);
        } else if (state.settingSearchMatches.length) {
          activateSearchSettingItem(state.settingSearchMatches[0]);
        }
      }
    };
    document.querySelectorAll("[data-search-scope]").forEach(function (sp) {
      sp.onclick = function () {
        state.searchScope = sp.getAttribute("data-search-scope") || "all";
        document.querySelectorAll("[data-search-scope]").forEach(function (b) { b.classList.toggle("active", b === sp); });
        searchFocusIdx = -1;
        renderSearchDropdown(el("search-input").value.trim());
      };
    });
    el("btn-search-prev").onclick = function () { jumpSearch(state.searchIdx - 1); };
    el("btn-search-next").onclick = function () { jumpSearch(state.searchIdx + 1); };
    el("btn-search-close").onclick = function () { el("search-bar").classList.remove("open"); };

    el("btn-toggle-inspector").onclick = function () { state.inspectorOpen = !state.inspectorOpen; renderAll(); };
    document.querySelectorAll(".insp-tab").forEach(function (t) {
      t.onclick = function () { state.inspTab = t.getAttribute("data-insp"); renderInspector(); };
    });

    el("btn-tool-select").onclick = function () { setToolMode("select"); showToast("已开启：框选与多选模式 (V)"); };
    el("btn-tool-pan").onclick = function () { setToolMode("pan"); showToast("已开启：抓手平移画布模式 (H)"); };

    el("btn-zoom-in").onclick = function () { state.zoom = Math.min(2.6, state.zoom * 1.15); applyViewportTransform(); renderMinimap(lastLayoutResult); };
    el("btn-zoom-out").onclick = function () { state.zoom = Math.max(0.2, state.zoom / 1.15); applyViewportTransform(); renderMinimap(lastLayoutResult); };
    el("btn-fit-view").onclick = function () { fitToView(); };
    el("btn-center-root").onclick = function () { panToNode(activeDoc().root.id); };

    el("btn-outline-expand").onclick = function () { setAllCollapsed(activeDoc().root, false); renderAll(); };
    el("btn-outline-collapse").onclick = function () {
      const r = activeDoc().root;
      if (r.children) r.children.forEach(function (c) { setAllCollapsed(c, true); });
      renderAll();
    };
    el("modal-close").onclick = MS.Modals.closeModal;
  }

  // Expose API for SelfTest & automation
  MS.App = {
    state: state,
    getActiveDoc: activeDoc,
    getLastLayout: function () { return lastLayoutResult; },
    openDocInTab: openDocInTab,
    renderAll: renderAll,
    fitToView: fitToView,
    panToNode: panToNode,
    setSelection: setSelection,
    setToolMode: setToolMode,
    selectAllNodes: selectAllNodes,
    copySelectedNodes: copySelectedNodes,
    cutSelectedNodes: cutSelectedNodes,
    pasteNodes: pasteNodes,
    pasteInteractive: pasteInteractive,
    openVisioViewer: openVisioViewer,
    duplicateSelectedNodes: duplicateSelectedNodes,
    addChildNode: addChildNode,
    addSiblingNode: addSiblingNode,
    deleteNode: deleteNode,
    undo: undo,
    redo: redo,
    runSearch: runSearch,
    jumpSearch: jumpSearch,
    openSettingsModalTo: openSettingsModalTo,
    toggleTaskOnNode: toggleTaskOnNode,
    toggleTaskDone: toggleTaskDone,
    addSummaryForNode: addSummaryForNode,
    resetNodeOffset: resetNodeOffset,
    resetAllOffsets: resetAllOffsets,
    ensureNoOverlapForNodes: ensureNoOverlapForNodes,
    openLeadIconPickerForSelection: openLeadIconPickerForSelection,
    updateToolbarResponsiveLayout: updateToolbarResponsiveLayout,
    beginInlineEdit: beginInlineEdit,
    findNodeAndParent: findNodeAndParent,
    findNodeInDoc: findNodeInDoc
  };

  async function init() {
    bindToolbarEvents();
    setupResponsiveToolbar();
    setupButtonClickFeedback();
    setupCanvasEvents();
    setupKeyboardAndPaste();

    const hostData = await Host.request("app.ready", {});
    if (hostData && hostData.appVersion) {
      state.appVersion = hostData.appVersion;
    }
    if (hostData && Array.isArray(hostData.systemFonts) && MS.Fonts) {
      MS.Fonts.setSystemFonts(hostData.systemFonts);
    }
    if (hostData && hostData.settings) {
      state.settings = Object.assign({}, state.settings, hostData.settings);
      state.settings.shortcuts = Object.assign({}, DEFAULT_SHORTCUTS, hostData.settings.shortcuts || {});
      state.toolMode = state.settings.defaultToolMode || "select";
      state.showMinimap = state.settings.defaultShowMinimap !== false;
    }
    applySettingsToDom();
    if (hostData && Array.isArray(hostData.recentFiles)) {
      state.recentFiles = hostData.recentFiles;
    }

    if (hostData && hostData.startupFile && (hostData.startupFile.content || hostData.startupFile.isVisio)) {
      try {
        const sf = hostData.startupFile;
        if (sf.isVisio || sf.ext === ".vsdx" || sf.ext === ".vdx") {
          openDocInTab(MS.Templates[0].build());
          setTimeout(function () { openVisioViewer(sf); }, 80);
        } else {
          const doc = MS.IO.importByExtension(sf.ext, sf.content, sf.name);
          openDocInTab(doc, (sf.ext === ".pearmind" || sf.ext === ".pearmin" || sf.ext === ".mindspace") ? sf.path : null);
        }
      } catch (e) {
        openDocInTab(MS.Templates[0].build());
      }
    } else {
      openDocInTab(MS.Templates[0].build());
    }

    if (global.location.search.indexOf("selftest=1") >= 0 && MS.SelfTest) {
      setTimeout(function () { MS.SelfTest.run(); }, 150);
    }
  }

  window.addEventListener("DOMContentLoaded", init);
})(window);
