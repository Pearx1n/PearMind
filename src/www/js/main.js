/* PearMind v2.9.0 Pure ES Module Entrypoint: Tauri 2.x Cross-Platform Host, Dual-Split Editing & MS.App */
import "./sanitize.js";
import "./presets-layouts.js";
import "./presets-palettes.js";
import "./presets-stickers.js";
import "./presets-fonts.js";
import "./presets-node-icons.js";
import "./latex-lite.js";
import "./io-formats.js";
import "./visio-engine.js";
import "./layout-helpers.js";
import "./layout-engine.js";
import "./ai-assistant.js";
import "./outline-view.js";
import "./icons-svg.js";
import { openDocumentLibrary, closeDocumentLibrary, isLibraryOpen } from "./doc-library.js";
import { openUpdateModal, maybeAutoCheckUpdates } from "./updater.js";

import {
  isWebViewHost, el, Host, DEFAULT_SHORTCUTS, SHORTCUT_LABELS, state, hooks,
  activeEntry, activeDoc, cloneDoc, showToast, findNodeAndParent, findNodeInDoc,
  invalidateDocIndex, updateUndoStatusLabel, getUndoLimit, trimUndoStacks, undoSteps, undo, redo,
  setSelection, setToolMode, applyUiFontVars, applySettingsToDom, resolveUiDark,
  persistSettings, createBlankDoc, recordUndo
} from "./state.js";
import { svgIcon } from "./icons-svg.js";
import {
  ensureEntryMeta, getEntryDisplayName, normalizeFilePathKey,
  syncHostWindowState, buildLocalStatePayload, handleAppCloseRequest,
  saveActiveViewportToEntry, restoreViewportFromEntry,
  restoreSavedStartupSession, createSidebarSessionHandlers
} from "./doc-session.js";
import {
  closeModal, openShortcutsModal, openStickerModal, openLatexModal,
  openDrawModal, openLinkModal, openNoteModal, openExportModal, openAiModal,
  openTemplatesModal, openRecentModal
} from "./modals-core.js";
import { openFirstLaunchModal, openStartupChoiceModal, openSettingsModal, openContactModal, openUndoHistoryModal } from "./modals-settings.js";
import { clearRenderCache, renderCanvas, fitToView, panToNode, ensureNodeInSafeViewport } from "./renderer.js";
import { hideFloatingBar, updateFloatingBar, showFloatingBarForSelection, openDockPalettePopover } from "./floating-bar.js";
import { setFileSidebarHandlers, refreshFileSidebar, toggleFileSidebar } from "./file-sidebar.js";
import { openCommandPasteModal } from "./command-paste.js";
import {
  makeNewNodeWithDefaults, ensureNoOverlapForNodes, addChildNode, addSiblingNode,
  deleteNode, indentNode, outdentNode, moveSiblingNode, toggleCollapseNode,
  toggleTaskOnNode, toggleTaskDone, resetNodeOffset, resetAllOffsets,
  openLeadIconPickerForSelection, selectAllNodes, copySelectedNodes,
  cutSelectedNodes, pasteNodes, pasteInteractive, duplicateSelectedNodes, addSummaryForNode
} from "./tree-ops.js";
import { renderInspector } from "./inspector-panels.js";
import { beginInlineEdit, commitInlineEdit, setupCanvasEvents, setupKeyboardAndPaste } from "./interactions.js";
import {
  openSearchBar, closeSearchBar, runSearch, jumpSearch, openVisioViewer,
  openDocumentDialog, openDocumentByPath, saveActiveDocument, saveActiveSilent,
  guardUnsavedAction, exportDocument, toggleComparePane, renderComparePane,
  setupCompareStage, updatePerfBadge, setupToolbarMenus, updateToolbarResponsiveLayout
} from "./search-io.js";

const MS = (window.MS = window.MS || {});

function makeStarterSampleDoc() {
  if (MS.Templates && MS.Templates.length) {
    return MS.Templates[0].build();
  }
  return createBlankDoc();
}

const restoreEntryView = (entry) => restoreViewportFromEntry(entry, setSelection);

export function syncTopNavTitle() {
  const entry = activeEntry();
  const titleEl = el("active-doc-title");
  const dotEl = el("active-doc-dirty-dot");
  if (titleEl) titleEl.textContent = getEntryDisplayName(entry);
  if (dotEl) dotEl.classList.toggle("show", !!(entry && entry.dirty));
  const themeBtn = el("btn-theme-toggle");
  if (themeBtn) {
    const doc = activeDoc();
    const pal = doc ? MS.PalettePresets.getById(doc.paletteId, state.settings.customPalettes) : null;
    const isDark = resolveUiDark(pal);
    themeBtn.innerHTML = svgIcon(isDark ? "sun" : "moon", 16);
    themeBtn.title = isDark ? "切换为浅色外观" : "切换为深色外观";
  }
}

