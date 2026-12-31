/* Canvas Interactions: Shape-Adaptive Centered Inline Edit, Fast Drag, Context Menu & Keyboard */
import {
  el, state, hooks, Host, DEFAULT_SHORTCUTS, activeDoc, activeEntry, findNodeInDoc,
  findNodeAndParent, invalidateDocIndex, isDescendant, setSelection, getTopLevelSelectedIds,
  recordUndo, undo, redo, applySettingsToDom, setToolMode, showToast
} from "./state.js";
import { openModal, closeModal, openShortcutsModal } from "./modals-core.js";
import { openCommandPasteModal } from "./command-paste.js";
import { renderCanvas, renderMinimap, applyViewportTransform, panToNode, fitToView } from "./renderer.js";
import { hideFloatingBar, showFloatingBarForSelection, updateFloatingBar, closeFloatingPopovers } from "./floating-bar.js";
import { svgIcon } from "./icons-svg.js";
import {
  selectNode, addChildNode, addSiblingNode, removeNodeById, deleteNode, indentNode, outdentNode,
  moveSiblingNode, toggleCollapseNode, toggleTaskDone, toggleTaskOnNode,
  resetNodeOffset, copySelectedNodes, cutSelectedNodes, pasteInteractive,
  duplicateSelectedNodes, selectAllNodes, openLeadIconPickerForSelection
} from "./tree-ops.js";

const MS = (window.MS = window.MS || {});

function updateDockAvoidance(editing, bottomY) {
  const dock = el("bottom-dock");
  const stage = el("canvas-stage");
  if (!dock) return;
  if (!editing || !stage) {
    dock.classList.remove("is-avoiding");
    return;
  }
  const sh = stage.clientHeight || window.innerHeight || 720;
  dock.classList.toggle("is-avoiding", bottomY > sh - 108);
}

export function commitInlineEdit() {
  if (!state.editingNodeId) return;
  const doc = activeDoc();
  const shell = el("inline-editor-shell");
  const inp = el("inline-editor");
  const nid = state.editingNodeId;
  state.editingNodeId = null;
  if (shell) shell.style.display = "none";
  updateDockAvoidance(false);
  if (!doc || !inp) return;
  const newText = (MS.Sanitize ? MS.Sanitize.stripTags(inp.value) : inp.value).trim();
  const found = findNodeInDoc(doc, nid);
  if (found && newText && found.node.title !== newText) {
    recordUndo("编辑节点文本");
    found.node.title = newText;
  }
  hooks.renderAll();
}

export function cancelInlineEdit() {
  if (!state.editingNodeId) return;
  state.editingNodeId = null;
  const shell = el("inline-editor-shell");
  if (shell) shell.style.display = "none";
  updateDockAvoidance(false);
  renderCanvas({ skipHostState: true });
}

