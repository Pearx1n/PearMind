/* Keynote 3-Tab Format Inspector Router: 样式 (Style) | 文本 (Text) | 布局 (Layout) */
import {
  el, state, hooks, activeDoc, findNodeInDoc, getSelectedNodes,
  recordUndo, persistSettings, showToast, PEAR_FRESH_SWATCHES
} from "./state.js";
import { escHtml } from "./modals-core.js";
import { fitToView } from "./renderer.js";
import { renderNodeStyleTab, patchSelectedStyle, buildInspSection } from "./inspector-style.js";
import { resetAllOffsets, openLeadIconPickerForSelection } from "./tree-ops.js";
import { svgIcon } from "./icons-svg.js";

const MS = (window.MS = window.MS || {});
let layoutFilterCat = "全部";

function previewSvgTextFont(nodeIds, fontSpec) {
  const cssFam = MS.Fonts ? MS.Fonts.resolveCssFamily(fontSpec) : "";
  const previewBox = document.getElementById("ins-live-preview-text");
  if (previewBox) previewBox.style.fontFamily = cssFam;
  nodeIds.forEach((id) => {
    const grp = document.querySelector('#nodes-layer g[data-node-id="' + id + '"]');
    if (grp) {
      grp.querySelectorAll("text.node-title-text").forEach((t) => {
        t.setAttribute("font-family", cssFam);
        t.style.fontFamily = cssFam;
      });
    }
  });
}