export function renderTabs() {
  syncTopNavTitle();
  const wrap = el("doc-tabs");
  if (!wrap) return;
  wrap.classList.toggle("has-multi", state.docs.length > 1);
  wrap.innerHTML = "";
  state.docs.forEach((entry, idx) => {
    ensureEntryMeta(entry);
    const tab = document.createElement("div");
    tab.className = "doc-tab" + (idx === state.activeDocIdx ? " active" : "");
    tab.title = entry.path ? entry.path : (entry.importedFromPath ? ("导入副本（原文件：" + entry.importedFromPath + "）") : "未保存的新文档 · Ctrl+S 保存到本地");
    if (!entry.path || entry.dirty) {
      const dot = document.createElement("span");
      dot.className = "doc-tab-dot";
      tab.appendChild(dot);
    }
    const titleSpan = document.createElement("span");
    titleSpan.className = "doc-tab-title";
    titleSpan.textContent = getEntryDisplayName(entry);
    tab.appendChild(titleSpan);
    if (state.docs.length > 1) {
      const cls = document.createElement("span");
      cls.className = "doc-tab-close";
      cls.textContent = "×";
      cls.onclick = (e) => { e.stopPropagation(); closeDocTab(idx); };
      tab.appendChild(cls);
    }
    tab.onclick = () => switchDocTab(idx);
    wrap.appendChild(tab);
    if (idx === state.activeDocIdx && typeof tab.scrollIntoView === "function") {
      try { tab.scrollIntoView({ block: "nearest", inline: "nearest" }); } catch (_) {}
    }
  });
}

async function closeDocTab(idx) {
  const target = state.docs[idx];
  if (!target) return;
  if (!(await guardUnsavedAction(target))) return;
  target._closed = true;
  if (target._autoSaveTimer) { clearTimeout(target._autoSaveTimer); target._autoSaveTimer = null; }
  state.docs.splice(idx, 1);
  if (!state.docs.length) openDocInTab(createBlankDoc(), null);
  else {
    state.activeDocIdx = Math.max(0, Math.min(state.docs.length - 1, state.activeDocIdx));
    clearRenderCache();
    restoreEntryView(activeEntry());
    renderAll();
  }
}

function switchDocTab(idx) {
  if (idx < 0 || idx >= state.docs.length || idx === state.activeDocIdx) return;
  saveActiveViewportToEntry();
  hideFloatingBar();
  if (el("search-bar") && el("search-bar").classList.contains("open")) closeSearchBar();
  else state.searchHighlightId = null;
  state.activeDocIdx = idx;
  clearRenderCache();
  const restored = restoreEntryView(activeEntry());
  renderAll();
  if (!restored) fitToView(true);
}

export function activateDocFromSplit(docIdx, clickedNodeId) {
  const prevIdx = state.activeDocIdx;
  if (docIdx >= 0 && docIdx < state.docs.length && docIdx !== prevIdx) {
    saveActiveViewportToEntry();
    state.compareSide = state.compareSide === "right" ? "left" : "right";
    state.activeDocIdx = docIdx;
    state.compareDocIdx = prevIdx;
    clearRenderCache();
    const entry = activeEntry();
    const restored = restoreEntryView(entry);
    if (clickedNodeId && entry && findNodeInDoc(entry.doc, clickedNodeId)) {
      setSelection([clickedNodeId], clickedNodeId);
    }
    renderAll();
    if (!restored) fitToView(true);
    if (state.compareOpen) {
      const cmpSel = el("compare-doc-select");
      if (cmpSel) {
        cmpSel.value = String(prevIdx);
        cmpSel.dispatchEvent(new Event("change"));
      }
    }
    if (clickedNodeId) showFloatingBarForSelection();
    showToast("已切换至左侧/右侧激活画布进行编辑");
  } else if (clickedNodeId) {
    setSelection([clickedNodeId], clickedNodeId);
    renderAll({ skipHostState: true });
    panToNode(clickedNodeId, false);
    showFloatingBarForSelection();
  }
}