export function beginInlineEdit(nodeId, selectAllText) {
  const doc = activeDoc();
  if (!doc) return;
  const nid = nodeId || state.selectedId || doc.root.id;
  const found = findNodeInDoc(doc, nid);
  if (!found) return;

  let layout = hooks.lastLayout;
  let info = layout && layout.nodeMap && layout.nodeMap[nid];
  if (!info && MS.LayoutEngine) {
    layout = MS.LayoutEngine.computeLayout(doc, state.settings.customLayouts, state.settings.customPalettes);
    hooks.lastLayout = layout;
    info = layout && layout.nodeMap && layout.nodeMap[nid];
  }
  const shell = el("inline-editor-shell");
  const inp = el("inline-editor");
  if (!shell || !inp || !info) return;

  closeFloatingPopovers();
  state.editingNodeId = nid;
  const st = found.node.style || {};
  const pal = (layout && layout.palette) || MS.PalettePresets.getById(doc.paletteId, state.settings.customPalettes);
  const w = Math.max(96, info.w * state.zoom);
  const h = Math.max(32, info.h * state.zoom);
  const left = state.panX + info.x * state.zoom;
  const top = state.panY + info.y * state.zoom;
  const uiDark = !!(document.body && document.body.classList && document.body.classList.contains("theme-dark"));
  const isLiquid = !!(pal && pal.isLiquidGlass);
  const rawFill = st.fill || (isLiquid ? (uiDark ? "#2C2C2E" : "#FFFFFF") : (info.depth === 0 ? pal.rootFill : pal.nodeFill));
  const fillCol = String(rawFill || "#FFFFFF").indexOf("linear-gradient") >= 0 ? rawFill : (rawFill === "transparent" ? (uiDark ? "#2C2C2E" : "#FFFFFF") : rawFill);
  const txtCol = st.textColor || (isLiquid ? (uiDark ? "#F5F5F7" : "#1D1D1F") : (info.depth === 0 ? pal.rootText : pal.nodeText)) || "#1D1D1F";
  const fontSize = Math.max(11, Math.min(38, (info.m ? info.m.fontSize : 14) * state.zoom));
  const radius = isLiquid && !st.shape
    ? (info.depth === 0 ? "24px" : (info.depth === 1 ? "14px" : "10px"))
    : (info.shape === "pill" ? "999px" : (info.shape === "sharp" ? "4px" : "12px"));

  shell.style.display = "flex";
  shell.style.left = left.toFixed(1) + "px";
  shell.style.top = top.toFixed(1) + "px";
  shell.style.width = w.toFixed(1) + "px";
  shell.style.minHeight = h.toFixed(1) + "px";
  shell.style.height = "auto";
  shell.style.background = fillCol;
  shell.style.borderRadius = radius;
  shell.style.borderColor = "var(--ms-accent)";
  shell._centerY = top + h / 2;
  shell._baseH = h;
  updateDockAvoidance(true, top + h);

  inp.style.color = txtCol;
  inp.style.fontSize = fontSize.toFixed(1) + "px";
  inp.style.fontFamily = MS.Fonts ? MS.Fonts.resolveCssFamily(st.fontFamily || doc.defaultFontFamily || "") : "inherit";
  inp.style.fontWeight = (st.bold || info.depth === 0) ? "700" : "500";
  inp.style.fontStyle = st.italic ? "italic" : "normal";
  inp.style.textAlign = "center";
  inp.value = found.node.title || "";
  inp.style.height = "auto";
  inp.style.height = Math.max(24, Math.min(180, inp.scrollHeight)) + "px";
  if (shell.offsetHeight > h + 2 && typeof shell._centerY === "number") {
    shell.style.top = Math.max(8, shell._centerY - shell.offsetHeight / 2).toFixed(1) + "px";
  }

  setTimeout(() => {
    inp.focus();
    if (selectAllText !== false) inp.select();
    else inp.setSelectionRange(inp.value.length, inp.value.length);
  }, 10);
}

function hideContextMenu() {
  const m = el("ctx-menu");
  if (m) m.classList.remove("open");
}