function renderTextTab(body, doc) {
  const selected = getSelectedNodes();
  if (!selected.length) {
    const empty = document.createElement("div");
    empty.className = "ins-empty";
    empty.textContent = "在画布上点选任意主题后，可调整文字内容、字体、字号、字重、对齐与颜色。";
    body.appendChild(empty);
    return;
  }

  const primary = selected[0];
  const st = primary.style || {};
  const found = findNodeInDoc(doc, primary.id);
  const depth = found ? found.depth : 1;
  const curFontSpec = st.fontFamily || "";
  const effectiveFontSpec = st.fontFamily || doc.defaultFontFamily || "";
  const curFontSize = Number(st.fontSize) || (depth === 0 ? 19 : depth === 1 ? 15.5 : 13.5);
  const curAlign = st.textAlign || "left";
  const textHex = /^#[0-9a-fA-F]{6}$/.test(st.textColor || "") ? st.textColor : "#1D1D1F";
  const selIds = selected.map((n) => n.id);
  const allFontChoices = (MS.Fonts && MS.Fonts.getAllChoices) ? MS.Fonts.getAllChoices() : ((MS.Fonts && MS.Fonts.builtinFonts) || []);

  // 1. Live Topic Text Editor
  const titleSec = buildInspSection(
    "主题文字",
    '<textarea id="ins-node-title-inp" class="ctrl-textarea" rows="2" style="min-height:56px;" placeholder="输入主题内容...">' + escHtml(primary.title || "") + '</textarea>',
    "st-title-section"
  );
  body.appendChild(titleSec);
  const titleInp = titleSec.querySelector("#ins-node-title-inp");
  let titleUndoDone = false;
  titleInp.oninput = (e) => {
    const val = MS.Sanitize ? MS.Sanitize.stripTags(e.target.value) : e.target.value;
    if (!titleUndoDone) { recordUndo("修改主题文字"); titleUndoDone = true; }
    primary.title = val || "未命名主题";
    hooks.renderAll({ skipInspector: true });
  };
  titleInp.onblur = () => { titleUndoDone = false; };

  // 2. Typography: Font Picker, Size Slider + Numeric Input, Weight & Alignment
  const typoSec = buildInspSection(
    "字体与排版",
    '<div style="position:relative;margin-bottom:10px;">' +
      '<button type="button" id="st-font-trigger" class="field-input" style="width:100%;display:flex;justify-content:space-between;align-items:center;cursor:pointer;text-align:left;">' +
        '<span>' + escHtml(MS.Fonts ? MS.Fonts.displayName(effectiveFontSpec) : (effectiveFontSpec || "系统默认字体")) + '</span>' +
        svgIcon("chevronDown", 13) +
      '</button>' +
      '<div id="st-font-popover" class="font-picker-popover">' +
        '<div style="padding:8px;border-bottom:1px solid var(--ms-border);background:var(--ms-surface-2);">' +
          '<input type="text" id="st-font-search" class="ctrl-input" style="width:100%;height:30px;" placeholder="筛选内置或本机字体..." />' +
        '</div>' +
        '<div id="st-font-list" style="overflow-y:auto;padding:6px;display:flex;flex-direction:column;gap:3px;max-height:220px;"></div>' +
      '</div>' +
    '</div>' +
    '<div class="font-range-row">' +
      '<span class="ins-label" style="min-width:34px;">字号</span>' +
      '<input type="range" id="st-fsize-range" class="ms-range" min="11" max="42" step="1" value="' + Math.round(curFontSize) + '" style="flex:1;" />' +
      '<input type="number" id="st-fsize-num" class="ctrl-input" min="11" max="42" value="' + Math.round(curFontSize) + '" style="width:54px;height:28px;padding:0 6px;text-align:center;" />' +
    '</div>' +
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px;">' +
      '<div class="insp-seg">' +
        '<button type="button" id="ins-btn-bold" class="' + (st.bold ? "active" : "") + '" title="加粗"><strong>B</strong></button>' +
        '<button type="button" id="ins-btn-italic" class="' + (st.italic ? "active" : "") + '" title="斜体"><em>I</em></button>' +
      '</div>' +
      '<div class="insp-seg">' +
        '<button type="button" data-align="left" class="' + (curAlign === "left" ? "active" : "") + '" title="左对齐">' + svgIcon("alignLeft", 14) + '</button>' +
        '<button type="button" data-align="center" class="' + (curAlign === "center" ? "active" : "") + '" title="居中对齐">' + svgIcon("alignCenter", 14) + '</button>' +
        '<button type="button" data-align="right" class="' + (curAlign === "right" ? "active" : "") + '" title="右对齐">' + svgIcon("alignRight", 14) + '</button>' +
      '</div>' +
    '</div>',
    "st-typo-section"
  );
  body.appendChild(typoSec);

  const fPop = typoSec.querySelector("#st-font-popover");
  if (fPop) fPop.addEventListener("pointerdown", (e) => e.stopPropagation());
  const fTrig = typoSec.querySelector("#st-font-trigger");
  const fList = typoSec.querySelector("#st-font-list");
  const fSearch = typoSec.querySelector("#st-font-search");
  let committedFont = false;

  const renderFontOptions = (q) => {
    const query = String(q || "").trim().toLowerCase();
    fList.innerHTML = "";
    allFontChoices.filter((f) => !query || f.name.toLowerCase().indexOf(query) >= 0).forEach((f) => {
      const fVal = f.id === "default" ? "" : (f.family || f.id);
      const opt = document.createElement("button");
      opt.type = "button";
      opt.className = "chip-btn" + (curFontSpec === fVal ? " active" : "");
      opt.setAttribute("data-font-val", fVal);
      opt.style.cssText = "justify-content:flex-start;width:100%;font-family:" + (MS.Fonts ? MS.Fonts.resolveCssFamily(fVal) : "inherit") + ";";
      opt.textContent = f.name;
      opt.onmouseenter = () => previewSvgTextFont(selIds, fVal);
      opt.onclick = (e) => {
        e.stopPropagation();
        committedFont = true;
        fPop.classList.remove("open");
        patchSelectedStyle({ fontFamily: fVal }, "修改节点字体");
      };
      fList.appendChild(opt);
    });
  };
  renderFontOptions("");
  if (fSearch) fSearch.oninput = (e) => renderFontOptions(e.target.value);
  fTrig.onclick = (e) => {
    e.stopPropagation();
    committedFont = false;
    const isOpen = fPop.classList.toggle("open");
    if (isOpen) {
      const r = fTrig.getBoundingClientRect();
      fPop.style.left = Math.max(8, Math.min(window.innerWidth - 280, Math.round(r.left))) + "px";
      fPop.style.top = Math.min(window.innerHeight - 300, Math.round(r.bottom + 6)) + "px";
    }
  };
  fList.onmouseleave = () => { if (!committedFont) previewSvgTextFont(selIds, effectiveFontSpec); };

  const sizeRange = typoSec.querySelector("#st-fsize-range");
  const sizeNum = typoSec.querySelector("#st-fsize-num");
  let sliderUndo = false;
  const applyFontSizeLive = (rawVal, finalize) => {
    const v = Math.max(11, Math.min(42, Number(rawVal) || 14));
    sizeRange.value = String(v);
    sizeNum.value = String(v);
    if (!sliderUndo) { recordUndo("调整字号"); sliderUndo = true; }
    selected.forEach((n) => { n.style = Object.assign({}, n.style, { fontSize: v }); });
    hooks.renderAll({ skipInspector: !finalize });
    if (finalize) sliderUndo = false;
  };
  sizeRange.oninput = (e) => applyFontSizeLive(e.target.value, false);
  sizeRange.onchange = (e) => applyFontSizeLive(e.target.value, true);
  sizeNum.onchange = (e) => applyFontSizeLive(e.target.value, true);

  typoSec.querySelector("#ins-btn-bold").onclick = () => patchSelectedStyle({ bold: !st.bold }, "切换粗体");
  typoSec.querySelector("#ins-btn-italic").onclick = () => patchSelectedStyle({ italic: !st.italic }, "切换斜体");
  typoSec.querySelectorAll("[data-align]").forEach((b) => {
    b.onclick = () => patchSelectedStyle({ textAlign: b.getAttribute("data-align") }, "调整文字对齐");
  });

  // 3. Text Color
  const txtSec = buildInspSection(
    "文字颜色",
    '<div id="ins-text-swatches" style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:9px;"></div>' +
    '<div style="display:flex;gap:6px;align-items:center;">' +
      '<label class="color-well-label"><input type="color" id="ins-text-picker" value="' + escHtml(textHex) + '"/><span>自定义</span></label>' +
      '<button type="button" class="chip-btn" id="ins-text-clear">跟随主题</button>' +
    '</div>',
    "st-text-section"
  );
  body.appendChild(txtSec);
  const txtSw = txtSec.querySelector("#ins-text-swatches");
  PEAR_FRESH_SWATCHES.forEach((colObj) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "swatch" + (st.textColor === colObj.value ? " active" : "");
    b.style.background = colObj.value;
    b.title = colObj.name;
    b.onclick = () => patchSelectedStyle({ textColor: colObj.value }, "修改文字颜色");
    txtSw.appendChild(b);
  });
  txtSec.querySelector("#ins-text-picker").oninput = (e) => patchSelectedStyle({ textColor: e.target.value });
  txtSec.querySelector("#ins-text-picker").onchange = (e) => patchSelectedStyle({ textColor: e.target.value }, "自定义文字颜色");
  txtSec.querySelector("#ins-text-clear").onclick = () => patchSelectedStyle({ textColor: "" }, "重置文字颜色");

  // 4. Icons & Brand Root Pear Toggle
  const rootIconOn = doc.showRootIcon !== false;
  const icoSec = buildInspSection(
    "节点与品牌图标",
    '<div class="field-row">' +
      '<label for="ins-root-pear-toggle">中心主题显示梨子图标</label>' +
      '<input type="checkbox" id="ins-root-pear-toggle" ' + (rootIconOn ? "checked" : "") + '/>' +
    '</div>' +
    '<div class="field-row" style="margin-bottom:0;">' +
      '<label>自定义前置图标</label>' +
      '<button type="button" class="chip-btn" id="ins-pick-lead-icon">' + svgIcon("sparkles", 13) + '<span>选择图标…</span></button>' +
    '</div>',
    "st-icon-section"
  );
  body.appendChild(icoSec);
  icoSec.querySelector("#ins-root-pear-toggle").onchange = (e) => {
    recordUndo("切换中心主题图标");
    doc.showRootIcon = e.target.checked;
    hooks.renderAll();
  };
  icoSec.querySelector("#ins-pick-lead-icon").onclick = () => openLeadIconPickerForSelection();
}

