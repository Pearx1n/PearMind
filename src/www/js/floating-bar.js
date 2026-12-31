/* Floating Frosted-Glass Node Control Bar (Porcelain Pill, SVG Icons, Unclipped Popovers) */
import {
  el, state, hooks, activeDoc, findNodeInDoc, getSelectedNodes,
  recordUndo, PEAR_FRESH_SWATCHES
} from "./state.js";
import { openDropdownAnchored, closeAllDropdowns } from "./search-io.js";
import { deleteNode, copySelectedNodes, pasteInteractive } from "./tree-ops.js";
import { svgIcon } from "./icons-svg.js";

const MS = (window.MS = window.MS || {});
let activePopover = null; // "font" | "color" | "line" | null

const LINE_CHOICES = [
  { id: "bezier", label: "曲线", icon: "lineBezier" },
  { id: "straight", label: "直线", icon: "lineStraight" },
  { id: "elbow-round", label: "折线", icon: "lineElbow" },
  { id: "none", label: "无连线", icon: "lineNone" }
];

function getPrimaryNodeAndInfo() {
  const doc = activeDoc();
  if (!doc || !state.selectedId) return null;
  const res = findNodeInDoc(doc, state.selectedId);
  const info = hooks.lastLayout && hooks.lastLayout.nodeMap[state.selectedId];
  return res && info ? { doc, node: res.node, info } : null;
}

export function closeFloatingPopovers() {
  activePopover = null;
  const host = el("fb-popovers-host");
  if (!host) return;
  host.querySelectorAll(".fb-popover.open").forEach((p) => p.classList.remove("open"));
}

export function hideFloatingBar() {
  state.floatingBarOpen = false;
  state.floatingBarVisible = false;
  closeFloatingPopovers();
  const bar = el("node-floating-bar");
  if (bar) bar.classList.remove("open");
}

export function showFloatingBarForSelection() {
  state.floatingBarOpen = true;
  updateFloatingBar();
}

function positionPopoverBelow(pop, anchor) {
  if (!pop || !anchor) return;
  const r = anchor.getBoundingClientRect();
  const pw = pop.offsetWidth || 210;
  const ph = pop.offsetHeight || 120;
  const left = Math.max(10, Math.min(window.innerWidth - pw - 10, Math.round(r.left)));
  let top = Math.round(r.bottom + 8);
  if (top + ph > window.innerHeight - 12) {
    top = Math.max(10, Math.round(r.top - ph - 8));
  }
  pop.style.left = left + "px";
  pop.style.top = top + "px";
}

function previewFontOnCanvas(nodeIds, fontSpec) {
  const cssFam = MS.Fonts ? MS.Fonts.resolveCssFamily(fontSpec) : "";
  (nodeIds || []).forEach((id) => {
    const grp = document.querySelector('#nodes-layer g[data-node-id="' + id + '"]');
    if (grp) {
      grp.querySelectorAll("text.node-title-text").forEach((t) => {
        t.setAttribute("font-family", cssFam);
        t.style.fontFamily = cssFam;
      });
    }
  });
}