export function openDocInTab(doc, filePath, extraMeta) {
  if (!doc || !doc.root) return;
  saveActiveViewportToEntry();
  hideFloatingBar();
  if (MS.IO && MS.IO.sanitizeDocumentTree) MS.IO.sanitizeDocumentTree(doc);
  invalidateDocIndex(doc);
  if (filePath) {
    const key = normalizeFilePathKey(filePath);
    const existIdx = state.docs.findIndex((d) => d.path && normalizeFilePathKey(d.path) === key);
    if (existIdx >= 0 && !(extraMeta && extraMeta.forceReload)) {
      state.activeDocIdx = existIdx;
      clearRenderCache();
      const restored = restoreEntryView(activeEntry());
      renderAll();
      if (!restored) fitToView(true);
      return;
    }
    if (existIdx >= 0) {
      state.docs[existIdx].doc = doc;
      state.docs[existIdx].dirty = false;
      state.docs[existIdx].undo = [];
      state.docs[existIdx].redo = [];
      ensureEntryMeta(state.docs[existIdx]);
      state.activeDocIdx = existIdx;
    } else {
      const entry = ensureEntryMeta(Object.assign({ doc, path: filePath, dirty: false, undo: [], redo: [] }, extraMeta || {}));
      state.docs.push(entry);
      state.activeDocIdx = state.docs.length - 1;
    }
    const dirMatch = String(filePath).match(/^(.*)[\\/][^\\/]+$/);
    if (dirMatch && dirMatch[1]) state.currentFolder = dirMatch[1];
  } else {
    const isImport = !!(extraMeta && (extraMeta.importedFormat || extraMeta.importedFromVisio));
    const entry = ensureEntryMeta(Object.assign({ doc, path: null, dirty: isImport, undo: [], redo: [] }, extraMeta || {}));
    state.docs.push(entry);
    state.activeDocIdx = state.docs.length - 1;
  }
  clearRenderCache();
  setSelection([doc.root.id], doc.root.id);
  renderAll();
  fitToView(true);
}

export function renderOutlinePane() {
  const list = el("outline-list");
  const doc = activeDoc();
  if (!list || !doc || state.viewMode === "mind") return;
  const pal = MS.PalettePresets.getById(doc.paletteId, state.settings.customPalettes);
  MS.OutlineView.render(list, doc, state.selectedId, pal, {
    selectNode: (id, pan) => {
      setSelection([id], id);
      renderAll({ skipHostState: true, skipTabs: true });
      if (pan) panToNode(id, false);
      else ensureNodeInSafeViewport(id, false);
    },
    centerNode: (id) => {
      setSelection([id], id);
      renderAll({ skipHostState: true, skipTabs: true });
      panToNode(id, false);
    },
    toggleCollapse: (id) => toggleCollapseNode(id),
    toggleTaskDone: (id) => toggleTaskDone(id),
    renameNodeLive: (id, txt) => {
      const f = findNodeInDoc(doc, id);
      if (f && f.node.title !== txt) {
        recordUndo("大纲编辑");
        f.node.title = txt;
        renderCanvas({ skipHostState: true });
        syncHostWindowState(doc);
        renderTabs();
        updateUndoStatusLabel();
        const prevEl = el("ins-live-preview-text");
        if (id === state.selectedId && prevEl) prevEl.textContent = txt || "未命名节点";
      }
    },
    addChild: (id, edit) => addChildNode(id, edit),
    addSibling: (id, edit) => addSiblingNode(id, edit),
    outdentNode: (id) => outdentNode(id),
    indentNode: (id) => indentNode(id),
    deleteNode: (id) => deleteNode(id),
    moveNode: (id, dir) => moveSiblingNode(id, dir)
  }, state.selectedIds);
}

export function renderAll(opts) {
  const op = el("outline-pane");
  const stg = el("canvas-stage");
  const ins = el("inspector");
  if (op) {
    op.classList.toggle("visible", state.viewMode === "split" || state.viewMode === "outline");
    op.classList.toggle("full", state.viewMode === "outline");
  }
  if (stg) stg.style.display = state.viewMode === "outline" ? "none" : "";
  const ws = el("main-workspace");
  if (ws) {
    ws.classList.toggle("has-left-panel", !!state.fileSidebarOpen);
    ws.classList.toggle("has-right-panel", !!state.inspectorOpen);
  }
  if (ins) ins.classList.toggle("collapsed", !state.inspectorOpen);
  if (el("focus-banner")) el("focus-banner").classList.toggle("open", !!state.focusMode);
  if (el("mode-mind")) { el("mode-mind").classList.toggle("active", state.viewMode === "mind"); el("mode-mind").setAttribute("aria-selected", String(state.viewMode === "mind")); }
  if (el("mode-split")) { el("mode-split").classList.toggle("active", state.viewMode === "split"); el("mode-split").setAttribute("aria-selected", String(state.viewMode === "split")); }
  if (el("mode-outline")) { el("mode-outline").classList.toggle("active", state.viewMode === "outline"); el("mode-outline").setAttribute("aria-selected", String(state.viewMode === "outline")); }
  if (el("btn-focus")) el("btn-focus").classList.toggle("active", !!state.focusMode);
  if (el("btn-follow")) el("btn-follow").classList.toggle("active", state.settings.safeViewportFollow !== false);
  if (el("btn-toggle-inspector")) el("btn-toggle-inspector").classList.toggle("active", !!state.inspectorOpen);
  if (el("btn-toggle-sidebar")) el("btn-toggle-sidebar").classList.toggle("active", !!state.fileSidebarOpen);
  if (el("btn-ai")) el("btn-ai").style.display = state.settings.aiEnabled === false ? "none" : "";

  renderCanvas(opts);
  syncTopNavTitle();
  updateFloatingBar();
  if (!(opts && opts.skipTabs)) renderTabs();
  renderOutlinePane();
  if (!(opts && opts.skipInspector)) renderInspector();
  if (state.compareOpen) renderComparePane();
  updateUndoStatusLabel();
  updatePerfBadge();
}