function renderLayoutTab(body, doc) {
  const presets = (MS.LayoutPresets && MS.LayoutPresets.list) || [];
  const structLabels = (MS.LayoutPresets && MS.LayoutPresets.STRUCTURE_LABELS) || {};
  const lineLabels = (MS.LayoutPresets && MS.LayoutPresets.LINE_LABELS) || {};
  const curPreset = MS.LayoutPresets.getById(doc.layoutId, state.settings.customLayouts);
  const ov = doc.layoutOverrides || {};
  const curLineStyle = ov.lineStyle || curPreset.lineStyle || "bezier";
  const curHGap = ov.hGap != null ? Number(ov.hGap) : (curPreset.hGap != null ? Number(curPreset.hGap) : 56);
  const curVGap = ov.vGap != null ? Number(ov.vGap) : (curPreset.vGap != null ? Number(curPreset.vGap) : 18);
  const selected = getSelectedNodes();
  const primary = selected[0];

  // 1. Spacing & Connection Style
  const spSec = buildInspSection(
    "间距与连接线",
    '<div class="font-range-row">' +
      '<span class="ins-label" style="min-width:56px;">水平间距</span>' +
      '<input type="range" id="lay-hgap" class="ms-range" min="24" max="110" step="2" value="' + curHGap + '" style="flex:1;"/>' +
      '<span id="lay-hgap-val" style="min-width:34px;text-align:right;font-size:12px;font-weight:600;">' + curHGap + '</span>' +
    '</div>' +
    '<div class="font-range-row" style="margin-bottom:10px;">' +
      '<span class="ins-label" style="min-width:56px;">垂直间距</span>' +
      '<input type="range" id="lay-vgap" class="ms-range" min="8" max="48" step="2" value="' + curVGap + '" style="flex:1;"/>' +
      '<span id="lay-vgap-val" style="min-width:34px;text-align:right;font-size:12px;font-weight:600;">' + curVGap + '</span>' +
    '</div>' +
    '<div class="ins-row"><span class="ins-label" style="min-width:56px;">连接线</span><select id="ins-global-line" class="field-input" style="flex:1;"></select></div>' +
    (primary ? '<div class="ins-row" style="margin-bottom:0;"><span class="ins-label" style="min-width:56px;">分支结构</span><select id="ins-branch-layout" class="field-input" style="flex:1;"></select></div>' : ''),
    "lay-spacing-section"
  );
  body.appendChild(spSec);

  let gapUndo = false;
  const updateGap = (key, val, valEl, done) => {
    const n = Number(val);
    if (valEl) valEl.textContent = String(n);
    if (!gapUndo) { recordUndo("调整导图间距"); gapUndo = true; }
    doc.layoutOverrides = Object.assign({}, doc.layoutOverrides || {}, { [key]: n });
    hooks.renderAll({ skipInspector: !done });
    if (done) gapUndo = false;
  };
  const hInp = spSec.querySelector("#lay-hgap"), hVal = spSec.querySelector("#lay-hgap-val");
  hInp.oninput = (e) => updateGap("hGap", e.target.value, hVal, false);
  hInp.onchange = (e) => updateGap("hGap", e.target.value, hVal, true);
  const vInp = spSec.querySelector("#lay-vgap"), vVal = spSec.querySelector("#lay-vgap-val");
  vInp.oninput = (e) => updateGap("vGap", e.target.value, vVal, false);
  vInp.onchange = (e) => updateGap("vGap", e.target.value, vVal, true);

  const lineSel = spSec.querySelector("#ins-global-line");
  Object.keys(lineLabels).forEach((k) => lineSel.appendChild(new Option(lineLabels[k], k, false, curLineStyle === k)));
  lineSel.onchange = (e) => {
    recordUndo("更改全局连线样式");
    doc.layoutOverrides = Object.assign({}, doc.layoutOverrides || {}, { lineStyle: e.target.value });
    hooks.renderAll();
  };
  const brSel = spSec.querySelector("#ins-branch-layout");
  if (brSel && primary) {
    const curBr = (primary.layoutOverride && primary.layoutOverride.structure) || "";
    brSel.appendChild(new Option("跟随整图结构", "", false, curBr === ""));
    Object.keys(structLabels).forEach((k) => brSel.appendChild(new Option(structLabels[k], k, false, curBr === k)));
    brSel.onchange = (e) => {
      recordUndo("调整分支结构");
      selected.forEach((n) => { n.layoutOverride = e.target.value ? { structure: e.target.value } : null; });
      hooks.renderAll();
    };
  }

  // 2. 54 Visual Layout Presets
  const cats = ["全部"];
  presets.forEach((p) => { if (cats.indexOf(p.category) < 0) cats.push(p.category); });
  const laySec = buildInspSection(
    "导图结构布局（" + presets.length + " 款）",
    '<div id="ins-layout-cats" style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:8px;"></div>' +
    '<div class="preset-grid" id="ins-layout-grid"></div>',
    "lay-presets-section"
  );
  body.appendChild(laySec);

  const catWrap = laySec.querySelector("#ins-layout-cats");
  cats.forEach((c) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip-btn" + (layoutFilterCat === c ? " active" : "");
    b.textContent = c;
    b.onclick = () => { layoutFilterCat = c; renderInspector(); };
    catWrap.appendChild(b);
  });

  const grid = laySec.querySelector("#ins-layout-grid");
  presets.filter((p) => layoutFilterCat === "全部" || p.category === layoutFilterCat).forEach((p) => {
    const isAct = doc.layoutId === p.id;
    const card = document.createElement("div");
    card.className = "preset-card layout-preset-card" + (isAct ? " active" : "");
    card.innerHTML =
      '<div class="layout-thumb-box">' +
        (MS.LayoutPresets.renderPreviewSvg ? MS.LayoutPresets.renderPreviewSvg(p) : "") +
        (isAct ? '<span class="layout-active-badge">当前</span>' : "") +
      '</div>' +
      '<div class="layout-card-title">' + escHtml(p.name) + '</div>';
    card.onclick = () => {
      recordUndo("切换导图布局：" + p.name);
      doc.layoutId = p.id;
      if (doc.layoutOverrides) delete doc.layoutOverrides.lineStyle;
      hooks.renderAll();
      fitToView(false);
    };
    grid.appendChild(card);
  });

  // 3. Quick Organize Actions
  const orgSec = buildInspSection(
    "导览与整理",
    '<div class="cv-action-grid">' +
      '<button type="button" class="chip-btn" id="cv-act-fit">' + svgIcon("fit", 13) + '<span>适应画布</span></button>' +
      '<button type="button" class="chip-btn" id="cv-act-minimap">' + svgIcon("map", 13) + '<span>' + (state.showMinimap ? "隐藏小地图" : "显示小地图") + '</span></button>' +
      '<button type="button" class="chip-btn" id="cv-act-expand-all">' + svgIcon("expand", 13) + '<span>展开全部</span></button>' +
      '<button type="button" class="chip-btn" id="cv-act-reset-offsets">' + svgIcon("magnet", 13) + '<span>清除偏移</span></button>' +
    '</div>',
    "lay-organize-section"
  );
  body.appendChild(orgSec);
  orgSec.querySelector("#cv-act-fit").onclick = () => fitToView(false);
  orgSec.querySelector("#cv-act-minimap").onclick = () => {
    state.showMinimap = !state.showMinimap;
    doc.showMinimap = state.showMinimap;
    state.settings.defaultShowMinimap = state.showMinimap;
    persistSettings();
    hooks.renderAll();
  };
  orgSec.querySelector("#cv-act-expand-all").onclick = () => {
    recordUndo("展开全部节点");
    const walk = (n) => { n.collapsed = false; (n.children || []).forEach(walk); };
    walk(doc.root);
    hooks.renderAll();
    showToast("已展开整图全部节点");
  };
  orgSec.querySelector("#cv-act-reset-offsets").onclick = () => resetAllOffsets();
}

export function renderInspector() {
  const body = el("inspector-body");
  const doc = activeDoc();
  if (!body || !doc) return;
  let activeKey = state.inspTab || "style";
  let expandPalettes = false;
  if (activeKey === "palette") { activeKey = "style"; expandPalettes = true; }
  else if (activeKey === "canvas") { activeKey = "style"; }

  if (typeof document.querySelectorAll === "function") {
    document.querySelectorAll(".insp-tab, .ins-tab").forEach((b) => {
      const key = b.getAttribute("data-insp") || b.getAttribute("data-tab") || b.getAttribute("data-ins-tab");
      b.classList.toggle("active", key === activeKey);
    });
  }
  body.innerHTML = "";
  if (activeKey === "text") renderTextTab(body, doc);
  else if (activeKey === "layout") renderLayoutTab(body, doc);
  else renderNodeStyleTab(body, doc, { expandPalettes });
}
