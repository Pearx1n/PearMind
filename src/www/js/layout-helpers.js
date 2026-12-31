/* Layout Measurement Cache & Shared Geometry Helpers (split from layout-engine.js <= 800 lines) */
const MS = (window.MS = window.MS || {});

  let measureCtx = null;
  const measureCache = new Map();
  const MAX_CACHE_ENTRIES = 8000;

  function getMeasureCtx() {
    if (!measureCtx) {
      const c = document.createElement("canvas");
      measureCtx = c.getContext("2d");
    }
    return measureCtx;
  }

  function wrapLines(text, maxWidth, font) {
    const ctx = getMeasureCtx();
    ctx.font = font;
    const paragraphs = String(text || "未命名节点").split(/\r?\n/);
    const lines = [];
    for (let p = 0; p < paragraphs.length; p++) {
      const para = paragraphs[p];
      if (!para) { lines.push(""); continue; }
      let cur = "";
      for (let i = 0; i < para.length; i++) {
        const ch = para[i];
        const test = cur + ch;
        if (ctx.measureText(test).width > maxWidth && cur.length > 0) {
          lines.push(cur);
          cur = ch;
        } else {
          cur = test;
        }
      }
      if (cur) lines.push(cur);
    }
    return lines.length ? lines : [" "];
  }

  let taskStatsMemo = null;

  function beginLayoutMeasurePass() {
    taskStatsMemo = new WeakMap();
  }

  function endLayoutMeasurePass() {
    taskStatsMemo = null;
  }

  function computeTaskStats(node) {
    if (!node || typeof node !== "object") return { total: 0, done: 0 };
    if (taskStatsMemo && taskStatsMemo.has(node)) {
      return taskStatsMemo.get(node);
    }
    const task = node.task;
    let total = 0;
    let done = 0;
    if (task && task.enabled) {
      total += 1;
      if (task.done) done += 1;
    }
    if (node.children && node.children.length) {
      for (let i = 0; i < node.children.length; i++) {
        const sub = computeTaskStats(node.children[i]);
        total += sub.total;
        done += sub.done;
      }
    }
    const res = { total: total, done: done };
    if (taskStatsMemo) taskStatsMemo.set(node, res);
    return res;
  }

  function measureNode(node, depth, cfg, docDefaultFont) {
    const st = node.style || {};
    const fontSize = st.fontSize || (depth === 0 ? 19 : depth === 1 ? 15.5 : 13.5);
    const fontWeight = st.bold ? "700" : (depth === 0 ? "700" : depth === 1 ? "600" : "500");
    const fontStyle = st.italic ? "italic" : "normal";
    const fontFamily = (MS.Fonts && MS.Fonts.resolveCssFamily(st.fontFamily || docDefaultFont)) ||
      '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Segoe UI Variable", "Microsoft YaHei UI", sans-serif';
    const font = (st.italic ? "italic " : "") + fontWeight + " " + fontSize + "px " + fontFamily;
    const maxTextW = st.maxWidth || (depth === 0 ? 290 : 236);

    const stickers = Array.isArray(node.stickers) ? node.stickers : [];
    const hasTask = node.task && node.task.enabled;
    const taskStats = computeTaskStats(node);
    const showProgress = !hasTask && taskStats.total > 0;
    const hasLeadIcon = !!(node.leadIcon && node.leadIcon.enabled && (!MS.NodeIcons || MS.NodeIcons.byId(node.leadIcon.id)));
    const hasRootPear = !!(depth === 0 && cfg && cfg._showRootIcon && !hasLeadIcon && !stickers.length);
    const hasBadges = !!(node.note || node.link);
    const imgObj = node.image && node.image.dataUrl ? node.image : null;
    const imgAlign = imgObj ? (imgObj.align || "top") : "";
    const imgW = imgObj ? (imgObj.displayWidth || Math.min(180, imgObj.width || 140)) : 0;
    const imgH = imgObj ? (imgObj.displayHeight || Math.min(130, imgObj.height || 95)) : 0;
    const dw = (node.drawing && node.drawing.dataUrl) ? (node.drawing.width || 130) : 0;
    const dh = (node.drawing && node.drawing.dataUrl) ? (node.drawing.height || 72) : 0;

    const cacheKey = [
      node.title || "", depth, fontSize, fontWeight, fontStyle, fontFamily, maxTextW,
      stickers.length, hasTask ? 1 : 0, taskStats.total, hasLeadIcon ? 1 : 0, hasRootPear ? 1 : 0,
      node.note ? 1 : 0, node.link ? 1 : 0, node.latex || "",
      dw, dh, imgW, imgH, imgAlign
    ].join("\x1f");

    const cached = measureCache.get(cacheKey);
    if (cached) {
      return Object.assign({}, cached, { taskStats: taskStats });
    }

    const lines = wrapLines(node.title, maxTextW, font);
    const ctx = getMeasureCtx();
    ctx.font = font;
    let textW = 0;
    for (let i = 0; i < lines.length; i++) {
      textW = Math.max(textW, ctx.measureText(lines[i]).width);
    }
    const lineHeight = Math.round(fontSize * 1.4);
    const textH = lines.length * lineHeight;

    const prefixW = (hasTask || showProgress ? 22 : 0) + (hasRootPear ? 32 : 0) + (hasLeadIcon ? 22 : 0) + (stickers.length ? stickers.length * 22 + 4 : 0);
    const suffixW = hasBadges ? ((node.note ? 18 : 0) + (node.link ? 18 : 0) + 4) : 0;

    let contentW = prefixW + Math.ceil(textW) + suffixW;
    let contentH = Math.max(textH, hasRootPear ? 26 : ((stickers.length || hasTask || hasLeadIcon) ? 22 : 0));

    if (node.latex) {
      const lx = MS.Latex.measureApproxSize(node.latex);
      contentW = Math.max(contentW, lx.width);
      contentH += lx.height + 6;
    }

    if (dw > 0) {
      contentW = Math.max(contentW, dw);
      contentH += dh + 8;
    }

    if (imgObj) {
      if (imgAlign === "left" || imgAlign === "right") {
        contentW = contentW + imgW + 10;
        contentH = Math.max(contentH, imgH);
      } else {
        contentW = Math.max(contentW, imgW);
        contentH = contentH + imgH + 8;
      }
    }

    const padX = depth === 0 ? 24 : (depth === 1 ? 16 : 9);
    const padY = depth === 0 ? 14 : (depth === 1 ? 10 : 5);
    const w = Math.max(depth === 0 ? 124 : (depth === 1 ? 76 : 56), contentW + padX * 2);
    const h = Math.max(depth === 0 ? 52 : (depth === 1 ? 38 : 28), contentH + padY * 2);

    const res = {
      w: w,
      h: h,
      padX: padX,
      padY: padY,
      fontSize: fontSize,
      fontWeight: fontWeight,
      fontStyle: fontStyle,
      fontFamily: fontFamily,
      lineHeight: lineHeight,
      lines: lines,
      textW: Math.ceil(textW),
      prefixW: prefixW,
      suffixW: suffixW,
      hasLeadIcon: hasLeadIcon,
      hasRootPear: hasRootPear,
      imgW: imgW,
      imgH: imgH,
      imgAlign: imgAlign,
      taskStats: taskStats
    };
    if (measureCache.size >= MAX_CACHE_ENTRIES) {
      measureCache.clear();
    }
    measureCache.set(cacheKey, res);
    return res;
  }

  function resolveEffectiveConfig(node, inheritedCfg, globalCfg) {
    if (!node.layoutOverride) return inheritedCfg || globalCfg;
    if (typeof node.layoutOverride === "string") {
      const preset = MS.LayoutPresets.getById(node.layoutOverride);
      return Object.assign({}, globalCfg, preset);
    }
    return Object.assign({}, inheritedCfg || globalCfg, node.layoutOverride);
  }

  function boxesOverlap(a, b, pad) {
    const p = pad || 0;
    return a.x - p < b.x + b.w &&
           a.x + a.w + p > b.x &&
           a.y - p < b.y + b.h &&
           a.y + a.h + p > b.y;
  }

export { computeTaskStats, measureNode, resolveEffectiveConfig, boxesOverlap, beginLayoutMeasurePass, endLayoutMeasurePass };
export const LayoutHelpers = { computeTaskStats, measureNode, resolveEffectiveConfig, boxesOverlap, beginLayoutMeasurePass, endLayoutMeasurePass };

MS.LayoutHelpers = LayoutHelpers;
