/* Inspector Panels Router: Node Style, 54 Layouts Showcase, 64 Themes & Canvas Settings */
import {
  el, state, hooks, activeDoc, recordUndo, persistSettings,
  DOPAMINE_FILL_SWATCHES, NODE_GRADIENT_PRESETS, showToast
} from "./state.js";
import { escHtml } from "./modals-core.js";
import { fitToView } from "./renderer.js";
import { renderNodeStyleTab } from "./inspector-style.js";
import { resetAllOffsets } from "./tree-ops.js";

const MS = (window.MS = window.MS || {});

let layoutFilterCat = "全部";
let paletteFilterMode = "all";
let cvBgTab = "solid";

function renderLayoutTab(body, doc) {
  const presets = (MS.LayoutPresets && MS.LayoutPresets.list) || [];
  const structLabels = (MS.LayoutPresets && MS.LayoutPresets.STRUCTURE_LABELS) || {};
  const lineLabels = (MS.LayoutPresets && MS.LayoutPresets.LINE_LABELS) || {};
  const curPreset = MS.LayoutPresets.getById(doc.layoutId, state.settings.customLayouts);
  const curLineStyle = (doc.layoutOverrides && doc.layoutOverrides.lineStyle) || curPreset.lineStyle || "bezier";

  const cats = ["全部"];
  presets.forEach((p) => { if (cats.indexOf(p.category) < 0) cats.push(p.category); });

  const hdr = document.createElement("div");
  hdr.className = "ins-section";
  hdr.innerHTML =
    '<div class="ins-title">整图全局连线与预设模板（共 ' + presets.length + ' 款）</div>' +
    '<div class="ins-row" style="margin-bottom:8px;">' +
      '<span class="ins-label" style="min-width:58px;">默认连线</span>' +
      '<select id="ins-global-line" class="field-input" style="flex:1;"></select>' +
    '</div>' +
    '<div id="ins-layout-cats" style="display:flex;gap:4px;flex-wrap:wrap;"></div>';
  body.appendChild(hdr);

  const lineSel = hdr.querySelector("#ins-global-line");
  Object.keys(lineLabels).forEach((k) => lineSel.appendChild(new Option(lineLabels[k], k, false, curLineStyle === k)));
  lineSel.onchange = (e) => {
    recordUndo("更改全局连线样式");
    doc.layoutOverrides = Object.assign({}, doc.layoutOverrides || {}, { lineStyle: e.target.value });
    hooks.renderAll();
  };

  const catWrap = hdr.querySelector("#ins-layout-cats");
  cats.forEach((c) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip-btn" + (layoutFilterCat === c ? " active" : "");
    b.textContent = c;
    b.onclick = () => { layoutFilterCat = c; renderInspector(); };
    catWrap.appendChild(b);
  });

  const grid = document.createElement("div");
  grid.className = "preset-grid";
  grid.style.cssText = "display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:8px;";
  presets.filter((p) => layoutFilterCat === "全部" || p.category === layoutFilterCat).forEach((p) => {
    const isAct = doc.layoutId === p.id;
    const card = document.createElement("div");
    card.className = "preset-card layout-preset-card" + (isAct ? " active" : "");
    card.innerHTML =
      '<div class="layout-thumb-box">' +
        (MS.LayoutPresets.renderPreviewSvg ? MS.LayoutPresets.renderPreviewSvg(p) : "") +
        (isAct ? '<span class="layout-active-badge">当前</span>' : "") +
      '</div>' +
      '<div class="layout-card-title">' + escHtml(p.name) + '</div>' +
      '<div class="layout-card-tags">' +
        '<span class="layout-tag-chip">' + escHtml(structLabels[p.structure] || p.structure) + '</span>' +
        '<span class="layout-tag-chip is-muted">' + escHtml(lineLabels[p.lineStyle] || p.lineStyle) + '</span>' +
      '</div>';
    card.onclick = () => {
      recordUndo("切换导图布局：" + p.name);
      doc.layoutId = p.id;
      if (doc.layoutOverrides) delete doc.layoutOverrides.lineStyle;
      hooks.renderAll();
      fitToView(false);
    };
    grid.appendChild(card);
  });
  body.appendChild(grid);
}

