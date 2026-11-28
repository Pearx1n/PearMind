/* MindSpace Unified Node Lead-Icon Library (84 icons matching app stroke/duotone UI style) */
(function (global) {
  "use strict";
  const MS = (global.MS = global.MS || {});
  const SVG_NS = "http://www.w3.org/2000/svg";

  function makeList() {
    return [
      // === 核心标记 (12) ===
      { id: "spark", name: "重点灵感", category: "核心标记", nodes: [
        ["path", { d: "M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z", fill: "currentColor", "fill-opacity": "0.14" }],
        ["path", { d: "M19 4v3M20.5 5.5h-3" }]
      ]},
      { id: "star", name: "星标", category: "核心标记", nodes: [
        ["polygon", { points: "12 3 14.9 8.9 21 9.8 16.5 14.1 17.6 20.2 12 17.3 6.4 20.2 7.5 14.1 3 9.8 9.1 8.9 12 3", fill: "currentColor", "fill-opacity": "0.14" }]
      ]},
      { id: "flag", name: "里程旗", category: "核心标记", nodes: [
        ["path", { d: "M5 21V4" }],
        ["path", { d: "M5 4h11l-1.8 4L16 12H5", fill: "currentColor", "fill-opacity": "0.15" }]
      ]},
      { id: "pin", name: "图钉置顶", category: "核心标记", nodes: [
        ["path", { d: "M15 4l5 5-2 2-3.5-1.5L11 13v4l-2 2-3-3-3-3 2-2h4l3.5-3.5L11 4z", fill: "currentColor", "fill-opacity": "0.14" }],
        ["line", { x1: "9", y1: "15", x2: "4", y2: "20" }]
      ]},
      { id: "bookmark", name: "书签", category: "核心标记", nodes: [
        ["path", { d: "M6 4h12a1 1 0 011 1v16l-7-4-7 4V5a1 1 0 011-1z", fill: "currentColor", "fill-opacity": "0.14" }]
      ]},
      { id: "award", name: "荣誉勋章", category: "核心标记", nodes: [
        ["circle", { cx: "12", cy: "9", r: "5.5", fill: "currentColor", "fill-opacity": "0.14" }],
        ["polyline", { points: "8.5 13.8 7 21 12 18.5 17 21 15.5 13.8" }]
      ]},
      { id: "crown", name: "核心VIP", category: "核心标记", nodes: [
        ["path", { d: "M3 8l4.5 4.5L12 5l4.5 7.5L21 8l-2 11H5L3 8z", fill: "currentColor", "fill-opacity": "0.14" }]
      ]},
      { id: "heart", name: "喜爱关注", category: "核心标记", nodes: [
        ["path", { d: "M12 20s-7-4.4-8.5-9A4.8 4.8 0 0112 6.5 4.8 4.8 0 0120.5 11c-1.5 4.6-8.5 9-8.5 9z", fill: "currentColor", "fill-opacity": "0.14" }]
      ]},
      { id: "flame", name: "高热度", category: "核心标记", nodes: [
        ["path", { d: "M12 2.5c2 3 5.5 5.2 5.5 10a5.5 5.5 0 11-11 0c0-2.5 1.1-4.3 2.5-5.8.2 1.8 1.2 2.6 2.2 2.6-.3-2.5.1-4.7.8-6.8z", fill: "currentColor", "fill-opacity": "0.14" }]
      ]},
      { id: "bolt", name: "高优先级", category: "核心标记", nodes: [
        ["polygon", { points: "13 2 4 14 11 14 10 22 20 10 13 10 13 2", fill: "currentColor", "fill-opacity": "0.15" }]
      ]},
      { id: "gem", name: "关键价值", category: "核心标记", nodes: [
        ["polygon", { points: "6 4 18 4 22 9.5 12 20.5 2 9.5 6 4", fill: "currentColor", "fill-opacity": "0.14" }],
        ["line", { x1: "2", y1: "9.5", x2: "22", y2: "9.5" }],
        ["polyline", { points: "12 20.5 9 9.5 12 4 15 9.5 12 20.5" }]
      ]},
      { id: "target", name: "聚焦目标", category: "核心标记", nodes: [
        ["circle", { cx: "12", cy: "12", r: "8.5", fill: "currentColor", "fill-opacity": "0.12" }],
        ["circle", { cx: "12", cy: "12", r: "4.5" }],
        ["circle", { cx: "12", cy: "12", r: "1.3", fill: "currentColor" }]
      ]},

      // === 状态进度 (12) ===
      { id: "check-circle", name: "已完成", category: "状态进度", nodes: [
        ["circle", { cx: "12", cy: "12", r: "8.5", fill: "currentColor", "fill-opacity": "0.14" }],
        ["polyline", { points: "8.5 12.2 11 14.7 15.8 9.5" }]
      ]},
      { id: "clock", name: "日程时间", category: "状态进度", nodes: [
        ["circle", { cx: "12", cy: "12", r: "8.5", fill: "currentColor", "fill-opacity": "0.12" }],
        ["polyline", { points: "12 7.5 12 12 15.2 13.8" }]
      ]},
      { id: "hourglass", name: "等待中", category: "状态进度", nodes: [
        ["line", { x1: "6", y1: "3.5", x2: "18", y2: "3.5" }],
        ["line", { x1: "6", y1: "20.5", x2: "18", y2: "20.5" }],
        ["path", { d: "M7.5 3.5c0 4 4.5 6.5 4.5 8.5s-4.5 4.5-4.5 8.5h9c0-4-4.5-6.5-4.5-8.5s4.5-4.5 4.5-8.5z", fill: "currentColor", "fill-opacity": "0.14" }]
      ]},
      { id: "play-circle", name: "进行中", category: "状态进度", nodes: [
        ["circle", { cx: "12", cy: "12", r: "8.5", fill: "currentColor", "fill-opacity": "0.12" }],
        ["polygon", { points: "10 8.5 16 12 10 15.5 10 8.5", fill: "currentColor" }]
      ]},
      { id: "pause-circle", name: "已暂停", category: "状态进度", nodes: [
        ["circle", { cx: "12", cy: "12", r: "8.5", fill: "currentColor", "fill-opacity": "0.12" }],
        ["line", { x1: "10", y1: "9", x2: "10", y2: "15" }],
        ["line", { x1: "14", y1: "9", x2: "14", y2: "15" }]
      ]},
      { id: "alert-circle", name: "风险警示", category: "状态进度", nodes: [
        ["circle", { cx: "12", cy: "12", r: "8.5", fill: "currentColor", "fill-opacity": "0.14" }],
        ["line", { x1: "12", y1: "8", x2: "12", y2: "12.5" }],
        ["circle", { cx: "12", cy: "16", r: "0.9", fill: "currentColor" }]
      ]},
      { id: "info-circle", name: "补充说明", category: "状态进度", nodes: [
        ["circle", { cx: "12", cy: "12", r: "8.5", fill: "currentColor", "fill-opacity": "0.12" }],
        ["circle", { cx: "12", cy: "8", r: "0.9", fill: "currentColor" }],
        ["line", { x1: "12", y1: "11.5", x2: "12", y2: "16.5" }]
      ]},
      { id: "help-circle", name: "待确认问题", category: "状态进度", nodes: [
        ["circle", { cx: "12", cy: "12", r: "8.5", fill: "currentColor", "fill-opacity": "0.12" }],
        ["path", { d: "M9.5 9.5a2.6 2.6 0 014.8 1.2c0 1.6-2.3 2-2.3 3.3" }],
        ["circle", { cx: "12", cy: "16.8", r: "0.9", fill: "currentColor" }]
      ]},
      { id: "shield-check", name: "安全保障", category: "状态进度", nodes: [
        ["path", { d: "M12 3l7 3v5.5c0 4.5-3 7.8-7 9.5-4-1.7-7-5-7-9.5V6l7-3z", fill: "currentColor", "fill-opacity": "0.14" }],
        ["polyline", { points: "9 12 11 14 15.5 9.5" }]
      ]},
      { id: "lock", name: "锁定限制", category: "状态进度", nodes: [
        ["rect", { x: "5.5", y: "10.5", width: "13", height: "9", rx: "2", fill: "currentColor", "fill-opacity": "0.14" }],
        ["path", { d: "M8.5 10.5V7.5a3.5 3.5 0 017 0v3" }]
      ]},
      { id: "unlock", name: "已解锁", category: "状态进度", nodes: [
        ["rect", { x: "5.5", y: "10.5", width: "13", height: "9", rx: "2", fill: "currentColor", "fill-opacity": "0.14" }],
        ["path", { d: "M8.5 10.5V7.5a3.5 3.5 0 016.6-1.5" }]
      ]},
      { id: "refresh", name: "循环迭代", category: "状态进度", nodes: [
        ["path", { d: "M20 7.5A8.5 8.5 0 005.5 6.8L4 8.5" }],
        ["polyline", { points: "4 4 4 8.5 8.5 8.5" }],
        ["path", { d: "M4 16.5a8.5 8.5 0 0014.5.7L20 15.5" }],
        ["polyline", { points: "20 20 20 15.5 15.5 15.5" }]
      ]},

      // === 思维逻辑 (12) ===
      { id: "bulb", name: "创意想法", category: "思维逻辑", nodes: [
        ["path", { d: "M9 17.5h6M9.8 20.5h4.4" }],
        ["path", { d: "M12 3a6 6 0 00-4 10.5c.8.8 1.2 1.7 1.3 2.5h5.4c.1-.8.5-1.7 1.3-2.5A6 6 0 0012 3z", fill: "currentColor", "fill-opacity": "0.14" }]
      ]},
      { id: "compass", name: "方向战略", category: "思维逻辑", nodes: [
        ["circle", { cx: "12", cy: "12", r: "8.5", fill: "currentColor", "fill-opacity": "0.12" }],
        ["polygon", { points: "15.5 8.5 13.4 13.4 8.5 15.5 10.6 10.6 15.5 8.5", fill: "currentColor", "fill-opacity": "0.24" }]
      ]},
      { id: "layers", name: "层级架构", category: "思维逻辑", nodes: [
        ["polygon", { points: "12 3.5 20.5 8 12 12.5 3.5 8 12 3.5", fill: "currentColor", "fill-opacity": "0.15" }],
        ["polyline", { points: "3.5 12 12 16.5 20.5 12" }],
        ["polyline", { points: "3.5 16 12 20.5 20.5 16" }]
      ]},
      { id: "git-branch", name: "分支衍生", category: "思维逻辑", nodes: [
        ["circle", { cx: "7", cy: "6", r: "2.3", fill: "currentColor", "fill-opacity": "0.18" }],
        ["circle", { cx: "17", cy: "8", r: "2.3", fill: "currentColor", "fill-opacity": "0.18" }],
        ["circle", { cx: "7", cy: "18", r: "2.3", fill: "currentColor", "fill-opacity": "0.18" }],
        ["line", { x1: "7", y1: "8.3", x2: "7", y2: "15.7" }],
        ["path", { d: "M17 10.3c0 3.2-3 4.2-10 5.4" }]
      ]},
      { id: "shuffle", name: "多路径融合", category: "思维逻辑", nodes: [
        ["polyline", { points: "16 4 20 4 20 8" }],
        ["line", { x1: "4", y1: "20", x2: "20", y2: "4" }],
        ["polyline", { points: "20 16 20 20 16 20" }],
        ["line", { x1: "14.5", y1: "14.5", x2: "20", y2: "20" }],
        ["line", { x1: "4", y1: "4", x2: "9.5", y2: "9.5" }]
      ]},
      { id: "filter", name: "筛选提炼", category: "思维逻辑", nodes: [
        ["polygon", { points: "3.5 5 20.5 5 14 13 14 19 10 20.5 10 13 3.5 5", fill: "currentColor", "fill-opacity": "0.14" }]
      ]},
      { id: "scale", name: "权衡对比", category: "思维逻辑", nodes: [
        ["line", { x1: "12", y1: "4", x2: "12", y2: "20" }],
        ["line", { x1: "8", y1: "20", x2: "16", y2: "20" }],
        ["line", { x1: "5", y1: "7", x2: "19", y2: "7" }],
        ["path", { d: "M5 7l-2 6h4l-2-6zM19 7l-2 6h4l-2-6z", fill: "currentColor", "fill-opacity": "0.15" }]
      ]},
      { id: "puzzle", name: "模块拼图", category: "思维逻辑", nodes: [
        ["path", { d: "M5 8h4a2 2 0 114 0h4v4a2 2 0 110 4v4H5v-4a2 2 0 100-4V8z", fill: "currentColor", "fill-opacity": "0.14" }]
      ]},
      { id: "loop", name: "闭环反馈", category: "思维逻辑", nodes: [
        ["path", { d: "M17 8.5a5 5 0 00-7 0L7.2 11.3a3.5 3.5 0 105 5L14 14.5" }],
        ["path", { d: "M7 15.5a5 5 0 007 0l2.8-2.8a3.5 3.5 0 10-5-5L10 9.5" }]
      ]},
      { id: "flow", name: "流程图步", category: "思维逻辑", nodes: [
        ["rect", { x: "3.5", y: "4.5", width: "6.5", height: "5.5", rx: "1.5", fill: "currentColor", "fill-opacity": "0.15" }],
        ["rect", { x: "14", y: "14", width: "6.5", height: "5.5", rx: "1.5", fill: "currentColor", "fill-opacity": "0.15" }],
        ["path", { d: "M10 7.2h4a2 2 0 012 2V14" }]
      ]},
      { id: "sitemap", name: "体系结构", category: "思维逻辑", nodes: [
        ["rect", { x: "9", y: "3.5", width: "6", height: "4.5", rx: "1.2", fill: "currentColor", "fill-opacity": "0.16" }],
        ["rect", { x: "3.5", y: "15.5", width: "5.5", height: "4.5", rx: "1.2", fill: "currentColor", "fill-opacity": "0.14" }],
        ["rect", { x: "15", y: "15.5", width: "5.5", height: "4.5", rx: "1.2", fill: "currentColor", "fill-opacity": "0.14" }],
        ["path", { d: "M12 8v3.5M6.2 15.5v-4h11.6v4" }]
      ]},
      { id: "milestone", name: "关键节点", category: "思维逻辑", nodes: [
        ["path", { d: "M4 6h12l3 3.5L16 13H4V6z", fill: "currentColor", "fill-opacity": "0.15" }],
        ["line", { x1: "10", y1: "13", x2: "10", y2: "20.5" }]
      ]},

      // === 文档办公 (12) ===
      { id: "file-text", name: "文档资料", category: "文档办公", nodes: [
        ["path", { d: "M6 3.5h8.5L18.5 7.5V20.5H6z", fill: "currentColor", "fill-opacity": "0.12" }],
        ["polyline", { points: "14.5 3.5 14.5 7.5 18.5 7.5" }],
        ["line", { x1: "9", y1: "12", x2: "15.5", y2: "12" }],
        ["line", { x1: "9", y1: "15.8", x2: "13.5", y2: "15.8" }]
      ]},
      { id: "folder", name: "目录分类", category: "文档办公", nodes: [
        ["path", { d: "M3.5 6.5a2 2 0 012-2h4.2l2 2h6.8a2 2 0 012 2v9a2 2 0 01-2 2h-13a2 2 0 01-2-2z", fill: "currentColor", "fill-opacity": "0.14" }]
      ]},
      { id: "clipboard", name: "清单任务", category: "文档办公", nodes: [
        ["rect", { x: "5.5", y: "5", width: "13", height: "15.5", rx: "2", fill: "currentColor", "fill-opacity": "0.12" }],
        ["rect", { x: "9", y: "3", width: "6", height: "3.5", rx: "1" }],
        ["line", { x1: "9", y1: "11.5", x2: "15", y2: "11.5" }],
        ["line", { x1: "9", y1: "15.5", x2: "13", y2: "15.5" }]
      ]},
      { id: "calendar", name: "排期计划", category: "文档办公", nodes: [
        ["rect", { x: "4", y: "5.5", width: "16", height: "14.5", rx: "2", fill: "currentColor", "fill-opacity": "0.12" }],
        ["line", { x1: "4", y1: "10", x2: "20", y2: "10" }],
        ["line", { x1: "8.5", y1: "3.5", x2: "8.5", y2: "6.8" }],
        ["line", { x1: "15.5", y1: "3.5", x2: "15.5", y2: "6.8" }]
      ]},
      { id: "tag", name: "标签分类", category: "文档办公", nodes: [
        ["path", { d: "M4 4h7.2l8.3 8.3a1.5 1.5 0 010 2.1l-5.1 5.1a1.5 1.5 0 01-2.1 0L4 11.2V4z", fill: "currentColor", "fill-opacity": "0.14" }],
        ["circle", { cx: "8", cy: "8", r: "1.2", fill: "currentColor" }]
      ]},
      { id: "paperclip", name: "附件参考", category: "文档办公", nodes: [
        ["path", { d: "M17.5 11.5l-7 7a4.2 4.2 0 01-6-6l7.5-7.5a2.8 2.8 0 014 4l-7.2 7.2a1.4 1.4 0 01-2-2l6.2-6.2" }]
      ]},
      { id: "inbox", name: "收集箱", category: "文档办公", nodes: [
        ["path", { d: "M4 13l2.2-8h11.6L20 13v6a1.5 1.5 0 01-1.5 1.5h-13A1.5 1.5 0 014 19v-6z", fill: "currentColor", "fill-opacity": "0.12" }],
        ["polyline", { points: "4 13 9 13 10.5 15.5 13.5 15.5 15 13 20 13" }]
      ]},
      { id: "archive", name: "归档汇总", category: "文档办公", nodes: [
        ["rect", { x: "3.5", y: "4.5", width: "17", height: "4", rx: "1", fill: "currentColor", "fill-opacity": "0.15" }],
        ["path", { d: "M5 8.5v10a1.5 1.5 0 001.5 1.5h11a1.5 1.5 0 001.5-1.5v-10" }],
        ["line", { x1: "10", y1: "12.5", x2: "14", y2: "12.5" }]
      ]},
      { id: "book-open", name: "阅读学习", category: "文档办公", nodes: [
        ["path", { d: "M12 6.5c-2.5-1.8-5.5-2-8-1v13c2.5-1 5.5-.8 8 1 2.5-1.8 5.5-2 8-1v-13c-2.5-1-5.5-.8-8 1z", fill: "currentColor", "fill-opacity": "0.12" }],
        ["line", { x1: "12", y1: "6.5", x2: "12", y2: "19.5" }]
      ]},
      { id: "pen", name: "撰写记录", category: "文档办公", nodes: [
        ["path", { d: "M15.5 4.5l4 4L8.5 19.5H4.5v-4z", fill: "currentColor", "fill-opacity": "0.14" }],
        ["line", { x1: "13", y1: "7", x2: "17", y2: "11" }]
      ]},
      { id: "mail", name: "沟通邮件", category: "文档办公", nodes: [
        ["rect", { x: "3.5", y: "5.5", width: "17", height: "13", rx: "2", fill: "currentColor", "fill-opacity": "0.12" }],
        ["polyline", { points: "4 6.5 12 13 20 6.5" }]
      ]},
      { id: "bell", name: "提醒通知", category: "文档办公", nodes: [
        ["path", { d: "M6.5 16.5h11l-1.3-2.5V10a4.2 4.2 0 10-8.4 0v4l-1.3 2.5z", fill: "currentColor", "fill-opacity": "0.14" }],
        ["path", { d: "M10.2 19a2 2 0 003.6 0" }]
      ]},

      // === 研发技术 (12) ===
      { id: "code", name: "代码实现", category: "研发技术", nodes: [
        ["polyline", { points: "8 8 3.5 12 8 16" }],
        ["polyline", { points: "16 8 20.5 12 16 16" }],
        ["line", { x1: "13.5", y1: "6", x2: "10.5", y2: "18" }]
      ]},
      { id: "terminal", name: "命令行", category: "研发技术", nodes: [
        ["rect", { x: "3.5", y: "5", width: "17", height: "14", rx: "2", fill: "currentColor", "fill-opacity": "0.12" }],
        ["polyline", { points: "7 9.5 10.2 12 7 14.5" }],
        ["line", { x1: "12.5", y1: "14.5", x2: "16.5", y2: "14.5" }]
      ]},
      { id: "cpu", name: "核心引擎", category: "研发技术", nodes: [
        ["rect", { x: "6.5", y: "6.5", width: "11", height: "11", rx: "2", fill: "currentColor", "fill-opacity": "0.14" }],
        ["rect", { x: "10", y: "10", width: "4", height: "4" }],
        ["path", { d: "M9.5 3.5v3M14.5 3.5v3M9.5 17.5v3M14.5 17.5v3M3.5 9.5h3M3.5 14.5h3M17.5 9.5h3M17.5 14.5h3" }]
      ]},
      { id: "database", name: "数据存储", category: "研发技术", nodes: [
        ["ellipse", { cx: "12", cy: "6.5", rx: "7", ry: "2.8", fill: "currentColor", "fill-opacity": "0.15" }],
        ["path", { d: "M5 6.5v11c0 1.6 3.1 2.8 7 2.8s7-1.2 7-2.8v-11" }],
        ["path", { d: "M5 12c0 1.6 3.1 2.8 7 2.8s7-1.2 7-2.8" }]
      ]},
      { id: "server", name: "服务端部署", category: "研发技术", nodes: [
        ["rect", { x: "4", y: "4.5", width: "16", height: "6", rx: "1.5", fill: "currentColor", "fill-opacity": "0.14" }],
        ["rect", { x: "4", y: "13.5", width: "16", height: "6", rx: "1.5", fill: "currentColor", "fill-opacity": "0.14" }],
        ["circle", { cx: "7.5", cy: "7.5", r: "0.9", fill: "currentColor" }],
        ["circle", { cx: "7.5", cy: "16.5", r: "0.9", fill: "currentColor" }]
      ]},
      { id: "bug", name: "缺陷排查", category: "研发技术", nodes: [
        ["rect", { x: "8", y: "8", width: "8", height: "10", rx: "4", fill: "currentColor", "fill-opacity": "0.14" }],
        ["path", { d: "M9 8V6a3 3 0 016 0v2M5 10l3 1.5M19 10l-3 1.5M4.5 14H8M16 14h3.5M6 18l2.5-1.5M18 18l-2.5-1.5" }]
      ]},
      { id: "wrench", name: "工具调优", category: "研发技术", nodes: [
        ["path", { d: "M14.5 5.5a4.5 4.5 0 00-5.8 5.8L4 16l4 4 4.7-4.7a4.5 4.5 0 005.8-5.8l-2.5 2.5-2-2 2.5-2.5z", fill: "currentColor", "fill-opacity": "0.14" }]
      ]},
      { id: "sliders", name: "参数配置", category: "研发技术", nodes: [
        ["line", { x1: "4", y1: "7", x2: "20", y2: "7" }],
        ["line", { x1: "4", y1: "12", x2: "20", y2: "12" }],
        ["line", { x1: "4", y1: "17", x2: "20", y2: "17" }],
        ["circle", { cx: "9", cy: "7", r: "2", fill: "currentColor" }],
        ["circle", { cx: "15", cy: "12", r: "2", fill: "currentColor" }],
        ["circle", { cx: "10", cy: "17", r: "2", fill: "currentColor" }]
      ]},
      { id: "globe", name: "网络全球", category: "研发技术", nodes: [
        ["circle", { cx: "12", cy: "12", r: "8.5", fill: "currentColor", "fill-opacity": "0.12" }],
        ["ellipse", { cx: "12", cy: "12", rx: "3.8", ry: "8.5" }],
        ["line", { x1: "3.8", y1: "12", x2: "20.2", y2: "12" }]
      ]},
      { id: "cloud", name: "云端同步", category: "研发技术", nodes: [
        ["path", { d: "M7 18h10.2a3.8 3.8 0 00.5-7.6A5.2 5.2 0 007.4 9.2 3.8 3.8 0 007 18z", fill: "currentColor", "fill-opacity": "0.14" }]
      ]},
      { id: "wifi", name: "无线连接", category: "研发技术", nodes: [
        ["path", { d: "M4.5 9.5a11 11 0 0115 0M7.5 13a7 7 0 019 0M10.2 16.5a3 3 0 013.6 0" }],
        ["circle", { cx: "12", cy: "19", r: "1", fill: "currentColor" }]
      ]},
      { id: "key", name: "密钥权限", category: "研发技术", nodes: [
        ["circle", { cx: "8", cy: "14.5", r: "3.8", fill: "currentColor", "fill-opacity": "0.14" }],
        ["polyline", { points: "11 12 18.5 4.5 20 6 17.5 8.5 19 10" }]
      ]},

      // === 商业数据 (12) ===
      { id: "trending-up", name: "增长趋势", category: "商业数据", nodes: [
        ["polyline", { points: "3.5 16.5 9.5 10.5 13.5 14 20.5 7" }],
        ["polyline", { points: "15.5 7 20.5 7 20.5 12" }]
      ]},
      { id: "bar-chart", name: "柱状统计", category: "商业数据", nodes: [
        ["rect", { x: "4.5", y: "12", width: "3.5", height: "7.5", rx: "1", fill: "currentColor", "fill-opacity": "0.16" }],
        ["rect", { x: "10.2", y: "7", width: "3.5", height: "12.5", rx: "1", fill: "currentColor", "fill-opacity": "0.16" }],
        ["rect", { x: "16", y: "4.5", width: "3.5", height: "15", rx: "1", fill: "currentColor", "fill-opacity": "0.16" }]
      ]},
      { id: "pie-chart", name: "占比分析", category: "商业数据", nodes: [
        ["path", { d: "M12 4a8 8 0 108 8h-8V4z", fill: "currentColor", "fill-opacity": "0.14" }],
        ["path", { d: "M14.5 3.8A7.5 7.5 0 0120.2 9.5H14.5V3.8z", fill: "currentColor", "fill-opacity": "0.24" }]
      ]},
      { id: "briefcase", name: "商务项目", category: "商业数据", nodes: [
        ["rect", { x: "3.5", y: "7.5", width: "17", height: "12", rx: "2", fill: "currentColor", "fill-opacity": "0.13" }],
        ["path", { d: "M9 7.5V5.2a1.2 1.2 0 011.2-1.2h3.6A1.2 1.2 0 0115 5.2v2.3" }],
        ["line", { x1: "3.5", y1: "12.5", x2: "20.5", y2: "12.5" }]
      ]},
      { id: "users", name: "团队协作", category: "商业数据", nodes: [
        ["circle", { cx: "9", cy: "8.5", r: "3", fill: "currentColor", "fill-opacity": "0.14" }],
        ["path", { d: "M3.5 18.5a5.5 5.5 0 0111 0" }],
        ["circle", { cx: "16.5", cy: "9.5", r: "2.3" }],
        ["path", { d: "M15.5 14.5a4.5 4.5 0 015 4" }]
      ]},
      { id: "user", name: "负责人", category: "商业数据", nodes: [
        ["circle", { cx: "12", cy: "8", r: "3.5", fill: "currentColor", "fill-opacity": "0.15" }],
        ["path", { d: "M5 19.5a7 7 0 0114 0", fill: "currentColor", "fill-opacity": "0.12" }]
      ]},
      { id: "building", name: "组织公司", category: "商业数据", nodes: [
        ["rect", { x: "5", y: "4", width: "14", height: "16", rx: "1.5", fill: "currentColor", "fill-opacity": "0.12" }],
        ["path", { d: "M9 8h1.5M13.5 8H15M9 12h1.5M13.5 12H15M10.5 20v-4h3v4" }]
      ]},
      { id: "wallet", name: "预算成本", category: "商业数据", nodes: [
        ["rect", { x: "3.5", y: "6", width: "17", height: "12.5", rx: "2", fill: "currentColor", "fill-opacity": "0.13" }],
        ["path", { d: "M15 10.5h5.5v4H15a2 2 0 010-4z", fill: "currentColor", "fill-opacity": "0.2" }]
      ]},
      { id: "coins", name: "营收指标", category: "商业数据", nodes: [
        ["ellipse", { cx: "9.5", cy: "7.5", rx: "5", ry: "2.5", fill: "currentColor", "fill-opacity": "0.16" }],
        ["path", { d: "M4.5 7.5v8c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5v-8" }],
        ["circle", { cx: "16.5", cy: "15.5", r: "3.5", fill: "currentColor", "fill-opacity": "0.14" }]
      ]},
      { id: "rocket", name: "上线发布", category: "商业数据", nodes: [
        ["path", { d: "M12 3c4 2 6.5 6 6.5 10l-4 2.5H9.5L5.5 13c0-4 2.5-8 6.5-10z", fill: "currentColor", "fill-opacity": "0.14" }],
        ["circle", { cx: "12", cy: "10", r: "1.5", fill: "currentColor" }],
        ["path", { d: "M9.5 17.5L8 20.5M14.5 17.5l1.5 3" }]
      ]},
      { id: "megaphone", name: "运营宣发", category: "商业数据", nodes: [
        ["path", { d: "M4 11v2a2 2 0 002 2h2.5l7.5 3.5V5.5L8.5 9H6a2 2 0 00-2 2z", fill: "currentColor", "fill-opacity": "0.14" }],
        ["path", { d: "M8.5 15l1.2 4" }]
      ]},
      { id: "trophy", name: "里程碑成果", category: "商业数据", nodes: [
        ["path", { d: "M7 4.5h10v5a5 5 0 01-10 0v-5z", fill: "currentColor", "fill-opacity": "0.14" }],
        ["path", { d: "M7 6H4.5a2 2 0 000 4H7M17 6h2.5a2 2 0 010 4H17M12 14.5v4.5M8.5 19.5h7" }]
      ]},

      // === 学习生活 (12) ===
      { id: "graduation", name: "课程知识", category: "学习生活", nodes: [
        ["polygon", { points: "12 4.5 21 9 12 13.5 3 9 12 4.5", fill: "currentColor", "fill-opacity": "0.15" }],
        ["path", { d: "M7 11.2v5c0 1.6 2.2 2.8 5 2.8s5-1.2 5-2.8v-5" }],
        ["line", { x1: "20", y1: "9.5", x2: "20", y2: "15.5" }]
      ]},
      { id: "microscope", name: "深度调研", category: "学习生活", nodes: [
        ["path", { d: "M9 4l4 1.5-2.5 6.5-4-1.5z", fill: "currentColor", "fill-opacity": "0.15" }],
        ["path", { d: "M12 8.5a5 5 0 013.5 9.5H6M4.5 20h15" }]
      ]},
      { id: "music", name: "灵感媒体", category: "学习生活", nodes: [
        ["path", { d: "M9 17.5V6.5l10-2v11" }],
        ["circle", { cx: "7", cy: "17.5", r: "2.3", fill: "currentColor", "fill-opacity": "0.16" }],
        ["circle", { cx: "17", cy: "15.5", r: "2.3", fill: "currentColor", "fill-opacity": "0.16" }]
      ]},
      { id: "camera", name: "视觉记录", category: "学习生活", nodes: [
        ["path", { d: "M4 8.5h3l1.5-2.5h7L17 8.5h3a1.5 1.5 0 011.5 1.5v8a1.5 1.5 0 01-1.5 1.5H4A1.5 1.5 0 012.5 18v-8A1.5 1.5 0 014 8.5z", fill: "currentColor", "fill-opacity": "0.12" }],
        ["circle", { cx: "12", cy: "13.5", r: "3.2", fill: "currentColor", "fill-opacity": "0.16" }]
      ]},
      { id: "video", name: "视频教程", category: "学习生活", nodes: [
        ["rect", { x: "3", y: "6.5", width: "12.5", height: "11", rx: "2", fill: "currentColor", "fill-opacity": "0.13" }],
        ["polygon", { points: "15.5 10.5 21 7.5 21 16.5 15.5 13.5 15.5 10.5", fill: "currentColor", "fill-opacity": "0.18" }]
      ]},
      { id: "map-pin", name: "地点行程", category: "学习生活", nodes: [
        ["path", { d: "M12 20.5s-6-5.2-6-10a6 6 0 1112 0c0 4.8-6 10-6 10z", fill: "currentColor", "fill-opacity": "0.14" }],
        ["circle", { cx: "12", cy: "10.5", r: "2" }]
      ]},
      { id: "sun", name: "晨间/亮点", category: "学习生活", nodes: [
        ["circle", { cx: "12", cy: "12", r: "4", fill: "currentColor", "fill-opacity": "0.16" }],
        ["path", { d: "M12 3v2M12 19v2M4.5 12H2.5M21.5 12h-2M6 6l-1.5-1.5M19.5 19.5L18 18M18 6l1.5-1.5M4.5 19.5L6 18" }]
      ]},
      { id: "moon", name: "夜读/复盘", category: "学习生活", nodes: [
        ["path", { d: "M18.5 14.2A7 7 0 019.8 5.5a7 7 0 108.7 8.7z", fill: "currentColor", "fill-opacity": "0.15" }]
      ]},
      { id: "coffee", name: "休息讨论", category: "学习生活", nodes: [
        ["path", { d: "M5 10h10.5v5a4.5 4.5 0 01-4.5 4.5H9.5A4.5 4.5 0 015 15v-5z", fill: "currentColor", "fill-opacity": "0.14" }],
        ["path", { d: "M15.5 11H18a2 2 0 010 4h-2.5M8 4.5v2.5M12 4.5v2.5" }]
      ]},
      { id: "palette", name: "设计风格", category: "学习生活", nodes: [
        ["path", { d: "M12 3.5a8.5 8.5 0 000 17 2.2 2.2 0 002.2-2.2c0-.6-.2-1.1-.6-1.5-.4-.4-.2-1.2.5-1.2h2.2a4 4 0 004.2-4.1A8 8 0 0012 3.5z", fill: "currentColor", "fill-opacity": "0.13" }],
        ["circle", { cx: "8.5", cy: "10", r: "1", fill: "currentColor" }],
        ["circle", { cx: "12.5", cy: "7.8", r: "1", fill: "currentColor" }],
        ["circle", { cx: "16", cy: "10.5", r: "1", fill: "currentColor" }]
      ]},
      { id: "cube", name: "三维对象", category: "学习生活", nodes: [
        ["polygon", { points: "12 3 20 7.5 20 16.5 12 21 4 16.5 4 7.5 12 3", fill: "currentColor", "fill-opacity": "0.12" }],
        ["polyline", { points: "4 7.5 12 12 20 7.5" }],
        ["line", { x1: "12", y1: "12", x2: "12", y2: "21" }]
      ]},
      { id: "home", name: "总览首页", category: "学习生活", nodes: [
        ["path", { d: "M4 10.5L12 4l8 6.5V19a1.5 1.5 0 01-1.5 1.5h-4V14.5h-5v6h-4A1.5 1.5 0 014 19v-8.5z", fill: "currentColor", "fill-opacity": "0.14" }]
      ]}
    ];
  }

  const list = makeList();
  const byIdMap = {};
  list.forEach(function (ic) { byIdMap[ic.id] = ic; });

  function byId(id) {
    return byIdMap[id] || null;
  }

  function esc(v) {
    return String(v).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  }

  function toHtmlSvg(id, sizePx, colorCss) {
    const ic = byId(id) || list[0];
    const sz = sizePx || 18;
    const col = colorCss || "currentColor";
    let inner = "";
    for (let i = 0; i < ic.nodes.length; i++) {
      const item = ic.nodes[i];
      const tag = item[0];
      const attrs = item[1];
      let aStr = "";
      Object.keys(attrs).forEach(function (k) {
        aStr += " " + k + '="' + esc(attrs[k]) + '"';
      });
      inner += "<" + tag + aStr + "/>";
    }
    return '<svg viewBox="0 0 24 24" width="' + sz + '" height="' + sz + '" fill="none" stroke="' + esc(col) +
      '" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="display:block;flex-shrink:0;">' +
      inner + "</svg>";
  }

  function createSvgGroup(id, x, y, sizePx, colorCss) {
    const ic = byId(id);
    if (!ic) return null;
    const sz = sizePx || 16;
    const scale = sz / 24;
    const col = colorCss || "currentColor";
    const g = document.createElementNS(SVG_NS, "g");
    g.setAttribute("data-lead-icon-graphic", "1");
    g.setAttribute("transform", "translate(" + x + "," + y + ") scale(" + scale.toFixed(4) + ")");
    g.setAttribute("fill", "none");
    g.setAttribute("stroke", col);
    g.setAttribute("stroke-width", "2.0");
    g.setAttribute("stroke-linecap", "round");
    g.setAttribute("stroke-linejoin", "round");
    g.setAttribute("color", col);

    for (let i = 0; i < ic.nodes.length; i++) {
      const item = ic.nodes[i];
      const el = document.createElementNS(SVG_NS, item[0]);
      const attrs = item[1];
      Object.keys(attrs).forEach(function (k) {
        el.setAttribute(k, String(attrs[k]));
      });
      g.appendChild(el);
    }
    return g;
  }

  MS.NodeIcons = {
    list: list,
    byId: byId,
    toHtmlSvg: toHtmlSvg,
    createSvgGroup: createSvgGroup
  };
})(window);