function syncLocalStatePayload() {
  const payload = buildLocalStatePayload(saveActiveViewportToEntry);
  Host.send("state.save", { state: payload });
}

export { updateToolbarResponsiveLayout };

function setupToolbarAndButtons() {
  setupToolbarMenus(updateFloatingBar);

  const bind = (id, fn) => { const b = el(id); if (b) b.onclick = fn; };
  bind("brand-btn", () => openContactDialog());
  bind("btn-new-doc", async () => {
    if (!(await guardUnsavedAction(activeEntry()))) return;
    openDocInTab(createBlankDoc(), null);
  });
  bind("btn-toggle-sidebar", () => toggleFileSidebar());
  bind("btn-open", () => openDocumentDialog());
  bind("btn-save", () => saveActiveDocument(false));
  bind("btn-export", () => {
    const doc = activeDoc();
    if (doc) openExportModal(doc, (fmt) => exportDocument(fmt));
  });
  bind("btn-visio-viewer", () => openVisioViewer());
  bind("btn-undo", () => undo());
  bind("btn-redo", () => redo());
  bind("undo-status-label", () => openUndoHistoryDialog());
  bind("btn-add-child", () => addChildNode(null, true));
  bind("btn-add-sibling", () => addSiblingNode(null, true));
  bind("btn-cmd-paste", () => openCommandPasteModal());
  bind("btn-task", () => toggleTaskOnNode());
  bind("btn-note", () => {
    const doc = activeDoc(); const f = doc && findNodeInDoc(doc, state.selectedId);
    if (f) openNoteModal(f.node, (txt) => { recordUndo("编辑备注"); f.node.note = txt; renderAll(); });
  });
  bind("btn-link", () => {
    const doc = activeDoc(); const f = doc && findNodeInDoc(doc, state.selectedId);
    if (f) openLinkModal(f.node, doc, (url) => { recordUndo("编辑链接"); f.node.link = url; renderAll(); });
  });
  bind("btn-image", async () => {
    const doc = activeDoc(); const f = doc && findNodeInDoc(doc, state.selectedId);
    if (!f) return;
    const res = await Host.request("image.pick");
    if (res && !res.canceled && res.dataUrl) {
      recordUndo("插入节点图片");
      f.node.image = { dataUrl: res.dataUrl, width: 120, height: 84, align: "top" };
      renderAll();
    }
  });
  bind("btn-draw", () => {
    const doc = activeDoc(); const f = doc && findNodeInDoc(doc, state.selectedId);
    if (f) openDrawModal(f.node, (drawObj) => { recordUndo("手绘涂鸦"); f.node.drawing = drawObj || null; renderAll(); });
  });
  bind("btn-latex", () => {
    const doc = activeDoc(); const f = doc && findNodeInDoc(doc, state.selectedId);
    if (f) openLatexModal(f.node, (tex) => { recordUndo("编辑公式"); f.node.latex = tex; renderAll(); });
  });
  bind("btn-lead-icon", () => openLeadIconPickerForSelection());
  bind("btn-sticker", () => {
    const doc = activeDoc(); const f = doc && findNodeInDoc(doc, state.selectedId);
    if (!f) return;
    openStickerModal(f.node, (sid) => {
      recordUndo("切换贴纸"); f.node.stickers = f.node.stickers || [];
      const idx = f.node.stickers.indexOf(sid);
      if (idx >= 0) f.node.stickers.splice(idx, 1); else f.node.stickers.push(sid);
      renderAll();
    }, () => { recordUndo("清空贴纸"); f.node.stickers = []; renderAll(); });
  });
  bind("btn-assoc", () => {
    state.pendingAssocFromId = state.selectedId;
    showToast("请点击目标节点建立关联线");
  });
  bind("btn-summary", () => addSummaryForNode());
  bind("mode-mind", () => { state.viewMode = "mind"; renderAll(); fitToView(false); });
  bind("mode-split", () => { state.viewMode = "split"; renderAll(); fitToView(false); });
  bind("mode-outline", () => { state.viewMode = "outline"; renderAll(); });
  bind("btn-outline-expand", () => {
    const doc = activeDoc(); if (!doc) return;
    recordUndo("展开大纲"); (function w(n) { n.collapsed = false; (n.children || []).forEach(w); })(doc.root); renderAll();
  });
  bind("btn-outline-collapse", () => {
    const doc = activeDoc(); if (!doc) return;
    recordUndo("折叠大纲"); (doc.root.children || []).forEach((c) => { c.collapsed = true; }); renderAll();
  });
  bind("btn-ai", () => {
    const doc = activeDoc();
    const sel = doc && findNodeInDoc(doc, state.selectedId);
    openAiModal(doc, sel && sel.node, state.settings, {
      openSettings: () => openSettingsModalTo("ai_about"),
      appendChildren: (targetId, children) => {
        const target = findNodeInDoc(doc, targetId);
        if (!target) return;
        recordUndo("AI 扩展节点");
        target.node.collapsed = false;
        target.node.children = (target.node.children || []).concat(children);
        invalidateDocIndex(doc);
        renderAll();
      },
      openGeneratedMap: (rootNode) => {
        if (!rootNode) return;
        const nextDoc = createBlankDoc();
        nextDoc.root = rootNode;
        nextDoc.title = rootNode.title || "AI 生成导图";
        openDocInTab(nextDoc, null);
      },
      renameNode: (targetId, nextText) => {
        const target = findNodeInDoc(doc, targetId);
        if (!target || !nextText) return;
        recordUndo("AI 润色节点");
        target.node.title = nextText;
        renderAll();
      }
    });
  });
  bind("btn-focus", () => { state.focusMode = !state.focusMode; renderAll(); });
  bind("btn-exit-focus", () => { state.focusMode = false; renderAll(); });
  bind("btn-follow", () => { state.settings.safeViewportFollow = !state.settings.safeViewportFollow; persistSettings(); renderAll(); });
  bind("btn-search", () => openSearchBar());
  bind("btn-search-close", () => closeSearchBar());
  bind("btn-search-prev", () => jumpSearch(state.searchIdx < 0 ? state.searchMatches.length - 1 : state.searchIdx - 1));
  bind("btn-search-next", () => jumpSearch(state.searchIdx < 0 ? 0 : state.searchIdx + 1));
  bind("btn-compare", () => toggleComparePane());
  bind("btn-toggle-inspector", () => { state.inspectorOpen = !state.inspectorOpen; renderAll(); });
  bind("btn-theme-toggle", () => {
    const doc = activeDoc();
    const pal = doc ? MS.PalettePresets.getById(doc.paletteId, state.settings.customPalettes) : null;
    const nextDark = !resolveUiDark(pal);
    state.settings.uiThemeMode = nextDark ? "dark" : "light";
    persistSettings();
    renderAll();
  });
  bind("btn-minimap-toggle", () => {
    state.showMinimap = !state.showMinimap;
    const doc = activeDoc();
    if (doc) doc.showMinimap = state.showMinimap;
    state.settings.defaultShowMinimap = state.showMinimap;
    persistSettings();
    renderAll({ skipInspector: true, skipTabs: true });
  });
  bind("dock-btn-edit", () => beginInlineEdit(state.selectedId, false));
  bind("dock-btn-palette", (e) => {
    if (e && e.stopPropagation) e.stopPropagation();
    openDockPalettePopover(el("dock-btn-palette"));
  });
  bind("btn-more-settings", () => openSettingsModalTo("general"));
  bind("btn-open-library", () => {
    if (MS.DocLibrary && MS.DocLibrary.open) MS.DocLibrary.open();
    else openTemplatesModal((builtDoc) => openDocInTab(builtDoc, null));
  });
  bind("zoom-label", () => { state.zoom = 1; renderCanvas({ skipHostState: true }); updateFloatingBar(); });
  bind("btn-templates", () => openTemplatesModal((builtDoc) => openDocInTab(builtDoc, null)));
  bind("btn-recent", () => openRecentModal(state.recentFiles, (p) => openDocumentByPath(p)));
  bind("btn-shortcuts-help", () => openShortcutsModal(state.settings.shortcuts, SHORTCUT_LABELS));
  bind("btn-contact", () => openContactDialog());
  bind("btn-settings", () => openSettingsModalTo("general"));
  bind("btn-check-update", () => openUpdateModal());
  bind("btn-tool-select", () => setToolMode("select"));
  bind("btn-tool-pan", () => setToolMode("pan"));
  bind("btn-zoom-in", () => { state.zoom = Math.min(3.5, state.zoom * 1.15); renderCanvas({ skipHostState: true }); updateFloatingBar(); });
  bind("btn-zoom-out", () => { state.zoom = Math.max(0.18, state.zoom / 1.15); renderCanvas({ skipHostState: true }); updateFloatingBar(); });
  bind("btn-fit-view", () => fitToView(false));
  bind("btn-center-root", () => { const d = activeDoc(); if (d) panToNode(d.root.id, false); });

  const sInp = el("search-input");
  if (sInp) {
    sInp.oninput = (e) => runSearch(e.target.value);
    sInp.onkeydown = (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        const nextIdx = state.searchIdx < 0
          ? (e.shiftKey ? Math.max(0, state.searchMatches.length - 1) : 0)
          : (e.shiftKey ? state.searchIdx - 1 : state.searchIdx + 1);
        jumpSearch(nextIdx);
      } else if (e.key === "Escape") {
        closeSearchBar();
      }
    };
  }
  document.querySelectorAll("[data-search-scope]").forEach((btn) => {
    btn.onclick = () => {
      state.searchScope = btn.getAttribute("data-search-scope");
      document.querySelectorAll("[data-search-scope]").forEach((b) => b.classList.toggle("active", b === btn));
      runSearch();
    };
  });
  document.querySelectorAll(".insp-tab, .ins-tab").forEach((btn) => {
    btn.onclick = () => {
      state.inspTab = btn.getAttribute("data-insp") || btn.getAttribute("data-tab") || btn.getAttribute("data-ins-tab") || "style";
      renderInspector();
    };
  });
  if (el("modal-close")) el("modal-close").onclick = closeModal;
}