function renderPaletteTab(body, doc) {
  const palettes = (MS.PalettePresets && MS.PalettePresets.list) || [];
  const bar = document.createElement("div");
  bar.className = "ins-section";
  bar.innerHTML =
    '<div class="ins-title">精选配色方案（共 ' + palettes.length + ' 款）</div>' +
    '<div style="display:flex;gap:5px;flex-wrap:wrap;">' +
      '<button type="button" class="chip-btn' + (paletteFilterMode === "all" ? " active" : "") + '" data-pm="all">全部配色</button>' +
      '<button type="button" class="chip-btn' + (paletteFilterMode === "light" ? " active" : "") + '" data-pm="light">☀️ 明亮清新</button>' +
      '<button type="button" class="chip-btn' + (paletteFilterMode === "dark" ? " active" : "") + '" data-pm="dark">🌙 暗夜极光</button>' +
    '</div>';
  body.appendChild(bar);
  bar.querySelectorAll("[data-pm]").forEach((b) => {
    b.onclick = () => { paletteFilterMode = b.getAttribute("data-pm"); renderInspector(); };
  });

  const grid = document.createElement("div");
  grid.style.cssText = "display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:8px;";
  palettes.filter((p) => paletteFilterMode === "all" || (paletteFilterMode === "dark" ? p.isDark : !p.isDark)).forEach((p) => {
    const isAct = doc.paletteId === p.id;
    const card = document.createElement("div");
    card.className = "preset-card" + (isAct ? " active" : "");
    const dots = [p.rootFill].concat((p.branchColors || []).slice(0, 4))
      .map((c) => '<span style="width:12px;height:12px;border-radius:999px;background:' + escHtml(c) + ';border:1px solid rgba(15,23,42,0.12);display:inline-block;"></span>')
      .join("");
    card.innerHTML =
      '<div style="padding:7px;border-radius:7px;background:' + escHtml(p.bg) + ';border:1px solid ' + escHtml(p.nodeBorder || "#CBD5E1") + ';display:flex;gap:4px;justify-content:center;margin-bottom:6px;">' + dots + '</div>' +
      '<div style="font-size:12px;font-weight:700;display:flex;justify-content:space-between;align-items:center;"><span>' + escHtml(p.name) + '</span>' + (isAct ? '<span style="color:var(--ms-accent);font-size:10px;">使用中</span>' : '') + '</div>' +
      '<div style="font-size:10.5px;color:var(--ms-text-muted);">' + escHtml(p.category) + '</div>';
    card.onclick = () => {
      recordUndo("应用配色主题：" + p.name);
      doc.paletteId = p.id;
      doc.customBackground = "";
      hooks.renderAll();
    };
    grid.appendChild(card);
  });
  body.appendChild(grid);
}

