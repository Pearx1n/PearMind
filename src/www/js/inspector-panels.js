/* Inspector Panels Router: Node Style, 54 Layouts Showcase, 64 Whole-Map Themes & Canvas Settings */
import {
  el, state, hooks, activeDoc, recordUndo, persistSettings,
  DOPAMINE_FILL_SWATCHES, NODE_GRADIENT_PRESETS, showToast
} from "./state.js";
import { escHtml } from "./modals-core.js";
import { fitToView } from "./renderer.js";
import { renderNodeStyleTab } from "./inspector-style.js";
import { resetAllOffsets } from "./tree-ops.js";
import { svgIcon } from "./icons-svg.js";

const MS = (window.MS = window.MS || {});

let layoutFilterCat = "全部";
let paletteFilterMode = "all";
let cvBgTab = "solid";
let cvMoreOpen = false;

const CANVAS_FRESH_SWATCHES = [
  { name: "梨想清风", value: "#F4FAF6" },
  { name: "纯净瓷白", value: "#FFFFFF" },
  { name: "薄荷晨露", value: "#EAF5EC" },
  { name: "象牙暖纸", value: "#FAF9F5" },
  { name: "素雅云灰", value: "#F8FAFC" },
  { name: "深森护眼", value: "#0D1912" }
];

