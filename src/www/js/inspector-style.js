/* Keynote Format Inspector — Tab 1: Style (Node Shape, Fill, Border, Themes & Canvas Surface) */
import {
  state, hooks, findNodeInDoc, getSelectedNodes, recordUndo, showToast,
  PEAR_FRESH_SWATCHES, DOPAMINE_FILL_SWATCHES, NODE_GRADIENT_PRESETS,
  parseLinearGradientSpec
} from "./state.js";
import { escHtml } from "./modals-core.js";
import { svgIcon } from "./icons-svg.js";

const MS = (window.MS = window.MS || {});

let fillTabMode = "solid";
let moreColorsOpen = false;
let allPalettesOpen = false;
let paletteFilterMode = "all";
let cvMoreOpen = false;

const CANVAS_CURATED_SWATCHES = [
  { name: "柔光极简", value: "" },
  { name: "纯净纯白", value: "#FFFFFF" },
  { name: "雾光淡灰", value: "#F8F9FB" },
  { name: "象牙暖纸", value: "#FAF8F4" },
  { name: "清新薄荷", value: "#F3FAF6" },
  { name: "深石墨灰", value: "#1C1C1E" }
];

const FEATURED_PALETTE_IDS = [
  "fresh-pear", "azure-breeze", "morandi-sage", "nordic-snow", "midnight-obsidian", "tokyo-night"
];

export function patchSelectedStyle(patch, undoLabel) {
  const nodes = getSelectedNodes();
  if (!nodes.length) return;
  if (undoLabel) recordUndo(undoLabel);
  nodes.forEach((n) => {
    n.style = Object.assign({}, n.style || {});
    Object.keys(patch).forEach((k) => {
      if (patch[k] === undefined || patch[k] === null || patch[k] === "") delete n.style[k];
      else n.style[k] = patch[k];
    });
  });
  hooks.renderAll();
}

export function buildInspSection(title, contentHtml, sectionId) {
  const sec = document.createElement("div");
  sec.className = "insp-section";
  if (sectionId) sec.id = sectionId;
  const h = document.createElement("div");
  h.className = "insp-title";
  h.textContent = title;
  sec.appendChild(h);
  const wrap = document.createElement("div");
  wrap.innerHTML = contentHtml;
  sec.appendChild(wrap);
  return sec;
}

