/* macOS Finder / Keynote Document Library & Visual SVG Template Picker */
import {
  el, state, hooks, persistSettings, showToast, createBlankDoc
} from "./state.js";
import { getEntryDisplayName, normalizeFilePathKey } from "./doc-session.js";
import { escHtml } from "./modals-core.js";
import { svgIcon, brandPearSvg } from "./icons-svg.js";

const MS = (window.MS = window.MS || {});

let libSection = "templates"; // "recent" | "favorites" | "all" | "folder" | "templates"
let libSearch = "";
let libSort = "recent"; // "recent" | "name"
const thumbCache = new Map();

function makeNode(id, title, children, extra) {
  return Object.assign({
    id, title, note: "", link: "", stickers: [], task: null, image: null, drawing: null,
    latex: "", collapsed: false, layoutOverride: null, colorOverride: null, style: {},
    children: children || []
  }, extra || {});
}

export const CURATED_TEMPLATES = [
  {
    id: "true-blank",
    name: "空白导图",
    category: "基础",
    desc: "真正的单节点纯净画布，零干扰从零开始。",
    build: () => ({
      id: "doc-" + Date.now(),
      title: "中心主题",
      layoutId: "classic-bezier",
      paletteId: "fresh-pear",
      layoutOverrides: {},
      customBackground: "",
      showGrid: true,
      showRootIcon: true,
      root: makeNode("root", "中心主题", []),
      associations: [],
      summaries: []
    })
  },
  {
    id: "meeting-notes",
    name: "会议记录",
    category: "办公",
    desc: "议题、结论、行动项与负责人一目了然。",
    build: () => ({
      id: "doc-" + Date.now(),
      title: "周会纪要",
      layoutId: "right-classic",
      paletteId: "fresh-pear",
      layoutOverrides: {},
      showGrid: true,
      showRootIcon: true,
      root: makeNode("root", "项目周会纪要", [
        makeNode("m1", "核心议题", [makeNode("m1a", "需求范围对齐"), makeNode("m1b", "关键里程碑风险")]),
        makeNode("m2", "已达成结论", [makeNode("m2a", "本周五完成联调"), makeNode("m2b", "下周一启动灰度")]),
        makeNode("m3", "待办与跟进", [
          makeNode("m3a", "整理发布清单", [], { task: { enabled: true, done: false } }),
          makeNode("m3b", "同步测试报告", [], { task: { enabled: true, done: true } })
        ])
      ]),
      associations: [],
      summaries: []
    })
  },
  {
    id: "product-design",
    name: "产品设计",
    category: "产品",
    desc: "从用户洞察、信息架构到交互体验全景拆解。",
    build: () => ({
      id: "doc-" + Date.now(),
      title: "产品设计方案",
      layoutId: "classic-bezier",
      paletteId: "fresh-pear",
      layoutOverrides: {},
      showGrid: true,
      showRootIcon: true,
      root: makeNode("root", "新版本产品设计", [
        makeNode("pd1", "用户场景", [makeNode("pd1a", "首次启动引导"), makeNode("pd1b", "高频编辑流")]),
        makeNode("pd2", "视觉语言", [makeNode("pd2a", "液态玻璃材质"), makeNode("pd2b", "浅深色双主题")]),
        makeNode("pd3", "核心功能", [makeNode("pd3a", "画布优先体验"), makeNode("pd3b", "大纲双向同步")]),
        makeNode("pd4", "验收指标", [makeNode("pd4a", "启动 < 500ms"), makeNode("pd4b", "60fps 平滑缩放")])
      ]),
      associations: [],
      summaries: []
    })
  },
  {
    id: "travel-plan",
    name: "旅行计划",
    category: "生活",
    desc: "行程安排、交通住宿、必去清单与行前准备。",
    build: () => ({
      id: "doc-" + Date.now(),
      title: "轻松旅行计划",
      layoutId: "classic-bezier",
      paletteId: "fresh-pear",
      layoutOverrides: {},
      showGrid: true,
      showRootIcon: true,
      root: makeNode("root", "京都五日漫游计划", [
        makeNode("t1", "行程路线", [makeNode("t1a", "D1 清水寺 · 祗园"), makeNode("t1b", "D2 岚山竹林 · 渡月桥"), makeNode("t1c", "D3 伏见稻荷 · 宇治")]),
        makeNode("t2", "交通住宿", [makeNode("t2a", "航班与机场快线"), makeNode("t2b", "四条河原町酒店")]),
        makeNode("t3", "美食清单", [makeNode("t3a", "宇治抹茶甜点"), makeNode("t3b", "怀石料理预约")]),
        makeNode("t4", "行前准备", [
          makeNode("t4a", "护照与签证检查", [], { task: { enabled: true, done: true } }),
          makeNode("t4b", "随身网络与交通卡", [], { task: { enabled: true, done: false } })
        ])
      ]),
      associations: [],
      summaries: []
    })
  }
];