function renderLayoutTab(body, doc) {
  const presets = (MS.LayoutPresets && MS.LayoutPresets.list) || [];
  const structLabels = (MS.LayoutPresets && MS.LayoutPresets.STRUCTURE_LABELS) || {};
  const lineLabels = (MS.LayoutPresets && MS.LayoutPresets.LINE_LABELS) || {};
  const curPreset = MS.LayoutPresets.getById(doc.layoutId, state.settings.customLayouts);
  const curLineStyle = (doc.layoutOverrides && doc.layoutOverrides.lineStyle) || curPreset.lineStyle || "bezier";

  const cats = ["全部"];
  presets.forEach((p) => { if (cats.indexOf(p.category) < 0) cats.push(p.category); });

  const hdr = document.createElement("div");
  hdr.className = "insp-section";
  hdr.innerHTML =
    '<div class="insp-title">预设结构与连线模板（共 ' + presets.length + ' 款）</div>' +
    '<div class="insp-subtitle">直观的大图标结构图助您一眼分辨脑图、逻辑、组织与时间轴效果</div>' +
    '<div class="ins-row" style="margin-bottom:10px;">' +
      '<span class="ins-label" style="min-width:58px;">默认连线</span>' +
      '<select id="ins-global-line" class="field-input" style="flex:1;"></select>' +
    '</div>' +
    '<div id="ins-layout-cats" style="display:flex;gap:5px;flex-wrap:wrap;"></div>';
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
  bar.className = "insp-section";
  bar.innerHTML =
    '<div class="insp-title">整图氛围配色方案（共 ' + palettes.length + ' 款）</div>' +
    '<div class="insp-subtitle">点选任一主题色板，将整图全部节点与背景统一切换为该配色（支持 Ctrl+Z 撤销）</div>' +
    '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
      '<button type="button" class="chip-btn' + (paletteFilterMode === "all" ? " active" : "") + '" data-pm="all">全部配色</button>' +
      '<button type="button" class="chip-btn' + (paletteFilterMode === "light" ? " active" : "") + '" data-pm="light">' + svgIcon("sun", 13) + '<span>明亮清新</span></button>' +
      '<button type="button" class="chip-btn' + (paletteFilterMode === "dark" ? " active" : "") + '" data-pm="dark">' + svgIcon("moon", 13) + '<span>暗夜极光</span></button>' +
    '</div>';
  body.appendChild(bar);
  bar.querySelectorAll("[data-pm]").forEach((b) => {
    b.onclick = () => { paletteFilterMode = b.getAttribute("data-pm"); renderInspector(); };
  });

  const grid = document.createElement("div");
  grid.className = "preset-grid";
  palettes.filter((p) => paletteFilterMode === "all" || (paletteFilterMode === "dark" ? p.isDark : !p.isDark)).forEach((p) => {
    const isAct = doc.paletteId === p.id;
    const card = document.createElement("div");
    card.className = "preset-card" + (isAct ? " active" : "");
    card.setAttribute("data-palette-id", p.id);
    const dots = [p.rootFill].concat((p.branchColors || []).slice(0, 4))
      .map((c) => '<span style="width:12px;height:12px;border-radius:999px;background:' + escHtml(c) + ';border:1px solid var(--ms-border);display:inline-block;"></span>')
      .join("");
    card.innerHTML =
      '<div style="padding:7px;border-radius:7px;background:' + escHtml(p.bg) + ';border:1px solid ' + escHtml(p.nodeBorder || "#BBE7C6") + ';display:flex;gap:4px;justify-content:center;margin-bottom:6px;">' + dots + '</div>' +
      '<div style="font-size:12px;font-weight:700;display:flex;justify-content:space-between;align-items:center;"><span>' + escHtml(p.name) + '</span>' + (isAct ? '<span style="color:var(--ms-accent);font-size:10.5px;">使用中</span>' : '') + '</div>' +
      '<div style="font-size:10.5px;color:var(--ms-text-muted);">' + escHtml(p.category) + '</div>';
    card.onclick = () => {
      recordUndo("应用整图配色：" + p.name);
      doc.paletteId = p.id;
      doc.customBackground = "";
      const clearNodeColors = (node) => {
        if (!node) return;
        if (node.style) {
          delete node.style.fill;
          delete node.style.textColor;
          delete node.style.border;
        }
        (node.children || []).forEach(clearNodeColors);
      };
      clearNodeColors(doc.root);
      (doc.summaries || []).forEach((s) => { if (s && s.summaryNode) clearNodeColors(s.summaryNode); });
      hooks.renderAll();
      showToast("已整图应用「" + p.name + "」配色");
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
  secPrev.className = "insp-section";
  secPrev.id = "cv-preview-section";
  secPrev.innerHTML =
    '<div class="insp-title">画布背景与实景预览</div>' +
    '<div class="insp-subtitle">切换点阵、方格或纯净画布，实时观察当前对比度</div>' +
    '<div class="canvas-mini-preview" style="background:' + escHtml(bgVal) + ';">' +
      '<div class="canvas-mini-preview-node" style="background:' + escHtml(pal.rootFill) + ';color:' + escHtml(pal.rootText) + ';">中心主题</div>' +
      '<div class="canvas-mini-preview-node" style="background:' + escHtml(pal.nodeFill) + ';color:' + escHtml(pal.nodeText) + ';border:1px solid ' + escHtml((pal.branchColors && pal.branchColors[0]) || "#16A34A") + ';">分支节点</div>' +
    '</div>' +
    '<div style="font-size:11px;font-weight:600;color:var(--ms-text-muted);margin-bottom:6px;">背景参考网格</div>' +
    '<div class="grid-mode-pills" id="ins-grid-pills"></div>';
  body.appendChild(secPrev);

  const gp = secPrev.querySelector("#ins-grid-pills");
  [{ id: "dot", label: "圆点" }, { id: "line", label: "方格" }, { id: "cross", label: "十字" }, { id: "none", label: "纯净" }].forEach((m) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip-btn" + (gridMode === m.id ? " active" : "");
    b.textContent = m.label;
    b.onclick = () => { recordUndo("更改画布网格"); if (m.id === "none") doc.showGrid = false; else { doc.showGrid = true; doc.gridStyle = m.id; } hooks.renderAll(); };
    gp.appendChild(b);
  });

  const secBg = document.createElement("div");
  secBg.className = "insp-section";
  secBg.id = "cv-bg-section";
  secBg.innerHTML =
    '<div class="insp-title">画布底色定制</div>' +
    '<div class="insp-subtitle">优先推荐 6 款低疲劳阅读底色，亦可展开多巴胺与渐变画布</div>' +
    '<div id="ins-cv-fresh-swatches" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;"></div>' +
    '<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">' +
      '<label class="color-well-label"><input type="color" id="ins-cv-picker" value="' + escHtml(/^#[0-9a-fA-F]{6}$/.test(bgVal) ? bgVal : "#FFFFFF") + '"/><span>自选背景色</span></label>' +
      '<button type="button" class="chip-btn" id="cv-reset-bg">恢复配色默认</button>' +
    '</div>' +
    '<button type="button" class="chip-btn more-colors-toggle" id="cv-more-colors-toggle">' +
      '<span>更多底色（多巴胺 / 渐变画布）</span>' + svgIcon(cvMoreOpen ? "chevronUp" : "chevronDown", 13) +
    '</button>' +
    '<div id="cv-more-colors-panel" class="more-colors-panel" style="display:' + (cvMoreOpen ? "block" : "none") + ';">' +
      '<div style="display:flex;gap:5px;margin-bottom:8px;">' +
        '<button type="button" class="chip-btn' + (cvBgTab === "solid" ? " active" : "") + '" data-cv-tab="solid">清新纯色</button>' +
        '<button type="button" class="chip-btn' + (cvBgTab === "gradient" ? " active" : "") + '" data-cv-tab="gradient">渐变画布</button>' +
      '</div>' +
      '<div id="cv-solid-pane" style="' + (cvBgTab === "solid" ? "" : "display:none;") + '">' +
        '<div id="ins-cv-swatches" style="display:flex;flex-wrap:wrap;gap:6px;"></div>' +
      '</div>' +
      '<div id="cv-grad-pane" style="' + (cvBgTab === "gradient" ? "" : "display:none;") + '">' +
        '<div id="ins-cv-grads" style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;"></div>' +
      '</div>' +
    '</div>';
  body.appendChild(secBg);

  const cvFresh = secBg.querySelector("#ins-cv-fresh-swatches");
  CANVAS_FRESH_SWATCHES.forEach((s) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "swatch" + (doc.customBackground === s.value ? " active" : "");
    b.setAttribute("data-cv-swatch", s.value);
    b.style.background = s.value;
    b.title = s.name;
    b.onclick = () => { recordUndo("修改画布底色"); doc.customBackground = s.value; hooks.renderAll(); };
    cvFresh.appendChild(b);
  });

  secBg.querySelector("#cv-more-colors-toggle").onclick = () => {
    cvMoreOpen = !cvMoreOpen;
    const p = secBg.querySelector("#cv-more-colors-panel");
    if (p) p.style.display = cvMoreOpen ? "block" : "none";
  };

  secBg.querySelectorAll("[data-cv-tab]").forEach((tb) => {
    tb.onclick = () => { cvMoreOpen = true; cvBgTab = tb.getAttribute("data-cv-tab"); renderInspector(); };
  });

  const cvSw = secBg.querySelector("#ins-cv-swatches");
  DOPAMINE_FILL_SWATCHES.forEach((s) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "swatch" + (doc.customBackground === s.value ? " active" : "");
    b.setAttribute("data-cv-swatch", s.value);
    b.style.background = s.value;
    b.title = s.name;
    b.onclick = () => { recordUndo("修改画布底色"); doc.customBackground = s.value; hooks.renderAll(); };
    cvSw.appendChild(b);
  });
  const cvGr = secBg.querySelector("#ins-cv-grads");
  NODE_GRADIENT_PRESETS.forEach((g) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "grad-chip" + (doc.customBackground === g.value ? " active" : "");
    b.setAttribute("data-cv-grad", g.value);
    b.style.background = g.value;
    b.title = g.name;
    b.textContent = g.name;
    b.onclick = () => { recordUndo("修改渐变画布底色"); doc.customBackground = g.value; hooks.renderAll(); };
    cvGr.appendChild(b);
  });
  secBg.querySelector("#ins-cv-picker").oninput = (e) => { doc.customBackground = e.target.value; hooks.renderAll({ skipInspector: true }); };
  secBg.querySelector("#ins-cv-picker").onchange = () => { recordUndo("自定义画布背景色"); hooks.renderAll(); };
  secBg.querySelector("#cv-reset-bg").onclick = () => { recordUndo("恢复默认画布底色"); doc.customBackground = ""; hooks.renderAll(); };

  const secOrg = document.createElement("div");
  secOrg.className = "insp-section";
  secOrg.innerHTML =
    '<div class="insp-title">导览辅助与快速整理</div>' +
    '<div class="insp-subtitle">一键适配画布、开关缩略图或清除手动拖拽偏移</div>' +
    '<div class="cv-action-grid">' +
      '<button type="button" class="chip-btn" id="cv-act-fit">' + svgIcon("fit", 13) + '<span>居中适配视图</span></button>' +
      '<button type="button" class="chip-btn" id="cv-act-minimap">' + svgIcon("map", 13) + '<span>' + (doc.showMinimap !== false ? "缩略图已开启" : "显示小地图") + '</span></button>' +
      '<button type="button" class="chip-btn" id="cv-act-expand-all">' + svgIcon("expand", 13) + '<span>展开全部节点</span></button>' +
      '<button type="button" class="chip-btn" id="cv-act-reset-offsets">' + svgIcon("magnet", 13) + '<span>清除自由偏移</span></button>' +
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