export function renderNodeStyleTab(body, doc, opts) {
  if (opts && opts.expandPalettes) allPalettesOpen = true;
  const selected = getSelectedNodes();
  const pal = MS.PalettePresets.getById(doc.paletteId, state.settings.customPalettes);
  const lay = MS.LayoutPresets.getById(doc.layoutId, state.settings.customLayouts);

  if (selected.length) {
    const primary = selected[0];
    const st = primary.style || {};
    const found = findNodeInDoc(doc, primary.id);
    const depth = found ? found.depth : 1;
    const effectiveFontSpec = st.fontFamily || doc.defaultFontFamily || "";
    const curFontSize = Number(st.fontSize) || (depth === 0 ? 19 : depth === 1 ? 15.5 : 13.5);
    const curFill = st.fill || (depth === 0 ? pal.rootFill : pal.nodeFill);
    const curText = st.textColor || (depth === 0 ? pal.rootText : pal.nodeText);
    const curBorder = st.border || (depth === 0 ? pal.nodeBorder : pal.nodeBorder);
    const curShape = st.shape || (depth === 0 ? (lay.rootShape || "pill") : (lay.nodeShape || "rounded"));

    if (selected.length > 1) {
      const banner = document.createElement("div");
      banner.className = "batch-banner";
      banner.textContent = "已选中 " + selected.length + " 个主题，修改将同步应用";
      body.appendChild(banner);
    }

    // 1. Live Preview & Shape
    const shapeSec = buildInspSection(
      "主题样式与形状",
      '<div class="preview-card" id="st-live-preview" style="background:' + escHtml(curFill) + ';border-color:' + escHtml(String(curBorder).indexOf("linear-gradient") >= 0 ? "#007AFF" : curBorder) + ';">' +
        '<div class="preview-title" id="ins-live-preview-text" style="color:' + escHtml(curText) + ';font-size:' + Math.min(22, Math.max(12, curFontSize)) + 'px;font-weight:' + (st.bold || depth === 0 ? "700" : "600") + ';font-style:' + (st.italic ? "italic" : "normal") + ';font-family:' + escHtml(MS.Fonts ? MS.Fonts.resolveCssFamily(effectiveFontSpec) : "inherit") + ';">' + escHtml(primary.title || "主题预览") + '</div>' +
      '</div>' +
      '<div id="ins-shape-grid" style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;"></div>',
      "st-shape-section"
    );
    body.appendChild(shapeSec);
    const shapeGrid = shapeSec.querySelector("#ins-shape-grid");
    const shapeShort = { rounded: "圆角", pill: "胶囊", sharp: "方角", hexagon: "六边形", underline: "下划线", borderless: "无边框" };
    Object.keys(shapeShort).forEach((shKey) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "chip-btn" + (curShape === shKey ? " active" : "");
      b.style.cssText = "width:100%;padding:0 4px;font-size:11.5px;";
      b.textContent = shapeShort[shKey];
      b.onclick = () => patchSelectedStyle({ shape: shKey }, "切换节点形状");
      shapeGrid.appendChild(b);
    });

    // 2. Fill Color (Curated Circular Swatches + Collapsible Full Library)
    const fillHex = /^#[0-9a-fA-F]{6}$/.test(st.fill || "") ? st.fill : "#FFFFFF";
    const parsedGrad = parseLinearGradientSpec(st.fill || "");
    const g1 = parsedGrad ? parsedGrad.c1 : "#3987F9";
    const g2 = parsedGrad ? parsedGrad.c2 : "#9A60ED";
    const fillSec = buildInspSection(
      "填充颜色",
      '<div id="ins-fresh-fill-swatches" style="display:grid;grid-template-columns:repeat(8,24px);justify-content:space-between;align-items:center;margin-bottom:10px;"></div>' +
      '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
        '<label class="color-well-label"><input type="color" id="ins-fill-picker" value="' + escHtml(fillHex) + '"/><span>自定义</span></label>' +
        '<button type="button" class="chip-btn" id="st-reset-color">恢复默认</button>' +
      '</div>' +
      '<button type="button" class="chip-btn more-colors-toggle" id="st-more-colors-toggle">' +
        '<span>更多色彩与渐变</span>' + svgIcon(moreColorsOpen ? "chevronUp" : "chevronDown", 13) +
      '</button>' +
      '<div id="st-more-colors-panel" class="more-colors-panel" style="display:' + (moreColorsOpen ? "block" : "none") + ';">' +
        '<div class="insp-seg" style="margin-bottom:8px;">' +
          '<button type="button" class="' + (fillTabMode === "solid" ? "active" : "") + '" data-fill-tab="solid">精选纯色</button>' +
          '<button type="button" class="' + (fillTabMode === "gradient" ? "active" : "") + '" data-fill-tab="gradient">流光渐变</button>' +
        '</div>' +
        '<div id="st-fill-solid-pane" style="' + (fillTabMode === "solid" ? "" : "display:none;") + '"><div id="ins-fill-swatches" style="display:flex;flex-wrap:wrap;gap:6px;"></div></div>' +
        '<div id="st-fill-grad-pane" style="' + (fillTabMode === "gradient" ? "" : "display:none;") + '">' +
          '<div id="ins-fill-grads" style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin-bottom:8px;"></div>' +
          '<div class="grad-composer">' +
            '<input type="color" id="ins-grad-c1" value="' + escHtml(g1) + '"/>' +
            '<input type="color" id="ins-grad-c2" value="' + escHtml(g2) + '"/>' +
            '<button type="button" class="chip-btn" id="ins-grad-apply">应用渐变</button>' +
          '</div>' +
        '</div>' +
      '</div>',
      "st-fill-section"
    );
    body.appendChild(fillSec);

    const freshWrap = fillSec.querySelector("#ins-fresh-fill-swatches");
    PEAR_FRESH_SWATCHES.forEach((c) => {
      const sw = document.createElement("button");
      sw.type = "button";
      sw.className = "swatch" + (st.fill === c.value ? " active" : "");
      sw.setAttribute("data-fill-swatch", c.value);
      sw.style.background = c.value;
      sw.title = c.name;
      sw.onclick = () => patchSelectedStyle({ fill: c.value }, "修改节点填充色");
      freshWrap.appendChild(sw);
    });
    fillSec.querySelector("#st-reset-color").onclick = () => patchSelectedStyle({ fill: "", textColor: "", border: "", borderWidth: "" }, "重置节点颜色");
    fillSec.querySelector("#st-more-colors-toggle").onclick = () => {
      moreColorsOpen = !moreColorsOpen;
      fillSec.querySelector("#st-more-colors-panel").style.display = moreColorsOpen ? "block" : "none";
    };
    fillSec.querySelectorAll("[data-fill-tab]").forEach((tb) => {
      tb.onclick = () => {
        fillTabMode = tb.getAttribute("data-fill-tab");
        moreColorsOpen = true;
        fillSec.querySelector("#st-more-colors-panel").style.display = "block";
        fillSec.querySelector("#st-fill-solid-pane").style.display = fillTabMode === "solid" ? "" : "none";
        fillSec.querySelector("#st-fill-grad-pane").style.display = fillTabMode === "gradient" ? "" : "none";
        fillSec.querySelectorAll("[data-fill-tab]").forEach((x) => x.classList.toggle("active", x === tb));
      };
    });
    const fillSwWrap = fillSec.querySelector("#ins-fill-swatches");
    DOPAMINE_FILL_SWATCHES.forEach((c) => {
      const sw = document.createElement("button");
      sw.type = "button";
      sw.className = "swatch" + (st.fill === c.value ? " active" : "");
      sw.setAttribute("data-fill-swatch", c.value);
      sw.style.background = c.value;
      sw.title = c.name;
      sw.onclick = () => patchSelectedStyle({ fill: c.value }, "修改节点填充色");
      fillSwWrap.appendChild(sw);
    });
    const fillGrWrap = fillSec.querySelector("#ins-fill-grads");
    NODE_GRADIENT_PRESETS.forEach((g) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "grad-chip" + (st.fill === g.value ? " active" : "");
      chip.setAttribute("data-grad-preset", g.value);
      chip.style.background = g.value;
      chip.title = g.name;
      chip.textContent = g.name;
      chip.onclick = () => patchSelectedStyle({ fill: g.value, textColor: "#FFFFFF" }, "应用渐变填充");
      fillGrWrap.appendChild(chip);
    });
    fillSec.querySelector("#ins-fill-picker").oninput = (e) => patchSelectedStyle({ fill: e.target.value });
    fillSec.querySelector("#ins-fill-picker").onchange = () => recordUndo("自选节点填充色");
    fillSec.querySelector("#ins-grad-apply").onclick = () => {
      const c1 = fillSec.querySelector("#ins-grad-c1").value;
      const c2 = fillSec.querySelector("#ins-grad-c2").value;
      patchSelectedStyle({ fill: "linear-gradient(135deg, " + c1 + ", " + c2 + ")" }, "应用自定义渐变");
    };

    // 3. Border & Line Width
    const bdHex = /^#[0-9a-fA-F]{6}$/.test(st.border || "") ? st.border : "#007AFF";
    const bdSec = buildInspSection(
      "边框与线宽",
      '<div id="ins-border-swatches" style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:9px;"></div>' +
      '<div style="display:flex;gap:6px;align-items:center;margin-bottom:9px;flex-wrap:wrap;">' +
        '<label class="color-well-label"><input type="color" id="ins-border-picker" value="' + escHtml(bdHex) + '"/><span>自定义</span></label>' +
        '<button type="button" class="chip-btn" id="ins-border-none">无边框</button>' +
        '<button type="button" class="chip-btn" id="ins-border-clear">默认</button>' +
      '</div>' +
      '<div style="display:flex;align-items:center;gap:8px;">' +
        '<span class="ins-label" style="min-width:36px;">线宽</span>' +
        '<input type="range" id="ins-border-w" class="ms-range" min="1" max="4.5" step="0.5" value="' + (Number(st.borderWidth) || 1.5) + '" style="flex:1;"/>' +
        '<span style="font-size:12px;min-width:34px;text-align:right;font-weight:600;">' + (Number(st.borderWidth) || 1.5) + 'px</span>' +
      '</div>',
      "st-border-section"
    );
    body.appendChild(bdSec);
    const bdSw = bdSec.querySelector("#ins-border-swatches");
    PEAR_FRESH_SWATCHES.slice(0, 6).forEach((colObj) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "swatch" + (st.border === colObj.value ? " active" : "");
      b.style.background = colObj.value;
      b.title = colObj.name;
      b.onclick = () => patchSelectedStyle({ border: colObj.value }, "修改边框颜色");
      bdSw.appendChild(b);
    });
    bdSec.querySelector("#ins-border-picker").oninput = (e) => patchSelectedStyle({ border: e.target.value });
    bdSec.querySelector("#ins-border-picker").onchange = (e) => patchSelectedStyle({ border: e.target.value }, "自定义边框颜色");
    bdSec.querySelector("#ins-border-none").onclick = () => patchSelectedStyle({ border: "transparent" }, "设为无边框");
    bdSec.querySelector("#ins-border-clear").onclick = () => patchSelectedStyle({ border: "", borderWidth: "" }, "重置边框");
    bdSec.querySelector("#ins-border-w").oninput = (e) => patchSelectedStyle({ borderWidth: Number(e.target.value) });
    bdSec.querySelector("#ins-border-w").onchange = (e) => patchSelectedStyle({ borderWidth: Number(e.target.value) }, "调整边框线宽");
  }

  // 4. Whole-Map Color Theme (Curated 6 + Collapsible Full 65 Palettes)
  const allPalettes = (MS.PalettePresets && MS.PalettePresets.list) || [];
  const palSec = buildInspSection(
    "导图配色方案（" + allPalettes.length + " 款）",
    '<div class="preset-grid" id="ins-featured-palettes"></div>' +
    '<button type="button" class="chip-btn more-colors-toggle" id="st-all-pal-toggle">' +
      '<span>' + (allPalettesOpen ? "收起完整配色库" : ("展开全部 " + allPalettes.length + " 款配色")) + '</span>' +
      svgIcon(allPalettesOpen ? "chevronUp" : "chevronDown", 13) +
    '</button>' +
    '<div id="st-all-pal-panel" style="display:' + (allPalettesOpen ? "block" : "none") + ';margin-top:8px;">' +
      '<div class="insp-seg" style="margin-bottom:8px;">' +
        '<button type="button" class="' + (paletteFilterMode === "all" ? "active" : "") + '" data-pm="all">全部</button>' +
        '<button type="button" class="' + (paletteFilterMode === "light" ? "active" : "") + '" data-pm="light">明亮</button>' +
        '<button type="button" class="' + (paletteFilterMode === "dark" ? "active" : "") + '" data-pm="dark">暗夜</button>' +
      '</div>' +
      '<div class="preset-grid" id="ins-all-palettes"></div>' +
    '</div>',
    "st-palette-section"
  );
  body.appendChild(palSec);

  const applyPaletteCard = (p) => {
    recordUndo("应用整图配色：" + p.name);
    doc.paletteId = p.id;
    doc.customBackground = "";
    const clearNodeColors = (node) => {
      if (!node) return;
      if (node.style) { delete node.style.fill; delete node.style.textColor; delete node.style.border; }
      (node.children || []).forEach(clearNodeColors);
    };
    clearNodeColors(doc.root);
    (doc.summaries || []).forEach((s) => { if (s && s.summaryNode) clearNodeColors(s.summaryNode); });
    hooks.renderAll();
    showToast("已应用「" + p.name + "」配色");
  };

  const makePalCard = (p) => {
    const isAct = doc.paletteId === p.id;
    const card = document.createElement("div");
    card.className = "preset-card" + (isAct ? " active" : "");
    card.setAttribute("data-palette-id", p.id);
    const dots = (p.branchColors || []).slice(0, 5)
      .map((c) => '<span style="width:11px;height:11px;border-radius:50%;background:' + escHtml(c) + ';display:inline-block;"></span>')
      .join("");
    card.innerHTML =
      '<div style="padding:6px;border-radius:7px;background:' + escHtml(p.bg) + ';border:1px solid var(--ms-border);display:flex;gap:4px;justify-content:center;margin-bottom:5px;">' + dots + '</div>' +
      '<div style="font-size:11.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + escHtml(p.name) + '</div>';
    card.onclick = () => applyPaletteCard(p);
    return card;
  };

  const featGrid = palSec.querySelector("#ins-featured-palettes");
  FEATURED_PALETTE_IDS.forEach((pid) => {
    const p = allPalettes.find((x) => x.id === pid);
    if (p) featGrid.appendChild(makePalCard(p));
  });

  const renderAllPals = () => {
    const fullGrid = palSec.querySelector("#ins-all-palettes");
    if (!fullGrid) return;
    fullGrid.innerHTML = "";
    allPalettes.filter((p) => paletteFilterMode === "all" || (paletteFilterMode === "dark" ? p.isDark : !p.isDark))
      .forEach((p) => fullGrid.appendChild(makePalCard(p)));
  };
  if (allPalettesOpen) renderAllPals();

  const palToggleBtn = palSec.querySelector("#st-all-pal-toggle");
  palToggleBtn.onclick = () => {
    allPalettesOpen = !allPalettesOpen;
    palSec.querySelector("#st-all-pal-panel").style.display = allPalettesOpen ? "block" : "none";
    palToggleBtn.innerHTML = '<span>' + (allPalettesOpen ? "收起完整配色库" : ("展开全部 " + allPalettes.length + " 款配色")) + '</span>' + svgIcon(allPalettesOpen ? "chevronUp" : "chevronDown", 13);
    if (allPalettesOpen) renderAllPals();
  };
  palSec.querySelectorAll("[data-pm]").forEach((b) => {
    b.onclick = () => {
      paletteFilterMode = b.getAttribute("data-pm");
      palSec.querySelectorAll("[data-pm]").forEach((x) => x.classList.toggle("active", x === b));
      renderAllPals();
    };
  });

  // 5. Canvas Background & Dot Grid (Preserves #cv-preview-section, #cv-bg-section, #cv-reset-bg)
  const bgVal = doc.customBackground || pal.bg;
  const gridMode = doc.showGrid === false ? "none" : (doc.gridStyle || "dot");
  const cvSec = buildInspSection(
    "画布背景与点阵",
    '<div id="cv-preview-section">' +
      '<div class="insp-seg" style="margin-bottom:8px;">' +
        '<button type="button" id="cv-mode-ambient" class="' + (!doc.pureWhiteCanvas && !doc.customBackground ? "active" : "") + '">柔光环境</button>' +
        '<button type="button" id="cv-mode-pure" class="' + (doc.pureWhiteCanvas && !doc.customBackground ? "active" : "") + '">纯白画布</button>' +
      '</div>' +
      '<div class="grid-mode-pills" id="ins-grid-pills" style="margin-bottom:10px;"></div>' +
    '</div>' +
    '<div id="cv-bg-section">' +
      '<div id="ins-cv-fresh-swatches" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:9px;"></div>' +
      '<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">' +
        '<label class="color-well-label"><input type="color" id="ins-cv-picker" value="' + escHtml(/^#[0-9a-fA-F]{6}$/.test(bgVal) ? bgVal : "#F8F9FB") + '"/><span>自定义</span></label>' +
        '<button type="button" class="chip-btn" id="cv-reset-bg">恢复默认</button>' +
      '</div>' +
      '<button type="button" class="chip-btn more-colors-toggle" id="cv-more-colors-toggle">' +
        '<span>更多渐变画布</span>' + svgIcon(cvMoreOpen ? "chevronUp" : "chevronDown", 13) +
      '</button>' +
      '<div id="cv-more-colors-panel" class="more-colors-panel" style="display:' + (cvMoreOpen ? "block" : "none") + ';">' +
        '<div id="ins-cv-grads" style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;"></div>' +
      '</div>' +
    '</div>',
    "st-canvas-section"
  );
  body.appendChild(cvSec);

  cvSec.querySelector("#cv-mode-ambient").onclick = () => { recordUndo("切换柔光画布"); doc.pureWhiteCanvas = false; doc.customBackground = ""; hooks.renderAll(); };
  cvSec.querySelector("#cv-mode-pure").onclick = () => { recordUndo("切换纯白画布"); doc.pureWhiteCanvas = true; doc.customBackground = ""; hooks.renderAll(); };

  const gp = cvSec.querySelector("#ins-grid-pills");
  [{ id: "dot", label: "点阵" }, { id: "line", label: "方格" }, { id: "cross", label: "十字" }, { id: "none", label: "无网" }].forEach((m) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip-btn" + (gridMode === m.id ? " active" : "");
    b.style.padding = "0 4px";
    b.textContent = m.label;
    b.onclick = () => { recordUndo("更改画布网格"); if (m.id === "none") doc.showGrid = false; else { doc.showGrid = true; doc.gridStyle = m.id; } hooks.renderAll(); };
    gp.appendChild(b);
  });

  const cvFresh = cvSec.querySelector("#ins-cv-fresh-swatches");
  CANVAS_CURATED_SWATCHES.forEach((s) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "swatch" + ((s.value === "" && !doc.customBackground && !doc.pureWhiteCanvas) || (s.value && doc.customBackground === s.value) ? " active" : "");
    b.style.background = s.value || "radial-gradient(circle at 25% 25%, #DCEBFF, #F8F9FB 55%, #FDEBD6)";
    b.title = s.name;
    b.onclick = () => { recordUndo("修改画布底色"); doc.pureWhiteCanvas = false; doc.customBackground = s.value; hooks.renderAll(); };
    cvFresh.appendChild(b);
  });
  cvSec.querySelector("#cv-more-colors-toggle").onclick = () => {
    cvMoreOpen = !cvMoreOpen;
    cvSec.querySelector("#cv-more-colors-panel").style.display = cvMoreOpen ? "block" : "none";
  };
  const cvGr = cvSec.querySelector("#ins-cv-grads");
  NODE_GRADIENT_PRESETS.slice(0, 9).forEach((g) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "grad-chip" + (doc.customBackground === g.value ? " active" : "");
    b.style.background = g.value;
    b.title = g.name;
    b.textContent = g.name;
    b.onclick = () => { recordUndo("修改渐变画布底色"); doc.pureWhiteCanvas = false; doc.customBackground = g.value; hooks.renderAll(); };
    cvGr.appendChild(b);
  });
  cvSec.querySelector("#ins-cv-picker").oninput = (e) => { doc.pureWhiteCanvas = false; doc.customBackground = e.target.value; hooks.renderAll({ skipInspector: true }); };
  cvSec.querySelector("#ins-cv-picker").onchange = () => { recordUndo("自定义画布背景色"); hooks.renderAll(); };
  cvSec.querySelector("#cv-reset-bg").onclick = () => { recordUndo("恢复默认画布底色"); doc.pureWhiteCanvas = false; doc.customBackground = ""; hooks.renderAll(); };
}