export function getAllTemplates() {
  const existing = Array.isArray(MS.Templates) ? MS.Templates : [];
  const byId = new Map();
  existing.forEach((t) => byId.set(t.id, t));
  const ordered = [
    CURATED_TEMPLATES[0], // 空白导图
    byId.get("project-roadmap"),
    byId.get("book-notes"),
    CURATED_TEMPLATES[1], // 会议记录
    CURATED_TEMPLATES[2], // 产品设计
    CURATED_TEMPLATES[3], // 旅行计划
    byId.get("welcome-showcase"),
    byId.get("org-chart"),
    byId.get("fishbone-rca"),
    byId.get("okr-weekly"),
    byId.get("knowledge-math")
  ].filter(Boolean);
  return ordered;
}

export function renderDocMiniSvg(doc, cacheKey) {
  if (cacheKey && thumbCache.has(cacheKey)) return thumbCache.get(cacheKey);
  if (!doc || !doc.root || !MS.LayoutEngine) {
    return '<svg viewBox="0 0 240 150"><rect width="240" height="150" fill="var(--ms-surface-2)"/></svg>';
  }
  const layout = MS.LayoutEngine.computeLayout(doc, [], []);
  const pal = layout.palette || { bg: "#F8F9FB", rootFill: "#FFFFFF", branchColors: ["#3987F9", "#9A60ED", "#13B480", "#F78C37"] };
  const b = layout.bounds;
  const pad = 28;
  const vx = (b.minX - pad).toFixed(1);
  const vy = (b.minY - pad).toFixed(1);
  const vw = Math.max(180, b.width + pad * 2).toFixed(1);
  const vh = Math.max(112, b.height + pad * 2).toFixed(1);
  const bg = pal.isDark ? pal.bg : (pal.isLiquidGlass ? "#F8F9FB" : pal.bg);

  let out = '<svg viewBox="' + vx + " " + vy + " " + vw + " " + vh + '" preserveAspectRatio="xMidYMid meet">';
  out += '<rect x="' + vx + '" y="' + vy + '" width="' + vw + '" height="' + vh + '" fill="' + escHtml(bg) + '"/>';
  (layout.edges || []).forEach((e) => {
    if (!e.hidden && e.d) {
      out += '<path d="' + escHtml(e.d) + '" fill="none" stroke="' + escHtml(e.color || "#3987F9") + '" stroke-width="' + Math.max(2.6, (e.strokeWidth || 2) * 1.4).toFixed(1) + '" stroke-linecap="round" opacity="0.88"/>';
    }
  });
  (layout.nodes || []).forEach((n) => {
    const isRoot = n.depth === 0;
    const isL1 = n.depth === 1;
    const fill = isRoot ? (pal.isDark ? "#2C2C2E" : (pal.isLiquidGlass ? "#FFFFFF" : pal.rootFill))
      : (isL1 ? (n.branchColor || "#3987F9") : (pal.isDark ? "rgba(255,255,255,0.22)" : "rgba(29,29,31,0.12)"));
    const stroke = isRoot ? (pal.isLiquidGlass ? "rgba(29,29,31,0.16)" : pal.rootFill) : "none";
    const op = isL1 ? "0.24" : "1";
    const rx = isRoot ? Math.min(20, n.h / 2) : (isL1 ? 10 : 5);
    out += '<rect x="' + n.x.toFixed(1) + '" y="' + n.y.toFixed(1) + '" width="' + n.w.toFixed(1) + '" height="' + n.h.toFixed(1) + '" rx="' + rx + '" fill="' + escHtml(fill) + '" fill-opacity="' + op + '" stroke="' + escHtml(stroke) + '" stroke-width="' + (isRoot ? "2.4" : "0") + '"/>';
    if (isRoot) {
      out += '<circle cx="' + (n.x + 18).toFixed(1) + '" cy="' + (n.y + n.h / 2).toFixed(1) + '" r="7" fill="#65C923"/>';
      out += '<rect x="' + (n.x + 32).toFixed(1) + '" y="' + (n.y + n.h / 2 - 4).toFixed(1) + '" width="' + Math.max(24, n.w - 48).toFixed(1) + '" height="8" rx="4" fill="' + (pal.isDark ? "#F5F5F7" : "#1D1D1F") + '" opacity="0.72"/>';
    } else if (isL1) {
      out += '<rect x="' + (n.x + 10).toFixed(1) + '" y="' + (n.y + n.h / 2 - 3.5).toFixed(1) + '" width="' + Math.max(18, n.w - 20).toFixed(1) + '" height="7" rx="3.5" fill="' + escHtml(n.branchColor || "#3987F9") + '" opacity="0.88"/>';
    }
  });
  out += "</svg>";
  if (cacheKey) thumbCache.set(cacheKey, out);
  return out;
}