function showContextMenu(x, y, nodeId) {
  const m = el("ctx-menu");
  const doc = activeDoc();
  if (!m || !doc) return;
  m.innerHTML = "";
  const isNode = !!nodeId;
  const items = isNode ? [
    { icon: "edit", label: "编辑文字 (F2 / 双击)", fn: () => beginInlineEdit(nodeId, false) },
    { icon: "node", label: "插入子节点 (Tab)", fn: () => addChildNode(nodeId, true) },
    { icon: "insert", label: "插入同级节点 (Enter)", fn: () => addSiblingNode(nodeId, true), disabled: nodeId === doc.root.id },
    { sep: true },
    { icon: "scissors", label: "剪切 (Ctrl+X)", fn: () => cutSelectedNodes() },
    { icon: "copy", label: "复制 (Ctrl+C)", fn: () => copySelectedNodes(false) },
    { icon: "paste", label: "粘贴 (Ctrl+V)", fn: () => pasteInteractive() },
    { icon: "command", label: "粘贴命令行生图 (Ctrl+Shift+V)", fn: () => openCommandPasteModal() },
    { icon: "duplicate", label: "快速克隆分支 (Ctrl+D)", fn: () => duplicateSelectedNodes() },
    { sep: true },
    { icon: "sparkles", label: "引导图标", fn: () => openLeadIconPickerForSelection() },
    { icon: "checkSquare", label: "切换任务框", fn: () => toggleTaskOnNode(nodeId) },
    { icon: "link", label: "添加跨节点关联线", fn: () => { state.pendingAssocFromId = nodeId; showToast("请点击另一个目标节点创建关联线"); } },
    { icon: "magnet", label: "复位自由偏移", fn: () => resetNodeOffset(nodeId) },
    { icon: "trash", label: "删除节点 (Del)", danger: true, fn: () => deleteNode(nodeId), disabled: nodeId === doc.root.id }
  ] : [
    { icon: "fit", label: "居中适配全图", fn: () => fitToView(false) },
    { icon: "command", label: "粘贴命令行生图 (Ctrl+Shift+V)", fn: () => openCommandPasteModal() },
    { icon: "checkSquare", label: "全选所有节点 (Ctrl+A)", fn: () => selectAllNodes() }
  ];

  items.forEach((it) => {
    if (it.sep) {
      const s = document.createElement("div"); s.className = "ctx-sep"; m.appendChild(s);
      return;
    }
    const row = document.createElement("div");
    row.className = "ctx-item" + (it.danger ? " danger" : "");
    row.innerHTML = svgIcon(it.icon, 14) + "<span></span>";
    row.querySelector("span").textContent = it.label;
    if (it.disabled) {
      row.style.opacity = "0.4"; row.style.pointerEvents = "none";
    } else {
      row.onclick = () => { hideContextMenu(); it.fn(); };
    }
    m.appendChild(row);
  });
  m.style.left = Math.min(window.innerWidth - 240, x) + "px";
  m.style.top = Math.min(window.innerHeight - 360, Math.max(12, y)) + "px";
  m.classList.add("open");
}

function drawSnapGuides(layout, movingId, curX, curY, curW, curH) {
  const gl = el("guides-layer");
  if (!gl) return;
  gl.innerHTML = "";
  if (state.settings.snapGuidesEnabled === false || !layout || !layout.nodeMap) return;
  const cx = curX + curW / 2, cy = curY + curH / 2;
  const ids = Object.keys(layout.nodeMap);
  for (let i = 0; i < ids.length && i < 160; i++) {
    const id = ids[i];
    if (id === movingId) continue;
    const o = layout.nodeMap[id];
    if (Math.abs(o.x + o.w / 2 - cx) < 6) {
      const l = document.createElementNS("http://www.w3.org/2000/svg", "line");
      l.setAttribute("x1", cx); l.setAttribute("y1", Math.min(curY, o.y) - 24);
      l.setAttribute("x2", cx); l.setAttribute("y2", Math.max(curY + curH, o.y + o.h) + 24);
      l.setAttribute("stroke", "#007AFF"); l.setAttribute("stroke-width", "1.2"); l.setAttribute("stroke-dasharray", "4 3");
      gl.appendChild(l); break;
    }
    if (Math.abs(o.y + o.h / 2 - cy) < 6) {
      const l = document.createElementNS("http://www.w3.org/2000/svg", "line");
      l.setAttribute("x1", Math.min(curX, o.x) - 24); l.setAttribute("y1", cy);
      l.setAttribute("x2", Math.max(curX + curW, o.x + o.w) + 24); l.setAttribute("y2", cy);
      l.setAttribute("stroke", "#007AFF"); l.setAttribute("stroke-width", "1.2"); l.setAttribute("stroke-dasharray", "4 3");
      gl.appendChild(l); break;
    }
  }
}