function renderCanvasTab(body, doc) {
  const pal = MS.PalettePresets.getById(doc.paletteId, state.settings.customPalettes);
  const bgVal = doc.customBackground || pal.bg;
  const gridMode = doc.showGrid === false ? "none" : (doc.gridStyle || "dot");

  const secPrev = document.createElement("div");
  secPrev.className = "ins-section";
  secPrev.id = "cv-preview-section";
  secPrev.innerHTML =
    '<div class="ins-title">画布背景与实景预览</div>' +
    '<div class="canvas-mini-preview" style="background:' + escHtml(bgVal) + ';">' +
      '<div class="canvas-mini-preview-node" style="background:' + escHtml(pal.rootFill) + ';color:' + escHtml(pal.rootText) + ';">中心主题</div>' +
      '<div class="canvas-mini-preview-node" style="background:' + escHtml(pal.nodeFill) + ';color:' + escHtml(pal.nodeText) + ';border:1px solid ' + escHtml((pal.branchColors && pal.branchColors[0]) || "#16A34A") + ';">分支节点</div>' +
    '</div>' +
    '<div style="font-size:11px;color:var(--ms-text-muted);margin-bottom:4px;">画布网格参考</div>' +
    '<div class="grid-mode-pills" id="ins-grid-pills"></div>';
  body.appendChild(secPrev);

  const gp = secPrev.querySelector("#ins-grid-pills");
  [{ id: "dot", label: "圆点" }, { id: "line", label: "方格" }, { id: "cross", label: "十字" }, { id: "none", label: "纯净" }].forEach((m) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "chip-btn" + (gridMode === m.id ? " active" : "");
    b.textContent = m.label;
    b.onclick = () => { recordUndo("更改画布网格"); if (m.id === "none") doc.showGrid = false; else { doc.showGrid = true; doc.gridStyle = m.id; } hooks.renderAll(); };
    gp.appendChild(b);
  });

  const secBg = document.createElement("div");
  secBg.className = "ins-section";
  secBg.id = "cv-bg-section";
  secBg.innerHTML =
    '<div class="ins-title">画布底色定制</div>' +
    '<div style="display:flex;gap:5px;margin-bottom:8px;">' +
      '<button type="button" class="chip-btn' + (cvBgTab === "solid" ? " active" : "") + '" data-cv-tab="solid">清新纯色</button>' +
      '<button type="button" class="chip-btn' + (cvBgTab === "gradient" ? " active" : "") + '" data-cv-tab="gradient">渐变画布</button>' +
    '</div>' +
    '<div id="cv-solid-pane" style="' + (cvBgTab === "solid" ? "" : "display:none;") + 'margin-bottom:8px;">' +
      '<div id="ins-cv-swatches" style="display:flex;flex-wrap:wrap;gap:5px;"></div>' +
    '</div>' +
    '<div id="cv-grad-pane" style="' + (cvBgTab === "gradient" ? "" : "display:none;") + 'margin-bottom:8px;">' +
      '<div id="ins-cv-grads" style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px;"></div>' +
    '</div>' +
    '<div style="display:flex;gap:6px;align-items:center;">' +
      '<label class="color-well-label"><input type="color" id="ins-cv-picker" value="' + escHtml(/^#[0-9a-fA-F]{6}$/.test(bgVal) ? bgVal : "#FFFFFF") + '"/><span>自选背景色</span></label>' +
      '<button type="button" class="chip-btn" id="cv-reset-bg">恢复配色默认</button>' +
    '</div>';
  body.appendChild(secBg);

  secBg.querySelectorAll("[data-cv-tab]").forEach((tb) => {
    tb.onclick = () => { cvBgTab = tb.getAttribute("data-cv-tab"); renderInspector(); };
  });

  const cvSw = secBg.querySelector("#ins-cv-swatches");
  DOPAMINE_FILL_SWATCHES.forEach((s) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "swatch" + (doc.customBackground === s.value ? " active" : "");
    b.setAttribute("data-cv-swatch", s.value);
    b.style.background = s.value; b.title = s.name;
    b.onclick = () => { recordUndo("修改画布底色"); doc.customBackground = s.value; hooks.renderAll(); };
    cvSw.appendChild(b);
  });
  const cvGr = secBg.querySelector("#ins-cv-grads");
  NODE_GRADIENT_PRESETS.forEach((g) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "grad-chip" + (doc.customBackground === g.value ? " active" : "");
    b.setAttribute("data-cv-grad", g.value);
    b.style.cssText = "height:22px;border-radius:6px;border:1px solid rgba(15,23,42,0.12);background:" + g.value + ";";
    b.title = g.name;
    b.onclick = () => { recordUndo("修改渐变画布底色"); doc.customBackground = g.value; hooks.renderAll(); };
    cvGr.appendChild(b);
  });
  secBg.querySelector("#ins-cv-picker").oninput = (e) => { doc.customBackground = e.target.value; hooks.renderAll({ skipInspector: true }); };
  secBg.querySelector("#ins-cv-picker").onchange = () => { recordUndo("自定义画布背景色"); hooks.renderAll(); };
  secBg.querySelector("#cv-reset-bg").onclick = () => { recordUndo("恢复默认画布底色"); doc.customBackground = ""; hooks.renderAll(); };

  const secOrg = document.createElement("div");
  secOrg.className = "ins-section";
  secOrg.innerHTML =
    '<div class="ins-title">导览辅助与快速整理</div>' +
    '<div class="cv-action-grid">' +
      '<button type="button" class="chip-btn" id="cv-act-fit">🎯 居中适配视图</button>' +
      '<button type="button" class="chip-btn" id="cv-act-minimap">' + (doc.showMinimap !== false ? "✅ 缩略小地图开" : "🗺️ 显示小地图") + '</button>' +
      '<button type="button" class="chip-btn" id="cv-act-expand-all">🌿 展开全部节点</button>' +
      '<button type="button" class="chip-btn" id="cv-act-reset-offsets">🧲 清除自由偏移</button>' +
    '</div>';
  body.appendChild(secOrg);
  secOrg.querySelector("#cv-act-fit").onclick = () => fitToView(false);
  secOrg.querySelector("#cv-act-minimap").onclick = () => {
    doc.showMinimap = !(doc.showMinimap !== false);
    state.settings.defaultShowMinimap = doc.showMinimap;
    persistSettings();
    hooks.renderAll();
  };
  secOrg.querySelector("#cv-act-expand-all").onclick = () => {
    recordUndo("展开全部节点");
    const walk = (n) => { n.collapsed = false; (n.children || []).forEach(walk); };
    walk(doc.root);
    hooks.renderAll();
    showToast("已展开整图全部节点");
  };
  secOrg.querySelector("#cv-act-reset-offsets").onclick = () => resetAllOffsets();
}

export function renderInspector() {
  const body = el("inspector-body");
  const doc = activeDoc();
  if (!body || !doc) return;
  document.querySelectorAll(".insp-tab, .ins-tab").forEach((b) => {
    const key = b.getAttribute("data-insp") || b.getAttribute("data-tab") || b.getAttribute("data-ins-tab");
    b.classList.toggle("active", key === state.inspTab);
  });
  body.innerHTML = "";
  if (state.inspTab === "style") renderNodeStyleTab(body, doc);
  else if (state.inspTab === "layout") renderLayoutTab(body, doc);
  else if (state.inspTab === "palette") renderPaletteTab(body, doc);
  else renderCanvasTab(body, doc);
}