function buildGenericMindThumbSvg(seedStr) {
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) hash = ((hash << 5) - hash + seedStr.charCodeAt(i)) | 0;
  const cols = ["#3987F9", "#9A60ED", "#13B480", "#F78C37", "#ED597B", "#35AECB"];
  const c1 = cols[Math.abs(hash) % cols.length];
  const c2 = cols[Math.abs(hash + 2) % cols.length];
  const c3 = cols[Math.abs(hash + 4) % cols.length];
  return '<svg viewBox="0 0 240 150">' +
    '<rect width="240" height="150" fill="var(--ms-surface-2)"/>' +
    '<path d="M100 75 C78 75 72 48 54 48 M100 75 C78 75 72 102 54 102 M140 75 C162 75 168 48 186 48 M140 75 C162 75 168 102 186 102" fill="none" stroke="' + c1 + '" stroke-width="2.6" stroke-linecap="round" opacity="0.72"/>' +
    '<rect x="86" y="59" width="68" height="32" rx="14" fill="var(--ms-surface)" stroke="var(--ms-border-strong)" stroke-width="1.2"/>' +
    '<circle cx="100" cy="75" r="5" fill="#65C923"/>' +
    '<rect x="110" y="72" width="32" height="6" rx="3" fill="var(--ms-text)" opacity="0.68"/>' +
    '<rect x="18" y="38" width="40" height="20" rx="8" fill="' + c1 + '" opacity="0.22"/><rect x="24" y="45" width="28" height="6" rx="3" fill="' + c1 + '"/>' +
    '<rect x="18" y="92" width="40" height="20" rx="8" fill="' + c2 + '" opacity="0.22"/><rect x="24" y="99" width="28" height="6" rx="3" fill="' + c2 + '"/>' +
    '<rect x="182" y="38" width="40" height="20" rx="8" fill="' + c3 + '" opacity="0.22"/><rect x="188" y="45" width="28" height="6" rx="3" fill="' + c3 + '"/>' +
    '<rect x="182" y="92" width="40" height="20" rx="8" fill="' + c1 + '" opacity="0.22"/><rect x="188" y="99" width="28" height="6" rx="3" fill="' + c1 + '"/>' +
  '</svg>';
}

