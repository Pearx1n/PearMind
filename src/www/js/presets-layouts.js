/* MindSpace for Windows 11 - 54 Built-in Layout Presets */
(function (global) {
  "use strict";
  const MS = (global.MS = global.MS || {});

  const STRUCTURE_LABELS = {
    "mind-balanced": "双向脑图",
    "mind-right": "向右脑图",
    "mind-left": "向左脑图",
    "logic-right": "向右逻辑图",
    "logic-left": "向左逻辑图",
    "org-down": "向下组织图",
    "org-up": "向上组织图",
    "tree-right": "向右缩进树",
    "tree-left": "向左缩进树",
    "timeline-h": "水平时间轴",
    "timeline-v": "垂直时间轴",
    "fishbone-right": "鱼骨因果图",
    "manual": "手动自由画布"
  };

  const SHAPE_LABELS = {
    rounded: "圆角卡片",
    pill: "胶囊椭圆",
    underline: "极简下划线",
    borderless: "无边框纯文",
    sharp: "商务方角",
    hexagon: "六边形棱柱"
  };

  const LINE_LABELS = {
    bezier: "平滑曲线",
    tapered: "手绘渐变枝",
    "elbow-round": "圆角折线",
    "elbow-sharp": "直角折线",
    straight: "极简直线",
    brace: "逻辑大括号",
    none: "无连线"
  };

  const PRESETS = [
    // 1-10: 经典脑图 (Balanced Mind Maps)
    { id: "classic-bezier", name: "经典优雅", category: "经典脑图", structure: "mind-balanced", lineStyle: "bezier", nodeShape: "rounded", rootShape: "pill", hGap: 56, vGap: 18, tapered: false, rainbow: true },
    { id: "organic-tapered", name: "自然树枝", category: "经典脑图", structure: "mind-balanced", lineStyle: "tapered", nodeShape: "underline", rootShape: "pill", hGap: 60, vGap: 20, tapered: true, rainbow: true },
    { id: "modern-pill", name: "现代胶囊", category: "经典脑图", structure: "mind-balanced", lineStyle: "bezier", nodeShape: "pill", rootShape: "pill", hGap: 54, vGap: 16, tapered: false, rainbow: true },
    { id: "minimal-underline", name: "极简下划", category: "经典脑图", structure: "mind-balanced", lineStyle: "bezier", nodeShape: "underline", rootShape: "rounded", hGap: 52, vGap: 16, tapered: false, rainbow: true },
    { id: "compact-card", name: "紧凑卡片", category: "经典脑图", structure: "mind-balanced", lineStyle: "elbow-round", nodeShape: "rounded", rootShape: "rounded", hGap: 42, vGap: 12, tapered: false, rainbow: true },
    { id: "spacious-zen", name: "禅意留白", category: "经典脑图", structure: "mind-balanced", lineStyle: "bezier", nodeShape: "borderless", rootShape: "pill", hGap: 72, vGap: 26, tapered: false, rainbow: false },
    { id: "straight-clean", name: "射线发散", category: "经典脑图", structure: "mind-balanced", lineStyle: "straight", nodeShape: "pill", rootShape: "hexagon", hGap: 58, vGap: 18, tapered: false, rainbow: true },
    { id: "hex-tech", name: "科技六边", category: "经典脑图", structure: "mind-balanced", lineStyle: "elbow-sharp", nodeShape: "hexagon", rootShape: "hexagon", hGap: 56, vGap: 20, tapered: false, rainbow: true },
    { id: "sharp-studio", name: "锐利方格", category: "经典脑图", structure: "mind-balanced", lineStyle: "elbow-sharp", nodeShape: "sharp", rootShape: "sharp", hGap: 48, vGap: 16, tapered: false, rainbow: false },
    { id: "sketch-flow", name: "手绘灵动", category: "经典脑图", structure: "mind-balanced", lineStyle: "tapered", nodeShape: "borderless", rootShape: "rounded", hGap: 62, vGap: 22, tapered: true, rainbow: true },

    // 11-18: 单向脑图 (Directional Mind Maps)
    { id: "right-classic", name: "向右发散", category: "单向导图", structure: "mind-right", lineStyle: "bezier", nodeShape: "rounded", rootShape: "pill", hGap: 56, vGap: 16, tapered: false, rainbow: true },
    { id: "right-tapered", name: "向右渐变枝", category: "单向导图", structure: "mind-right", lineStyle: "tapered", nodeShape: "underline", rootShape: "rounded", hGap: 60, vGap: 18, tapered: true, rainbow: true },
    { id: "right-pill", name: "向右胶囊", category: "单向导图", structure: "mind-right", lineStyle: "bezier", nodeShape: "pill", rootShape: "pill", hGap: 52, vGap: 15, tapered: false, rainbow: true },
    { id: "right-compact", name: "向右紧凑", category: "单向导图", structure: "mind-right", lineStyle: "elbow-round", nodeShape: "rounded", rootShape: "rounded", hGap: 42, vGap: 11, tapered: false, rainbow: true },
    { id: "left-classic", name: "向左发散", category: "单向导图", structure: "mind-left", lineStyle: "bezier", nodeShape: "rounded", rootShape: "pill", hGap: 56, vGap: 16, tapered: false, rainbow: true },
    { id: "left-tapered", name: "向左渐变枝", category: "单向导图", structure: "mind-left", lineStyle: "tapered", nodeShape: "underline", rootShape: "rounded", hGap: 60, vGap: 18, tapered: true, rainbow: true },
    { id: "left-pill", name: "向左胶囊", category: "单向导图", structure: "mind-left", lineStyle: "bezier", nodeShape: "pill", rootShape: "pill", hGap: 52, vGap: 15, tapered: false, rainbow: true },
    { id: "left-elbow", name: "向左折线", category: "单向导图", structure: "mind-left", lineStyle: "elbow-round", nodeShape: "sharp", rootShape: "rounded", hGap: 48, vGap: 14, tapered: false, rainbow: false },

    // 19-28: 逻辑架构图 (Logic Charts)
    { id: "logic-right-round", name: "经典逻辑图", category: "逻辑结构", structure: "logic-right", lineStyle: "elbow-round", nodeShape: "rounded", rootShape: "rounded", hGap: 50, vGap: 14, tapered: false, rainbow: true },
    { id: "logic-right-brace", name: "向右大括号", category: "逻辑结构", structure: "logic-right", lineStyle: "brace", nodeShape: "underline", rootShape: "rounded", hGap: 56, vGap: 14, tapered: false, rainbow: true },
    { id: "logic-right-sharp", name: "精密逻辑树", category: "逻辑结构", structure: "logic-right", lineStyle: "elbow-sharp", nodeShape: "sharp", rootShape: "sharp", hGap: 46, vGap: 12, tapered: false, rainbow: false },
    { id: "logic-right-bezier", name: "流畅逻辑图", category: "逻辑结构", structure: "logic-right", lineStyle: "bezier", nodeShape: "pill", rootShape: "rounded", hGap: 54, vGap: 16, tapered: false, rainbow: true },
    { id: "logic-right-minimal", name: "极简逻辑链", category: "逻辑结构", structure: "logic-right", lineStyle: "brace", nodeShape: "borderless", rootShape: "underline", hGap: 52, vGap: 12, tapered: false, rainbow: false },
    { id: "logic-left-round", name: "反向逻辑图", category: "逻辑结构", structure: "logic-left", lineStyle: "elbow-round", nodeShape: "rounded", rootShape: "rounded", hGap: 50, vGap: 14, tapered: false, rainbow: true },
    { id: "logic-left-brace", name: "向左大括号", category: "逻辑结构", structure: "logic-left", lineStyle: "brace", nodeShape: "underline", rootShape: "rounded", hGap: 56, vGap: 14, tapered: false, rainbow: true },
    { id: "logic-left-sharp", name: "左侧精密逻辑", category: "逻辑结构", structure: "logic-left", lineStyle: "elbow-sharp", nodeShape: "sharp", rootShape: "sharp", hGap: 46, vGap: 12, tapered: false, rainbow: false },
    { id: "logic-right-wide", name: "宽松演讲逻辑", category: "逻辑结构", structure: "logic-right", lineStyle: "bezier", nodeShape: "rounded", rootShape: "pill", hGap: 72, vGap: 22, tapered: false, rainbow: true },
    { id: "logic-right-hex", name: "系统架构流程", category: "逻辑结构", structure: "logic-right", lineStyle: "elbow-sharp", nodeShape: "hexagon", rootShape: "hexagon", hGap: 54, vGap: 16, tapered: false, rainbow: true },

    // 29-38: 组织架构图 (Organization Charts)
    { id: "org-down-round", name: "现代组织图", category: "组织架构", structure: "org-down", lineStyle: "elbow-round", nodeShape: "rounded", rootShape: "rounded", hGap: 24, vGap: 48, tapered: false, rainbow: true },
    { id: "org-down-sharp", name: "企业架构图", category: "组织架构", structure: "org-down", lineStyle: "elbow-sharp", nodeShape: "sharp", rootShape: "sharp", hGap: 22, vGap: 44, tapered: false, rainbow: false },
    { id: "org-down-pill", name: "胶囊层级树", category: "组织架构", structure: "org-down", lineStyle: "bezier", nodeShape: "pill", rootShape: "pill", hGap: 24, vGap: 50, tapered: false, rainbow: true },
    { id: "org-down-compact", name: "紧凑组织表", category: "组织架构", structure: "org-down", lineStyle: "elbow-sharp", nodeShape: "rounded", rootShape: "rounded", hGap: 14, vGap: 36, tapered: false, rainbow: false },
    { id: "org-down-spacious", name: "宽裕组织图", category: "组织架构", structure: "org-down", lineStyle: "elbow-round", nodeShape: "rounded", rootShape: "pill", hGap: 34, vGap: 60, tapered: false, rainbow: true },
    { id: "org-down-straight", name: "直线树形图", category: "组织架构", structure: "org-down", lineStyle: "straight", nodeShape: "rounded", rootShape: "hexagon", hGap: 24, vGap: 52, tapered: false, rainbow: true },
    { id: "org-up-round", name: "向上汇总图", category: "组织架构", structure: "org-up", lineStyle: "elbow-round", nodeShape: "rounded", rootShape: "rounded", hGap: 24, vGap: 48, tapered: false, rainbow: true },
    { id: "org-up-sharp", name: "向上矩阵树", category: "组织架构", structure: "org-up", lineStyle: "elbow-sharp", nodeShape: "sharp", rootShape: "sharp", hGap: 20, vGap: 44, tapered: false, rainbow: false },
    { id: "org-up-bezier", name: "向上柔线树", category: "组织架构", structure: "org-up", lineStyle: "bezier", nodeShape: "pill", rootShape: "pill", hGap: 24, vGap: 50, tapered: false, rainbow: true },
    { id: "org-down-minimal", name: "极简树状图", category: "组织架构", structure: "org-down", lineStyle: "elbow-round", nodeShape: "underline", rootShape: "rounded", hGap: 24, vGap: 46, tapered: false, rainbow: true },

    // 39-44: 缩进目录树 (Indented Trees)
    { id: "tree-right-classic", name: "向右目录树", category: "缩进目录", structure: "tree-right", lineStyle: "elbow-round", nodeShape: "rounded", rootShape: "rounded", hGap: 36, vGap: 12, tapered: false, rainbow: true },
    { id: "tree-right-minimal", name: "文档大纲树", category: "缩进目录", structure: "tree-right", lineStyle: "elbow-sharp", nodeShape: "borderless", rootShape: "rounded", hGap: 32, vGap: 10, tapered: false, rainbow: false },
    { id: "tree-right-underline", name: "笔记缩进树", category: "缩进目录", structure: "tree-right", lineStyle: "elbow-round", nodeShape: "underline", rootShape: "pill", hGap: 34, vGap: 12, tapered: false, rainbow: true },
    { id: "tree-left-classic", name: "向左目录树", category: "缩进目录", structure: "tree-left", lineStyle: "elbow-round", nodeShape: "rounded", rootShape: "rounded", hGap: 36, vGap: 12, tapered: false, rainbow: true },
    { id: "tree-left-minimal", name: "左向大纲树", category: "缩进目录", structure: "tree-left", lineStyle: "elbow-sharp", nodeShape: "borderless", rootShape: "rounded", hGap: 32, vGap: 10, tapered: false, rainbow: false },
    { id: "tree-right-compact", name: "密集清单树", category: "缩进目录", structure: "tree-right", lineStyle: "elbow-sharp", nodeShape: "sharp", rootShape: "sharp", hGap: 28, vGap: 8, tapered: false, rainbow: true },

    // 45-50: 时间轴 (Timelines)
    { id: "timeline-h-classic", name: "交替时间轴", category: "时间规划", structure: "timeline-h", lineStyle: "elbow-round", nodeShape: "rounded", rootShape: "pill", hGap: 44, vGap: 30, tapered: false, rainbow: true },
    { id: "timeline-h-pill", name: "里程碑胶囊", category: "时间规划", structure: "timeline-h", lineStyle: "straight", nodeShape: "pill", rootShape: "pill", hGap: 48, vGap: 32, tapered: false, rainbow: true },
    { id: "timeline-h-sharp", name: "项目甘特轴", category: "时间规划", structure: "timeline-h", lineStyle: "elbow-sharp", nodeShape: "sharp", rootShape: "sharp", hGap: 40, vGap: 26, tapered: false, rainbow: false },
    { id: "timeline-v-classic", name: "垂直时间轴", category: "时间规划", structure: "timeline-v", lineStyle: "elbow-round", nodeShape: "rounded", rootShape: "pill", hGap: 44, vGap: 24, tapered: false, rainbow: true },
    { id: "timeline-v-minimal", name: "极简历程线", category: "时间规划", structure: "timeline-v", lineStyle: "straight", nodeShape: "underline", rootShape: "rounded", hGap: 42, vGap: 22, tapered: false, rainbow: true },
    { id: "timeline-v-card", name: "历史事件轴", category: "时间规划", structure: "timeline-v", lineStyle: "bezier", nodeShape: "rounded", rootShape: "hexagon", hGap: 48, vGap: 28, tapered: false, rainbow: true },

    // 51-54: 鱼骨图 & 手动自由画布 (Fishbone & Manual)
    { id: "fishbone-classic", name: "经典鱼骨图", category: "因果与自由", structure: "fishbone-right", lineStyle: "straight", nodeShape: "rounded", rootShape: "hexagon", hGap: 48, vGap: 22, tapered: false, rainbow: true },
    { id: "fishbone-underline", name: "分析鱼骨图", category: "因果与自由", structure: "fishbone-right", lineStyle: "straight", nodeShape: "underline", rootShape: "pill", hGap: 48, vGap: 20, tapered: false, rainbow: true },
    { id: "manual-freeform", name: "自由拖拽画布", category: "因果与自由", structure: "manual", lineStyle: "bezier", nodeShape: "rounded", rootShape: "pill", hGap: 56, vGap: 20, tapered: false, rainbow: true },
    { id: "manual-board", name: "自由白板模式", category: "因果与自由", structure: "manual", lineStyle: "straight", nodeShape: "sharp", rootShape: "rounded", hGap: 52, vGap: 18, tapered: false, rainbow: false }
  ];

  function thumbNodeSvg(x, y, w, h, shape, fill, stroke) {
    if (shape === "underline") {
      return '<line x1="' + x + '" y1="' + (y + h) + '" x2="' + (x + w) + '" y2="' + (y + h) + '" stroke="' + stroke + '" stroke-width="2" stroke-linecap="round"/>' +
             '<rect x="' + (x + 2) + '" y="' + (y + 1.5) + '" width="' + Math.max(4, w - 4) + '" height="' + Math.max(2, h - 3.5) + '" rx="1.5" fill="' + stroke + '" opacity="0.22"/>';
    }
    if (shape === "borderless") {
      return '<rect x="' + x + '" y="' + (y + 1) + '" width="' + w + '" height="' + Math.max(3, h - 2) + '" rx="2" fill="' + stroke + '" opacity="0.28"/>';
    }
    if (shape === "hexagon") {
      const k = Math.min(3.5, h * 0.45);
      const pts = (x + k) + "," + y + " " + (x + w - k) + "," + y + " " + (x + w) + "," + (y + h / 2) + " " + (x + w - k) + "," + (y + h) + " " + (x + k) + "," + (y + h) + " " + x + "," + (y + h / 2);
      return '<polygon points="' + pts + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="1.35"/>';
    }
    const rx = shape === "pill" ? (h / 2) : (shape === "sharp" ? 1 : 3);
    return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + rx + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="1.35"/>';
  }

  function thumbConnSvg(x1, y1, x2, y2, lineStyle, col, verticalAxis) {
    const sw = lineStyle === "tapered" ? 2.2 : 1.45;
    if (lineStyle === "straight" || lineStyle === "tapered") {
      return '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" stroke="' + col + '" stroke-width="' + sw + '" stroke-linecap="round"/>';
    }
    if (lineStyle === "elbow-sharp" || lineStyle === "elbow-round" || lineStyle === "brace") {
      if (verticalAxis) {
        const my = (y1 + y2) / 2;
        return '<path d="M' + x1 + ' ' + y1 + ' V' + my + ' H' + x2 + ' V' + y2 + '" fill="none" stroke="' + col + '" stroke-width="1.45" stroke-linejoin="' + (lineStyle === "elbow-round" ? "round" : "miter") + '"/>';
      }
      const mx = x1 + (x2 - x1) * 0.45;
      return '<path d="M' + x1 + ' ' + y1 + ' H' + mx + ' V' + y2 + ' H' + x2 + '" fill="none" stroke="' + col + '" stroke-width="1.45" stroke-linejoin="' + (lineStyle === "elbow-round" ? "round" : "miter") + '"/>';
    }
    if (verticalAxis) {
      const cy = (y1 + y2) / 2;
      return '<path d="M' + x1 + ' ' + y1 + ' C' + x1 + ' ' + cy + ',' + x2 + ' ' + cy + ',' + x2 + ' ' + y2 + '" fill="none" stroke="' + col + '" stroke-width="1.45" stroke-linecap="round"/>';
    }
    const cx = (x1 + x2) / 2;
    return '<path d="M' + x1 + ' ' + y1 + ' C' + cx + ' ' + y1 + ',' + cx + ' ' + y2 + ',' + x2 + ' ' + y2 + '" fill="none" stroke="' + col + '" stroke-width="1.45" stroke-linecap="round"/>';
  }

  function renderPreviewSvg(preset) {
    const p = preset || PRESETS[0];
    const st = p.structure || "mind-balanced";
    const ls = p.lineStyle || "bezier";
    const sh = p.nodeShape || "rounded";
    const rsh = p.rootShape || "pill";
    const cols = p.rainbow !== false ? ["#16A34A", "#0EA5E9", "#F59E0B", "#EC4899"] : ["#16A34A", "#16A34A", "#16A34A", "#16A34A"];
    let parts = [];

    if (st === "mind-balanced") {
      [[10, 12, cols[0]], [10, 35, cols[1]]].forEach(function (n) {
        parts.push(thumbConnSvg(35, 27, 25, n[1] + 3.5, ls, n[2], false));
        parts.push(thumbNodeSvg(n[0], n[1], 15, 7, sh, "#fff", n[2]));
      });
      [[67, 12, cols[2]], [67, 35, cols[3]]].forEach(function (n) {
        parts.push(thumbConnSvg(57, 27, 67, n[1] + 3.5, ls, n[2], false));
        parts.push(thumbNodeSvg(n[0], n[1], 15, 7, sh, "#fff", n[2]));
      });
      parts.push(thumbNodeSvg(34, 21.5, 24, 11, rsh, "#16A34A", "#15803D"));
    } else if (st === "mind-right" || st === "logic-right") {
      const ys = [8, 23.5, 39];
      ys.forEach(function (y, i) {
        parts.push(thumbConnSvg(29, 27, 46, y + 3.5, ls, cols[i], false));
        parts.push(thumbNodeSvg(46, y, 19, 7, sh, "#fff", cols[i]));
        if (i !== 1) {
          parts.push(thumbConnSvg(65, y + 3.5, 74, y + 3.5, ls, cols[i], false));
          parts.push(thumbNodeSvg(74, y + 0.5, 11, 6, sh, "#fff", cols[i]));
        }
      });
      parts.push(thumbNodeSvg(7, 21.5, 22, 11, rsh, "#16A34A", "#15803D"));
    } else if (st === "mind-left" || st === "logic-left") {
      const ys = [8, 23.5, 39];
      ys.forEach(function (y, i) {
        parts.push(thumbConnSvg(63, 27, 46, y + 3.5, ls, cols[i], false));
        parts.push(thumbNodeSvg(27, y, 19, 7, sh, "#fff", cols[i]));
        if (i !== 1) {
          parts.push(thumbConnSvg(27, y + 3.5, 18, y + 3.5, ls, cols[i], false));
          parts.push(thumbNodeSvg(7, y + 0.5, 11, 6, sh, "#fff", cols[i]));
        }
      });
      parts.push(thumbNodeSvg(63, 21.5, 22, 11, rsh, "#16A34A", "#15803D"));
    } else if (st === "org-down") {
      [14, 46, 78].forEach(function (cx, i) {
        parts.push(thumbConnSvg(46, 17, cx, 30, ls, cols[i], true));
        parts.push(thumbNodeSvg(cx - 10, 30, 20, 7, sh, "#fff", cols[i]));
        if (i !== 1) {
          parts.push(thumbConnSvg(cx, 37, cx, 43, "straight", cols[i], true));
          parts.push(thumbNodeSvg(cx - 8, 43, 16, 5.5, sh, "#fff", cols[i]));
        }
      });
      parts.push(thumbNodeSvg(34, 6, 24, 11, rsh, "#16A34A", "#15803D"));
    } else if (st === "org-up") {
      [14, 46, 78].forEach(function (cx, i) {
        parts.push(thumbConnSvg(46, 37, cx, 24, ls, cols[i], true));
        parts.push(thumbNodeSvg(cx - 10, 17, 20, 7, sh, "#fff", cols[i]));
        if (i !== 1) {
          parts.push(thumbConnSvg(cx, 17, cx, 11, "straight", cols[i], true));
          parts.push(thumbNodeSvg(cx - 8, 5.5, 16, 5.5, sh, "#fff", cols[i]));
        }
      });
      parts.push(thumbNodeSvg(34, 37, 24, 11, rsh, "#16A34A", "#15803D"));
    } else if (st === "tree-right") {
      parts.push('<path d="M22 17 V45" stroke="' + cols[0] + '" stroke-width="1.6"/>');
      [[22, 22, 0], [31, 31, 1], [31, 41, 2]].forEach(function (n) {
        parts.push('<path d="M22 ' + (n[1] + 3.5) + ' H' + n[0] + '" stroke="' + cols[n[2]] + '" stroke-width="1.4"/>');
        parts.push(thumbNodeSvg(n[0], n[1], 36, 7, sh, "#fff", cols[n[2]]));
      });
      parts.push(thumbNodeSvg(12, 6, 26, 11, rsh, "#16A34A", "#15803D"));
    } else if (st === "tree-left") {
      parts.push('<path d="M70 17 V45" stroke="' + cols[0] + '" stroke-width="1.6"/>');
      [[34, 22, 0], [25, 31, 1], [25, 41, 2]].forEach(function (n) {
        parts.push('<path d="M70 ' + (n[1] + 3.5) + ' H' + (n[0] + 36) + '" stroke="' + cols[n[2]] + '" stroke-width="1.4"/>');
        parts.push(thumbNodeSvg(n[0], n[1], 36, 7, sh, "#fff", cols[n[2]]));
      });
      parts.push(thumbNodeSvg(54, 6, 26, 11, rsh, "#16A34A", "#15803D"));
    } else if (st === "timeline-h") {
      parts.push('<line x1="18" y1="27" x2="84" y2="27" stroke="#94A3B8" stroke-width="1.8" stroke-linecap="round"/>');
      [[32, 9, 27, 0], [52, 38, 27, 1], [72, 9, 27, 2]].forEach(function (m) {
        parts.push('<line x1="' + m[0] + '" y1="' + (m[1] < 27 ? m[1] + 7 : m[1]) + '" x2="' + m[0] + '" y2="27" stroke="' + cols[m[3]] + '" stroke-width="1.4"/>');
        parts.push('<circle cx="' + m[0] + '" cy="27" r="2.2" fill="' + cols[m[3]] + '"/>');
        parts.push(thumbNodeSvg(m[0] - 8, m[1], 16, 7, sh, "#fff", cols[m[3]]));
      });
      parts.push(thumbNodeSvg(6, 21.5, 16, 11, rsh, "#16A34A", "#15803D"));
    } else if (st === "timeline-v") {
      parts.push('<line x1="46" y1="14" x2="46" y2="49" stroke="#94A3B8" stroke-width="1.8" stroke-linecap="round"/>');
      [[18, 21, 0], [54, 31, 1], [18, 41, 2]].forEach(function (m) {
        parts.push('<line x1="46" y1="' + (m[1] + 3.5) + '" x2="' + (m[0] < 46 ? m[0] + 20 : m[0]) + '" y2="' + (m[1] + 3.5) + '" stroke="' + cols[m[2]] + '" stroke-width="1.4"/>');
        parts.push('<circle cx="46" cy="' + (m[1] + 3.5) + '" r="2.2" fill="' + cols[m[2]] + '"/>');
        parts.push(thumbNodeSvg(m[0], m[1], 20, 7, sh, "#fff", cols[m[2]]));
      });
      parts.push(thumbNodeSvg(34, 4, 24, 10, rsh, "#16A34A", "#15803D"));
    } else if (st === "fishbone-right") {
      parts.push('<line x1="8" y1="27" x2="64" y2="27" stroke="#64748B" stroke-width="2" stroke-linecap="round"/>');
      parts.push('<line x1="28" y1="27" x2="18" y2="11" stroke="' + cols[0] + '" stroke-width="1.5"/>');
      parts.push('<line x1="50" y1="27" x2="40" y2="11" stroke="' + cols[1] + '" stroke-width="1.5"/>');
      parts.push('<line x1="28" y1="27" x2="18" y2="43" stroke="' + cols[2] + '" stroke-width="1.5"/>');
      parts.push('<line x1="50" y1="27" x2="40" y2="43" stroke="' + cols[3] + '" stroke-width="1.5"/>');
      parts.push(thumbNodeSvg(8, 7, 17, 6.5, sh, "#fff", cols[0]));
      parts.push(thumbNodeSvg(30, 7, 17, 6.5, sh, "#fff", cols[1]));
      parts.push(thumbNodeSvg(8, 40.5, 17, 6.5, sh, "#fff", cols[2]));
      parts.push(thumbNodeSvg(30, 40.5, 17, 6.5, sh, "#fff", cols[3]));
      parts.push(thumbNodeSvg(63, 20.5, 22, 13, rsh, "#16A34A", "#15803D"));
    } else {
      // manual freeform board
      parts.push('<path d="M26 16 Q42 10 56 19" fill="none" stroke="' + cols[1] + '" stroke-width="1.4" stroke-dasharray="3 2"/>');
      parts.push('<path d="M38 28 Q50 38 66 36" fill="none" stroke="' + cols[2] + '" stroke-width="1.4" stroke-dasharray="3 2"/>');
      parts.push(thumbNodeSvg(8, 9, 20, 8, sh, "#fff", cols[0]));
      parts.push(thumbNodeSvg(56, 14, 24, 8, sh, "#fff", cols[1]));
      parts.push(thumbNodeSvg(20, 26, 24, 10, rsh, "#16A34A", "#15803D"));
      parts.push(thumbNodeSvg(62, 34, 22, 8, sh, "#fff", cols[2]));
    }

    return '<svg class="layout-diagram-svg" viewBox="0 0 92 54" aria-hidden="true">' + parts.join("") + "</svg>";
  }

  MS.LayoutPresets = {
    STRUCTURE_LABELS: STRUCTURE_LABELS,
    SHAPE_LABELS: SHAPE_LABELS,
    LINE_LABELS: LINE_LABELS,
    list: PRESETS,
    renderPreviewSvg: renderPreviewSvg,
    getById: function (id, customList) {
      const all = customList ? PRESETS.concat(customList) : PRESETS;
      return all.find(function (p) { return p.id === id; }) || PRESETS[0];
    }
  };
})(window);