function buildPopovers(host) {
  host.innerHTML =
    '<div class="fb-popover" id="fb-font-popover">' +
      '<div style="padding-bottom:6px;border-bottom:1px solid var(--ms-border);">' +
        '<input type="text" id="fb-font-search" class="ctrl-input" style="width:100%;height:30px;" placeholder="筛选字体（如 楷体/宋体）..." />' +
      '</div>' +
      '<div class="fb-font-list" id="fb-font-list"></div>' +
    '</div>' +
    '<div class="fb-popover" id="fb-color-popover">' +
      '<div style="font-size:11px;font-weight:600;color:var(--ms-text-muted);margin-bottom:2px;">文字色</div>' +
      '<div class="fb-color-grid">' +
        PEAR_FRESH_SWATCHES.map((c) => '<button type="button" class="fb-dot" data-fb-text="' + c.value + '" title="' + c.name + '" style="background:' + c.value + ';"></button>').join("") +
      '</div>' +
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:4px;padding-top:6px;border-top:1px solid var(--ms-border);">' +
        '<label class="color-well-label"><input type="color" id="fb-text-picker" value="#1D1D1F" /><span>自定义颜色</span></label>' +
        '<button type="button" class="chip-btn" id="fb-text-reset">默认</button>' +
      '</div>' +
    '</div>' +
    '<div class="fb-popover" id="fb-line-popover">' +
      '<div style="font-size:11px;font-weight:700;color:var(--ms-text-muted);margin-bottom:2px;">节点连线类型</div>' +
      '<div class="fb-line-grid">' +
        LINE_CHOICES.map((lc) =>
          '<button type="button" class="fb-line-opt" data-fb-line="' + lc.id + '" title="' + lc.label + '">' +
            svgIcon(lc.icon, 16) + '<span>' + lc.label + '</span>' +
          '</button>'
        ).join("") +
      '</div>' +
    '</div>';

  host.addEventListener("pointerdown", (e) => e.stopPropagation());

  const applyTextColor = (col) => {
    recordUndo("修改文字颜色");
    getSelectedNodes().forEach((node) => {
      node.style = Object.assign({}, node.style, { textColor: col });
      if (!col && node.style) delete node.style.textColor;
    });
    closeFloatingPopovers();
    hooks.renderAll();
  };
  host.querySelectorAll("[data-fb-text]").forEach((b) => {
    b.onclick = () => applyTextColor(b.getAttribute("data-fb-text"));
  });
  host.querySelector("#fb-text-picker").oninput = (e) => applyTextColor(e.target.value);
  host.querySelector("#fb-text-reset").onclick = () => applyTextColor("");

  host.querySelectorAll("[data-fb-line]").forEach((b) => {
    b.onclick = () => {
      const val = b.getAttribute("data-fb-line");
      const t = getPrimaryNodeAndInfo();
      if (!t) return;
      recordUndo("修改线条类型");
      if (t.info.depth === 0) {
        t.doc.layoutOverrides = Object.assign({}, t.doc.layoutOverrides || {}, { lineStyle: val });
      } else {
        getSelectedNodes().forEach((node) => { node.edgeStyle = val; });
      }
      closeFloatingPopovers();
      hooks.renderAll();
    };
  });
  const searchInp = host.querySelector("#fb-font-search");
  if (searchInp) {
    searchInp.oninput = (e) => {
      const curT = getPrimaryNodeAndInfo();
      const baseF = (curT && ((curT.node.style && curT.node.style.fontFamily) || curT.doc.defaultFontFamily)) || "";
      populateFontList(baseF, e.target.value);
    };
  }
}

let fontCommitLock = false;

function populateFontList(curFontSpec, searchQuery) {
  const listEl = el("fb-font-list");
  if (!listEl) return;
  if (searchQuery === undefined) fontCommitLock = false;
  const all = (MS.Fonts && MS.Fonts.getAllChoices) ? MS.Fonts.getAllChoices() : ((MS.Fonts && MS.Fonts.builtinFonts) || []);
  const q = String(searchQuery || "").trim().toLowerCase();
  const selIds = state.selectedIds.slice();
  listEl.innerHTML = "";
  all.filter((f) => !q || String(f.name || f.id).toLowerCase().indexOf(q) >= 0).forEach((f) => {
    const fVal = f.id === "default" ? "" : (f.family || f.id);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chip-btn" + (curFontSpec === fVal ? " active" : "");
    btn.setAttribute("data-fb-font-val", fVal);
    btn.style.cssText = "width:100%;justify-content:flex-start;font-family:" + (MS.Fonts ? MS.Fonts.resolveCssFamily(fVal) : "inherit") + ";";
    btn.textContent = f.name;
    btn.onmouseenter = () => previewFontOnCanvas(selIds, fVal);
    btn.onclick = (e) => {
      e.stopPropagation();
      fontCommitLock = true;
      recordUndo("修改节点字体");
      getSelectedNodes().forEach((n) => {
        n.style = Object.assign({}, n.style || {}, { fontFamily: fVal });
        if (!fVal) delete n.style.fontFamily;
      });
      closeFloatingPopovers();
      hooks.renderAll();
    };
    listEl.appendChild(btn);
  });
  listEl.onmouseleave = () => {
    if (!fontCommitLock) previewFontOnCanvas(selIds, curFontSpec);
  };
}

