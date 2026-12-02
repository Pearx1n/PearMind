/* Incremental Keyed SVG DOM Renderer (Optimization 1 + Hardware Load Viewport Culling) */
import {
  el, state, hooks, activeDoc, activeEntry, syncSelection, applySettingsToDom,
  resolveUiDark, findAncestors, findNodeAndParent, Host, extractFirstHexColor,
  resolveSvgPaint, svgEl, getShapePath
} from "./state.js";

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

function computeVisualHash(info, isPrimarySel, isSelected, isSearchHit, isEditing, pal) {
  const n = info.node;
  const st = n.style || {};
  return [
    n.title, info.depth, info.dir, info.w, info.h, info.shape, info.branchColor,
    st.fill || "", st.border || "", st.borderWidth || "", st.textColor || "",
    st.fontSize || "", st.fontFamily || "", info.m.fontFamily || "", st.bold ? 1 : 0, st.italic ? 1 : 0,
    pal.id, isPrimarySel ? 1 : 0, isSelected ? 1 : 0, isSearchHit ? 1 : 0, isEditing ? 1 : 0,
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

function buildNodeVisualChildren(info, palette, defs, isPrimarySel, isSelected, isSearchHit) {
  const n = info.node;
  const st = n.style || {};
  const g = svgEl("g", {
    class: "node-visual" + (state.settings.animationsEnabled !== false && state.settings.nodeWobbleAnim !== false && state.justCreatedIds[info.id] ? " anim-node-wobble" : "")
  });

  const rawFill = st.fill || (info.depth === 0 ? palette.rootFill : (info.shape === "underline" || info.shape === "borderless" ? "transparent" : palette.nodeFill));
  const rawStroke = st.border || (info.depth === 0 ? palette.rootFill : (info.depth === 1 ? info.branchColor : palette.nodeBorder));
  const fill = resolveSvgPaint(rawFill, defs, info.id + "-f");
  const stroke = resolveSvgPaint(rawStroke, defs, info.id + "-s");
  const strokeW = Number(st.borderWidth) || (info.depth <= 1 ? 1.8 : 1.2);
  const textCol = st.textColor || (info.depth === 0 ? palette.rootText : palette.nodeText);

  if (info.shape === "underline") {
    g.appendChild(svgEl("rect", { x: 0, y: 0, width: info.w, height: info.h, rx: 6, fill: st.fill ? fill : "transparent" }));
    g.appendChild(svgEl("line", { x1: 4, y1: info.h - 2, x2: info.w - 4, y2: info.h - 2, stroke: st.border ? stroke : info.branchColor, "stroke-width": Math.max(2, strokeW + 0.5), "stroke-linecap": "round" }));
  } else if (info.shape === "borderless") {
    g.appendChild(svgEl("rect", { x: 0, y: 0, width: info.w, height: info.h, rx: 6, fill: st.fill ? fill : (isSelected ? "rgba(22,163,74,0.09)" : "transparent") }));
  } else if (info.shape === "hexagon") {
    g.appendChild(svgEl("path", { d: getShapePath(0, 0, info.w, info.h, "hexagon"), fill, stroke, "stroke-width": st.border === "transparent" ? 0 : (info.depth === 0 ? Math.max(2, strokeW) : strokeW) }));
  } else {
    const rx = info.shape === "pill" ? info.h / 2 : (info.shape === "sharp" ? 3 : 10);
    g.appendChild(svgEl("rect", { x: 0, y: 0, width: info.w, height: info.h, rx, fill, stroke, "stroke-width": st.border === "transparent" ? 0 : strokeW }));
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

  if (isSearchHit) {
    g.appendChild(svgEl("rect", {
      class: "node-search-hit-ring",
      x: -7, y: -7, width: info.w + 14, height: info.h + 14, rx: 14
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
  const midRowY = textStartY + m.lineHeight * 0.52;

  if (n.task && n.task.enabled) {
    const tg = svgEl("g", { "data-task-toggle": info.id, style: "cursor:pointer;" });
    tg.appendChild(svgEl("rect", { x: curX, y: midRowY - 8, width: 16, height: 16, rx: 4, fill: n.task.done ? "#10B981" : "#FFFFFF", stroke: n.task.done ? "#10B981" : info.branchColor, "stroke-width": 1.8 }));
    if (n.task.done) tg.appendChild(svgEl("path", { d: "M " + (curX + 3.5) + " " + midRowY + " L " + (curX + 6.8) + " " + (midRowY + 3.5) + " L " + (curX + 12.5) + " " + (midRowY - 3.5), fill: "none", stroke: "#FFFFFF", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round" }));
    g.appendChild(tg);
    curX += 22;
  } else if (m.taskStats.total > 0) {
    const pct = m.taskStats.done / m.taskStats.total, r = 7, circ = 2 * Math.PI * r;
    const pg = svgEl("g", {});
    pg.appendChild(svgEl("circle", { cx: curX + 8, cy: midRowY, r, fill: "none", stroke: "#CBD5E1", "stroke-width": 2.4 }));
    pg.appendChild(svgEl("circle", { cx: curX + 8, cy: midRowY, r, fill: "none", stroke: "#10B981", "stroke-width": 2.6, "stroke-dasharray": (pct * circ).toFixed(1) + " " + circ.toFixed(1), transform: "rotate(-90 " + (curX + 8) + " " + midRowY + ")" }));
    g.appendChild(pg);
    curX += 22;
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

  const textAttrs = {
    class: "node-title-text",
    x: curX,
    y: textStartY + m.fontSize,
    fill: textCol,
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
    if (state.editingNodeId !== info.id) textEl.setAttribute("opacity", "0.72");
  }
  m.lines.forEach((line, li) => {
    const tsp = svgEl("tspan", { x: curX, dy: li === 0 ? 0 : m.lineHeight });
    tsp.textContent = line;
    textEl.appendChild(tsp);
  });
  g.appendChild(textEl);

  let badgeX = info.w - m.padX - 14;
  if (n.link) {
    const lg = svgEl("g", { "data-link-badge": info.id, style: "cursor:pointer;" });
    lg.appendChild(svgEl("circle", { cx: badgeX + 7, cy: midRowY, r: 8, fill: "rgba(22,163,74,0.16)" }));
    const lt = svgEl("text", { x: badgeX + 7, y: midRowY + 4, "text-anchor": "middle", "font-size": 10, fill: info.depth === 0 ? "#FFFFFF" : "#16A34A" });
    lt.textContent = "↗"; lg.appendChild(lt); g.appendChild(lg); badgeX -= 18;
  }
  if (n.note) {
    const ng = svgEl("g", { "data-note-badge": info.id, style: "cursor:pointer;" });
    ng.appendChild(svgEl("circle", { cx: badgeX + 7, cy: midRowY, r: 8, fill: "rgba(245,158,11,0.2)" }));
    const nt = svgEl("text", { x: badgeX + 7, y: midRowY + 4, "text-anchor": "middle", "font-size": 10, fill: info.depth === 0 ? "#FFFFFF" : "#D97706" });
    nt.textContent = "注"; ng.appendChild(nt); g.appendChild(ng);
  }

  let extraY = textStartY + m.lines.length * m.lineHeight + 4;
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
    cg.appendChild(svgEl("circle", { cx: bx, cy: by, r: 9, fill: n.collapsed ? info.branchColor : palette.nodeFill, stroke: info.branchColor, "stroke-width": 1.6 }));
    const ct = svgEl("text", { x: bx, y: by + 3.5, "text-anchor": "middle", "font-size": 10, "font-weight": 700, fill: n.collapsed ? "#FFFFFF" : info.branchColor });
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

  const layout = MS.LayoutEngine.computeLayout(doc, state.settings.customLayouts, state.settings.customPalettes, {
    degradedViewport: !!(state.scheduler.effectiveDegraded && state.isDraggingNode),
    prevLayout: hooks.lastLayout,
    draggedTopIds: state.draggingTopIds
  });
  hooks.lastLayout = layout;
  const palette = layout.palette;
  const bgColor = doc.customBackground || palette.bg;
  const uiDark = resolveUiDark(palette);
  document.body.classList.toggle("theme-dark", uiDark);
  el("canvas-stage").style.background = bgColor;

  if (!(opts && opts.skipHostState)) {
    Host.send("window.setState", {
      title: doc.title || doc.root.title,
      isDirty: !!(activeEntry() && activeEntry().dirty),
      isDark: uiDark,
      captionColor: uiDark ? "#15261D" : "#EEF7EF",
      textColor: uiDark ? "#ECFDF5" : "#163020"
    });
  }

  const defs = el("svg-defs");
  const defsSig = palette.assocColor + "|" + (doc.showGrid !== false) + "|" + (doc.gridStyle || "dot") + "|" + palette.grid;
  if (defsSig !== lastDefsSig || !defs.querySelector("#assoc-arrow")) {
    lastDefsSig = defsSig;
    defs.innerHTML = "";
    const marker = svgEl("marker", { id: "assoc-arrow", viewBox: "0 0 10 10", refX: 8, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse" });
    marker.appendChild(svgEl("path", { d: "M 1 1 L 9 5 L 1 9 z", fill: palette.assocColor || "#6366F1" }));
    defs.appendChild(marker);
    if (doc.showGrid !== false) {
      const gStyle = doc.gridStyle || "dot", gCol = palette.grid || "#CBD5E1";
      const pat = svgEl("pattern", { id: "dot-grid", width: 24, height: 24, patternUnits: "userSpaceOnUse" });
      if (gStyle === "line") pat.appendChild(svgEl("path", { d: "M 24 0 L 0 0 0 24", fill: "none", stroke: gCol, "stroke-width": 0.85, opacity: 0.55 }));
      else if (gStyle === "cross") pat.appendChild(svgEl("path", { d: "M 9 12 H 15 M 12 9 V 15", fill: "none", stroke: gCol, "stroke-width": 1.1, "stroke-linecap": "round", opacity: 0.78 }));
      else pat.appendChild(svgEl("circle", { cx: 2, cy: 2, r: 1.05, fill: gCol }));
      defs.appendChild(pat);
    }
  }

  const gridLayer = el("grid-layer");
  const gSig = doc.showGrid !== false ? "on" : "off";
  if (gSig !== lastGridSig) {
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
    const opacity = dim ? "0.16" : "0.92";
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
        : svgEl("path", { d: e.d, fill: "none", stroke: e.color, "stroke-width": e.strokeWidth, "stroke-linecap": "round", opacity });
      edgeAddFrag.appendChild(p);
      renderedEdges.set(key, { el: p, hash });
    }
  });
  for (const [k, rec] of renderedEdges.entries()) {
    if (!visibleEdgeKeys.has(k)) { rec.el.remove(); renderedEdges.delete(k); }
  }
  if (edgeAddFrag.childNodes.length) edgesLayer.appendChild(edgeAddFrag);

  // Summaries (lightweight)
  const sumSig = JSON.stringify(layout.summaries.map((s) => [s.style, s.color, s.pathD, s.box]));
  if (sumSig !== lastSummariesSig) {
    lastSummariesSig = sumSig;
    const sumLayer = el("summaries-layer");
    sumLayer.innerHTML = "";
    const sf = document.createDocumentFragment();
    layout.summaries.forEach((s) => {
      if (s.box) sf.appendChild(svgEl("rect", { x: s.box.x, y: s.box.y, width: s.box.w, height: s.box.h, rx: 12, fill: s.color, "fill-opacity": 0.08, stroke: s.color, "stroke-width": 1.8, "stroke-dasharray": "5 3" }));
      else if (s.pathD) sf.appendChild(svgEl("path", { d: s.pathD, fill: "none", stroke: s.color, "stroke-width": 2.2, "stroke-linecap": "round" }));
    });
    sumLayer.appendChild(sf);
  }

  // Incremental Keyed Nodes
  const nodesLayer = el("nodes-layer");
  const isInitialMount = nodesLayer.childNodes.length === 0 || renderedNodes.size === 0;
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
    const op = dim ? 0.22 : 1;
    const vHash = computeVisualHash(info, isPrim, isSel, isSearchHit, isEditing, palette);
    const existing = renderedNodes.get(info.id);

    if (existing && existing.outerG.parentNode === nodesLayer) {
      if (existing.x !== info.x || existing.y !== info.y) {
        existing.x = info.x; existing.y = info.y;
        existing.outerG.setAttribute("transform", "translate(" + info.x + "," + info.y + ")");
      }
      if (existing.opacity !== op) {
        existing.opacity = op;
        existing.outerG.setAttribute("opacity", op);
      }
      if (existing.visualHash !== vHash) {
        const nextVisual = buildNodeVisualChildren(info, palette, defs, isPrim, isSel, isSearchHit);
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
      const visualG = buildNodeVisualChildren(info, palette, defs, isPrim, isSel, isSearchHit);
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
  if (nodeAddFrag.childNodes.length) nodesLayer.appendChild(nodeAddFrag);

  rendererStats.lastPatchedNodes = patchedNodes;
  rendererStats.lastTotalNodes = layout.nodes.length;

  // Associations
  const assocsSig = JSON.stringify(layout.associations.map((a) => [a.assoc.id, a.d, a.assoc.label, a.cp1x, a.cp1y, a.cp2x, a.cp2y, selSet.has(a.assoc.fromId), selSet.has(a.assoc.toId)]));
  if (assocsSig !== lastAssocsSig) {
    lastAssocsSig = assocsSig;
    const assocsLayer = el("assocs-layer");
    assocsLayer.innerHTML = "";
    const af = document.createDocumentFragment();
    layout.associations.forEach((a) => {
      const g = svgEl("g", { "data-assoc-id": a.assoc.id });
      g.appendChild(svgEl("path", { d: a.d, fill: "none", stroke: a.color, "stroke-width": 2, "stroke-dasharray": "6 4", "marker-end": "url(#assoc-arrow)", style: "cursor:pointer;" }));
      if (a.assoc.label) {
        const lw = Math.max(44, a.assoc.label.length * 13 + 16);
        g.appendChild(svgEl("rect", { x: a.midX - lw / 2, y: a.midY - 12, width: lw, height: 22, rx: 6, fill: palette.nodeFill, stroke: a.color, "stroke-width": 1.2 }));
        const lt = svgEl("text", { x: a.midX, y: a.midY + 3, "text-anchor": "middle", "font-size": 11, fill: palette.nodeText });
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
  mmBox.classList.toggle("hidden", !state.showMinimap || state.viewMode === "outline");
  if (!state.showMinimap || !layout || state.scheduler.effectiveDegraded) return;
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
    const fillHex = n.node && n.node.style && n.node.style.fill ? extractFirstHexColor(n.node.style.fill, n.branchColor) : n.branchColor;
    mf.appendChild(svgEl("rect", { x: n.x, y: n.y, width: n.w, height: n.h, rx: 4, fill: sel ? "#16A34A" : fillHex }));
  });
  const stage = el("canvas-stage").getBoundingClientRect();
  if (stage.width > 0 && stage.height > 0) {
    mf.appendChild(svgEl("rect", {
      x: -state.panX / state.zoom, y: -state.panY / state.zoom,
      width: stage.width / state.zoom, height: stage.height / state.zoom,
      fill: "rgba(22,163,74,0.12)", stroke: "#16A34A", "stroke-width": Math.max(2, b.width / 120)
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
  const dur = state.settings.animationSpeed === "relaxed" ? 300 : (state.settings.animationSpeed === "fast" ? 130 : 210);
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
  const tz = Math.max(0.25, Math.min(1.35, Math.min((rect.width - 48) / b.width, (rect.height - 48) / b.height)));
  animateViewportTo(rect.width / 2 - (b.minX + b.width / 2) * tz, rect.height / 2 - (b.minY + b.height / 2) * tz, tz, immediate);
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
  const rect = el("canvas-stage").getBoundingClientRect();
  if (rect.width < 80 || rect.height < 80) return;
  if (state.settings.safeViewportFollow === false) { panToNode(nodeId, immediate); return; }
  const sx = state.panX + info.x * state.zoom, sy = state.panY + info.y * state.zoom;
  const sw = info.w * state.zoom, sh = info.h * state.zoom;
  let dx = 0, dy = 0;
  if (sx < 56) dx = 56 - sx; else if (sx + sw > rect.width - 56) dx = (rect.width - 56) - (sx + sw);
  if (sy < 56) dy = 56 - sy; else if (sy + sh > rect.height - 82) dy = (rect.height - 82) - (sy + sh);
  if (dx !== 0 || dy !== 0) animateViewportTo(state.panX + dx, state.panY + dy, state.zoom, immediate);
}
