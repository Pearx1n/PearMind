/* Floating Apple Notes / Finder Style File Sidebar (Recent, Favorites, Open Docs, Local Folders & Tags) */
import { el, state, hooks, Host, persistSettings, showToast, createBlankDoc } from "./state.js";
import { getEntryDisplayName, normalizeFilePathKey } from "./doc-session.js";
import { openInputModal, openConfirmModal } from "./modals-core.js";
import { isFavoritePath, toggleFavoritePath, openDocumentLibrary } from "./doc-library.js";
import { svgIcon } from "./icons-svg.js";

const MS = (window.MS = window.MS || {});

let searchQuery = "";
let activeTagFilter = "";
const DEFAULT_TAGS = ["工作", "学习", "灵感", "规划"];
let contextActions = { onOpenPath: null, onOpenVisio: null, onNewDoc: null, onGuardUnsaved: null, onActivePathRenamed: null, onClosePath: null };

function validateFileName(val) {
  if (!val || !val.trim()) return "文件名不能为空";
  if (/[\\/:*?"<>|]/.test(val)) return '文件名不能包含 \\ / : * ? " < > | 等非法字符';
  return "";
}

function getFileTag(filePath) {
  if (!filePath || !state.settings.fileTags) return "";
  return state.settings.fileTags[normalizeFilePathKey(filePath)] || "";
}

function setFileTag(filePath, tag) {
  if (!filePath) return;
  state.settings.fileTags = Object.assign({}, state.settings.fileTags || {});
  const k = normalizeFilePathKey(filePath);
  if (!tag) delete state.settings.fileTags[k];
  else state.settings.fileTags[k] = tag;
  persistSettings();
  renderFileSidebarList();
}

export function setFileSidebarHandlers(handlers) {
  contextActions = Object.assign(contextActions, handlers || {});
}

export async function refreshFileSidebar(folderOverride) {
  if (folderOverride) state.currentFolder = folderOverride;
  if (!state.currentFolder) {
    if (state.fileSidebarOpen) renderFileSidebar();
    return;
  }
  try {
    const res = await Host.request("fs.listDir", { folder: state.currentFolder });
    if (res && Array.isArray(res.files)) {
      state.currentFolder = res.folder || state.currentFolder;
      state.folderFiles = res.files;
      renderFileSidebar();
    }
  } catch (err) {
    showToast("读取文件夹失败：" + (err.message || err));
  }
}

export function toggleFileSidebar(forceOpen) {
  state.fileSidebarOpen = typeof forceOpen === "boolean" ? forceOpen : !state.fileSidebarOpen;
  const sb = el("file-sidebar");
  if (sb) sb.classList.toggle("open", state.fileSidebarOpen);
  const ws = el("main-workspace");
  if (ws) ws.classList.toggle("has-left-panel", state.fileSidebarOpen);
  const btn = el("btn-toggle-sidebar");
  if (btn) btn.classList.toggle("active", state.fileSidebarOpen);
  if (state.fileSidebarOpen) {
    renderFileSidebar();
    refreshFileSidebar();
  }
}

function pinCurrentFolder() {
  if (!state.currentFolder) return;
  const list = state.settings.pinnedFolders || [];
  if (list.indexOf(state.currentFolder) < 0) {
    state.settings.pinnedFolders = [state.currentFolder].concat(list).slice(0, 8);
    persistSettings();
    renderFileSidebar();
    showToast("已固定文件夹到侧栏");
  }
}

function formatPinnedDisplayName(folderPath, allPinned) {
  const parts = String(folderPath || "").split(/[\\/]/).filter(Boolean);
  const leaf = parts[parts.length - 1] || folderPath;
  const dupCount = allPinned.filter((p) => {
    const ps = String(p || "").split(/[\\/]/).filter(Boolean);
    return (ps[ps.length - 1] || p).toLowerCase() === leaf.toLowerCase();
  }).length;
  if (dupCount > 1 && parts.length >= 2) {
    return parts[parts.length - 2] + "/" + leaf;
  }
  return leaf;
}

function showFileContextMenu(x, y, fileObj) {
  const menu = el("file-ctx-menu");
  if (!menu) return;
  menu.innerHTML = "";
  const isFav = fileObj && fileObj.path ? isFavoritePath(fileObj.path) : false;
  const curTag = fileObj && fileObj.path ? getFileTag(fileObj.path) : "";
  const items = [
    {
      icon: "filePlus",
      label: "新建 .mind 文件",
      fn: async () => {
        const name = await openInputModal("新建 .mind 思维导图", "输入新建文件名（自动附加 .mind）：", "新思维导图", {
          confirmLabel: "创建并打开",
          validate: validateFileName
        });
        if (!name) return;
        try {
          const content = MS.IO.toMindSpaceJson(createBlankDoc());
          const created = await Host.request("fs.createFile", { folder: state.currentFolder, name, content });
          await refreshFileSidebar();
          if (created && created.path && contextActions.onOpenPath) await contextActions.onOpenPath(created.path);
        } catch (err) {
          showToast("新建文件失败：" + (err.message || err));
        }
      }
    },
    fileObj && fileObj.path ? {
      icon: isFav ? "starFilled" : "star",
      label: isFav ? "取消个人收藏" : "加入个人收藏",
      fn: () => {
        const nowStar = toggleFavoritePath(fileObj.path);
        showToast(nowStar ? "已加入个人收藏" : "已取消收藏");
        renderFileSidebarList();
      }
    } : null,
    fileObj && fileObj.path ? {
      icon: "tag",
      label: curTag ? ("修改标签（当前：" + curTag + "）") : "设置分类标签…",
      fn: async () => {
        const nextTag = await openInputModal("设置文稿标签", "输入标签名（如：工作 / 学习 / 灵感 / 规划，留空清除）：", curTag, { confirmLabel: "保存标签" });
        if (nextTag === null) return;
        setFileTag(fileObj.path, nextTag.trim());
        showToast(nextTag.trim() ? ("已标记为 #" + nextTag.trim()) : "已清除文稿标签");
      }
    } : null,
    fileObj ? {
      icon: "edit",
      label: "重命名",
      fn: async () => {
        const nextName = await openInputModal("重命名文件", "输入新的文件名：", fileObj.name, {
          confirmLabel: "确认重命名",
          validate: validateFileName
        });
        if (!nextName || nextName === fileObj.name) return;
        try {
          const res = await Host.request("fs.renameFile", { path: fileObj.path, newName: nextName });
          if (contextActions.onActivePathRenamed && res && res.path) contextActions.onActivePathRenamed(fileObj.path, res.path, res.name);
          await refreshFileSidebar();
          showToast("已重命名为：" + (res ? res.name : nextName));
        } catch (err) {
          showToast("重命名失败：" + (err.message || err));
        }
      }
    } : null,
    fileObj ? {
      icon: "duplicate",
      label: "复制副本",
      fn: async () => {
        try {
          await Host.request("fs.duplicateFile", { path: fileObj.path });
          await refreshFileSidebar();
          showToast("已创建文件副本");
        } catch (err) {
          showToast("复制失败：" + (err.message || err));
        }
      }
    } : null,
    fileObj ? {
      icon: "folderOpen",
      label: "在文件管理器中显示",
      fn: () => Host.send("fs.revealInExplorer", { path: fileObj.path })
    } : null,
    fileObj ? {
      icon: "trash",
      label: "移至回收站 / 废纸篓",
      danger: true,
      fn: async () => {
        const confirmed = await openConfirmModal(
          "移至回收站 / 废纸篓",
          "确定要将「" + fileObj.name + "」移至系统回收站或废纸篓吗？" +
            ((state.docs || []).some((d) => d && d.dirty && d.path && normalizeFilePathKey(d.path) === normalizeFilePathKey(fileObj.path))
              ? "（注意：该文档当前在编辑器中还有未保存修改！）"
              : ""),
          { confirmLabel: "确认删除", danger: true }
        );
        if (!confirmed) return;
        try {
          await Host.request("fs.deleteFile", { path: fileObj.path });
          if (contextActions.onClosePath) contextActions.onClosePath(fileObj.path);
          await refreshFileSidebar();
          showToast("已移至回收站 / 废纸篓：" + fileObj.name);
        } catch (err) {
          showToast("删除失败：" + (err.message || err));
        }
      }
    } : null
  ].filter(Boolean);

  items.forEach((it) => {
    const row = document.createElement("div");
    row.className = "ctx-item" + (it.danger ? " danger" : "");
    row.innerHTML = svgIcon(it.icon, 14) + "<span></span>";
    row.querySelector("span").textContent = it.label;
    row.onclick = () => { menu.classList.remove("open"); it.fn(); };
    menu.appendChild(row);
  });
  menu.style.left = Math.min(window.innerWidth - 230, x) + "px";
  menu.style.top = Math.min(window.innerHeight - 280, Math.max(12, y)) + "px";
  menu.classList.add("open");
}

export async function switchToLocalFile(path) {
  if (!path) return;
  if (contextActions.onOpenPath) await contextActions.onOpenPath(path);
  renderFileSidebar();
}

export function renderFileSidebar() {
  const sb = el("file-sidebar");
  if (!sb) return;
  sb.classList.toggle("open", state.fileSidebarOpen);
  if (!state.fileSidebarOpen) return;

  if (!sb._initialized) {
    sb._initialized = true;
    sb.innerHTML =
      '<div class="fs-hdr">' +
        '<span class="fs-hdr-title">' + svgIcon("library", 15) + '<span>文稿</span></span>' +
        '<div class="fs-hdr-actions">' +
          '<button type="button" class="icon-btn-sm icon-btn-only" id="fs-lib-btn" title="打开文稿库与模板">' + svgIcon("templates", 14) + '</button>' +
          '<button type="button" class="icon-btn-sm icon-btn-only" id="fs-new-btn" title="新建 .mind 文稿">' + svgIcon("filePlus", 14) + '</button>' +
          '<button type="button" class="icon-btn-sm icon-btn-only" id="fs-pick-btn" title="切换本地文件夹">' + svgIcon("folderOpen", 14) + '</button>' +
          '<button type="button" class="icon-btn-sm icon-btn-only" id="fs-pin-btn" title="固定当前文件夹">' + svgIcon("pin", 13) + '</button>' +
          '<button type="button" class="icon-btn-sm icon-btn-only" id="fs-hide-btn" title="收起侧栏">' + svgIcon("close", 13) + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="fs-search-wrap">' +
        '<div class="fs-search-box">' +
          '<span class="fs-search-ico">' + svgIcon("search", 13) + '</span>' +
          '<input type="text" id="fs-search-inp" class="fs-search" placeholder="输入要查找的内容" />' +
        '</div>' +
      '</div>' +
      '<div class="fs-scroll" id="fs-scroll-list"></div>';

    sb.querySelector("#fs-lib-btn").onclick = () => openDocumentLibrary("all");
    sb.querySelector("#fs-hide-btn").onclick = () => toggleFileSidebar(false);
    sb.querySelector("#fs-pin-btn").onclick = pinCurrentFolder;
    sb.querySelector("#fs-pick-btn").onclick = async () => {
      try {
        const res = await Host.request("fs.pickFolder", {});
        if (res && !res.canceled && res.folder) {
          state.currentFolder = res.folder;
          state.folderFiles = res.files || [];
          renderFileSidebar();
        }
      } catch (err) {
        showToast("打开文件夹失败：" + (err.message || err));
      }
    };
    sb.querySelector("#fs-new-btn").onclick = async () => {
      if (contextActions.onGuardUnsaved) {
        const ok = await contextActions.onGuardUnsaved();
        if (!ok) return;
      }
      try {
        const doc = createBlankDoc();
        const res = await Host.request("fs.createFile", {
          folder: state.currentFolder,
          name: "思维导图-" + new Date().toISOString().slice(11, 19).replace(/:/g, "") + ".mind",
          content: MS.IO.toMindSpaceJson(doc)
        });
        await refreshFileSidebar();
        if (res && res.path && contextActions.onOpenPath) await contextActions.onOpenPath(res.path);
      } catch (err) {
        showToast("新建导图失败：" + (err.message || err));
      }
    };
    sb.querySelector("#fs-search-inp").oninput = (e) => {
      searchQuery = String(e.target.value || "").trim().toLowerCase();
      renderFileSidebarList();
    };
  }
  renderFileSidebarList();
}

function appendFileRow(frag, opts) {
  const row = document.createElement("div");
  row.className = "fs-item is-file" + (opts.active ? " active" : "");
  if (opts.dataPath) row.setAttribute("data-sidebar-file", opts.dataPath);
  const ico = document.createElement("span");
  ico.className = "fs-item-ico";
  ico.innerHTML = svgIcon(opts.icon || "fileText", 14);
  const sp = document.createElement("span");
  sp.className = "fs-item-name";
  sp.textContent = opts.label;
  sp.title = opts.tooltip || opts.label;
  row.appendChild(ico);
  row.appendChild(sp);
  if (opts.tag) {
    const tg = document.createElement("span");
    tg.className = "fs-item-meta";
    tg.textContent = "#" + opts.tag;
    row.appendChild(tg);
  } else if (opts.meta) {
    const mt = document.createElement("span");
    mt.className = "fs-item-meta";
    mt.textContent = opts.meta;
    row.appendChild(mt);
  }
  if (opts.starPath) {
    const fav = isFavoritePath(opts.starPath);
    const sb = document.createElement("button");
    sb.type = "button";
    sb.className = "fs-star-btn" + (fav ? " starred" : "");
    sb.title = fav ? "取消收藏" : "收藏";
    sb.innerHTML = svgIcon(fav ? "starFilled" : "star", 12);
    sb.onclick = (e) => {
      e.stopPropagation();
      toggleFavoritePath(opts.starPath);
      renderFileSidebarList();
    };
    row.appendChild(sb);
  }
  row.onclick = opts.onClick;
  if (opts.onContext) row.oncontextmenu = opts.onContext;
  frag.appendChild(row);
}

export function renderFileSidebarList() {
  const listEl = el("fs-scroll-list");
  if (!listEl) return;
  const prevScroll = listEl.scrollTop;
  const activeEntry = state.docs[state.activeDocIdx];
  const activePath = (activeEntry && activeEntry.path) || "";
  const activePathLow = activePath.toLowerCase();
  const frag = document.createDocumentFragment();

  // 1. Tag Classification Strip
  const customTags = Object.values(state.settings.fileTags || {});
  const allTags = Array.from(new Set(DEFAULT_TAGS.concat(customTags))).filter(Boolean);
  const tagHdr = document.createElement("div");
  tagHdr.className = "fs-sec-title";
  tagHdr.innerHTML = '<span class="fs-sec-label">' + svgIcon("tag", 12) + '<span>标签分类</span></span>';
  frag.appendChild(tagHdr);
  const tagStrip = document.createElement("div");
  tagStrip.className = "fs-tag-strip";
  [""].concat(allTags).forEach((t) => {
    const pill = document.createElement("button");
    pill.type = "button";
    pill.className = "fs-tag-pill" + (activeTagFilter === t ? " active" : "");
    pill.textContent = t ? ("#" + t) : "全部";
    pill.onclick = () => { activeTagFilter = t; renderFileSidebarList(); };
    tagStrip.appendChild(pill);
  });
  frag.appendChild(tagStrip);

  const matchTagAndQuery = (filePath, name) => {
    const tag = filePath ? getFileTag(filePath) : "";
    if (activeTagFilter && tag !== activeTagFilter) return false;
    if (searchQuery && (String(name || "") + " " + String(filePath || "") + " " + tag).toLowerCase().indexOf(searchQuery) < 0) return false;
    return true;
  };

  // 2. Open Documents (全部文稿 - 当前会话)
  if ((state.docs || []).length && !activeTagFilter) {
    const openDocs = state.docs.filter((d) => !searchQuery || getEntryDisplayName(d).toLowerCase().indexOf(searchQuery) >= 0);
    if (openDocs.length) {
      const oHdr = document.createElement("div");
      oHdr.className = "fs-sec-title";
      oHdr.innerHTML = '<span class="fs-sec-label">' + svgIcon("library", 12) + '<span>全部文稿</span></span><span class="fs-sec-count">' + openDocs.length + "</span>";
      frag.appendChild(oHdr);
      openDocs.forEach((d) => {
        const realIdx = state.docs.indexOf(d);
        appendFileRow(frag, {
          icon: "mindmap",
          label: getEntryDisplayName(d),
          tooltip: d.path || "当前会话文稿",
          meta: d.dirty ? "未保存" : "",
          active: realIdx === state.activeDocIdx,
          starPath: d.path || "",
          onClick: () => { if (hooks.switchDocTab) hooks.switchDocTab(realIdx); }
        });
      });
    }
  }

  // 3. Favorites (个人收藏)
  const favPaths = (state.settings.favoriteFiles || []).filter((p) => matchTagAndQuery(p, String(p).split(/[\\/]/).pop()));
  if (favPaths.length) {
    const favHdr = document.createElement("div");
    favHdr.className = "fs-sec-title";
    favHdr.innerHTML = '<span class="fs-sec-label">' + svgIcon("star", 12) + '<span>个人收藏</span></span><span class="fs-sec-count">' + favPaths.length + "</span>";
    frag.appendChild(favHdr);
    favPaths.forEach((fp) => {
      const name = String(fp).split(/[\\/]/).pop() || fp;
      appendFileRow(frag, {
        label: name.replace(/\.(mind|pearmind|mindspace)$/i, ""),
        tooltip: fp,
        tag: getFileTag(fp),
        active: activePathLow && activePathLow === String(fp).toLowerCase(),
        starPath: fp,
        onClick: () => switchToLocalFile(fp),
        onContext: (e) => { e.preventDefault(); showFileContextMenu(e.clientX, e.clientY, { path: fp, name }); }
      });
    });
  }

  // 4. Recent Files (最近打开)
  const recents = (state.recentFiles || []).slice(0, 6).filter((rf) => matchTagAndQuery(rf.path, rf.title || rf.path));
  if (recents.length) {
    const rHdr = document.createElement("div");
    rHdr.className = "fs-sec-title";
    rHdr.innerHTML = '<span class="fs-sec-label">' + svgIcon("clock", 12) + '<span>最近打开</span></span><span class="fs-sec-count">' + recents.length + "</span>";
    frag.appendChild(rHdr);
    recents.forEach((rf) => {
      appendFileRow(frag, {
        label: rf.title || rf.path,
        tooltip: rf.path,
        tag: getFileTag(rf.path),
        active: activePathLow && activePathLow === String(rf.path || "").toLowerCase(),
        starPath: rf.path,
        onClick: () => switchToLocalFile(rf.path),
        onContext: (e) => { e.preventDefault(); showFileContextMenu(e.clientX, e.clientY, { path: rf.path, name: rf.title || rf.path }); }
      });
    });
  }

  // 5. Pinned Folders + Local Folder Files
  const pinnedAll = state.settings.pinnedFolders || [];
  const filteredPinned = pinnedAll.filter((p) => {
    const disp = formatPinnedDisplayName(p, pinnedAll).toLowerCase();
    return !searchQuery || disp.indexOf(searchQuery) >= 0 || p.toLowerCase().indexOf(searchQuery) >= 0;
  });
  if (filteredPinned.length) {
    const pHdr = document.createElement("div");
    pHdr.className = "fs-sec-title";
    pHdr.innerHTML = '<span class="fs-sec-label">' + svgIcon("pin", 12) + '<span>固定文件夹</span></span><span class="fs-sec-count">' + filteredPinned.length + "</span>";
    frag.appendChild(pHdr);
    filteredPinned.forEach((folderPath) => {
      const row = document.createElement("div");
      row.className = "fs-item is-folder" + (folderPath === state.currentFolder ? " active" : "");
      const ico = document.createElement("span");
      ico.className = "fs-item-ico";
      ico.innerHTML = svgIcon("folder", 14);
      const sp = document.createElement("span");
      sp.className = "fs-item-name";
      sp.textContent = formatPinnedDisplayName(folderPath, pinnedAll);
      sp.title = folderPath;
      const unpin = document.createElement("button");
      unpin.type = "button";
      unpin.className = "fs-unpin-btn";
      unpin.innerHTML = svgIcon("close", 12);
      unpin.title = "取消固定";
      unpin.onclick = (e) => {
        e.stopPropagation();
        state.settings.pinnedFolders = pinnedAll.filter((x) => x !== folderPath);
        persistSettings();
        renderFileSidebarList();
      };
      row.appendChild(ico); row.appendChild(sp); row.appendChild(unpin);
      row.onclick = () => refreshFileSidebar(folderPath);
      frag.appendChild(row);
    });
  }

  const curFolderName = (state.currentFolder || "本地文件夹").split(/[\\/]/).filter(Boolean).pop() || state.currentFolder;
  const filteredFiles = (state.folderFiles || []).filter((f) => matchTagAndQuery(f.path, f.name));
  const fHdr = document.createElement("div");
  fHdr.className = "fs-sec-title";
  fHdr.innerHTML = '<span class="fs-sec-label">' + svgIcon("folderOpen", 12) + '<span class="fs-sec-folder-name"></span></span><span class="fs-sec-count">' + filteredFiles.length + "</span>";
  fHdr.querySelector(".fs-sec-folder-name").textContent = curFolderName;
  frag.appendChild(fHdr);

  filteredFiles.forEach((f) => {
    appendFileRow(frag, {
      dataPath: f.path,
      label: f.name,
      tooltip: f.path,
      tag: getFileTag(f.path),
      meta: f.modifiedMs ? new Date(f.modifiedMs).toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" }) : "",
      active: activePathLow && activePathLow === String(f.path || "").toLowerCase(),
      starPath: f.path,
      onClick: () => switchToLocalFile(f.path),
      onContext: (e) => { e.preventDefault(); showFileContextMenu(e.clientX, e.clientY, f); }
    });
  });

  if (!filteredFiles.length) {
    const empty = document.createElement("div");
    empty.className = "fs-empty";
    empty.textContent = (searchQuery || activeTagFilter) ? "未找到匹配的文稿" : "当前目录暂无本地 .mind 文稿";
    frag.appendChild(empty);
  }

  listEl.innerHTML = "";
  listEl.appendChild(frag);
  listEl.scrollTop = prevScroll;
}