export function setupCanvasEvents() {
  const stage = el("canvas-stage");
  const svg = el("mindmap-svg");
  const inp = el("inline-editor");
  const shell = el("inline-editor-shell");
  if (!stage || !svg) return;

  if (inp) {
    inp.oninput = () => {
      inp.style.height = "auto";
      inp.style.height = Math.max(24, Math.min(180, inp.scrollHeight)) + "px";
      if (shell && typeof shell._centerY === "number" && shell._baseH) {
        const curH = shell.offsetHeight;
        shell.style.top = Math.max(8, shell._centerY - curH / 2).toFixed(1) + "px";
      }
    };
    inp.onkeydown = (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      e.stopPropagation();
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); commitInlineEdit(); }
      else if (e.key === "Escape") { e.preventDefault(); cancelInlineEdit(); }
    };
    inp.onblur = () => { if (state.editingNodeId) commitInlineEdit(); };
  }

  let dragMode = null;
  let startPtr = null;
  let origPan = null;
  let draggedEntries = [];
  let dragMoved = false;
  let marqueeRect = null;

  svg.addEventListener("pointerdown", (e) => {
    hideContextMenu();
    closeFloatingPopovers();
    if (state.editingNodeId) commitInlineEdit();
    const doc = activeDoc();
    if (!doc) return;

    const toggleEl = e.target.closest("[data-collapse-id]");
    if (toggleEl) { e.stopPropagation(); toggleCollapseNode(toggleEl.getAttribute("data-collapse-id")); return; }
    const taskEl = e.target.closest("[data-task-toggle]");
    if (taskEl) { e.stopPropagation(); toggleTaskDone(taskEl.getAttribute("data-task-toggle")); return; }
    const linkEl = e.target.closest("[data-link-badge]");
    if (linkEl) {
      e.stopPropagation();
      const f = findNodeInDoc(doc, linkEl.getAttribute("data-link-badge"));
      if (f && f.node.link) {
        const lnk = f.node.link.trim();
        if (lnk.startsWith("node://")) {
          const tid = lnk.slice(7);
          setSelection([tid], tid);
          panToNode(tid, false);
        } else if (lnk.startsWith("#")) {
          const tid = lnk.slice(1);
          setSelection([tid], tid);
          panToNode(tid, false);
        } else if (/^(https?:|mailto:)/i.test(lnk)) {
          Host.send("shell.openExternal", { url: lnk });
        } else {
          Host.send("shell.openLocal", { path: lnk });
        }
      }
      return;
    }
    const noteEl = e.target.closest("[data-note-badge]");
    if (noteEl) {
      e.stopPropagation();
      const btnN = el("btn-note");
      selectNode(noteEl.getAttribute("data-note-badge"));
      if (btnN) btnN.click();
      return;
    }
    const iconEl = e.target.closest("[data-lead-icon]");
    if (iconEl) { e.stopPropagation(); selectNode(iconEl.getAttribute("data-lead-icon")); openLeadIconPickerForSelection(); return; }

    const nodeGrp = e.target.closest("g[data-node-id]");
    const isMiddleOrRight = e.button === 1 || e.button === 2;

    if (state.pendingAssocFromId && nodeGrp) {
      e.stopPropagation();
      const toId = nodeGrp.getAttribute("data-node-id");
      const fromId = state.pendingAssocFromId;
      state.pendingAssocFromId = null;
      if (fromId !== toId) {
        recordUndo("添加跨节点关联线");
        doc.associations = doc.associations || [];
        doc.associations.push({ id: MS.IO.genId("assoc"), fromId, toId, label: "关联" });
        hooks.renderAll();
      }
      return;
    }

    if (e.button === 0 && nodeGrp && state.toolMode === "select") {
      e.stopPropagation();
      const nid = nodeGrp.getAttribute("data-node-id");
      if (e.ctrlKey || e.metaKey) {
        const next = state.selectedIds.indexOf(nid) >= 0
          ? state.selectedIds.filter((x) => x !== nid)
          : state.selectedIds.concat([nid]);
        setSelection(next.length ? next : [nid], nid);
      } else if (state.selectedIds.indexOf(nid) < 0) {
        setSelection([nid], nid);
      } else {
        setSelection(state.selectedIds, nid);
      }
      hooks.renderAll({ skipHostState: true });
      showFloatingBarForSelection();

      dragMode = "node";
      dragMoved = false;
      startPtr = { x: e.clientX, y: e.clientY };
      const topIds = getTopLevelSelectedIds(doc, state.selectedIds);
      draggedEntries = topIds.map((id) => {
        const f = findNodeInDoc(doc, id);
        return f ? {
          id,
          node: f.node,
          ox: Number(f.node.dx) || 0,
          oy: Number(f.node.dy) || 0,
          mp: f.node.manualPos ? { x: f.node.manualPos.x, y: f.node.manualPos.y } : null
        } : null;
      }).filter(Boolean);
      return;
    }

    if (isMiddleOrRight || state.toolMode === "pan" || e.altKey) {
      dragMode = "pan";
      dragMoved = false;
      startPtr = { x: e.clientX, y: e.clientY };
      origPan = { x: state.panX, y: state.panY };
      return;
    }

    if (e.button === 0 && !nodeGrp) {
      hideFloatingBar();
      dragMode = "marquee";
      dragMoved = false;
      const sr = stage.getBoundingClientRect();
      startPtr = { x: e.clientX, y: e.clientY, sx: e.clientX - sr.left, sy: e.clientY - sr.top };
    }
  });

  window.addEventListener("pointermove", (e) => {
    if (!dragMode || !startPtr) return;
    const dx = e.clientX - startPtr.x;
    const dy = e.clientY - startPtr.y;
    if (!dragMoved && Math.hypot(dx, dy) > 4) dragMoved = true;

    if (dragMode === "pan" && origPan) {
      state.panX = origPan.x + dx;
      state.panY = origPan.y + dy;
      applyViewportTransform();
      updateFloatingBar();
      return;
    }

    if (dragMode === "node" && dragMoved && draggedEntries.length) {
      if (!state.isDraggingNode) {
        state.isDraggingNode = true;
        state.draggingTopIds = draggedEntries.map((x) => x.id);
        Host.send("scheduler.setDragging", { dragging: true });
      }
      const wx = dx / state.zoom;
      const wy = dy / state.zoom;
      if (!draggedEntries._undoRecorded) {
        draggedEntries._undoRecorded = true;
        recordUndo("拖动节点位置");
      }
      const doc = activeDoc();
      const isManual = doc && doc.layoutOverrides && doc.layoutOverrides.structure === "manual";
      draggedEntries.forEach((it) => {
        if (isManual && it.mp) {
          it.node.manualPos = { x: Math.round(it.mp.x + wx), y: Math.round(it.mp.y + wy) };
        } else {
          it.node.dx = Math.round(it.ox + wx);
          it.node.dy = Math.round(it.oy + wy);
        }
      });
      renderCanvas({ skipHostState: true });
      updateFloatingBar();
      const firstInfo = hooks.lastLayout && hooks.lastLayout.nodeMap[draggedEntries[0].id];
      if (firstInfo) drawSnapGuides(hooks.lastLayout, firstInfo.id, firstInfo.x, firstInfo.y, firstInfo.w, firstInfo.h);
      return;
    }

    if (dragMode === "marquee" && dragMoved) {
      const sr = stage.getBoundingClientRect();
      const cx = e.clientX - sr.left, cy = e.clientY - sr.top;
      if (!marqueeRect) {
        marqueeRect = document.createElement("div");
        marqueeRect.className = "marquee-box";
        stage.appendChild(marqueeRect);
      }
      const l = Math.min(startPtr.sx, cx), t = Math.min(startPtr.sy, cy);
      const w = Math.abs(cx - startPtr.sx), h = Math.abs(cy - startPtr.sy);
      marqueeRect.style.left = l + "px"; marqueeRect.style.top = t + "px";
      marqueeRect.style.width = w + "px"; marqueeRect.style.height = h + "px";
    }
  });

  window.addEventListener("pointerup", (e) => {
    if (!dragMode) return;
    const prevMode = dragMode;
    dragMode = null;

    if (prevMode === "node") {
      const wasDragging = state.isDraggingNode;
      state.isDraggingNode = false;
      state.draggingTopIds = [];
      if (wasDragging) Host.send("scheduler.setDragging", { dragging: false });
      const gl = el("guides-layer"); if (gl) gl.innerHTML = "";

      if (state.scheduler.effectiveDegraded !== state.scheduler.pendingDegraded) {
        state.scheduler.effectiveDegraded = state.scheduler.pendingDegraded;
        hooks.updatePerfBadge && hooks.updatePerfBadge();
      }
      const doc = activeDoc();
      if (dragMoved && doc && draggedEntries.length === 1 && draggedEntries[0].id !== doc.root.id && hooks.lastLayout) {
        const sr = svg.getBoundingClientRect();
        const wx = (e.clientX - sr.left - state.panX) / state.zoom;
        const wy = (e.clientY - sr.top - state.panY) / state.zoom;
        const moved = draggedEntries[0];
        let dropTarget = null;
        const nMap = hooks.lastLayout.nodeMap;
        const keys = Object.keys(nMap);
        for (let i = 0; i < keys.length; i++) {
          const tid = keys[i];
          const b = nMap[tid];
          if (!b || b.isSummaryNode || tid === moved.id) continue;
          if (wx >= b.x && wx <= b.x + b.w && wy >= b.y && wy <= b.y + b.h) {
            if (!isDescendant(doc.root, moved.id, tid)) { dropTarget = tid; break; }
          }
        }
        if (dropTarget) {
          const curP = findNodeAndParent(doc.root, moved.id, null);
          const dstP = findNodeInDoc(doc, dropTarget);
          if (curP && curP.parent && curP.parent.id !== dropTarget && dstP) {
            removeNodeById(doc.root, moved.id);
            dstP.node.collapsed = false;
            dstP.node.children = dstP.node.children || [];
            dstP.node.children.push(moved.node);
            delete moved.node.dx;
            delete moved.node.dy;
            delete moved.node.manualPos;
            invalidateDocIndex(doc);
            const entry = activeEntry();
            if (entry && entry.undo.length) entry.undo[entry.undo.length - 1].label = "拖拽调整节点父级";
            showToast("已移动到「" + (dstP.node.title || "目标节点") + "」下（Ctrl+Z 可撤销）");
          }
        }
      }
      if (dragMoved) {
        hooks.renderAll();
        if (hooks.lastLayout) renderMinimap(hooks.lastLayout, true);
      }
    } else if (prevMode === "marquee") {
      if (marqueeRect && hooks.lastLayout) {
        const sr = stage.getBoundingClientRect();
        const cx = e.clientX - sr.left, cy = e.clientY - sr.top;
        const wMinX = (Math.min(startPtr.sx, cx) - state.panX) / state.zoom;
        const wMinY = (Math.min(startPtr.sy, cy) - state.panY) / state.zoom;
        const wMaxX = (Math.max(startPtr.sx, cx) - state.panX) / state.zoom;
        const wMaxY = (Math.max(startPtr.sy, cy) - state.panY) / state.zoom;
        const hit = [];
        Object.keys(hooks.lastLayout.nodeMap).forEach((id) => {
          const b = hooks.lastLayout.nodeMap[id];
          if (b.x + b.w >= wMinX && b.x <= wMaxX && b.y + b.h >= wMinY && b.y <= wMaxY) hit.push(id);
        });
        if (hit.length) {
          setSelection(hit, hit[0]);
          renderCanvas({ skipHostState: true });
          showFloatingBarForSelection();
        }
      }
      if (marqueeRect) { marqueeRect.remove(); marqueeRect = null; }
    }
    draggedEntries = [];
    startPtr = null;
    origPan = null;
  });

  svg.addEventListener("dblclick", (e) => {
    const ng = e.target.closest("g[data-node-id]");
    if (ng) {
      e.stopPropagation();
      beginInlineEdit(ng.getAttribute("data-node-id"), false);
    }
  });

  svg.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    if (dragMoved) return;
    const ng = e.target.closest("g[data-node-id]");
    const nid = ng ? ng.getAttribute("data-node-id") : null;
    if (nid && state.selectedIds.indexOf(nid) < 0) {
      setSelection([nid], nid);
      hooks.renderAll({ skipHostState: true });
      showFloatingBarForSelection();
    }
    showContextMenu(e.clientX, e.clientY, nid);
  });

  stage.addEventListener("wheel", (e) => {
    e.preventDefault();
    const isZoom = e.ctrlKey || (state.settings.wheelBehavior !== "pan" && state.settings.wheelBehavior !== "scroll");
    if (isZoom) {
      const sr = stage.getBoundingClientRect();
      const mx = e.clientX - sr.left, my = e.clientY - sr.top;
      const factor = (state.settings.zoomSensitivity || 1.1);
      const nextZoom = Math.max(0.18, Math.min(3.5, e.deltaY < 0 ? state.zoom * factor : state.zoom / factor));
      const ratio = nextZoom / state.zoom;
      state.panX = mx - (mx - state.panX) * ratio;
      state.panY = my - (my - state.panY) * ratio;
      state.zoom = nextZoom;
    } else {
      state.panX -= e.deltaX;
      state.panY -= e.deltaY;
    }
    applyViewportTransform();
    updateFloatingBar();
  }, { passive: false });

  window.addEventListener("click", (e) => {
    if (!e.target.closest("#ctx-menu")) hideContextMenu();
    if (!e.target.closest("#file-ctx-menu")) { const fm = el("file-ctx-menu"); if (fm) fm.classList.remove("open"); }
    if (!e.target.closest("#st-font-trigger") && !e.target.closest("#st-font-popover")) {
      const fp = el("st-font-popover"); if (fp) fp.classList.remove("open");
    }
  });
}