export function openUndoHistoryDialog() {
  const entry = activeEntry();
  openUndoHistoryModal((entry && entry.undo) || [], getUndoLimit(), {
    onUndoSteps: (n) => undoSteps(n),
    onOpenSettings: () => openSettingsModalTo("general", "sg-undo-limit")
  });
}

export function openSettingsModalTo(tabId, focusCtrlId) {
  openSettingsModal(state.settings, DEFAULT_SHORTCUTS, SHORTCUT_LABELS, {
    initialTab: tabId || "general",
    focusControlId: focusCtrlId || "",
    appVersion: state.appVersion,
    schedulerStatus: state.scheduler,
    refreshSystemFonts: async () => {
      const res = await Host.request("fonts.list");
      if (res && Array.isArray(res.fonts) && MS.Fonts) MS.Fonts.setSystemFonts(res.fonts);
      return (MS.Fonts && MS.Fonts.systemFonts) || [];
    },
    applyDocFont: (fontFamily) => {
      state.settings.defaultFontFamily = fontFamily || "";
      persistSettings();
      const doc = activeDoc();
      if (doc) {
        recordUndo("应用全局默认字体");
        doc.defaultFontFamily = fontFamily || "";
        renderAll();
        showToast("已将全局默认字体应用到当前导图");
      }
    },
    onPerfModePreview: (mode) => Host.send("scheduler.setMode", { mode }),
    onWindowZoomPreview: (pct) => Host.send("window.setZoom", { percent: pct }),
    onUiFontPreview: (sz) => applyUiFontVars(sz),
    onCopyEmail: (addr) => {
      if (navigator.clipboard) navigator.clipboard.writeText(addr).catch(() => {});
      showToast("已复制邮箱 " + addr);
    },
    onSendMail: (url) => Host.send("shell.openExternal", { url }),
    onOpenContact: () => openContactDialog(),
    onCheckUpdates: () => { closeModal(); openUpdateModal(); }
  }, (nextSettings, applyNow) => {
    const prevMode = state.settings.perfMode;
    Object.assign(state.settings, nextSettings);
    applySettingsToDom();
    trimUndoStacks(nextSettings.undoHistoryLimit);
    Host.send("window.setZoom", { percent: nextSettings.windowZoomPercent || 100 });
    persistSettings();
    if (nextSettings.perfMode !== prevMode) Host.send("scheduler.setMode", { mode: nextSettings.perfMode });
    if (applyNow && activeDoc()) {
      recordUndo("应用全局默认设置");
      activeDoc().defaultFontFamily = nextSettings.defaultFontFamily || "";
    }
    renderAll();
  });
}