export function renderTemplateCards(container, onSelect) {
  if (!container) return;
  container.innerHTML = "";
  const templates = getAllTemplates();
  templates.forEach((tpl) => {
    const built = tpl.build();
    const card = document.createElement("button");
    card.type = "button";
    card.className = "template-card";
    card.setAttribute("data-tpl-id", tpl.id);
    const thumbHtml = renderDocMiniSvg(built, "tpl:" + tpl.id);
    card.innerHTML =
      '<div class="tpl-thumb-frame">' + thumbHtml + '</div>' +
      '<h4>' + escHtml(tpl.name) + '</h4>' +
      '<p>' + escHtml(tpl.desc || "") + '</p>';
    card.onclick = () => {
      if (onSelect) onSelect(tpl.build());
    };
    container.appendChild(card);
  });
}

export function isFavoritePath(filePath) {
  if (!filePath) return false;
  const key = normalizeFilePathKey(filePath);
  return (state.settings.favoriteFiles || []).some((p) => normalizeFilePathKey(p) === key);
}

export function toggleFavoritePath(filePath) {
  if (!filePath) return false;
  const key = normalizeFilePathKey(filePath);
  const cur = Array.isArray(state.settings.favoriteFiles) ? state.settings.favoriteFiles.slice() : [];
  const idx = cur.findIndex((p) => normalizeFilePathKey(p) === key);
  let starred = false;
  if (idx >= 0) cur.splice(idx, 1);
  else { cur.unshift(filePath); starred = true; }
  state.settings.favoriteFiles = cur.slice(0, 60);
  persistSettings();
  if (hooks.refreshFileSidebar) hooks.refreshFileSidebar();
  return starred;
}

function collectLibraryDocs() {
  const byKey = new Map();
  const addItem = (item) => {
    const k = item.path ? normalizeFilePathKey(item.path) : ("open:" + item.openIdx);
    const prev = byKey.get(k);
    if (!prev) byKey.set(k, item);
    else byKey.set(k, Object.assign({}, prev, item, { doc: prev.doc || item.doc }));
  };
  (state.docs || []).forEach((entry, idx) => {
    addItem({
      title: getEntryDisplayName(entry),
      path: entry.path || "",
      openIdx: idx,
      doc: entry.doc,
      modifiedMs: Date.now(),
      source: "open",
      starred: entry.path ? isFavoritePath(entry.path) : false
    });
  });
  (state.recentFiles || []).forEach((rf, i) => {
    if (!rf || !rf.path) return;
    addItem({
      title: rf.title || String(rf.path).split(/[\\/]/).pop() || rf.path,
      path: rf.path,
      modifiedMs: rf.ts || (Date.now() - (i + 1) * 60000),
      source: "recent",
      starred: isFavoritePath(rf.path)
    });
  });
  (state.folderFiles || []).forEach((f) => {
    if (!f || !f.path) return;
    addItem({
      title: String(f.name || f.path).replace(/\.(mind|pearmind|mindspace)$/i, ""),
      path: f.path,
      modifiedMs: f.modifiedMs || 0,
      source: "folder",
      starred: isFavoritePath(f.path)
    });
  });
  return Array.from(byKey.values());
}

export function isLibraryOpen() {
  const ov = el("doc-library-overlay");
  return !!(ov && ov.classList.contains("open"));
}

export function closeDocumentLibrary() {
  const ov = el("doc-library-overlay");
  if (!ov) return;
  ov.classList.remove("open");
  ov.setAttribute("aria-hidden", "true");
}

export function openDocumentLibrary(initialSection) {
  const ov = el("doc-library-overlay");
  if (!ov) return;
  if (initialSection) libSection = initialSection;
  ov.classList.add("open");
  ov.setAttribute("aria-hidden", "false");
  renderDocumentLibrary();
}