export function updateFloatingBar() {
  const bar = el("node-floating-bar");
  const popHost = el("fb-popovers-host");
  if (!bar) return;
  if (!state.floatingBarOpen || state.editingNodeId || state.viewMode === "outline" || state.isDraggingNode) {
    bar.classList.remove("open");
    closeFloatingPopovers();
    state.floatingBarVisible = false;
    return;
  }
  const target = getPrimaryNodeAndInfo();
  const stage = el("canvas-stage");
  if (!target || !stage) {
    bar.classList.remove("open");
    closeFloatingPopovers();
    state.floatingBarVisible = false;
    return;
  }

  const n = target.node;
  const st = n.style || {};
  const fSize = Number(st.fontSize) || (target.info.depth === 0 ? 18 : 13);
  const curFont = st.fontFamily || target.doc.defaultFontFamily || "";
  const curLine = n.edgeStyle || (hooks.lastLayout.globalCfg && hooks.lastLayout.globalCfg.lineStyle) || "bezier";
  const curTextColor = st.textColor || (hooks.lastLayout.palette && (target.info.depth === 0 ? hooks.lastLayout.palette.rootText : hooks.lastLayout.palette.nodeText)) || "#163020";

  if (!bar._built) {
    bar._built = true;
    bar.innerHTML =
      '<div class="fb-group">' +
        '<button type="button" class="fb-font-capsule" id="fb-font-btn" title="切换节点字体">' +
          '<span class="fb-font-name" id="fb-font-label">默认字体</span>' +
          svgIcon("chevronDown", 12) +
        '</button>' +
        '<button type="button" class="fb-btn" id="fb-font-dec" title="缩小字号">' + svgIcon("minus", 14) + '</button>' +
        '<span class="fb-fsize-val" id="fb-font-size">13</span>' +
        '<button type="button" class="fb-btn" id="fb-font-inc" title="放大字号">' + svgIcon("plus", 14) + '</button>' +
      '</div>' +
      '<div class="fb-group">' +
        '<button type="button" class="fb-btn" id="fb-color-btn" title="文字颜色">' +
          '<span class="fb-color-dot-preview" id="fb-color-dot"></span>' +
          svgIcon("chevronDown", 11) +
        '</button>' +
        '<button type="button" class="fb-btn" id="fb-line-btn" title="连线线条类型">' +
          '<span id="fb-line-ico" style="display:inline-flex;align-items:center;"></span>' +
          svgIcon("chevronDown", 11) +
        '</button>' +
      '</div>' +
      '<div class="fb-group">' +
        '<button type="button" class="fb-btn" id="fb-copy" title="复制节点 (Ctrl+C)">' + svgIcon("copy", 14) + '</button>' +
        '<button type="button" class="fb-btn" id="fb-paste" title="粘贴为子节点 (Ctrl+V)">' + svgIcon("paste", 14) + '</button>' +
        '<button type="button" class="fb-btn danger" id="fb-delete" title="删除节点 (Del)">' + svgIcon("trash", 14) + '</button>' +
      '</div>';

    if (popHost && !popHost._built) {
      popHost._built = true;
      buildPopovers(popHost);
    }

    bar.addEventListener("pointerdown", (e) => e.stopPropagation());
    bar.addEventListener("wheel", (e) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        bar.scrollLeft += e.deltaY;
        e.preventDefault();
      }
    }, { passive: false });
    bar.addEventListener("scroll", closeFloatingPopovers);

    const togglePop = (kind, anchorId) => {
      const wasSame = activePopover === kind;
      closeFloatingPopovers();
      if (wasSame) return;
      activePopover = kind;
      if (kind === "font") {
        const curT = getPrimaryNodeAndInfo();
        const sInp = el("fb-font-search");
        if (sInp) sInp.value = "";
        populateFontList((curT && ((curT.node.style && curT.node.style.fontFamily) || curT.doc.defaultFontFamily)) || "");
      }
      const pop = el("fb-" + kind + "-popover");
      const anc = bar.querySelector("#" + anchorId);
      if (pop && anc) {
        pop.classList.add("open");
        positionPopoverBelow(pop, anc);
      }
    };

    bar.querySelector("#fb-font-btn").onclick = (e) => { e.stopPropagation(); togglePop("font", "fb-font-btn"); };
    bar.querySelector("#fb-color-btn").onclick = (e) => { e.stopPropagation(); togglePop("color", "fb-color-btn"); };
    bar.querySelector("#fb-line-btn").onclick = (e) => { e.stopPropagation(); togglePop("line", "fb-line-btn"); };

    const patchFontSize = (delta) => {
      const t = getPrimaryNodeAndInfo();
      if (!t) return;
      recordUndo(delta > 0 ? "放大字号" : "缩小字号");
      getSelectedNodes().forEach((node) => {
        const cur = Number((node.style && node.style.fontSize) || (node.id === t.doc.root.id ? 18 : 13));
        node.style = Object.assign({}, node.style, { fontSize: Math.max(10, Math.min(42, cur + delta)) });
      });
      hooks.renderAll();
    };
    bar.querySelector("#fb-font-dec").onclick = () => patchFontSize(-2);
    bar.querySelector("#fb-font-inc").onclick = () => patchFontSize(2);
    bar.querySelector("#fb-copy").onclick = () => copySelectedNodes(false);
    bar.querySelector("#fb-paste").onclick = () => pasteInteractive();
    bar.querySelector("#fb-delete").onclick = () => deleteNode();

    window.addEventListener("pointerdown", () => closeFloatingPopovers());
  }

  const fontLabel = el("fb-font-label");
  if (fontLabel) fontLabel.textContent = (MS.Fonts ? MS.Fonts.displayName(curFont) : (curFont || "默认字体")).replace("跟随全局默认", "默认字体");
  bar.querySelector("#fb-font-size").textContent = String(fSize);
  const cDot = el("fb-color-dot");
  if (cDot) cDot.style.background = curTextColor;
  const picker = el("fb-text-picker");
  if (picker && /^#[0-9a-fA-F]{6}$/.test(curTextColor)) picker.value = curTextColor;
  const normLine = LINE_CHOICES.some((x) => x.id === curLine) ? curLine : "bezier";
  const lMeta = LINE_CHOICES.find((x) => x.id === normLine) || LINE_CHOICES[0];
  const lIco = el("fb-line-ico");
  if (lIco) lIco.innerHTML = svgIcon(lMeta.icon, 15);
  if (popHost) {
    popHost.querySelectorAll("[data-fb-line]").forEach((b) => b.classList.toggle("active", b.getAttribute("data-fb-line") === normLine));
    popHost.querySelectorAll("[data-fb-text]").forEach((b) => b.classList.toggle("active", b.getAttribute("data-fb-text").toLowerCase() === String(curTextColor).toLowerCase()));
  }

  bar.classList.add("open");
  state.floatingBarVisible = true;

  const stageW = stage.clientWidth || 800;
  const stageH = stage.clientHeight || 600;
  const nodeLeft = state.panX + target.info.x * state.zoom;
  const nodeTop = state.panY + target.info.y * state.zoom;
  const nodeW = target.info.w * state.zoom;
  const nodeH = target.info.h * state.zoom;

  const barW = Math.min(stageW - 24, bar.scrollWidth || 380);
  const barH = bar.offsetHeight || 40;
  bar.style.maxWidth = Math.max(220, stageW - 24) + "px";

  const minTop = 68;
  const maxBot = stageH - 86;
  const clampedLeft = Math.max(12, Math.min(stageW - barW - 12, Math.round(nodeLeft + nodeW / 2 - barW / 2)));
  const aboveTop = Math.round(nodeTop - barH - 12);
  const belowTop = Math.round(nodeTop + nodeH + 12);
  let finalLeft = clampedLeft;
  let targetTop = aboveTop;
  if (aboveTop < minTop) {
    if (belowTop + barH <= maxBot) {
      targetTop = belowTop;
    } else if (nodeLeft + nodeW + 14 + barW <= stageW - 12) {
      finalLeft = Math.round(nodeLeft + nodeW + 14);
      targetTop = Math.max(minTop, Math.min(maxBot - barH, Math.round(nodeTop + nodeH / 2 - barH / 2)));
    } else if (nodeLeft - 14 - barW >= 12) {
      finalLeft = Math.round(nodeLeft - 14 - barW);
      targetTop = Math.max(minTop, Math.min(maxBot - barH, Math.round(nodeTop + nodeH / 2 - barH / 2)));
    } else {
      targetTop = Math.max(minTop, maxBot - barH);
    }
  } else if (aboveTop + barH > maxBot) {
    targetTop = Math.max(minTop, maxBot - barH);
  }
  bar.style.left = finalLeft + "px";
  bar.style.top = targetTop + "px";
}