export function openContactDialog() {
  openContactModal({
    appVersion: state.appVersion,
    onCopyEmail: (addr) => {
      if (navigator.clipboard) navigator.clipboard.writeText(addr).catch(() => {});
      showToast("已复制邮箱 " + addr);
    },
    onSendMail: (url) => Host.send("shell.openExternal", { url })
  });
}

function setupHostEvents() {
  const mql = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)");
  if (mql && typeof mql.addEventListener === "function") {
    mql.addEventListener("change", (ev) => {
      state.systemDark = !!ev.matches;
      if ((state.settings.uiThemeMode || "system") === "system") renderAll({ skipInspector: true, skipTabs: true });
    });
  }
  if (!isWebViewHost) return;
  Host.on("scheduler:tick", (payload) => {
    if (!payload) return;
    Object.assign(state.scheduler, payload);
    state.scheduler.pendingDegraded = !!payload.degraded;
    if (!state.isDraggingNode) state.scheduler.effectiveDegraded = state.scheduler.pendingDegraded;
    updatePerfBadge();
  });
  Host.on("host:systemThemeChanged", (payload) => {
    if (!payload) return;
    state.systemDark = !!payload.systemDark;
    if ((state.settings.uiThemeMode || "system") === "system") renderAll({ skipInspector: true });
  });
  Host.on("host:requestClose", () => {
    handleAppCloseRequest({
      commitEdit: commitInlineEdit,
      syncStateAsync: () => Host.request("state.save", { state: buildLocalStatePayload(saveActiveViewportToEntry) })
    });
  });
  Host.on("host:openFile", (payload) => {
    if (payload && payload.path) openDocumentByPath(payload.path);
  });
}