function normalizeComboString(raw) {
  const tokens = String(raw || "").split("+").map((p) => p.trim()).filter(Boolean);
  let hasCtrl = false, hasAlt = false, hasShift = false, mainKey = "";
  for (const t of tokens) {
    const low = t.toLowerCase();
    if (low === "ctrl" || low === "control" || low === "cmd" || low === "meta" || low === "⌘") hasCtrl = true;
    else if (low === "alt" || low === "option" || low === "⌥") hasAlt = true;
    else if (low === "shift" || low === "⇧") hasShift = true;
    else if (low === "space" || t === " ") mainKey = "Space";
    else if (low === "del" || low === "delete") mainKey = "Delete";
    else if (low === "esc" || low === "escape") mainKey = "Escape";
    else mainKey = t.length === 1 ? t.toUpperCase() : t;
  }
  const parts = [];
  if (hasCtrl) parts.push("Ctrl");
  if (hasAlt) parts.push("Alt");
  if (hasShift) parts.push("Shift");
  if (mainKey) parts.push(mainKey);
  return parts.join("+");
}

function normalizeShortcutEvent(e) {
  const parts = [];
  if (e.ctrlKey || e.metaKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  const k = e.key === " " ? "Space" : (e.key && e.key.length === 1 ? e.key.toUpperCase() : e.key);
  if (["Control", "Shift", "Alt", "Meta"].indexOf(e.key) < 0 && k) parts.push(k);
  return parts.join("+");
}

function isModalOpen() {
  const mb = el("modal-backdrop");
  if (mb && mb.classList.contains("open")) return true;
  const lib = el("doc-library-overlay");
  return !!(lib && lib.classList.contains("open"));
}

function navigateDirection(dir) {
  const doc = activeDoc();
  const layout = hooks.lastLayout;
  if (!doc || !layout || !state.selectedId) return;
  const cur = layout.nodeMap[state.selectedId];
  if (!cur) return;
  const cx = cur.x + cur.w / 2, cy = cur.y + cur.h / 2;
  let bestId = null, bestScore = Infinity;
  Object.keys(layout.nodeMap).forEach((id) => {
    if (id === cur.id) return;
    const o = layout.nodeMap[id];
    const ox = o.x + o.w / 2, oy = o.y + o.h / 2;
    const dx = ox - cx, dy = oy - cy;
    const match = (dir === "left" && dx < -10) || (dir === "right" && dx > 10) || (dir === "up" && dy < -10) || (dir === "down" && dy > 10);
    if (!match) return;
    const dist = (dir === "left" || dir === "right") ? Math.abs(dx) + Math.abs(dy) * 2.4 : Math.abs(dy) + Math.abs(dx) * 2.4;
    if (dist < bestScore) { bestScore = dist; bestId = id; }
  });
  if (bestId) {
    setSelection([bestId], bestId);
    renderCanvas({ skipHostState: true });
    showFloatingBarForSelection();
    panToNode(bestId, false);
  }
}

export function setupKeyboardAndPaste(ioHandlers) {
  const h = ioHandlers || {};
  window.addEventListener("keydown", (e) => {
    if (isModalOpen()) return;
    if (e.isComposing || e.keyCode === 229) return;
    const act = document.activeElement;
    const tag = act && act.tagName;
    if (state.editingNodeId || tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (act && act.isContentEditable)) {
      if (e.key === "Escape" && act === el("search-input") && h.closeSearchBar) {
        h.closeSearchBar();
      }
      return;
    }

    const combo = normalizeShortcutEvent(e);
    const map = Object.assign({}, DEFAULT_SHORTCUTS, (state.settings && state.settings.shortcuts) || {});
    let action = null;
    for (const name of Object.keys(map)) {
      const bound = normalizeComboString(map[name]);
      if (bound && bound === combo) {
        action = name;
        break;
      }
    }
    if (!action) {
      if (combo === "Ctrl+Shift+?") action = "shortcutsHelp";
      else if (combo === "Ctrl+Shift+Z") action = "redo";
      else if (e.key === "F2") action = "editNode";
      else if (e.key === "Backspace") action = "deleteNode";
      else if (combo === "Shift+Tab") action = "outdentNode";
    }

    if (action) {
      e.preventDefault();
      if (action === "shortcutsHelp") openShortcutsModal(state.settings.shortcuts, MS.App ? MS.App.SHORTCUT_LABELS : undefined);
      else if (action === "commandPaste") openCommandPasteModal();
      else if (action === "undo") undo();
      else if (action === "redo") redo();
      else if (action === "save" && h.saveActiveDocument) h.saveActiveDocument();
      else if (action === "open" && h.openDocumentDialog) h.openDocumentDialog();
      else if (action === "newDoc" && h.createNewDocument) h.createNewDocument();
      else if (action === "search" && h.openSearchBar) h.openSearchBar();
      else if (action === "selectAll") selectAllNodes();
      else if (action === "copy") copySelectedNodes(false);
      else if (action === "cut") cutSelectedNodes();
      else if (action === "paste") pasteInteractive();
      else if (action === "duplicate") duplicateSelectedNodes();
      else if (action === "toggleCollapse") toggleCollapseNode();
      else if (action === "toggleTask") toggleTaskOnNode();
      else if (action === "addChild") addChildNode(null, true);
      else if (action === "addSibling") addSiblingNode(null, true);
      else if (action === "outdentNode") outdentNode();
      else if (action === "deleteNode") deleteNode();
      else if (action === "editNode") beginInlineEdit(state.selectedId, false);
      else if (action === "toolSelect") setToolMode("select");
      else if (action === "toolPan") setToolMode("pan");
      else if (action === "focusMode") { state.focusMode = !state.focusMode; hooks.renderAll(); }
      else if (action === "fitView") fitToView(false);
      return;
    }

    if (e.key === "ArrowLeft") { e.preventDefault(); navigateDirection("left"); return; }
    if (e.key === "ArrowRight") { e.preventDefault(); navigateDirection("right"); return; }
    if (e.key === "ArrowUp") { e.preventDefault(); if (e.altKey) moveSiblingNode(null, -1); else navigateDirection("up"); return; }
    if (e.key === "ArrowDown") { e.preventDefault(); if (e.altKey) moveSiblingNode(null, 1); else navigateDirection("down"); return; }
    if (e.key === "Escape") {
      if (state.focusMode) { state.focusMode = false; hooks.renderAll(); return; }
      hideFloatingBar();
      setToolMode("select");
    }
  });

  window.addEventListener("paste", (e) => {
    if (isModalOpen()) return;
    const act = document.activeElement;
    const tag = act && act.tagName;
    if (state.editingNodeId || tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (act && act.isContentEditable)) return;
    if (!e.clipboardData) return;
    const text = e.clipboardData.getData("text/plain");
    if (text) {
      e.preventDefault();
      pasteInteractive(text);
    }
  });
}
