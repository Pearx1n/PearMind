/* Incremental Keyed SVG DOM Renderer — PearMind · Liquid Glass (Freeform Canvas, MindNode Hierarchy & Viewport Culling) */
import {
  el, state, hooks, activeDoc, syncSelection, applySettingsToDom,
  resolveUiDark, findAncestors, findNodeAndParent, extractFirstHexColor,
  resolveSvgPaint, svgEl, getShapePath
} from "./state.js";
import { syncHostWindowState } from "./doc-session.js";

const MS = (window.MS = window.MS || {});

let viewportAnimFrame = null;
const renderedNodes = new Map();
const renderedEdges = new Map();
let lastDefsSig = "";
let lastGridSig = "";
let lastSummariesSig = "";
let lastAssocsSig = "";
let lastMinimapTs = 0;
let lastMinimapSig = "";

export const rendererStats = {
  fullRebuilds: 0,
  incrementalRenders: 0,
  lastPatchedNodes: 0,
  lastTotalNodes: 0,
  lastRenderMs: 0,
  reset() {
    this.fullRebuilds = 0;
    this.incrementalRenders = 0;
    this.lastPatchedNodes = 0;
  }
};
MS.RendererStats = rendererStats;

export function clearRenderCache() {
  renderedNodes.clear();
  renderedEdges.clear();
  lastDefsSig = "";
  lastGridSig = "";
  lastSummariesSig = "";
  lastAssocsSig = "";
  lastMinimapSig = "";
  ["nodes-layer", "edges-layer", "summaries-layer", "assocs-layer"].forEach((id) => {
    const layer = el(id);
    if (layer) layer.innerHTML = "";
  });
}

