/* Typora-Style Collapsible Local .mind File Manager Sidebar (Requirement 5) */
import { el, state, Host, persistSettings, showToast, createBlankDoc } from "./state.js";

const MS = (window.MS = window.MS || {});

let searchQuery = "";
let contextActions = { onOpenPath: null, onOpenVisio: null, onNewDoc: null, onGuardUnsaved: null, onActivePathRenamed: null, onClosePath: null };

export function setFileSidebarHandlers(handlers) {
  contextActions = Object.assign(contextActions, handlers || {});
}

export async function refreshFileSidebar(folderOverride) {
  if (folderOverride) state.currentFolder = folderOverride;
  if (!state.currentFolder) return;
  try {
    const res = await Host.request("fs.listDir", { folder: state.currentFolder });
    if (res && Array.isArray(res.files)) {
      state.currentFolder = res.folder || state.currentFolder;
      state.folderFiles = res.files;
      renderFileSidebar();
    }
  } catch (err) {}
}

export function toggleFileSidebar(forceOpen) {
  state.fileSidebarOpen = typeof forceOpen === "boolean" ? forceOpen : !state.fileSidebarOpen;
  const sb = el("file-sidebar");
  if (sb) sb.classList.toggle("open", state.fileSidebarOpen);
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
    showToast("已固定文件夹到侧栏顶部");
  }
}

function showFileContextMenu(x, y, fileObj) {
  const menu = el("file-ctx-menu");
  if (!menu) return;
  menu.innerHTML = "";
  const items = [
    {
      label: "➕ 新建 .mind 文件",
      fn: async () => {
        const name = window.prompt("输入新建文件名（默认 .mind）：", "新思维导图");
        if (!name) return;
        const content = MS.IO.toMindSpaceJson(createBlankDoc());
        const created = await Host.request("fs.createFile", { folder: state.currentFolder, name, content });
        await refreshFileSidebar();
        if (created && created.path && contextActions.onOpenPath) contextActions.onOpenPath(created.path);
      }
    },
    fileObj ? {
      label: "✏️ 重命名",
      fn: async () => {
        const nextName = window.prompt("输入新文件名：", fileObj.name);
        if (!nextName || nextName.trim() === fileObj.name) return;
        const res = await Host.request("fs.renameFile", { path: fileObj.path, newName: nextName.trim() });
        if (contextActions.onActivePathRenamed && res && res.path) contextActions.onActivePathRenamed(fileObj.path, res.path, res.name);
        await refreshFileSidebar();
        showToast("已重命名为：" + (res ? res.name : nextName));
      }
    } : null,
    fileObj ? {
      label: "📄 复制副本",
      fn: async () => {
        await Host.request("fs.duplicateFile", { path: fileObj.path });
        await refreshFileSidebar();
        showToast("已创建文件副本");
      }
    } : null,
    fileObj ? {
      label: "📂 打开所在文件夹",
      fn: () => Host.send("fs.revealInExplorer", { path: fileObj.path })
    } : null,
    fileObj ? {
      label: "🗑️ 删除文件",
      danger: true,
      fn: async () => {
        await Host.request("fs.deleteFile", { path: fileObj.path });
        if (contextActions.onClosePath) contextActions.onClosePath(fileObj.path);
        await refreshFileSidebar();
        showToast("已删除：" + fileObj.name);
      }
    } : null
  ].filter(Boolean);

  items.forEach((it) => {
    const row = document.createElement("div");
    row.className = "ctx-item" + (it.danger ? " danger" : "");
    row.textContent = it.label;
    row.onclick = () => { menu.classList.remove("open"); it.fn(); };
    menu.appendChild(row);
  });
  menu.style.left = Math.min(window.innerWidth - 200, x) + "px";
  menu.style.top = Math.min(window.innerHeight - 240, Math.max(12, y)) + "px";
  menu.classList.add("open");
}

export async function switchToLocalFile(path) {
  if (!path) return;
  if (contextActions.onGuardUnsaved) {
    const ok = await contextActions.onGuardUnsaved();
    if (!ok) return;
  }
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
        '<span>📂 本地文件</span>' +
        '<div style="display:flex;gap:3px;">' +
          '<button class="icon-btn-sm" id="fs-new-btn" title="在当前目录新建 .mind">+ 新建</button>' +
          '<button class="icon-btn-sm" id="fs-pick-btn" title="切换本地文件夹">浏览</button>' +
          '<button class="icon-btn-sm" id="fs-pin-btn" title="固定当前文件夹">📌</button>' +
          '<button class="icon-btn-sm" id="fs-hide-btn" title="收起侧栏">✕</button>' +
        '</div>' +
      '</div>' +
      '<div class="fs-search-wrap"><input type="text" id="fs-search-inp" class="fs-search" placeholder="搜索 .mind / .pearmind 文件名..." /></div>' +
      '<div class="fs-scroll" id="fs-scroll-list"></div>';

    sb.querySelector("#fs-hide-btn").onclick = () => toggleFileSidebar(false);
    sb.querySelector("#fs-pin-btn").onclick = pinCurrentFolder;
    sb.querySelector("#fs-pick-btn").onclick = async () => {
      const res = await Host.request("fs.pickFolder", {});
      if (res && !res.canceled && res.folder) {
        state.currentFolder = res.folder;
        state.folderFiles = res.files || [];
        renderFileSidebar();
      }
    };
    sb.querySelector("#fs-new-btn").onclick = async () => {
      if (contextActions.onGuardUnsaved) {
        const ok = await contextActions.onGuardUnsaved();
        if (!ok) return;
      }
      const doc = createBlankDoc();
      const res = await Host.request("fs.createFile", {
        folder: state.currentFolder,
        name: "思维导图-" + new Date().toISOString().slice(11, 19).replace(/:/g, "") + ".mind",
        content: MS.IO.toMindSpaceJson(doc)
      });
      await refreshFileSidebar();
      if (res && res.path && contextActions.onOpenPath) contextActions.onOpenPath(res.path);
    };
    sb.querySelector("#fs-search-inp").oninput = (e) => {
      searchQuery = String(e.target.value || "").trim().toLowerCase();
      renderFileSidebarList();
    };
  }
  renderFileSidebarList();
}

