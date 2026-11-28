/* MindSpace Hybrid Recursive Layout & Geometry Engine */
(function (global) {
  "use strict";
  const MS = (global.MS = global.MS || {});

  let measureCtx = null;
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

  function computeTaskStats(node) {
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
    return { total: total, done: done };
  }

  function measureNode(node, depth, cfg, docDefaultFont) {
    const st = node.style || {};
    const fontSize = st.fontSize || (depth === 0 ? 18 : depth === 1 ? 14 : 13);
    const fontWeight = st.bold ? "700" : (depth === 0 ? "700" : depth === 1 ? "600" : "500");
    const fontStyle = st.italic ? "italic" : "normal";
    const fontFamily = (MS.Fonts && MS.Fonts.resolveCssFamily(st.fontFamily || docDefaultFont)) ||
      '"Segoe UI Variable", "Segoe UI", "Microsoft YaHei UI", sans-serif';
    const font = (st.italic ? "italic " : "") + fontWeight + " " + fontSize + "px " + fontFamily;
    const maxTextW = st.maxWidth || (depth === 0 ? 280 : 230);

    const lines = wrapLines(node.title, maxTextW, font);
    const ctx = getMeasureCtx();
    ctx.font = font;
    let textW = 0;
    for (let i = 0; i < lines.length; i++) {
      textW = Math.max(textW, ctx.measureText(lines[i]).width);
    }
    const lineHeight = Math.round(fontSize * 1.38);
    const textH = lines.length * lineHeight;

    const stickers = Array.isArray(node.stickers) ? node.stickers : [];
    const hasTask = node.task && node.task.enabled;
    const taskStats = computeTaskStats(node);
    const showProgress = !hasTask && taskStats.total > 0;
    const hasLeadIcon = !!(node.leadIcon && node.leadIcon.enabled && (!MS.NodeIcons || MS.NodeIcons.byId(node.leadIcon.id)));
    const hasBadges = !!(node.note || node.link);

    const prefixW = (hasTask || showProgress ? 22 : 0) + (hasLeadIcon ? 22 : 0) + (stickers.length ? stickers.length * 22 + 4 : 0);
    const suffixW = hasBadges ? ((node.note ? 18 : 0) + (node.link ? 18 : 0) + 4) : 0;

    let contentW = prefixW + Math.ceil(textW) + suffixW;
    let contentH = Math.max(textH, (stickers.length || hasTask || hasLeadIcon) ? 22 : 0);

    if (node.latex) {
      const lx = MS.Latex.measureApproxSize(node.latex);
      contentW = Math.max(contentW, lx.width);
      contentH += lx.height + 6;
    }

    if (node.drawing && node.drawing.dataUrl) {
      const dw = node.drawing.width || 130;
      const dh = node.drawing.height || 72;
      contentW = Math.max(contentW, dw);
      contentH += dh + 8;
    }

    let imgW = 0;
    let imgH = 0;
    let imgAlign = "top";
    if (node.image && node.image.dataUrl) {
      imgW = node.image.displayWidth || Math.min(180, node.image.width || 140);
      imgH = node.image.displayHeight || Math.min(130, node.image.height || 95);
      imgAlign = node.image.align || "top";
      if (imgAlign === "left" || imgAlign === "right") {
        contentW = contentW + imgW + 10;
        contentH = Math.max(contentH, imgH);
      } else {
        contentW = Math.max(contentW, imgW);
        contentH = contentH + imgH + 8;
      }
    }

    const padX = depth === 0 ? 22 : 14;
    const padY = depth === 0 ? 12 : 8;
    const w = Math.max(depth === 0 ? 104 : 62, contentW + padX * 2);
    const h = Math.max(depth === 0 ? 44 : 32, contentH + padY * 2);

    return {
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
      prefixW: prefixW,
      suffixW: suffixW,
      hasLeadIcon: hasLeadIcon,
      imgW: imgW,
      imgH: imgH,
      imgAlign: imgAlign,
      taskStats: taskStats
    };
  }

  function resolveEffectiveConfig(node, inheritedCfg, globalCfg) {
    if (!node.layoutOverride) return inheritedCfg || globalCfg;
    if (typeof node.layoutOverride === "string") {
      const preset = MS.LayoutPresets.getById(node.layoutOverride);
      return Object.assign({}, globalCfg, preset);
    }
    return Object.assign({}, inheritedCfg || globalCfg, node.layoutOverride);
  }

  // Recursive subtree bounding box placement relative to subtree top-left (0, 0)
  function layoutSubtree(node, depth, dir, cfg, globalCfg, branchIdx, branchColor, nodeMap, docDefaultFont) {
    const m = measureNode(node, depth, cfg, docDefaultFont);
    const shape = depth === 0 ? (cfg.rootShape || "pill") : (node.style && node.style.shape) || cfg.nodeShape || "rounded";
    const info = {
      id: node.id,
      node: node,
      depth: depth,
      dir: dir,
      cfg: cfg,
      shape: shape,
      branchIdx: branchIdx,
      branchColor: branchColor,
      m: m,
      w: m.w,
      h: m.h,
      relX: 0,
      relY: 0,
      subW: m.w,
      subH: m.h,
      children: []
    };
    nodeMap[node.id] = info;

    if (node.collapsed || !node.children || !node.children.length) {
      return info;
    }

    const childCfg = resolveEffectiveConfig(node, cfg, globalCfg);
    const st = childCfg.structure || "mind-right";
    const hGap = childCfg.hGap != null ? childCfg.hGap : 52;
    const vGap = childCfg.vGap != null ? childCfg.vGap : 16;

    const childInfos = [];
    for (let i = 0; i < node.children.length; i++) {
      const ch = node.children[i];
      const chCfg = resolveEffectiveConfig(ch, childCfg, globalCfg);
      const chDir = st === "mind-left" || st === "logic-left" || st === "tree-left" ? -1 : (st === "mind-right" || st === "logic-right" || st === "tree-right" ? 1 : dir);
      childInfos.push(layoutSubtree(ch, depth + 1, chDir, chCfg, globalCfg, branchIdx, branchColor, nodeMap, docDefaultFont));
    }
    info.children = childInfos;

    if (st === "org-down" || st === "org-up") {
      let totalW = 0;
      let maxChildSubH = 0;
      for (let i = 0; i < childInfos.length; i++) {
        totalW += childInfos[i].subW + (i > 0 ? hGap : 0);
        maxChildSubH = Math.max(maxChildSubH, childInfos[i].subH);
      }
      const subW = Math.max(m.w, totalW);
      const subH = m.h + vGap + maxChildSubH;
      info.subW = subW;
      info.subH = subH;

      let curX = (subW - totalW) / 2;
      if (st === "org-down") {
        info.relX = (subW - m.w) / 2;
        info.relY = 0;
        for (let i = 0; i < childInfos.length; i++) {
          childInfos[i].boxX = curX;
          childInfos[i].boxY = m.h + vGap;
          curX += childInfos[i].subW + hGap;
        }
      } else {
        info.relX = (subW - m.w) / 2;
        info.relY = subH - m.h;
        for (let i = 0; i < childInfos.length; i++) {
          childInfos[i].boxX = curX;
          childInfos[i].boxY = maxChildSubH - childInfos[i].subH;
          curX += childInfos[i].subW + hGap;
        }
      }
      return info;
    }

    if (st === "tree-right" || st === "tree-left") {
      const indent = Math.max(24, Math.round(hGap * 0.65));
      let curY = m.h + vGap;
      let maxSubW = m.w;
      for (let i = 0; i < childInfos.length; i++) {
        maxSubW = Math.max(maxSubW, indent + childInfos[i].subW);
      }
      if (st === "tree-right") {
        info.relX = 0;
        info.relY = 0;
        for (let i = 0; i < childInfos.length; i++) {
          childInfos[i].boxX = indent;
          childInfos[i].boxY = curY;
          curY += childInfos[i].subH + vGap;
        }
      } else {
        info.relX = maxSubW - m.w;
        info.relY = 0;
        for (let i = 0; i < childInfos.length; i++) {
          childInfos[i].boxX = maxSubW - indent - childInfos[i].subW;
          childInfos[i].boxY = curY;
          curY += childInfos[i].subH + vGap;
        }
      }
      info.subW = maxSubW;
      info.subH = curY - vGap;
      return info;
    }

    if (st === "timeline-h") {
      let totalW = 0;
      let topMaxH = 0;
      let botMaxH = 0;
      for (let i = 0; i < childInfos.length; i++) {
        totalW += childInfos[i].subW + (i > 0 ? Math.max(20, hGap * 0.7) : 0);
        if (i % 2 === 0) topMaxH = Math.max(topMaxH, childInfos[i].subH);
        else botMaxH = Math.max(botMaxH, childInfos[i].subH);
      }
      const gapX = Math.max(20, hGap * 0.7);
      const topH = Math.max(m.h / 2, topMaxH + vGap);
      const botH = Math.max(m.h / 2, botMaxH + vGap);
      info.subW = m.w + hGap + totalW;
      info.subH = topH + botH;
      info.relX = 0;
      info.relY = topH - m.h / 2;

      let curX = m.w + hGap;
      for (let i = 0; i < childInfos.length; i++) {
        const ch = childInfos[i];
        ch.boxX = curX;
        ch.boxY = (i % 2 === 0) ? (topH - vGap - ch.subH) : (topH + vGap);
        curX += ch.subW + gapX;
      }
      return info;
    }

    if (st === "timeline-v") {
      let leftMaxW = 0;
      let rightMaxW = 0;
      let totalH = m.h + vGap;
      for (let i = 0; i < childInfos.length; i++) {
        if (i % 2 === 0) rightMaxW = Math.max(rightMaxW, childInfos[i].subW);
        else leftMaxW = Math.max(leftMaxW, childInfos[i].subW);
        totalH += childInfos[i].subH + vGap;
      }
      const spineX = Math.max(m.w / 2, leftMaxW + hGap * 0.6);
      info.subW = spineX + Math.max(m.w / 2, rightMaxW + hGap * 0.6);
      info.subH = totalH - vGap;
      info.relX = spineX - m.w / 2;
      info.relY = 0;

      let curY = m.h + vGap;
      for (let i = 0; i < childInfos.length; i++) {
        const ch = childInfos[i];
        ch.boxX = (i % 2 === 0) ? (spineX + hGap * 0.5) : (spineX - hGap * 0.5 - ch.subW);
        ch.boxY = curY;
        curY += ch.subH + vGap;
      }
      return info;
    }

    if (st === "fishbone-right") {
      let curX = m.w + hGap;
      let topMaxH = 0;
      let botMaxH = 0;
      for (let i = 0; i < childInfos.length; i++) {
        if (i % 2 === 0) topMaxH = Math.max(topMaxH, childInfos[i].subH);
        else botMaxH = Math.max(botMaxH, childInfos[i].subH);
      }
      const topH = Math.max(m.h / 2, topMaxH + vGap + 24);
      const botH = Math.max(m.h / 2, botMaxH + vGap + 24);
      let maxRight = curX;
      for (let i = 0; i < childInfos.length; i++) {
        const ch = childInfos[i];
        const slant = 28;
        ch.boxX = curX + slant;
        ch.boxY = (i % 2 === 0) ? (topH - vGap - 20 - ch.subH) : (topH + vGap + 20);
        maxRight = Math.max(maxRight, ch.boxX + ch.subW);
        curX += Math.max(96, ch.subW * 0.72 + hGap * 0.55);
      }
      info.subW = maxRight + 24;
      info.subH = topH + botH;
      info.relX = 0;
      info.relY = topH - m.h / 2;
      return info;
    }

    // Default horizontal directional (mind-right / mind-left / logic-right / logic-left / manual fallback)
    let childrenH = 0;
    let maxChildSubW = 0;
    for (let i = 0; i < childInfos.length; i++) {
      childrenH += childInfos[i].subH + (i > 0 ? vGap : 0);
      maxChildSubW = Math.max(maxChildSubW, childInfos[i].subW);
    }

    const subH = Math.max(m.h, childrenH);
    const subW = m.w + hGap + maxChildSubW;
    info.subW = subW;
    info.subH = subH;

    let curY = (subH - childrenH) / 2;
    if (dir < 0) {
      info.relX = subW - m.w;
      info.relY = (subH - m.h) / 2;
      for (let i = 0; i < childInfos.length; i++) {
        childInfos[i].boxX = maxChildSubW - childInfos[i].subW;
        childInfos[i].boxY = curY;
        curY += childInfos[i].subH + vGap;
      }
    } else {
      info.relX = 0;
      info.relY = (subH - m.h) / 2;
      for (let i = 0; i < childInfos.length; i++) {
        childInfos[i].boxX = m.w + hGap;
        childInfos[i].boxY = curY;
        curY += childInfos[i].subH + vGap;
      }
    }

    return info;
  }

  function flattenCoords(info, originX, originY, globalCfg) {
    const manual = globalCfg.structure === "manual";
    const dx = info.node.dx || 0;
    const dy = info.node.dy || 0;

    if (manual && info.node.manualPos && typeof info.node.manualPos.x === "number") {
      info.x = info.node.manualPos.x;
      info.y = info.node.manualPos.y;
    } else {
      info.x = originX + info.relX + dx;
      info.y = originY + info.relY + dy;
    }

    info.cx = info.x + info.w / 2;
    info.cy = info.y + info.h / 2;

    if (info.children) {
      const effOriginX = info.x - info.relX;
      const effOriginY = info.y - info.relY;
      for (let i = 0; i < info.children.length; i++) {
        const ch = info.children[i];
        flattenCoords(ch, effOriginX + ch.boxX, effOriginY + ch.boxY, globalCfg);
      }
    }
  }

  function buildEdgeGeometry(parentInfo, childInfo, cfg) {
    const st = cfg.structure || "mind-right";
    const lineStyle = cfg.lineStyle || "bezier";

    let x1, y1, x2, y2;
    if (st === "org-down") {
      x1 = parentInfo.cx; y1 = parentInfo.y + parentInfo.h;
      x2 = childInfo.cx; y2 = childInfo.y;
    } else if (st === "org-up") {
      x1 = parentInfo.cx; y1 = parentInfo.y;
      x2 = childInfo.cx; y2 = childInfo.y + childInfo.h;
    } else if (st === "tree-right") {
      x1 = parentInfo.x + 14; y1 = parentInfo.y + parentInfo.h;
      x2 = childInfo.x; y2 = childInfo.cy;
    } else if (st === "tree-left") {
      x1 = parentInfo.x + parentInfo.w - 14; y1 = parentInfo.y + parentInfo.h;
      x2 = childInfo.x + childInfo.w; y2 = childInfo.cy;
    } else if (st === "timeline-h") {
      x1 = parentInfo.x + parentInfo.w; y1 = parentInfo.cy;
      x2 = childInfo.cx; y2 = childInfo.cy < parentInfo.cy ? childInfo.y + childInfo.h : childInfo.y;
    } else if (st === "timeline-v") {
      x1 = parentInfo.cx; y1 = parentInfo.y + parentInfo.h;
      x2 = childInfo.cx < parentInfo.cx ? childInfo.x + childInfo.w : childInfo.x; y2 = childInfo.cy;
    } else if (st === "fishbone-right") {
      x1 = Math.max(parentInfo.x + parentInfo.w, childInfo.x - 24); y1 = parentInfo.cy;
      x2 = childInfo.x; y2 = childInfo.cy;
    } else {
      const goLeft = childInfo.cx < parentInfo.cx;
      x1 = goLeft ? parentInfo.x : parentInfo.x + parentInfo.w;
      y1 = parentInfo.cy;
      x2 = goLeft ? childInfo.x + childInfo.w : childInfo.x;
      y2 = childInfo.cy;
    }

    let d = "";
    if (lineStyle === "straight" || st === "fishbone-right") {
      if (st === "fishbone-right") {
        const spineY = parentInfo.cy;
        const spineAnchorX = Math.max(parentInfo.x + parentInfo.w, childInfo.x - 26);
        d = "M " + (parentInfo.x + parentInfo.w) + " " + spineY + " L " + spineAnchorX + " " + spineY + " L " + x2 + " " + y2;
      } else {
        d = "M " + x1 + " " + y1 + " L " + x2 + " " + y2;
      }
    } else if (lineStyle === "elbow-sharp") {
      if (st === "org-down" || st === "org-up") {
        const midY = (y1 + y2) / 2;
        d = "M " + x1 + " " + y1 + " L " + x1 + " " + midY + " L " + x2 + " " + midY + " L " + x2 + " " + y2;
      } else if (st === "tree-right" || st === "tree-left") {
        d = "M " + x1 + " " + y1 + " L " + x1 + " " + y2 + " L " + x2 + " " + y2;
      } else {
        const midX = (x1 + x2) / 2;
        d = "M " + x1 + " " + y1 + " L " + midX + " " + y1 + " L " + midX + " " + y2 + " L " + x2 + " " + y2;
      }
    } else if (lineStyle === "elbow-round" || lineStyle === "brace") {
      const r = 8;
      if (st === "org-down" || st === "org-up") {
        const midY = (y1 + y2) / 2;
        const dy1 = midY > y1 ? r : -r;
        const dx = x2 > x1 ? r : -r;
        if (Math.abs(x2 - x1) < 2) {
          d = "M " + x1 + " " + y1 + " L " + x2 + " " + y2;
        } else {
          d = "M " + x1 + " " + y1 +
              " L " + x1 + " " + (midY - dy1) +
              " Q " + x1 + " " + midY + " " + (x1 + dx) + " " + midY +
              " L " + (x2 - dx) + " " + midY +
              " Q " + x2 + " " + midY + " " + x2 + " " + (midY + dy1) +
              " L " + x2 + " " + y2;
        }
      } else if (st === "tree-right" || st === "tree-left") {
        const dx = x2 > x1 ? r : -r;
        d = "M " + x1 + " " + y1 + " L " + x1 + " " + (y2 - r) + " Q " + x1 + " " + y2 + " " + (x1 + dx) + " " + y2 + " L " + x2 + " " + y2;
      } else {
        const midX = (x1 + x2) / 2;
        const dx = x2 > x1 ? r : -r;
        const dy = y2 > y1 ? r : -r;
        if (Math.abs(y2 - y1) < 4) {
          d = "M " + x1 + " " + y1 + " L " + x2 + " " + y2;
        } else {
          d = "M " + x1 + " " + y1 +
              " L " + (midX - dx) + " " + y1 +
              " Q " + midX + " " + y1 + " " + midX + " " + (y1 + dy) +
              " L " + midX + " " + (y2 - dy) +
              " Q " + midX + " " + y2 + " " + (midX + dx) + " " + y2 +
              " L " + x2 + " " + y2;
        }
      }
    } else {
      // Smooth cubic bezier (also used for tapered)
      if (st === "org-down" || st === "org-up") {
        const cy = (y1 + y2) / 2;
        d = "M " + x1 + " " + y1 + " C " + x1 + " " + cy + ", " + x2 + " " + cy + ", " + x2 + " " + y2;
      } else if (st === "tree-right" || st === "tree-left") {
        d = "M " + x1 + " " + y1 + " C " + x1 + " " + y2 + ", " + x1 + " " + y2 + ", " + x2 + " " + y2;
      } else {
        const cx = (x1 + x2) / 2;
        d = "M " + x1 + " " + y1 + " C " + cx + " " + y1 + ", " + cx + " " + y2 + ", " + x2 + " " + y2;
      }
    }

    let taperedPath = null;
    if ((lineStyle === "tapered" || cfg.tapered) && st !== "org-down" && st !== "org-up" && st !== "tree-right" && st !== "tree-left") {
      const startHalf = Math.max(1.5, 5.5 - parentInfo.depth * 1.3);
      const endHalf = Math.max(0.8, 2.2 - childInfo.depth * 0.35);
      const cx = (x1 + x2) / 2;
      taperedPath = "M " + x1 + " " + (y1 - startHalf) +
        " C " + cx + " " + (y1 - startHalf) + ", " + cx + " " + (y2 - endHalf) + ", " + x2 + " " + (y2 - endHalf) +
        " L " + x2 + " " + (y2 + endHalf) +
        " C " + cx + " " + (y2 + endHalf) + ", " + cx + " " + (y1 + startHalf) + ", " + x1 + " " + (y1 + startHalf) + " Z";
    }

    const strokeW = Math.max(1.5, 3.2 - parentInfo.depth * 0.45);
    return {
      parentId: parentInfo.id,
      childId: childInfo.id,
      d: d,
      taperedPath: taperedPath,
      color: childInfo.branchColor,
      strokeWidth: strokeW
    };
  }

  function collectEdges(info, edges) {
    if (!info.children) return;
    for (let i = 0; i < info.children.length; i++) {
      const ch = info.children[i];
      const edgeCfg = info.cfg;
      edges.push(buildEdgeGeometry(info, ch, edgeCfg));
      collectEdges(ch, edges);
    }
  }

  function computeLayout(doc, customLayouts, customPalettes) {
    const baseLayout = MS.LayoutPresets.getById(doc.layoutId, customLayouts);
    const globalCfg = Object.assign({}, baseLayout, doc.layoutOverrides || {});
    const palette = MS.PalettePresets.getById(doc.paletteId, customPalettes);
    const docDefaultFont = doc.defaultFontFamily || (MS.App && MS.App.state && MS.App.state.settings && MS.App.state.settings.defaultFontFamily) || "";
    const root = doc.root;
    const nodeMap = {};
    const edges = [];

    const rootMeasures = measureNode(root, 0, globalCfg, docDefaultFont);
    const rootShape = globalCfg.rootShape || "pill";
    const rootInfo = {
      id: root.id,
      node: root,
      depth: 0,
      dir: 1,
      cfg: globalCfg,
      shape: rootShape,
      branchIdx: -1,
      branchColor: palette.rootFill,
      m: rootMeasures,
      w: rootMeasures.w,
      h: rootMeasures.h,
      x: 0,
      y: 0,
      cx: rootMeasures.w / 2,
      cy: rootMeasures.h / 2,
      children: []
    };
    nodeMap[root.id] = rootInfo;

    const children = (!root.collapsed && root.children) ? root.children : [];
    const st = globalCfg.structure || "mind-balanced";
    const hGap = globalCfg.hGap != null ? globalCfg.hGap : 56;
    const vGap = globalCfg.vGap != null ? globalCfg.vGap : 18;
    const rainbow = globalCfg.rainbow !== false;

    if (children.length > 0) {
      if (st === "mind-balanced") {
        const rightItems = [];
        const leftItems = [];
        let rightH = 0;
        let leftH = 0;
        for (let i = 0; i < children.length; i++) {
          const ch = children[i];
          const bColor = rainbow ? palette.branchColors[i % palette.branchColors.length] : palette.branchColors[0];
          const chCfg = resolveEffectiveConfig(ch, globalCfg, globalCfg);
          let goLeft = false;
          if (ch.side === "left") goLeft = true;
          else if (ch.side === "right") goLeft = false;
          else goLeft = (leftH < rightH && i > 0 && children.length > 1) || (children.length === 2 && i === 1);

          const sub = layoutSubtree(ch, 1, goLeft ? -1 : 1, chCfg, globalCfg, i, bColor, nodeMap, docDefaultFont);
          if (goLeft) {
            leftItems.push(sub);
            leftH += sub.subH + (leftItems.length > 1 ? vGap : 0);
          } else {
            rightItems.push(sub);
            rightH += sub.subH + (rightItems.length > 1 ? vGap : 0);
          }
        }

        const rootDx = root.dx || 0;
        const rootDy = root.dy || 0;
        if (globalCfg.structure === "manual" && root.manualPos) {
          rootInfo.x = root.manualPos.x;
          rootInfo.y = root.manualPos.y;
        } else {
          rootInfo.x = -rootInfo.w / 2 + rootDx;
          rootInfo.y = -rootInfo.h / 2 + rootDy;
        }
        rootInfo.cx = rootInfo.x + rootInfo.w / 2;
        rootInfo.cy = rootInfo.y + rootInfo.h / 2;

        let curRY = rootInfo.cy - rightH / 2;
        for (let i = 0; i < rightItems.length; i++) {
          const sub = rightItems[i];
          flattenCoords(sub, rootInfo.x + rootInfo.w + hGap, curRY, globalCfg);
          rootInfo.children.push(sub);
          curRY += sub.subH + vGap;
        }

        let curLY = rootInfo.cy - leftH / 2;
        for (let i = 0; i < leftItems.length; i++) {
          const sub = leftItems[i];
          flattenCoords(sub, rootInfo.x - hGap - sub.subW, curLY, globalCfg);
          rootInfo.children.push(sub);
          curLY += sub.subH + vGap;
        }
      } else {
        // Non-balanced root delegates directly to layoutSubtree
        const full = layoutSubtree(root, 0, st.indexOf("left") >= 0 ? -1 : 1, globalCfg, globalCfg, 0, palette.rootFill, nodeMap, docDefaultFont);
        // Apply per-top-branch rainbow colors
        for (let i = 0; i < full.children.length; i++) {
          const bColor = rainbow ? palette.branchColors[i % palette.branchColors.length] : palette.branchColors[0];
          (function tint(item) {
            item.branchIdx = i;
            item.branchColor = bColor;
            if (item.children) item.children.forEach(tint);
          })(full.children[i]);
        }
        flattenCoords(full, -full.relX - full.w / 2, -full.relY - full.h / 2, globalCfg);
        Object.assign(rootInfo, full);
        nodeMap[root.id] = rootInfo;
      }
    } else {
      const rootDx = root.dx || 0;
      const rootDy = root.dy || 0;
      if (globalCfg.structure === "manual" && root.manualPos) {
        rootInfo.x = root.manualPos.x;
        rootInfo.y = root.manualPos.y;
      } else {
        rootInfo.x = -rootInfo.w / 2 + rootDx;
        rootInfo.y = -rootInfo.h / 2 + rootDy;
      }
      rootInfo.cx = rootInfo.x + rootInfo.w / 2;
      rootInfo.cy = rootInfo.y + rootInfo.h / 2;
    }

    collectEdges(rootInfo, edges);

    // Summaries (brackets / polygons around sibling range + summary node)
    const renderedSummaries = [];
    const summaries = Array.isArray(doc.summaries) ? doc.summaries : [];
    for (let i = 0; i < summaries.length; i++) {
      const sm = summaries[i];
      const pInfo = nodeMap[sm.parentId];
      if (!pInfo || !pInfo.children || !pInfo.children.length) continue;
      const sIdx = Math.max(0, Math.min(sm.startIdx || 0, pInfo.children.length - 1));
      const eIdx = Math.max(sIdx, Math.min(sm.endIdx != null ? sm.endIdx : sIdx, pInfo.children.length - 1));
      const slice = pInfo.children.slice(sIdx, eIdx + 1);
      if (!slice.length) continue;

      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      let isLeft = false;
      slice.forEach(function (ch) {
        if (ch.cx < pInfo.cx) isLeft = true;
        (function walk(item) {
          minX = Math.min(minX, item.x);
          minY = Math.min(minY, item.y);
          maxX = Math.max(maxX, item.x + item.w);
          maxY = Math.max(maxY, item.y + item.h);
          if (item.children) item.children.forEach(walk);
        })(ch);
      });

      const pad = 10;
      const style = sm.style || "curly";
      let pathD = "";
      let box = null;
      let sumX = 0;
      let sumY = (minY + maxY) / 2;
      if (style === "box") {
        box = { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
        sumX = isLeft ? box.x - 24 : box.x + box.w + 24;
      } else if (style === "square") {
        const bx = isLeft ? minX - 14 : maxX + 14;
        const arm = isLeft ? 8 : -8;
        pathD = "M " + (bx + arm) + " " + (minY - 2) + " L " + bx + " " + (minY - 2) + " L " + bx + " " + (maxY + 2) + " L " + (bx + arm) + " " + (maxY + 2);
        sumX = isLeft ? bx - 22 : bx + 22;
      } else {
        const bx = isLeft ? minX - 12 : maxX + 12;
        const dir = isLeft ? -1 : 1;
        const midY = (minY + maxY) / 2;
        const topY = minY - 2;
        const botY = maxY + 2;
        pathD = "M " + bx + " " + topY +
          " C " + (bx + dir * 10) + " " + topY + ", " + (bx + dir * 4) + " " + midY + ", " + (bx + dir * 14) + " " + midY +
          " C " + (bx + dir * 4) + " " + midY + ", " + (bx + dir * 10) + " " + botY + ", " + bx + " " + botY;
        sumX = bx + dir * 24;
      }

      let sumNodeInfo = null;
      if (sm.summaryNode) {
        const smM = measureNode(sm.summaryNode, 1, globalCfg, docDefaultFont);
        sumNodeInfo = {
          id: sm.summaryNode.id,
          node: sm.summaryNode,
          depth: 1,
          dir: isLeft ? -1 : 1,
          cfg: globalCfg,
          shape: globalCfg.nodeShape || "rounded",
          branchColor: slice[0].branchColor,
          m: smM,
          w: smM.w,
          h: smM.h,
          x: isLeft ? sumX - smM.w : sumX,
          y: sumY - smM.h / 2,
          cx: isLeft ? sumX - smM.w / 2 : sumX + smM.w / 2,
          cy: sumY,
          isSummaryNode: true,
          summaryId: sm.id
        };
        nodeMap[sumNodeInfo.id] = sumNodeInfo;
      }

      renderedSummaries.push({
        summary: sm,
        style: style,
        color: slice[0].branchColor,
        pathD: pathD,
        box: box,
        nodeInfo: sumNodeInfo
      });
    }

    // Cross-node associations with bezier handles
    const renderedAssocs = [];
    const assocs = Array.isArray(doc.associations) ? doc.associations : [];
    for (let i = 0; i < assocs.length; i++) {
      const a = assocs[i];
      const fromInfo = nodeMap[a.fromId];
      const toInfo = nodeMap[a.toId];
      if (!fromInfo || !toInfo) continue;

      const c1Off = a.c1 || { dx: 0, dy: -60 };
      const c2Off = a.c2 || { dx: 0, dy: -60 };
      const x1 = fromInfo.cx;
      const y1 = fromInfo.cy;
      const x2 = toInfo.cx;
      const y2 = toInfo.cy;
      const cp1x = x1 + (x2 - x1) * 0.28 + c1Off.dx;
      const cp1y = y1 + (y2 - y1) * 0.28 + c1Off.dy;
      const cp2x = x1 + (x2 - x1) * 0.72 + c2Off.dx;
      const cp2y = y1 + (y2 - y1) * 0.72 + c2Off.dy;

      // Cubic midpoint at t=0.5 for label
      const midX = 0.125 * x1 + 0.375 * cp1x + 0.375 * cp2x + 0.125 * x2;
      const midY = 0.125 * y1 + 0.375 * cp1y + 0.375 * cp2y + 0.125 * y2;

      renderedAssocs.push({
        assoc: a,
        x1: x1, y1: y1, x2: x2, y2: y2,
        cp1x: cp1x, cp1y: cp1y, cp2x: cp2x, cp2y: cp2y,
        midX: midX, midY: midY,
        d: "M " + x1 + " " + y1 + " C " + cp1x + " " + cp1y + ", " + cp2x + " " + cp2y + ", " + x2 + " " + y2,
        color: a.color || palette.assocColor || "#6366F1"
      });
    }

    // Compute overall bounds
    const nodes = Object.values(nodeMap);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + n.w);
      maxY = Math.max(maxY, n.y + n.h);
    }
    renderedSummaries.forEach(function (s) {
      if (s.box) {
        minX = Math.min(minX, s.box.x);
        minY = Math.min(minY, s.box.y);
        maxX = Math.max(maxX, s.box.x + s.box.w);
        maxY = Math.max(maxY, s.box.y + s.box.h);
      }
    });
    renderedAssocs.forEach(function (a) {
      minX = Math.min(minX, a.cp1x, a.cp2x, a.midX - 30);
      minY = Math.min(minY, a.cp1y, a.cp2y, a.midY - 20);
      maxX = Math.max(maxX, a.cp1x, a.cp2x, a.midX + 30);
      maxY = Math.max(maxY, a.cp1y, a.cp2y, a.midY + 20);
    });

    if (!isFinite(minX)) { minX = -200; minY = -120; maxX = 200; maxY = 120; }

    return {
      nodes: nodes,
      nodeMap: nodeMap,
      edges: edges,
      summaries: renderedSummaries,
      associations: renderedAssocs,
      globalCfg: globalCfg,
      palette: palette,
      bounds: {
        minX: minX - 48,
        minY: minY - 48,
        maxX: maxX + 48,
        maxY: maxY + 48,
        width: maxX - minX + 96,
        height: maxY - minY + 96
      }
    };
  }

  function boxesOverlap(a, b, pad) {
    const p = pad || 0;
    return a.x - p < b.x + b.w &&
           a.x + a.w + p > b.x &&
           a.y - p < b.y + b.h &&
           a.y + a.h + p > b.y;
  }

  MS.LayoutEngine = {
    computeLayout: computeLayout,
    computeTaskStats: computeTaskStats,
    measureNode: measureNode,
    boxesOverlap: boxesOverlap
  };
})(window);