function renderDocumentLibrary() {
  const ov = el("doc-library-overlay");
  if (!ov) return;
  const allDocs = collectLibraryDocs();
  const recentDocs = allDocs.filter((d) => d.source === "recent" || d.source === "open");
  const favDocs = allDocs.filter((d) => d.starred);
  const folderDocs = allDocs.filter((d) => d.source === "folder");
  const templates = getAllTemplates();

  const navItems = [
    { id: "templates", icon: "templates", label: "模板库", count: templates.length },
    { id: "recent", icon: "clock", label: "最近打开", count: recentDocs.length },
    { id: "favorites", icon: "star", label: "个人收藏", count: favDocs.length },
    { id: "all", icon: "library", label: "全部文稿", count: allDocs.length },
    { id: "folder", icon: "folder", label: "本地文件夹", count: folderDocs.length }
  ];
  const activeMeta = navItems.find((x) => x.id === libSection) || navItems[0];

  ov.innerHTML =
    '<aside class="lib-sidebar">' +
      '<div class="lib-brand-row">' + brandPearSvg(24, "lib-pear") + '<span>PearMind 文稿库</span></div>' +
      navItems.map((it) =>
        '<button type="button" class="lib-nav-btn' + (it.id === libSection ? " active" : "") + '" data-lib-sec="' + it.id + '">' +
          '<span class="lib-nav-left">' + svgIcon(it.icon, 15) + '<span>' + it.label + '</span></span>' +
          '<span class="lib-nav-cnt">' + it.count + '</span>' +
        '</button>'
      ).join("") +
      '<div style="flex:1;"></div>' +
      '<button type="button" class="secondary-btn" id="lib-back-canvas" style="width:100%;justify-content:center;">返回当前画布</button>' +
    '</aside>' +
    '<section class="lib-main">' +
      '<div class="lib-header">' +
        '<h1 class="lib-title">' + escHtml(activeMeta.label) + '</h1>' +
        '<div class="lib-toolbar">' +
          '<div class="lib-search-wrap">' + svgIcon("search", 14) + '<input type="text" id="lib-search" class="lib-search-inp" placeholder="搜索文稿或模板..." value="' + escHtml(libSearch) + '"/></div>' +
          (libSection !== "templates"
            ? '<select id="lib-sort" class="ctrl-select" style="height:34px;border-radius:999px;"><option value="recent"' + (libSort === "recent" ? " selected" : "") + '>按最近编辑</option><option value="name"' + (libSort === "name" ? " selected" : "") + '>按名称排序</option></select>'
            : '') +
          '<button type="button" class="secondary-btn" id="lib-open-file" style="border-radius:999px;">' + svgIcon("folderOpen", 14) + '<span>打开文件</span></button>' +
          '<button type="button" class="primary-btn" id="lib-new-blank" style="border-radius:999px;">' + svgIcon("plus", 14) + '<span>新建空白导图</span></button>' +
        '</div>' +
      '</div>' +
      '<div class="lib-grid" id="lib-grid"></div>' +
    '</section>';

  ov.querySelectorAll("[data-lib-sec]").forEach((btn) => {
    btn.onclick = () => { libSection = btn.getAttribute("data-lib-sec"); renderDocumentLibrary(); };
  });
  ov.querySelector("#lib-back-canvas").onclick = closeDocumentLibrary;
  ov.querySelector("#lib-open-file").onclick = () => {
    closeDocumentLibrary();
    const btnOpen = el("btn-open");
    if (btnOpen) btnOpen.click();
  };
  ov.querySelector("#lib-new-blank").onclick = () => {
    closeDocumentLibrary();
    if (hooks.openDocInTab) hooks.openDocInTab(CURATED_TEMPLATES[0].build(), null);
  };
  const sInp = ov.querySelector("#lib-search");
  if (sInp) {
    sInp.oninput = (e) => { libSearch = String(e.target.value || "").trim().toLowerCase(); populateLibGrid(allDocs, recentDocs, favDocs, folderDocs, templates); };
  }
  const sortSel = ov.querySelector("#lib-sort");
  if (sortSel) {
    sortSel.onchange = (e) => { libSort = e.target.value; populateLibGrid(allDocs, recentDocs, favDocs, folderDocs, templates); };
  }
  populateLibGrid(allDocs, recentDocs, favDocs, folderDocs, templates);
}