async function boot() {
  hooks.renderAll = renderAll;
  hooks.updateFloatingBar = updateFloatingBar;
  hooks.beginInlineEdit = beginInlineEdit;
  hooks.renderTabs = renderTabs;
  hooks.switchDocTab = switchDocTab;
  hooks.refreshFileSidebar = refreshFileSidebar;
  hooks.openDocInTab = openDocInTab;
  hooks.openDocumentByPath = openDocumentByPath;
  hooks.openSettingsModalTo = openSettingsModalTo;
  hooks.updatePerfBadge = updatePerfBadge;
  hooks.activateDocFromSplit = activateDocFromSplit;
  hooks.onSaveSilent = saveActiveSilent;
  hooks.onSaveState = () => {
    if (location.search.indexOf("selftest=1") >= 0) return;
    syncLocalStatePayload();
  };

  setFileSidebarHandlers(createSidebarSessionHandlers({
    openDocumentByPath,
    createBlankDoc,
    openDocInTab,
    renderTabs,
    renderAll
  }));

  setupCanvasEvents();
  setupCompareStage();
  setupToolbarAndButtons();
  setupKeyboardAndPaste({
    openSearchBar,
    closeSearchBar,
    saveActiveDocument,
    openDocumentDialog,
    createNewDocument: async () => {
      if (!(await guardUnsavedAction(activeEntry()))) return;
      openDocInTab(createBlankDoc(), null);
    }
  });
  setupHostEvents();
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isLibraryOpen()) {
      e.preventDefault();
      closeDocumentLibrary();
    }
  });

  // Keynote 3-tab Inspector labels stay clean & concise (样式 / 文本 / 布局)

  let ready = { appVersion: "3.0.0", settings: {}, recentFiles: [], hasStateFile: false, localState: {}, systemDark: false };
  try { ready = await Host.request("app.ready"); } catch (_) {}

  state.appVersion = ready.appVersion || "3.0.0";
  state.settings = Object.assign({}, state.settings, ready.settings || {});
  if (!ready.settings || !ready.settings.autoSaveV27Migrated) {
    state.settings.autoSaveEnabled = true;
    state.settings.autoSaveV27Migrated = true;
    persistSettings();
  }
  state.settings.shortcuts = Object.assign({}, DEFAULT_SHORTCUTS, (ready.settings && ready.settings.shortcuts) || {});
  state.recentFiles = ready.recentFiles || [];
  state.systemDark = !!ready.systemDark;
  state.currentFolder = ready.defaultMindFolder || "";
  state.hasStateFile = !!ready.hasStateFile;
  state.localState = ready.localState || {};
  state.changelogSection = ready.changelogSection || "";
  if (ready.schedulerStatus) Object.assign(state.scheduler, ready.schedulerStatus);
  applySettingsToDom();

  const isSelfTest = !!ready.selfTestMode || location.search.indexOf("selftest=1") >= 0;
  if (!isSelfTest && state.settings.windowZoomPercent && Number(state.settings.windowZoomPercent) !== 100) {
    Host.send("window.setZoom", { percent: Number(state.settings.windowZoomPercent) });
  }

  const fontsPromise = Host.request("fonts.list").then((res) => {
    if (res && Array.isArray(res.fonts) && MS.Fonts) MS.Fonts.setSystemFonts(res.fonts);
  }).catch(() => {});

  if (ready.startupFile && ready.startupFile.content) {
    const doc = MS.IO.importByExtension(ready.startupFile.ext || ".mind", ready.startupFile.content, ready.startupFile.name);
    openDocInTab(doc, ready.startupFile.path);
  } else if (isSelfTest) {
    openDocInTab(makeStarterSampleDoc(), null);
    state.bootElapsedMs = Math.max(1, Math.round(performance.now() - state.bootStartMs));
    await fontsPromise;
    await import("./selftest-v27.js");
    await import("./selftest.js");
    if (MS.SelfTest) MS.SelfTest.run();
  } else {
    openDocInTab(createBlankDoc(), null);
    refreshFileSidebar();
    const ls = state.localState || {};
    if (!state.hasStateFile || !ls.lastRunVersion || ls.lastRunVersion !== state.appVersion) {
      openFirstLaunchModal(state.appVersion, state.changelogSection, () => syncLocalStatePayload());
      } else if (ls.lastFilePath || ls.lastSnapshot) {
      openStartupChoiceModal(ls, ls.lastStartupChoice || "reopen", async (choice) => {
        if (choice === "library") { openDocumentLibrary("all"); return; }
        state.lastStartupChoice = choice;
        if (choice === "reopen") await restoreSavedStartupSession(ls, { cloneDoc, openDocInTab, openDocumentByPath, setSelection, renderAll });
        syncLocalStatePayload();
      });
    }
    maybeAutoCheckUpdates();
  }

  if (!state.bootElapsedMs) state.bootElapsedMs = Math.max(1, Math.round(performance.now() - state.bootStartMs));
  const sk = el("boot-skeleton");
  if (sk) {
    sk.classList.add("loaded");
    setTimeout(() => { if (sk.parentNode) sk.remove(); }, 220);
  }
}