function hexToRgb(hex) {
  const m = String(hex || "").trim().match(/^#([0-9a-fA-F]{6})$/);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function tintBranchFill(hex, uiDark) {
  const rgb = hexToRgb(hex);
  if (!rgb) return uiDark ? "rgba(255,255,255,0.09)" : "rgba(0,122,255,0.10)";
  if (uiDark) {
    const r = Math.round(rgb.r * 0.28 + 38 * 0.72);
    const g = Math.round(rgb.g * 0.28 + 38 * 0.72);
    const b = Math.round(rgb.b * 0.28 + 42 * 0.72);
    return "rgb(" + r + "," + g + "," + b + ")";
  }
  const r = Math.round(rgb.r * 0.13 + 255 * 0.87);
  const g = Math.round(rgb.g * 0.13 + 255 * 0.87);
  const b = Math.round(rgb.b * 0.13 + 255 * 0.87);
  return "rgb(" + r + "," + g + "," + b + ")";
}

function tintBranchText(hex, uiDark) {
  const rgb = hexToRgb(hex);
  if (!rgb) return uiDark ? "#F5F5F7" : "#1D1D1F";
  if (uiDark) {
    const r = Math.round(rgb.r * 0.45 + 245 * 0.55);
    const g = Math.round(rgb.g * 0.45 + 245 * 0.55);
    const b = Math.round(rgb.b * 0.45 + 250 * 0.55);
    return "rgb(" + r + "," + g + "," + b + ")";
  }
  const r = Math.round(rgb.r * 0.56);
  const g = Math.round(rgb.g * 0.56);
  const b = Math.round(rgb.b * 0.56);
  return "rgb(" + r + "," + g + "," + b + ")";
}

function tintBranchStroke(hex, uiDark) {
  const rgb = hexToRgb(hex);
  if (!rgb) return uiDark ? "rgba(255,255,255,0.16)" : "rgba(0,0,0,0.08)";
  return "rgba(" + rgb.r + "," + rgb.g + "," + rgb.b + "," + (uiDark ? "0.34" : "0.24") + ")";
}

function buildSvgPearGroup(x, y, size) {
  const scale = size / 32;
  const g = svgEl("g", { transform: "translate(" + x + "," + y + ") scale(" + scale.toFixed(4) + ")" });
  g.appendChild(svgEl("path", { d: "M16.2 8.4 C16.8 5.2 18.8 3.6 20.4 3.4", fill: "none", stroke: "#7A5230", "stroke-width": 2, "stroke-linecap": "round" }));
  g.appendChild(svgEl("path", { d: "M16.8 7.5 C19.5 4.2 24.4 4.2 25.4 7.6 C22.5 9.8 18.6 9.5 16.8 7.5 Z", fill: "url(#pm-svg-pear-leaf)" }));
  g.appendChild(svgEl("path", { d: "M15.8 8.3 C12.4 8.3 10.6 11.4 9.7 14.3 C8.4 17.8 6.5 19.6 6.8 23.2 C7.2 27.6 11.3 29.8 16.1 29.8 C20.9 29.8 25.0 27.4 25.3 22.9 C25.6 19.2 23.5 17.4 22.1 14.0 C21.0 11.1 19.1 8.3 15.8 8.3 Z", fill: "url(#pm-svg-pear-body)", stroke: "rgba(45,115,10,0.22)", "stroke-width": 0.6 }));
  g.appendChild(svgEl("ellipse", { cx: 12.6, cy: 18.2, rx: 3.4, ry: 5.6, transform: "rotate(-14 12.6 18.2)", fill: "url(#pm-svg-pear-gloss)" }));
  g.appendChild(svgEl("circle", { cx: 11.8, cy: 14.2, r: 1.15, fill: "#FFFFFF", opacity: 0.72 }));
  return g;
}

function getWorldViewportRect() {
  const stage = el("canvas-stage");
  const rect = stage ? stage.getBoundingClientRect() : null;
  const sw = rect && rect.width > 40 ? rect.width : 1200;
  const sh = rect && rect.height > 40 ? rect.height : 780;
  const margin = 240;
  return {
    minX: -state.panX / state.zoom - margin,
    minY: -state.panY / state.zoom - margin,
    maxX: (-state.panX + sw) / state.zoom + margin,
    maxY: (-state.panY + sh) / state.zoom + margin
  };
}

function isInfoInViewport(info, vp) {
  return info.x + info.w >= vp.minX && info.x <= vp.maxX &&
         info.y + info.h >= vp.minY && info.y <= vp.maxY;
}

function computeVisualHash(info, isPrimarySel, isSelected, isSearchHit, isEditing, pal, uiDark) {
  const n = info.node;
  const st = n.style || {};
  return [
    n.title, info.depth, info.dir, info.w, info.h, info.shape, info.branchColor,
    st.fill || "", st.border || "", st.borderWidth || "", st.textColor || "", st.textAlign || "",
    st.fontSize || "", st.fontFamily || "", info.m.fontFamily || "", st.bold ? 1 : 0, st.italic ? 1 : 0,
    info.m.hasRootPear ? 1 : 0,
    pal.id, uiDark ? 1 : 0, isPrimarySel ? 1 : 0, isSelected ? 1 : 0, isSearchHit ? 1 : 0, isEditing ? 1 : 0,
    n.collapsed ? 1 : 0, (n.children && n.children.length) || 0,
    n.note ? 1 : 0, n.link || "", n.latex || "",
    n.task ? (n.task.enabled ? (n.task.done ? "D" : "T") : "N") : "",
    info.m.taskStats ? (info.m.taskStats.done + "/" + info.m.taskStats.total) : "",
    n.leadIcon ? (n.leadIcon.enabled ? n.leadIcon.id + ":" + (n.leadIcon.color || "") : "") : "",
    Array.isArray(n.stickers) ? n.stickers.join(",") : "",
    n.image ? (n.image.dataUrl.length + ":" + info.m.imgW + "x" + info.m.imgH + ":" + info.m.imgAlign) : "",
    n.drawing ? (n.drawing.dataUrl.length + ":" + (n.drawing.width || 140)) : ""
  ].join("\x1f");
}

function buildNodeVisualChildren(info, palette, defs, isPrimarySel, isSelected, isSearchHit, uiDark) {
  const n = info.node;
  const st = n.style || {};
  const isLiquid = !!(palette && palette.isLiquidGlass);
  const selAccent = uiDark ? "#0A84FF" : "#007AFF";
  const g = svgEl("g", {
    class: "node-visual" + (state.settings.animationsEnabled !== false && state.settings.nodeWobbleAnim !== false && state.justCreatedIds[info.id] ? " anim-node-wobble" : "")
  });

  // Determine 3-tier MindNode / Liquid Glass visual styling unless user explicitly overrides
  let effectiveShape = info.shape;
  let rawFill = st.fill;
  let rawStroke = st.border;
  let textCol = st.textColor;
  let strokeW = Number(st.borderWidth) || (info.depth === 0 ? 1.2 : (info.depth === 1 ? 1.25 : 1.15));
  let baseRx = effectiveShape === "pill" ? info.h / 2 : (effectiveShape === "sharp" ? 4 : 12);

  if (isLiquid && !st.shape) {
    if (info.depth === 0) {
      effectiveShape = "lg-root";
      baseRx = 24;
      if (!rawFill) rawFill = uiDark ? "#2C2C2E" : "#FFFFFF";
      if (!rawStroke) rawStroke = uiDark ? "rgba(255,255,255,0.14)" : "rgba(29,29,31,0.08)";
      if (!textCol) textCol = uiDark ? "#F5F5F7" : "#1D1D1F";
    } else if (info.depth === 1) {
      effectiveShape = "lg-l1";
      baseRx = 14;
      if (!rawFill) rawFill = tintBranchFill(info.branchColor, uiDark);
      if (!rawStroke) rawStroke = tintBranchStroke(info.branchColor, uiDark);
      if (!textCol) textCol = tintBranchText(info.branchColor, uiDark);
    } else {
      effectiveShape = st.fill ? "rounded" : "lg-leaf";
      baseRx = 10;
      if (!rawFill) rawFill = "transparent";
      if (!rawStroke) rawStroke = "transparent";
      if (!textCol) textCol = uiDark ? "#E5E5EA" : "#1D1D1F";
    }
  } else {
    if (!rawFill) rawFill = info.depth === 0 ? palette.rootFill : (effectiveShape === "underline" || effectiveShape === "borderless" ? "transparent" : palette.nodeFill);
    if (!rawStroke) rawStroke = info.depth === 0 ? palette.rootFill : (info.depth === 1 ? info.branchColor : palette.nodeBorder);
    if (!textCol) textCol = info.depth === 0 ? palette.rootText : palette.nodeText;
  }

  const fill = resolveSvgPaint(rawFill, defs, info.id + "-f");
  const stroke = resolveSvgPaint(rawStroke, defs, info.id + "-s");

  if (effectiveShape === "lg-root") {
    const attrs = { x: 0, y: 0, width: info.w, height: info.h, rx: 24, fill, stroke, "stroke-width": st.border === "transparent" ? 0 : strokeW };
    if (!state.scheduler.effectiveDegraded) attrs.filter = "url(#lg-root-shadow)";
    g.appendChild(svgEl("rect", attrs));
    g.appendChild(svgEl("rect", {
      x: 1, y: 1, width: Math.max(2, info.w - 2), height: Math.max(2, info.h - 2), rx: 23,
      fill: "none", stroke: uiDark ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.92)", "stroke-width": 1
    }));
  } else if (effectiveShape === "lg-l1") {
    const attrs = { x: 0, y: 0, width: info.w, height: info.h, rx: 14, fill, stroke, "stroke-width": st.border === "transparent" ? 0 : strokeW };
    if (!state.scheduler.effectiveDegraded) attrs.filter = "url(#lg-l1-shadow)";
    g.appendChild(svgEl("rect", attrs));
    g.appendChild(svgEl("rect", {
      x: 1, y: 1, width: Math.max(2, info.w - 2), height: Math.max(2, info.h - 2), rx: 13,
      fill: "none", stroke: uiDark ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.68)", "stroke-width": 0.9
    }));
  } else if (effectiveShape === "lg-leaf") {
    g.appendChild(svgEl("rect", { x: 0, y: 0, width: info.w, height: info.h, rx: 8, fill: isSelected ? (uiDark ? "rgba(10,132,255,0.14)" : "rgba(0,122,255,0.07)") : "transparent" }));
    g.appendChild(svgEl("line", {
      x1: 6, y1: info.h - 1.5, x2: info.w - 6, y2: info.h - 1.5,
      stroke: info.branchColor, "stroke-width": 1.6, "stroke-linecap": "round", opacity: uiDark ? 0.72 : 0.52
    }));
  } else if (effectiveShape === "underline") {
    g.appendChild(svgEl("rect", { x: 0, y: 0, width: info.w, height: info.h, rx: 8, fill: st.fill ? fill : "transparent" }));
    g.appendChild(svgEl("line", { x1: 4, y1: info.h - 2, x2: info.w - 4, y2: info.h - 2, stroke: st.border ? stroke : info.branchColor, "stroke-width": Math.max(2, strokeW + 0.5), "stroke-linecap": "round" }));
  } else if (effectiveShape === "borderless") {
    g.appendChild(svgEl("rect", { x: 0, y: 0, width: info.w, height: info.h, rx: 8, fill: st.fill ? fill : (isSelected ? "rgba(0,122,255,0.08)" : "transparent") }));
  } else if (effectiveShape === "hexagon") {
    g.appendChild(svgEl("path", { d: getShapePath(0, 0, info.w, info.h, "hexagon"), fill, stroke, "stroke-width": st.border === "transparent" ? 0 : (info.depth === 0 ? Math.max(2, strokeW) : strokeW) }));
  } else {
    g.appendChild(svgEl("rect", { x: 0, y: 0, width: info.w, height: info.h, rx: baseRx, fill, stroke, "stroke-width": st.border === "transparent" ? 0 : strokeW }));
  }

  // Crisp Apple System Blue Selection Focus Ring (Zero Layout Shift)
  if (isSelected) {
    const selRx = Math.min((info.h + 8) / 2, baseRx + 4);
    g.appendChild(svgEl("rect", {
      x: -4, y: -4, width: info.w + 8, height: info.h + 8, rx: selRx,
      fill: "none",
      stroke: selAccent,
      "stroke-width": isPrimarySel ? 5.5 : 3.5,
      "stroke-opacity": isPrimarySel ? 0.20 : 0.14
    }));
    g.appendChild(svgEl("rect", {
      class: "selected-outline",
      x: -3.5, y: -3.5, width: info.w + 7, height: info.h + 7, rx: selRx,
      fill: isPrimarySel ? "none" : (uiDark ? "rgba(10,132,255,0.08)" : "rgba(0,122,255,0.05)"),
      stroke: selAccent,
      "stroke-width": isPrimarySel ? 2.1 : 1.5
    }));
  }

  if (isSearchHit) {
    g.appendChild(svgEl("rect", {
      class: "node-search-hit-ring",
      x: -7, y: -7, width: info.w + 14, height: info.h + 14, rx: baseRx + 6
    }));
  }

  const m = info.m;
  let contentLeft = m.padX;
  let contentTop = m.padY;

  if (n.image && n.image.dataUrl) {
    let ix = m.padX, iy = m.padY;
    if (m.imgAlign === "left") contentLeft += m.imgW + 10;
    else if (m.imgAlign === "right") ix = info.w - m.padX - m.imgW;
    else if (m.imgAlign === "bottom") iy = info.h - m.padY - m.imgH;
    else contentTop += m.imgH + 8;
    g.appendChild(svgEl("image", { href: n.image.dataUrl, x: ix, y: iy, width: m.imgW, height: m.imgH, preserveAspectRatio: "xMidYMid meet" }));
  }

  let curX = contentLeft;
  const textStartY = contentTop;
  const midRowY = textStartY + Math.max(m.lineHeight, m.hasRootPear ? 26 : 0) * 0.5;

  if (n.task && n.task.enabled) {
    const tg = svgEl("g", { "data-task-toggle": info.id, style: "cursor:pointer;" });
    tg.appendChild(svgEl("rect", { x: curX, y: midRowY - 8, width: 16, height: 16, rx: 4.5, fill: n.task.done ? "#34C759" : (uiDark ? "#2C2C2E" : "#FFFFFF"), stroke: n.task.done ? "#34C759" : info.branchColor, "stroke-width": 1.75 }));
    if (n.task.done) tg.appendChild(svgEl("path", { d: "M " + (curX + 3.5) + " " + midRowY + " L " + (curX + 6.8) + " " + (midRowY + 3.5) + " L " + (curX + 12.5) + " " + (midRowY - 3.5), fill: "none", stroke: "#FFFFFF", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round" }));
    g.appendChild(tg);
    curX += 22;
  } else if (m.taskStats.total > 0) {
    const pct = m.taskStats.done / m.taskStats.total, r = 7, circ = 2 * Math.PI * r;
    const pg = svgEl("g", {});
    pg.appendChild(svgEl("circle", { cx: curX + 8, cy: midRowY, r, fill: "none", stroke: uiDark ? "rgba(255,255,255,0.18)" : "rgba(29,29,31,0.14)", "stroke-width": 2.4 }));
    pg.appendChild(svgEl("circle", { cx: curX + 8, cy: midRowY, r, fill: "none", stroke: "#34C759", "stroke-width": 2.6, "stroke-dasharray": (pct * circ).toFixed(1) + " " + circ.toFixed(1), transform: "rotate(-90 " + (curX + 8) + " " + midRowY + ")" }));
    g.appendChild(pg);
    curX += 22;
  }

  if (m.hasRootPear) {
    g.appendChild(buildSvgPearGroup(curX, midRowY - 13, 25));
    curX += 32;
  }

  if (m.hasLeadIcon && n.leadIcon && n.leadIcon.enabled && MS.NodeIcons) {
    const iconCol = n.leadIcon.color || (info.depth === 0 ? textCol : info.branchColor);
    const iconHit = svgEl("g", { "data-lead-icon": info.id, class: "node-lead-icon-hitbox" });
    iconHit.appendChild(svgEl("rect", { x: curX - 2, y: midRowY - 10, width: 20, height: 20, rx: 4, fill: "transparent" }));
    const iconGrp = MS.NodeIcons.createSvgGroup(n.leadIcon.id, curX, midRowY - 8, 16, iconCol);
    if (iconGrp) iconHit.appendChild(iconGrp);
    g.appendChild(iconHit);
    curX += 22;
  }

  if (n.stickers && n.stickers.length) {
    n.stickers.forEach((sid) => {
      const stk = MS.Stickers.byId(sid);
      if (!stk) return;
      const fo = svgEl("foreignObject", { x: curX, y: midRowY - 10, width: 20, height: 20 });
      const div = document.createElement("div");
      div.style.cssText = "width:20px;height:20px;";
      div.innerHTML = MS.Sanitize ? MS.Sanitize.sanitizeSvg(stk.svg) : stk.svg;
      fo.appendChild(div);
      g.appendChild(fo);
      curX += 22;
    });
  }

  const align = st.textAlign || "left";
  const textBoxW = Math.max(20, info.w - curX - m.padX - (m.suffixW || 0));
  const anchorX = align === "center" ? (curX + textBoxW / 2) : (align === "right" ? (curX + textBoxW) : curX);
  const svgAnchor = align === "center" ? "middle" : (align === "right" ? "end" : "start");
  const textTopOffset = m.hasRootPear ? Math.max(0, (26 - m.lineHeight) / 2) : 0;

  const textAttrs = {
    class: "node-title-text",
    x: anchorX,
    y: textStartY + textTopOffset + m.fontSize * 0.96,
    fill: textCol,
    "text-anchor": svgAnchor,
    "font-size": m.fontSize,
    "font-weight": m.fontWeight,
    "font-style": m.fontStyle || "normal",
    "font-family": m.fontFamily,
    style: "font-family:" + m.fontFamily
  };
  if (state.editingNodeId === info.id) {
    textAttrs.opacity = "0";
    textAttrs["data-editing-hidden"] = "true";
  }
  const textEl = svgEl("text", textAttrs);
  if (n.task && n.task.enabled && n.task.done) {
    textEl.setAttribute("text-decoration", "line-through");
    if (state.editingNodeId !== info.id) textEl.setAttribute("opacity", "0.68");
  }
  m.lines.forEach((line, li) => {
    const tsp = svgEl("tspan", { x: anchorX, dy: li === 0 ? 0 : m.lineHeight });
    tsp.textContent = line;
    textEl.appendChild(tsp);
  });
  g.appendChild(textEl);

  let badgeX = info.w - m.padX - 14;
  if (n.link) {
    const lg = svgEl("g", { "data-link-badge": info.id, style: "cursor:pointer;" });
    lg.appendChild(svgEl("circle", { cx: badgeX + 7, cy: midRowY, r: 8, fill: uiDark ? "rgba(10,132,255,0.22)" : "rgba(0,122,255,0.14)" }));
    const lt = svgEl("text", { x: badgeX + 7, y: midRowY + 4, "text-anchor": "middle", "font-size": 10, fill: selAccent });
    lt.textContent = "↗"; lg.appendChild(lt); g.appendChild(lg); badgeX -= 18;
  }
  if (n.note) {
    const ng = svgEl("g", { "data-note-badge": info.id, style: "cursor:pointer;" });
    ng.appendChild(svgEl("circle", { cx: badgeX + 7, cy: midRowY, r: 8, fill: "rgba(255,149,0,0.18)" }));
    const nt = svgEl("text", { x: badgeX + 7, y: midRowY + 4, "text-anchor": "middle", "font-size": 10, fill: "#FF9500" });
    nt.textContent = "注"; ng.appendChild(nt); g.appendChild(ng);
  }

  let extraY = textStartY + Math.max(m.lines.length * m.lineHeight, m.hasRootPear ? 26 : 0) + 4;
  if (n.latex) {
    const lx = MS.Latex.measureApproxSize(n.latex);
    const fo = svgEl("foreignObject", { x: contentLeft, y: extraY, width: Math.max(lx.width, 160), height: lx.height + 6 });
    const div = document.createElement("div");
    div.style.cssText = "color:" + textCol + ";font-size:13px;";
    const rawMath = MS.Latex.renderHtml(n.latex);
    div.innerHTML = MS.Sanitize ? MS.Sanitize.sanitizeHtml(rawMath) : rawMath;
    fo.appendChild(div);
    g.appendChild(fo);
    extraY += lx.height + 6;
  }

  if (n.drawing && n.drawing.dataUrl) {
    g.appendChild(svgEl("image", { href: n.drawing.dataUrl, x: contentLeft, y: extraY, width: n.drawing.width || 140, height: n.drawing.height || 74, preserveAspectRatio: "xMidYMid meet" }));
  }

  if (n.children && n.children.length > 0 && !info.isSummaryNode) {
    const bx = info.dir < 0 ? -12 : info.w + 12;
    const by = info.h / 2;
    const cg = svgEl("g", { "data-collapse-id": info.id, style: "cursor:pointer;" });
    cg.appendChild(svgEl("circle", { cx: bx, cy: by, r: 8.5, fill: n.collapsed ? info.branchColor : (uiDark ? "#2C2C2E" : "#FFFFFF"), stroke: info.branchColor, "stroke-width": 1.5 }));
    const ct = svgEl("text", { x: bx, y: by + 3.5, "text-anchor": "middle", "font-size": 9.5, "font-weight": 700, fill: n.collapsed ? "#FFFFFF" : info.branchColor });
    ct.textContent = n.collapsed ? String(n.children.length) : "−";
    cg.appendChild(ct);
    g.appendChild(cg);
  }
  return g;
}

export function renderCanvas(opts) {
  const t0 = performance.now();
  const doc = activeDoc();
  if (!doc) return;
  syncSelection(doc);
  applySettingsToDom();
  if (document.body && document.body.classList) {
    document.body.classList.toggle("perf-degraded", !!(state.scheduler && state.scheduler.effectiveDegraded));
  }

  const layout = MS.LayoutEngine.computeLayout(doc, state.settings.customLayouts, state.settings.customPalettes, {
    degradedViewport: !!(state.scheduler.effectiveDegraded && state.isDraggingNode),
    prevLayout: hooks.lastLayout,
    draggedTopIds: state.draggingTopIds
  });
  hooks.lastLayout = layout;
  const palette = layout.palette;
  const uiDark = resolveUiDark(palette);
  if (document.body && document.body.classList) {
    document.body.classList.toggle("theme-dark", uiDark);
  }

  const stageEl = el("canvas-stage");
  if (stageEl) {
    const useAmbient = !doc.customBackground && !!palette.isLiquidGlass;
    stageEl.classList.toggle("pure-white-canvas", !!(useAmbient && doc.pureWhiteCanvas));
    if (useAmbient) {
      stageEl.style.background = "";
    } else {
      stageEl.style.background = doc.customBackground || palette.bg;
    }
  }

  if (!(opts && opts.skipHostState)) {
    syncHostWindowState(doc, uiDark);
  }

  const defs = el("svg-defs");
  const gridCol = palette.isLiquidGlass
    ? (uiDark ? "rgba(255,255,255,0.12)" : "rgba(29,29,31,0.15)")
    : (palette.grid || "#CBD5E1");
  const defsSig = (palette.assocColor || "#007AFF") + "|" + (doc.showGrid !== false) + "|" + (doc.gridStyle || "dot") + "|" + gridCol + "|" + (uiDark ? "d" : "l");
  if (defs && (defsSig !== lastDefsSig || !defs.querySelector("#assoc-arrow"))) {
    lastDefsSig = defsSig;
    defs.innerHTML = "";
    const marker = svgEl("marker", { id: "assoc-arrow", viewBox: "0 0 10 10", refX: 8, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse" });
    marker.appendChild(svgEl("path", { d: "M 1 1 L 9 5 L 1 9 z", fill: palette.assocColor || "#007AFF" }));
    defs.appendChild(marker);

    // Subtle Apple-style soft elevation shadows for Root & L1 cards
    const fRoot = svgEl("filter", { id: "lg-root-shadow", x: "-18%", y: "-26%", width: "136%", height: "164%" });
    fRoot.appendChild(svgEl("feDropShadow", { dx: 0, dy: 8, stdDeviation: 12, "flood-color": uiDark ? "#000000" : "#1D1D1F", "flood-opacity": uiDark ? 0.42 : 0.09 }));
    fRoot.appendChild(svgEl("feDropShadow", { dx: 0, dy: 2, stdDeviation: 3, "flood-color": uiDark ? "#000000" : "#1D1D1F", "flood-opacity": uiDark ? 0.28 : 0.05 }));
    defs.appendChild(fRoot);

    const fL1 = svgEl("filter", { id: "lg-l1-shadow", x: "-12%", y: "-18%", width: "124%", height: "144%" });
    fL1.appendChild(svgEl("feDropShadow", { dx: 0, dy: 3, stdDeviation: 5, "flood-color": uiDark ? "#000000" : "#1D1D1F", "flood-opacity": uiDark ? 0.26 : 0.05 }));
    defs.appendChild(fL1);

    // Glossy 3D Brand Pear SVG Gradients
    const pb = svgEl("radialGradient", { id: "pm-svg-pear-body", cx: "38%", cy: "30%", r: "72%" });
    pb.appendChild(svgEl("stop", { offset: "0%", "stop-color": "#D4FA72" }));
    pb.appendChild(svgEl("stop", { offset: "44%", "stop-color": "#7AD82E" }));
    pb.appendChild(svgEl("stop", { offset: "82%", "stop-color": "#4DB215" }));
    pb.appendChild(svgEl("stop", { offset: "100%", "stop-color": "#358B0B" }));
    defs.appendChild(pb);
    const pl = svgEl("linearGradient", { id: "pm-svg-pear-leaf", x1: "0%", y1: "0%", x2: "100%", y2: "100%" });
    pl.appendChild(svgEl("stop", { offset: "0%", "stop-color": "#A6F25E" }));
    pl.appendChild(svgEl("stop", { offset: "100%", "stop-color": "#2E9622" }));
    defs.appendChild(pl);
    const pg = svgEl("radialGradient", { id: "pm-svg-pear-gloss", cx: "35%", cy: "25%", r: "60%" });
    pg.appendChild(svgEl("stop", { offset: "0%", "stop-color": "#FFFFFF", "stop-opacity": 0.72 }));
    pg.appendChild(svgEl("stop", { offset: "100%", "stop-color": "#FFFFFF", "stop-opacity": 0 }));
    defs.appendChild(pg);

    if (doc.showGrid !== false) {
      const gStyle = doc.gridStyle || "dot";
      const pat = svgEl("pattern", { id: "dot-grid", width: 20, height: 20, patternUnits: "userSpaceOnUse" });
      if (gStyle === "line") pat.appendChild(svgEl("path", { d: "M 20 0 L 0 0 0 20", fill: "none", stroke: gridCol, "stroke-width": 0.8, opacity: 0.55 }));
      else if (gStyle === "cross") pat.appendChild(svgEl("path", { d: "M 7.5 10 H 12.5 M 10 7.5 V 12.5", fill: "none", stroke: gridCol, "stroke-width": 1.0, "stroke-linecap": "round", opacity: 0.75 }));
      else pat.appendChild(svgEl("circle", { cx: 10, cy: 10, r: 1.15, fill: gridCol }));
      defs.appendChild(pat);
    }
  }

  const gridLayer = el("grid-layer");
  const gSig = doc.showGrid !== false ? "on" : "off";
  if (gridLayer && gSig !== lastGridSig) {
    lastGridSig = gSig;
    gridLayer.innerHTML = "";
    if (doc.showGrid !== false) gridLayer.appendChild(svgEl("rect", { x: -12000, y: -12000, width: 24000, height: 24000, fill: "url(#dot-grid)" }));
  }

  let litIds = null;
  if (state.focusMode && state.selectedId) {
    litIds = {};
    (findAncestors(doc.root, state.selectedId, []) || []).forEach((a) => { litIds[a.id] = true; });
    const sel = findNodeAndParent(doc.root, state.selectedId);
    if (sel) (function markDown(n) { litIds[n.id] = true; if (n.children) n.children.forEach(markDown); })(sel.node);
  }

  const useViewportCull = (state.scheduler.effectiveDegraded && layout.nodes.length > 60) || (layout.nodes.length > 450 && state.isDraggingNode);
  const vpRect = useViewportCull ? getWorldViewportRect() : null;

  // Incremental Edges
  const edgesLayer = el("edges-layer");
  const visibleEdgeKeys = new Set();
  const edgeAddFrag = document.createDocumentFragment();
  layout.edges.forEach((e) => {
    if (e.hidden || !e.d) return;
    if (vpRect) {
      const pI = layout.nodeMap[e.parentId], cI = layout.nodeMap[e.childId];
      if (pI && cI && !isInfoInViewport(pI, vpRect) && !isInfoInViewport(cI, vpRect)) return;
    }
    const key = e.parentId + "->" + e.childId;
    visibleEdgeKeys.add(key);
    const dim = litIds && (!litIds[e.parentId] || !litIds[e.childId]);
    const opacity = dim ? "0.14" : "0.86";
    const hash = (e.taperedPath || e.d) + "|" + e.color + "|" + e.strokeWidth + "|" + opacity;
    const prev = renderedEdges.get(key);
    if (prev && prev.hash === hash) return;
    if (prev) {
      prev.el.setAttribute("d", e.taperedPath || e.d);
      if (e.taperedPath) { prev.el.setAttribute("fill", e.color); prev.el.removeAttribute("stroke"); }
      else { prev.el.setAttribute("fill", "none"); prev.el.setAttribute("stroke", e.color); prev.el.setAttribute("stroke-width", e.strokeWidth); }
      prev.el.setAttribute("opacity", opacity);
      prev.hash = hash;
    } else {
      const p = e.taperedPath
        ? svgEl("path", { d: e.taperedPath, fill: e.color, opacity })
        : svgEl("path", { d: e.d, fill: "none", stroke: e.color, "stroke-width": e.strokeWidth, "stroke-linecap": "round", "stroke-linejoin": "round", opacity });
      edgeAddFrag.appendChild(p);
      renderedEdges.set(key, { el: p, hash });
    }
  });
  for (const [k, rec] of renderedEdges.entries()) {
    if (!visibleEdgeKeys.has(k)) { rec.el.remove(); renderedEdges.delete(k); }
  }
  if (edgesLayer && edgeAddFrag.childNodes.length) edgesLayer.appendChild(edgeAddFrag);

  // Summaries
  const sumSig = JSON.stringify(layout.summaries.map((s) => [s.style, s.color, s.pathD, s.box]));
  if (sumSig !== lastSummariesSig) {
    lastSummariesSig = sumSig;
    const sumLayer = el("summaries-layer");
    if (sumLayer) {
      sumLayer.innerHTML = "";
      const sf = document.createDocumentFragment();
      layout.summaries.forEach((s) => {
        if (s.box) sf.appendChild(svgEl("rect", { x: s.box.x, y: s.box.y, width: s.box.w, height: s.box.h, rx: 14, fill: s.color, "fill-opacity": 0.08, stroke: s.color, "stroke-width": 1.75, "stroke-dasharray": "5 3" }));
        else if (s.pathD) sf.appendChild(svgEl("path", { d: s.pathD, fill: "none", stroke: s.color, "stroke-width": 2.2, "stroke-linecap": "round" }));
      });
      sumLayer.appendChild(sf);
    }
  }

  // Incremental Keyed Nodes
  const nodesLayer = el("nodes-layer");
  const isInitialMount = !nodesLayer || nodesLayer.childNodes.length === 0 || renderedNodes.size === 0;
  if (isInitialMount) rendererStats.fullRebuilds++;
  else rendererStats.incrementalRenders++;

  let patchedNodes = 0;
  const visibleIds = new Set();
  const nodeAddFrag = document.createDocumentFragment();
  const selSet = new Set(state.selectedIds);

  layout.nodes.forEach((info) => {
    if (vpRect && !isInfoInViewport(info, vpRect)) return;
    visibleIds.add(info.id);
    const isPrim = info.id === state.selectedId;
    const isSel = isPrim || selSet.has(info.id);
    const isSearchHit = state.searchHighlightId === info.id;
    const isEditing = state.editingNodeId === info.id;
    const dim = litIds && !litIds[info.id];
    const op = dim ? 0.20 : 1;
    const vHash = computeVisualHash(info, isPrim, isSel, isSearchHit, isEditing, palette, uiDark);
    const existing = renderedNodes.get(info.id);

    if (existing && nodesLayer && existing.outerG.parentNode === nodesLayer) {
      if (existing.x !== info.x || existing.y !== info.y) {
        existing.x = info.x; existing.y = info.y;
        existing.outerG.setAttribute("transform", "translate(" + info.x + "," + info.y + ")");
      }
      if (existing.opacity !== op) {
        existing.opacity = op;
        existing.outerG.setAttribute("opacity", op);
      }
      if (existing.visualHash !== vHash) {
        const nextVisual = buildNodeVisualChildren(info, palette, defs, isPrim, isSel, isSearchHit, uiDark);
        existing.outerG.replaceChild(nextVisual, existing.visualG);
        existing.visualG = nextVisual;
        existing.visualHash = vHash;
        patchedNodes++;
      }
    } else {
      const outerG = svgEl("g", {
        "data-node-id": info.id,
        transform: "translate(" + info.x + "," + info.y + ")",
        opacity: op,
        style: "cursor:pointer;"
      });
      const visualG = buildNodeVisualChildren(info, palette, defs, isPrim, isSel, isSearchHit, uiDark);
      outerG.appendChild(visualG);
      nodeAddFrag.appendChild(outerG);
      renderedNodes.set(info.id, { outerG, visualG, visualHash: vHash, x: info.x, y: info.y, opacity: op });
      if (!isInitialMount) patchedNodes++;
    }
  });

  for (const [nid, rec] of renderedNodes.entries()) {
    if (!visibleIds.has(nid)) {
      rec.outerG.remove();
      renderedNodes.delete(nid);
      if (!isInitialMount) patchedNodes++;
    }
  }
  if (nodesLayer && nodeAddFrag.childNodes.length) nodesLayer.appendChild(nodeAddFrag);

  rendererStats.lastPatchedNodes = patchedNodes;
  rendererStats.lastTotalNodes = layout.nodes.length;

  // Associations
  const assocsSig = JSON.stringify(layout.associations.map((a) => [a.assoc.id, a.d, a.assoc.label, a.cp1x, a.cp1y, a.cp2x, a.cp2y, selSet.has(a.assoc.fromId), selSet.has(a.assoc.toId), uiDark ? 1 : 0]));
  if (assocsSig !== lastAssocsSig) {
    lastAssocsSig = assocsSig;
    const assocsLayer = el("assocs-layer");
    if (assocsLayer) {
      assocsLayer.innerHTML = "";
      const af = document.createDocumentFragment();
      layout.associations.forEach((a) => {
        const g = svgEl("g", { "data-assoc-id": a.assoc.id });
        g.appendChild(svgEl("path", { d: a.d, fill: "none", stroke: a.color, "stroke-width": 1.9, "stroke-dasharray": "6 4", "marker-end": "url(#assoc-arrow)", style: "cursor:pointer;" }));
        if (a.assoc.label) {
          const lw = Math.max(46, a.assoc.label.length * 13 + 18);
          g.appendChild(svgEl("rect", { x: a.midX - lw / 2, y: a.midY - 12, width: lw, height: 24, rx: 12, fill: uiDark ? "#2C2C2E" : "#FFFFFF", stroke: a.color, "stroke-width": 1.2 }));
          const lt = svgEl("text", { x: a.midX, y: a.midY + 4, "text-anchor": "middle", "font-size": 11, fill: uiDark ? "#F5F5F7" : "#1D1D1F" });
          lt.textContent = a.assoc.label; g.appendChild(lt);
        }
        if (selSet.has(a.assoc.fromId) || selSet.has(a.assoc.toId)) {
          g.appendChild(svgEl("line", { class: "assoc-handle", x1: a.x1, y1: a.y1, x2: a.cp1x, y2: a.cp1y, stroke: a.color, "stroke-opacity": 0.4, "stroke-dasharray": "2 2" }));
          g.appendChild(svgEl("line", { class: "assoc-handle", x1: a.x2, y1: a.y2, x2: a.cp2x, y2: a.cp2y, stroke: a.color, "stroke-opacity": 0.4, "stroke-dasharray": "2 2" }));
          g.appendChild(svgEl("circle", { class: "assoc-handle", "data-assoc-handle": a.assoc.id + ":c1", cx: a.cp1x, cy: a.cp1y, r: 5.5, fill: "#FFFFFF", stroke: a.color, "stroke-width": 2, style: "cursor:move;" }));
          g.appendChild(svgEl("circle", { class: "assoc-handle", "data-assoc-handle": a.assoc.id + ":c2", cx: a.cp2x, cy: a.cp2y, r: 5.5, fill: "#FFFFFF", stroke: a.color, "stroke-width": 2, style: "cursor:move;" }));
        }
        af.appendChild(g);
      });
      assocsLayer.appendChild(af);
    }
  }

  applyViewportTransform();
  if (!state.scheduler.effectiveDegraded && !state.isDraggingNode) {
    renderMinimap(layout, false);
  }
  hooks.updateFloatingBar();
  rendererStats.lastRenderMs = performance.now() - t0;
}

export function applyViewportTransform() {
  const vp = el("viewport-layer");
  if (vp) vp.setAttribute("transform", "translate(" + state.panX + "," + state.panY + ") scale(" + state.zoom + ")");
  const zl = el("zoom-label");
  if (zl) zl.textContent = Math.round(state.zoom * 100) + "%";
}

export function renderMinimap(layout, force) {
  const mmBox = el("minimap-box");
  if (!mmBox) return;
  const doc = activeDoc();
  const visible = !!(state.showMinimap && (!doc || doc.showMinimap !== false) && state.viewMode !== "outline");
  mmBox.classList.toggle("hidden", !visible);
  const mmBtn = el("btn-minimap-toggle");
  if (mmBtn) mmBtn.classList.toggle("active", visible);
  if (!visible || !layout || state.scheduler.effectiveDegraded) return;
  const now = performance.now();
  if (!force && (state.isDraggingNode || now - lastMinimapTs < 150)) return;
  const sig = layout.nodes.length + "|" + Math.round(layout.bounds.minX) + "," + Math.round(layout.bounds.minY) + "," +
    Math.round(layout.bounds.width) + "|" + state.selectedIds.join(",") + "|" +
    Math.round(state.panX) + "," + Math.round(state.panY) + "," + state.zoom.toFixed(2);
  if (!force && sig === lastMinimapSig) return;
  lastMinimapTs = now;
  lastMinimapSig = sig;
  const mm = el("minimap-svg");
  const b = layout.bounds;
  mm.setAttribute("viewBox", b.minX + " " + b.minY + " " + b.width + " " + b.height);
  mm.innerHTML = "";
  const mf = document.createDocumentFragment();
  if (layout.nodes.length <= 450) {
    layout.edges.forEach((e) => {
      if (!e.hidden && e.d) mf.appendChild(svgEl("path", { d: e.d, fill: "none", stroke: e.color, "stroke-width": Math.max(2, b.width / 160), opacity: 0.6 }));
    });
  }
  const selSet = new Set(state.selectedIds);
  layout.nodes.forEach((n) => {
    const sel = selSet.has(n.id);
    const fillHex = n.node && n.node.style && n.node.style.fill ? extractFirstHexColor(n.node.style.fill, n.branchColor) : (n.depth === 0 ? "#65C923" : n.branchColor);
    mf.appendChild(svgEl("rect", { x: n.x, y: n.y, width: n.w, height: n.h, rx: 4, fill: sel ? "#007AFF" : fillHex }));
  });
  const stage = el("canvas-stage").getBoundingClientRect();
  if (stage.width > 0 && stage.height > 0) {
    mf.appendChild(svgEl("rect", {
      x: -state.panX / state.zoom, y: -state.panY / state.zoom,
      width: stage.width / state.zoom, height: stage.height / state.zoom,
      fill: "rgba(0,122,255,0.12)", stroke: "#007AFF", "stroke-width": Math.max(2, b.width / 120)
    }));
  }
  mm.appendChild(mf);
}

export function animateViewportTo(targetPanX, targetPanY, targetZoom, immediate) {
  if (viewportAnimFrame) { cancelAnimationFrame(viewportAnimFrame); viewportAnimFrame = null; }
  const isSelfTest = window.location.search.indexOf("selftest=1") >= 0;
  const smooth = !immediate && !isSelfTest && state.settings.animationsEnabled !== false && state.settings.smoothViewportAnim !== false;
  if (!smooth) {
    state.panX = targetPanX; state.panY = targetPanY; state.zoom = targetZoom;
    applyViewportTransform(); renderMinimap(hooks.lastLayout); hooks.updateFloatingBar(); return;
  }
  const spx = state.panX, spy = state.panY, sz = state.zoom, t0 = performance.now();
  const dur = state.settings.animationSpeed === "relaxed" ? 280 : (state.settings.animationSpeed === "fast" ? 130 : 200);
  function step(now) {
    const raw = Math.min(1, (now - t0) / dur);
    const ease = 1 - Math.pow(1 - raw, 3);
    state.panX = spx + (targetPanX - spx) * ease;
    state.panY = spy + (targetPanY - spy) * ease;
    state.zoom = sz + (targetZoom - sz) * ease;
    applyViewportTransform(); hooks.updateFloatingBar();
    if (raw < 1) viewportAnimFrame = requestAnimationFrame(step);
    else { viewportAnimFrame = null; renderMinimap(hooks.lastLayout); }
  }
  viewportAnimFrame = requestAnimationFrame(step);
}

export function fitToView(immediate) {
  const layout = hooks.lastLayout;
  if (!layout) return;
  const rect = el("canvas-stage").getBoundingClientRect();
  if (rect.width < 40 || rect.height < 40) return;
  const b = layout.bounds;
  const padH = 148;
  const padW = 96;
  const tz = Math.max(0.25, Math.min(1.25, Math.min((rect.width - padW) / b.width, (rect.height - padH) / b.height)));
  animateViewportTo(rect.width / 2 - (b.minX + b.width / 2) * tz, rect.height / 2 - (b.minY + b.height / 2) * tz, tz, immediate);
  if (immediate && state.scheduler.effectiveDegraded && layout.nodes.length > 60) {
    renderCanvas({ skipHostState: true });
  }
}

export function panToNode(nodeId, immediate) {
  const info = hooks.lastLayout && hooks.lastLayout.nodeMap[nodeId];
  if (!info) return;
  const rect = el("canvas-stage").getBoundingClientRect();
  if (rect.width < 40) return;
  animateViewportTo(rect.width / 2 - info.cx * state.zoom, rect.height / 2 - info.cy * state.zoom, state.zoom, immediate);
}

export function ensureNodeInSafeViewport(nodeId, immediate) {
  const info = hooks.lastLayout && hooks.lastLayout.nodeMap[nodeId];
  if (!info) return;
  if (state.settings.safeViewportFollow === false) return;
  const rect = el("canvas-stage").getBoundingClientRect();
  if (rect.width < 80 || rect.height < 80) return;
  const sx = state.panX + info.x * state.zoom, sy = state.panY + info.y * state.zoom;
  const sw = info.w * state.zoom, sh = info.h * state.zoom;
  let dx = 0, dy = 0;
  if (sx < 64) dx = 64 - sx; else if (sx + sw > rect.width - 64) dx = (rect.width - 64) - (sx + sw);
  if (sy < 82) dy = 82 - sy; else if (sy + sh > rect.height - 96) dy = (rect.height - 96) - (sy + sh);
  if (dx !== 0 || dy !== 0) animateViewportTo(state.panX + dx, state.panY + dy, state.zoom, immediate);
}