function populateLibGrid(allDocs, recentDocs, favDocs, folderDocs, templates) {
  const grid = el("lib-grid");
  if (!grid) return;
  grid.innerHTML = "";
  const q = libSearch;

  if (libSection === "templates") {
    const filtered = templates.filter((t) => !q || (t.name + " " + (t.desc || "")).toLowerCase().indexOf(q) >= 0);
    filtered.forEach((tpl) => {
      const card = document.createElement("div");
      card.className = "lib-card";
      card.innerHTML =
        '<div class="lib-card-thumb">' + renderDocMiniSvg(tpl.build(), "tpl:" + tpl.id) + '</div>' +
        '<div class="lib-card-foot">' +
          '<div style="min-width:0;"><div class="lib-card-name">' + escHtml(tpl.name) + '</div><div class="lib-card-meta">' + escHtml(tpl.desc || "") + '</div></div>' +
        '</div>';
      card.onclick = () => {
        closeDocumentLibrary();
        if (hooks.openDocInTab) hooks.openDocInTab(tpl.build(), null);
      };
      grid.appendChild(card);
    });
    return;
  }

  let list = libSection === "recent" ? recentDocs : (libSection === "favorites" ? favDocs : (libSection === "folder" ? folderDocs : allDocs));
  list = list.filter((d) => !q || (d.title + " " + (d.path || "")).toLowerCase().indexOf(q) >= 0).slice();
  if (libSort === "name") list.sort((a, b) => String(a.title || "").localeCompare(String(b.title || ""), "zh-CN"));
  else list.sort((a, b) => (b.modifiedMs || 0) - (a.modifiedMs || 0));

  if (!list.length) {
    grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:64px 20px;color:var(--ms-text-muted);font-size:14px;">暂无匹配的文稿，点击右上角「新建空白导图」或切换至「模板库」开始创作。</div>';
    return;
  }

  list.forEach((item) => {
    const card = document.createElement("div");
    card.className = "lib-card";
    const thumb = item.doc ? renderDocMiniSvg(item.doc) : buildGenericMindThumbSvg(item.path || item.title);
    const timeStr = item.modifiedMs ? new Date(item.modifiedMs).toLocaleDateString("zh-CN", { month: "short", day: "numeric" }) : "已打开";
    card.innerHTML =
      '<div class="lib-card-thumb">' + thumb + '</div>' +
      '<div class="lib-card-foot">' +
        '<div style="min-width:0;flex:1;">' +
          '<div class="lib-card-name">' + escHtml(item.title) + '</div>' +
          '<div class="lib-card-meta">' + escHtml(timeStr) + (item.path ? " · 本地文稿" : " · 当前会话") + '</div>' +
        '</div>' +
        (item.path
          ? '<button type="button" class="fs-star-btn' + (item.starred ? " starred" : "") + '" title="' + (item.starred ? "取消收藏" : "加入收藏") + '">' + svgIcon(item.starred ? "starFilled" : "star", 15) + '</button>'
          : '') +
      '</div>';
    const starBtn = card.querySelector(".fs-star-btn");
    if (starBtn) {
      starBtn.onclick = (e) => {
        e.stopPropagation();
        const nowStar = toggleFavoritePath(item.path);
        showToast(nowStar ? "已添加到个人收藏" : "已取消收藏");
        renderDocumentLibrary();
      };
    }
    card.onclick = () => {
      closeDocumentLibrary();
      if (typeof item.openIdx === "number" && hooks.switchDocTab) {
        hooks.switchDocTab(item.openIdx);
      } else if (item.path && MS.App && MS.App.openDocumentByPath) {
        MS.App.openDocumentByPath(item.path);
      } else if (item.path && hooks.openDocumentByPath) {
        hooks.openDocumentByPath(item.path);
      }
    };
    grid.appendChild(card);
  });
}

MS.DocLibrary = {
  open: openDocumentLibrary,
  close: closeDocumentLibrary,
  isOpen: isLibraryOpen,
  renderTemplateCards,
  renderDocMiniSvg,
  getAllTemplates,
  isFavoritePath,
  toggleFavoritePath,
  CURATED_TEMPLATES
};