export function renderFileSidebarList() {
  const listEl = el("fs-scroll-list");
  if (!listEl) return;
  const activeEntry = state.docs[state.activeDocIdx];
  const activePath = (activeEntry && activeEntry.path) || "";
  const frag = document.createDocumentFragment();

  const pinned = state.settings.pinnedFolders || [];
  const pHdr = document.createElement("div"); pHdr.className = "fs-sec-title";
  pHdr.textContent = "📌 固定文件夹 (" + pinned.length + ")";
  frag.appendChild(pHdr);
  pinned.forEach((folderPath) => {
    const row = document.createElement("div");
    row.className = "fs-item" + (folderPath === state.currentFolder ? " active" : "");
    const sp = document.createElement("span"); sp.className = "fs-item-name";
    sp.textContent = folderPath.split(/[\\/]/).filter(Boolean).pop() || folderPath;
    sp.title = folderPath;
    const unpin = document.createElement("span"); unpin.className = "fs-item-meta"; unpin.textContent = "×";
    unpin.title = "取消固定";
    unpin.onclick = (e) => {
      e.stopPropagation();
      state.settings.pinnedFolders = pinned.filter((x) => x !== folderPath);
      persistSettings(); renderFileSidebarList();
    };
    row.appendChild(sp); row.appendChild(unpin);
    row.onclick = () => refreshFileSidebar(folderPath);
    frag.appendChild(row);
  });

  const recents = (state.recentFiles || []).slice(0, 6);
  if (recents.length) {
    const rHdr = document.createElement("div"); rHdr.className = "fs-sec-title"; rHdr.textContent = "🕒 最近打开";
    frag.appendChild(rHdr);
    recents.forEach((rf) => {
      if (searchQuery && (rf.title || rf.path || "").toLowerCase().indexOf(searchQuery) < 0) return;
      const row = document.createElement("div");
      row.className = "fs-item" + (activePath && activePath.toLowerCase() === String(rf.path || "").toLowerCase() ? " active" : "");
      const sp = document.createElement("span"); sp.className = "fs-item-name";
      sp.textContent = rf.title || rf.path; sp.title = rf.path;
      row.appendChild(sp);
      row.onclick = () => switchToLocalFile(rf.path);
      row.oncontextmenu = (e) => { e.preventDefault(); showFileContextMenu(e.clientX, e.clientY, { path: rf.path, name: rf.title || rf.path }); };
      frag.appendChild(row);
    });
  }

  const curFolderName = (state.currentFolder || "默认文件夹").split(/[\\/]/).filter(Boolean).pop() || state.currentFolder;
  const filteredFiles = (state.folderFiles || []).filter((f) => !searchQuery || f.name.toLowerCase().indexOf(searchQuery) >= 0);
  const fHdr = document.createElement("div"); fHdr.className = "fs-sec-title";
  fHdr.textContent = "📄 " + curFolderName + " (" + filteredFiles.length + ")";
  frag.appendChild(fHdr);

  filteredFiles.forEach((f) => {
    const row = document.createElement("div");
    row.className = "fs-item" + (activePath && activePath.toLowerCase() === String(f.path || "").toLowerCase() ? " active" : "");
    row.setAttribute("data-sidebar-file", f.path);
    const sp = document.createElement("span"); sp.className = "fs-item-name"; sp.textContent = f.name; sp.title = f.path;
    const meta = document.createElement("span"); meta.className = "fs-item-meta";
    meta.textContent = f.modifiedMs ? new Date(f.modifiedMs).toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" }) : "";
    row.appendChild(sp); row.appendChild(meta);
    row.onclick = () => switchToLocalFile(f.path);
    row.oncontextmenu = (e) => { e.preventDefault(); showFileContextMenu(e.clientX, e.clientY, f); };
    frag.appendChild(row);
  });

  if (!filteredFiles.length) {
    const empty = document.createElement("div");
    empty.style.cssText = "padding:10px 8px;font-size:11.5px;color:var(--ms-text-muted);text-align:center;";
    empty.textContent = searchQuery ? "未找到匹配的 .mind 文件" : "当前文件夹暂无 .mind 文件";
    frag.appendChild(empty);
  }

  listEl.innerHTML = "";
  listEl.appendChild(frag);
}