export function openDockPalettePopover(triggerEl) {
  const pop = el("dock-palette-popover");
  if (!pop || !triggerEl) return;
  pop.innerHTML =
    '<div style="font-size:11.5px;font-weight:600;color:var(--ms-text-muted);margin-bottom:8px;">快速应用节点色彩</div>' +
    '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;" id="dock-pal-dots"></div>' +
    '<div style="display:flex;gap:6px;">' +
      '<button type="button" class="chip-btn" id="dock-pal-reset" style="flex:1;">恢复主题色</button>' +
      '<button type="button" class="chip-btn active" id="dock-pal-open-insp" style="flex:1;">全部配色…</button>' +
    '</div>';
  const dots = pop.querySelector("#dock-pal-dots");
  PEAR_FRESH_SWATCHES.forEach((c) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "swatch";
    b.style.background = c.value;
    b.title = c.name;
    b.onclick = () => {
      recordUndo("快速修改节点配色");
      getSelectedNodes().forEach((n) => {
        const isLight = c.value === "#FFFFFF";
        n.style = Object.assign({}, n.style || {}, { fill: c.value, textColor: isLight ? "#1D1D1F" : "#FFFFFF", border: isLight ? "rgba(29,29,31,0.12)" : c.value });
      });
      closeAllDropdowns();
      hooks.renderAll();
    };
    dots.appendChild(b);
  });
  pop.querySelector("#dock-pal-reset").onclick = () => {
    recordUndo("重置节点颜色");
    getSelectedNodes().forEach((n) => {
      if (n.style) { delete n.style.fill; delete n.style.textColor; delete n.style.border; }
    });
    closeAllDropdowns();
    hooks.renderAll();
  };
  pop.querySelector("#dock-pal-open-insp").onclick = () => {
    closeAllDropdowns();
    state.inspectorOpen = true;
    state.inspTab = "style";
    hooks.renderAll();
  };
  openDropdownAnchored(pop, triggerEl, true);
}
