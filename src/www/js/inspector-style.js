/* Inspector Node Style Panel: Live Font Tryout Popover, Separated Color Sections & Gradient Presets */
import {
  state, hooks, findNodeInDoc, getSelectedNodes, recordUndo,
  DOPAMINE_FILL_SWATCHES, NODE_GRADIENT_PRESETS, TEXT_COLOR_SWATCHES,
  BORDER_COLOR_SWATCHES, parseLinearGradientSpec
} from "./state.js";
import { escHtml } from "./modals-core.js";
import { openLeadIconPickerForSelection } from "./tree-ops.js";

const MS = (window.MS = window.MS || {});
let fillTabMode = "solid";

function patchSelectedStyle(patch, undoLabel) {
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

function previewSvgTextFont(nodeIds, fontSpec) {
  const cssFam = MS.Fonts ? MS.Fonts.resolveCssFamily(fontSpec) : "";
  const previewBox = document.getElementById("ins-live-preview-text");
  if (previewBox) previewBox.style.fontFamily = cssFam;
  nodeIds.forEach((id) => {
    const grp = document.querySelector('#nodes-layer g[data-node-id="' + id + '"]');
    if (grp) {
      grp.querySelectorAll("text.node-title-text").forEach((t) => {
        t.setAttribute("font-family", cssFam);
      });
    }
  });
}

function buildSection(title, contentHtml, sectionId) {
  const sec = document.createElement("div");
  sec.className = "ins-section";
  if (sectionId) sec.id = sectionId;
  const h = document.createElement("div");
  h.className = "ins-title";
  h.textContent = title;
  sec.appendChild(h);
  const wrap = document.createElement("div");
  wrap.innerHTML = contentHtml;
  sec.appendChild(wrap);
  return sec;
}

export function renderNodeStyleTab(body, doc) {
  const selected = getSelectedNodes();
  if (!selected.length) {
    const empty = document.createElement("div");
    empty.className = "ins-empty";
    empty.textContent = "在画布上点选任意节点（支持 Ctrl 多选 / 框选）后，可实时调整字体、多巴胺渐变配色、形状与边框样式。";
    body.appendChild(empty);
    return;
  }

  const primary = selected[0];
  const st = primary.style || {};
  const found = findNodeInDoc(doc, primary.id);
  const depth = found ? found.depth : 1;
  const pal = MS.PalettePresets.getById(doc.paletteId, state.settings.customPalettes);
  const lay = MS.LayoutPresets.getById(doc.layoutId, state.settings.customLayouts);

  if (selected.length > 1) {
    const banner = document.createElement("div");
    banner.className = "batch-banner";
    banner.textContent = "批量编辑模式：已选中 " + selected.length + " 个节点，以下调整将同步应用。";
    body.appendChild(banner);
  }

  const curFontSpec = st.fontFamily || "";
  const curFontSize = Number(st.fontSize) || (depth === 0 ? 18 : depth === 1 ? 14 : 13);
  const curFill = st.fill || (depth === 0 ? pal.rootFill : pal.nodeFill);
  const curText = st.textColor || (depth === 0 ? pal.rootText : pal.nodeText);
  const curBorder = st.border || (depth === 0 ? pal.rootFill : pal.nodeBorder);
  const curShape = st.shape || (depth === 0 ? (lay.rootShape || "pill") : (lay.nodeShape || "rounded"));

  const builtin = (MS.Fonts && MS.Fonts.builtinFonts) || [];
  const sysFonts = (MS.Fonts && MS.Fonts.systemFonts) || [];
  const fontSec = buildSection("实时预览与字体样式",
    '<div class="preview-card" id="st-live-preview" style="background:' + escHtml(curFill) + ';border-color:' + escHtml(curBorder.indexOf("linear-gradient") >= 0 ? "#16A34A" : curBorder) + ';margin-bottom:8px;">' +
      '<div class="preview-title" id="ins-live-preview-text" style="color:' + escHtml(curText) + ';font-size:' + Math.min(24, Math.max(12, curFontSize)) + 'px;font-weight:' + (st.bold ? "700" : (depth === 0 ? "700" : "500")) + ';font-style:' + (st.italic ? "italic" : "normal") + ';font-family:' + escHtml(MS.Fonts ? MS.Fonts.resolveCssFamily(curFontSpec) : "inherit") + ';">' + escHtml(primary.title || "示例主题") + '</div>' +
      '<div class="preview-sub" style="color:' + escHtml(curText) + ';opacity:0.75;">点开字体选择悬停即可试染渲染</div>' +
    '</div>' +
    '<div style="position:relative;margin-bottom:8px;">' +
      '<button type="button" id="st-font-trigger" class="field-input" style="width:100%;display:flex;justify-content:space-between;align-items:center;cursor:pointer;text-align:left;">' +
        '<span>字体：' + escHtml(MS.Fonts ? MS.Fonts.displayName(curFontSpec) : (curFontSpec || "系统默认")) + '</span><span>▾</span>' +
      '</button>' +
      '<div id="st-font-popover" style="display:none;position:relative;margin-top:4px;border:1px solid var(--ms-border);border-radius:10px;background:var(--ms-surface);padding:6px;max-height:175px;overflow-y:auto;">' +
        '<div id="st-font-list" style="display:flex;flex-direction:column;gap:3px;"></div>' +
      '</div>' +
    '</div>' +
    '<div class="font-range-row" style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">' +
      '<span class="ins-label" style="min-width:46px;">字号</span>' +
      '<input type="range" id="st-fsize-range" min="11" max="36" step="1" value="' + curFontSize + '" style="flex:1;accent-color:var(--ms-accent);" />' +
      '<span id="st-fsize-val" style="min-width:34px;text-align:right;font-size:12px;font-weight:700;">' + curFontSize + 'px</span>' +
    '</div>' +
    '<div class="seg-group" style="display:flex;gap:6px;margin-bottom:8px;">' +
      '<button type="button" class="chip-btn' + (st.bold ? " active" : "") + '" id="ins-btn-bold"><strong>B</strong> 加粗</button>' +
      '<button type="button" class="chip-btn' + (st.italic ? " active" : "") + '" id="ins-btn-italic"><em>I</em> 斜体</button>' +
      '<button type="button" class="chip-btn" id="st-reset-color">恢复默认配色</button>' +
    '</div>' +
    '<div style="font-size:11px;color:var(--ms-text-muted);margin-bottom:4px;">节点外框形状</div>' +
    '<div id="ins-shape-grid" style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;"></div>',
    "st-typo-section"
  );
  body.appendChild(fontSec);

  const selIds = selected.map((n) => n.id);
  const fPop = fontSec.querySelector("#st-font-popover");
  const fTrig = fontSec.querySelector("#st-font-trigger");
  const fList = fontSec.querySelector("#st-font-list");
  fTrig.onclick = () => { fPop.style.display = fPop.style.display === "none" ? "block" : "none"; };
  const allFontChoices = builtin.concat(sysFonts.slice(0, 60).map((fn) => ({ id: fn, name: fn, family: fn })));
  allFontChoices.forEach((f) => {
    const fVal = f.id === "default" ? "" : (f.family || f.id);
    const opt = document.createElement("button");
    opt.type = "button";
    opt.className = "chip-btn" + (curFontSpec === fVal ? " active" : "");
    opt.setAttribute("data-font-val", fVal);
    opt.style.cssText = "text-align:left;width:100%;font-family:" + (MS.Fonts ? MS.Fonts.resolveCssFamily(fVal) : "inherit") + ";";
    opt.textContent = f.name;
    opt.onmouseenter = () => previewSvgTextFont(selIds, fVal);
    opt.onclick = () => { fPop.style.display = "none"; patchSelectedStyle({ fontFamily: fVal }, "修改节点字体"); };
    fList.appendChild(opt);
  });
  fList.onmouseleave = () => previewSvgTextFont(selIds, curFontSpec);

  const sizeRange = fontSec.querySelector("#st-fsize-range");
  const sizeVal = fontSec.querySelector("#st-fsize-val");
  let sliderRecorded = false;
  sizeRange.oninput = (e) => {
    const v = Number(e.target.value);
    sizeVal.textContent = v + "px";
    if (!sliderRecorded) { recordUndo("拖动调整字号"); sliderRecorded = true; }
    selected.forEach((n) => { n.style = Object.assign({}, n.style, { fontSize: v }); });
    hooks.renderAll({ skipInspector: true });
  };
  sizeRange.onchange = () => { sliderRecorded = false; hooks.renderAll(); };
  fontSec.querySelector("#ins-btn-bold").onclick = () => patchSelectedStyle({ bold: !st.bold }, "切换粗体");
  fontSec.querySelector("#ins-btn-italic").onclick = () => patchSelectedStyle({ italic: !st.italic }, "切换斜体");
  fontSec.querySelector("#st-reset-color").onclick = () => patchSelectedStyle({ fill: "", textColor: "", border: "", borderWidth: "" }, "重置节点颜色");

  const shapeGrid = fontSec.querySelector("#ins-shape-grid");
  const shapeMap = (MS.LayoutPresets && MS.LayoutPresets.SHAPE_LABELS) || { rounded: "圆角卡片", pill: "胶囊椭圆", sharp: "商务方角", hexagon: "六边形", underline: "极简下划线", borderless: "无边框" };
  Object.keys(shapeMap).forEach((shKey) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip-btn" + (curShape === shKey ? " active" : "");
    b.textContent = shapeMap[shKey];
    b.onclick = () => patchSelectedStyle({ shape: shKey }, "切换节点形状");
    shapeGrid.appendChild(b);
  });

  // Separated Section 1: Fill Color + Gradient Tabs
  const fillHex = /^#[0-9a-fA-F]{6}$/.test(st.fill || "") ? st.fill : "#ECFCCB";
  const parsedGrad = parseLinearGradientSpec(st.fill || "");
  const g1 = parsedGrad ? parsedGrad.c1 : "#84CC16";
  const g2 = parsedGrad ? parsedGrad.c2 : "#14B8A6";
  const fillSec = buildSection("节点填充色（多巴胺纯色 & 流光渐变）",
    '<div style="display:flex;gap:5px;margin-bottom:8px;">' +
      '<button type="button" class="chip-btn' + (fillTabMode === "solid" ? " active" : "") + '" data-fill-tab="solid">多巴胺纯色</button>' +
      '<button type="button" class="chip-btn' + (fillTabMode === "gradient" ? " active" : "") + '" data-fill-tab="gradient">渐变配色</button>' +
    '</div>' +
    '<div id="st-fill-solid-pane" style="' + (fillTabMode === "solid" ? "" : "display:none;") + 'margin-bottom:8px;">' +
      '<div id="ins-fill-swatches" style="display:flex;flex-wrap:wrap;gap:5px;"></div>' +
    '</div>' +
    '<div id="st-fill-grad-pane" style="' + (fillTabMode === "gradient" ? "" : "display:none;") + 'margin-bottom:8px;">' +
      '<div id="ins-fill-grads" style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px;margin-bottom:8px;"></div>' +
      '<div class="grad-composer" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
        '<input type="color" id="ins-grad-c1" value="' + escHtml(g1) + '" title="渐变起色"/>' +
        '<input type="color" id="ins-grad-c2" value="' + escHtml(g2) + '" title="渐变终色"/>' +
        '<button type="button" class="chip-btn" id="ins-grad-apply">应用自定义渐变</button>' +
      '</div>' +
    '</div>' +
    '<div style="display:flex;align-items:center;gap:6px;">' +
      '<label class="color-well-label"><input type="color" id="ins-fill-picker" value="' + escHtml(fillHex) + '"/><span>自选纯色</span></label>' +
      '<button type="button" class="chip-btn" id="ins-fill-clear">恢复填充默认</button>' +
    '</div>',
    "st-fill-section"
  );
  body.appendChild(fillSec);

  fillSec.querySelectorAll("[data-fill-tab]").forEach((tb) => {
    tb.onclick = () => {
      fillTabMode = tb.getAttribute("data-fill-tab");
      fillSec.querySelector("#st-fill-solid-pane").style.display = fillTabMode === "solid" ? "" : "none";
      fillSec.querySelector("#st-fill-grad-pane").style.display = fillTabMode === "gradient" ? "" : "none";
      fillSec.querySelectorAll("[data-fill-tab]").forEach((x) => x.classList.toggle("active", x === tb));
    };
  });

  const fillSwWrap = fillSec.querySelector("#ins-fill-swatches");
  DOPAMINE_FILL_SWATCHES.forEach((c) => {
    const sw = document.createElement("button");
    sw.type = "button"; sw.className = "swatch" + (st.fill === c.value ? " active" : "");
    sw.setAttribute("data-fill-swatch", c.value);
    sw.style.background = c.value; sw.title = c.name;
    sw.onclick = () => patchSelectedStyle({ fill: c.value }, "修改节点填充色");
    fillSwWrap.appendChild(sw);
  });
  const fillGrWrap = fillSec.querySelector("#ins-fill-grads");
  NODE_GRADIENT_PRESETS.forEach((g) => {
    const chip = document.createElement("button");
    chip.type = "button"; chip.className = "grad-chip" + (st.fill === g.value ? " active" : "");
    chip.setAttribute("data-grad-preset", g.value);
    chip.style.cssText = "height:22px;border-radius:6px;border:1px solid rgba(15,23,42,0.12);background:" + g.value + ";cursor:pointer;";
    chip.title = g.name;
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
  fillSec.querySelector("#ins-fill-clear").onclick = () => patchSelectedStyle({ fill: "" }, "清除填充覆盖");

  // Separated Section 2: Text Color
  const textHex = /^#[0-9a-fA-F]{6}$/.test(st.textColor || "") ? st.textColor : "#0F172A";
  const txtSec = buildSection("文字颜色",
    '<div id="ins-text-swatches" style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:7px;"></div>' +
    '<div style="display:flex;gap:6px;align-items:center;">' +
      '<label class="color-well-label"><input type="color" id="ins-text-picker" value="' + escHtml(textHex) + '"/><span>自定义文字色</span></label>' +
      '<button type="button" class="chip-btn" id="ins-text-clear">跟随主题</button>' +
    '</div>',
    "st-text-section"
  );
  body.appendChild(txtSec);
  const txtSw = txtSec.querySelector("#ins-text-swatches");
  TEXT_COLOR_SWATCHES.forEach((col) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "swatch" + (st.textColor === col ? " active" : "");
    b.style.background = col;
    b.onclick = () => patchSelectedStyle({ textColor: col }, "修改文字颜色");
    txtSw.appendChild(b);
  });
  txtSec.querySelector("#ins-text-picker").oninput = (e) => patchSelectedStyle({ textColor: e.target.value });
  txtSec.querySelector("#ins-text-clear").onclick = () => patchSelectedStyle({ textColor: "" }, "重置文字颜色");

  // Separated Section 3: Border Color & Width
  const bdHex = /^#[0-9a-fA-F]{6}$/.test(st.border || "") ? st.border : "#16A34A";
  const bdSec = buildSection("边框颜色与粗细",
    '<div id="ins-border-swatches" style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:7px;"></div>' +
    '<div style="display:flex;gap:6px;align-items:center;margin-bottom:6px;">' +
      '<label class="color-well-label"><input type="color" id="ins-border-picker" value="' + escHtml(bdHex) + '"/><span>自选边框色</span></label>' +
      '<button type="button" class="chip-btn" id="ins-border-none">无边框</button>' +
      '<button type="button" class="chip-btn" id="ins-border-clear">跟随默认</button>' +
    '</div>' +
    '<div style="display:flex;align-items:center;gap:8px;">' +
      '<span class="ins-label" style="min-width:46px;">线宽</span>' +
      '<input type="range" id="ins-border-w" min="1" max="5" step="0.5" value="' + (Number(st.borderWidth) || 1.5) + '" style="flex:1;accent-color:var(--ms-accent);"/>' +
      '<span style="font-size:11.5px;min-width:30px;text-align:right;">' + (Number(st.borderWidth) || 1.5) + 'px</span>' +
    '</div>',
    "st-border-section"
  );
  body.appendChild(bdSec);
  const bdSw = bdSec.querySelector("#ins-border-swatches");
  BORDER_COLOR_SWATCHES.forEach((col) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "swatch" + (st.border === col ? " active" : "");
    b.style.background = col;
    b.onclick = () => patchSelectedStyle({ border: col }, "修改边框颜色");
    bdSw.appendChild(b);
  });
  bdSec.querySelector("#ins-border-picker").oninput = (e) => patchSelectedStyle({ border: e.target.value });
  bdSec.querySelector("#ins-border-none").onclick = () => patchSelectedStyle({ border: "transparent" }, "设为无边框");
  bdSec.querySelector("#ins-border-clear").onclick = () => patchSelectedStyle({ border: "", borderWidth: "" }, "重置边框");
  bdSec.querySelector("#ins-border-w").oninput = (e) => patchSelectedStyle({ borderWidth: Number(e.target.value) });

  // Section 4: Lead Icon + Edge Line + Branch Layout Override
  const lineLabels = (MS.LayoutPresets && MS.LayoutPresets.LINE_LABELS) || { bezier: "曲线", straight: "直线", "elbow-round": "折线", none: "无连线" };
  const structLabels = (MS.LayoutPresets && MS.LayoutPresets.STRUCTURE_LABELS) || {};
  const extraSec = buildSection("图标、连线与子分支结构",
    '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:8px;">' +
      '<span class="ins-label" style="min-width:58px;">前导图标</span>' +
      '<button type="button" class="chip-btn" id="ins-pick-lead-icon">🎨 选择引导图标…</button>' +
    '</div>' +
    '<div class="ins-row" style="margin-bottom:6px;">' +
      '<span class="ins-label" style="min-width:58px;">连线样式</span>' +
      '<select id="ins-edge-style" class="field-input" style="flex:1;"></select>' +
    '</div>' +
    '<div class="ins-row">' +
      '<span class="ins-label" style="min-width:58px;">分支结构</span>' +
      '<select id="ins-branch-layout" class="field-input" style="flex:1;"></select>' +
    '</div>'
  );
  body.appendChild(extraSec);
  extraSec.querySelector("#ins-pick-lead-icon").onclick = () => openLeadIconPickerForSelection();

  const edgeSel = extraSec.querySelector("#ins-edge-style");
  const curEdge = primary.edgeStyle || "";
  edgeSel.appendChild(new Option("跟随画布默认", "", false, curEdge === ""));
  Object.keys(lineLabels).forEach((k) => edgeSel.appendChild(new Option(lineLabels[k], k, false, curEdge === k)));
  edgeSel.onchange = (e) => {
    recordUndo("调整连线样式");
    selected.forEach((n) => { n.edgeStyle = e.target.value; });
    hooks.renderAll();
  };

  const brSel = extraSec.querySelector("#ins-branch-layout");
  const curBr = (primary.layoutOverride && primary.layoutOverride.structure) || "";
  brSel.appendChild(new Option("跟随整图结构", "", false, curBr === ""));
  Object.keys(structLabels).forEach((k) => brSel.appendChild(new Option(structLabels[k], k, false, curBr === k)));
  brSel.onchange = (e) => {
    recordUndo("调整分支结构");
    selected.forEach((n) => { n.layoutOverride = e.target.value ? { structure: e.target.value } : null; });
    hooks.renderAll();
  };
}