MS.App = {
  SHORTCUT_LABELS,
  get state() { return state; },
  getActiveDoc: activeDoc,
  getLastLayout: () => hooks.lastLayout,
  openDocInTab,
  openDocumentByPath,
  openDocumentLibrary,
  closeDocumentLibrary,
  renderAll,
  renderCanvas,
  fitToView,
  panToNode,
  setSelection,
  setToolMode,
  selectAllNodes,
  copySelectedNodes,
  cutSelectedNodes,
  pasteNodes,
  pasteInteractive,
  openVisioViewer,
  duplicateSelectedNodes,
  addChildNode,
  addSiblingNode,
  deleteNode,
  undo,
  undoSteps,
  redo,
  recordUndo,
  getUndoLimit,
  trimUndoStacks,
  runSearch,
  jumpSearch,
  openSettingsModalTo,
  openUndoHistoryDialog,
  applySettingsToDom,
  toggleTaskOnNode,
  toggleTaskDone,
  addSummaryForNode,
  resetNodeOffset,
  resetAllOffsets,
  ensureNoOverlapForNodes,
  openLeadIconPickerForSelection,
  updateToolbarResponsiveLayout,
  beginInlineEdit,
  findNodeAndParent,
  findNodeInDoc,
  exportDocument,
  openCommandPasteModal,
  openContactDialog,
  openUpdateModal,
  toggleFileSidebar,
  toggleComparePane,
  activateDocFromSplit,
  guardUnsavedAction,
  saveActiveSilent,
  syncLocalStatePayload
};

if (document.readyState === "loading") window.addEventListener("DOMContentLoaded", boot);
else boot();

window.addEventListener("error", (ev) => {
  if (location.search.indexOf("selftest=1") >= 0) {
    Host.send("selftest.result", {
      passed: false,
      totalChecks: 0,
      checks: {},
      errors: ["window.error: " + (ev.message || ev.error) + " @ " + ev.filename + ":" + ev.lineno]
    });
  }
});
window.addEventListener("unhandledrejection", (ev) => {
  if (location.search.indexOf("selftest=1") >= 0) {
    Host.send("selftest.result", {
      passed: false,
      totalChecks: 0,
      checks: {},
      errors: ["unhandledrejection: " + (ev.reason && ev.reason.stack ? ev.reason.stack : String(ev.reason))]
    });
  }
});
