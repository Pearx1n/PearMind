/* Document Session Identity, Revisioned Per-Document Save Queue, Unsaved Guard & App Close Coordinator */
import {
  el, state, hooks, Host, activeEntry, showToast
} from "./state.js";
import { openUnsavedConfirmModal, openModal, closeModal, escHtml } from "./modals-core.js";

const MS = (window.MS = window.MS || {});

let entrySeq = 1;
const pathSaveQueues = new Map();
let closeFlowPromise = null;

export function isNativeMindPath(p) {
  return /\.(mind|pearmind|pearmin|mindspace)$/i.test(String(p || "").trim());
}

export function normalizeFilePathKey(p) {
  return String(p || "").trim().replace(/\//g, "\\").toLowerCase();
}

export function ensureEntryMeta(entry) {
  if (!entry || typeof entry !== "object") return null;
  if (!entry.entryId) entry.entryId = "doc-entry-" + (entrySeq++);
  if (typeof entry.savedRevision !== "number") entry.savedRevision = 0;
  if (typeof entry.revision !== "number") entry.revision = entry.dirty ? 1 : 0;
  else if (entry.dirty && entry.revision <= entry.savedRevision) {
    entry.revision = entry.savedRevision + 1;
  }
  if (!entry.view || typeof entry.view !== "object") entry.view = null;
  if (entry._closed === undefined) entry._closed = false;
  return entry;
}

export function markEntryDirty(entry) {
  if (!ensureEntryMeta(entry)) return;
  entry.revision = Math.max(entry.revision || 0, entry.savedRevision || 0) + 1;
  entry.dirty = true;
}

export function getEntryDisplayName(entry) {
  if (!entry) return "未命名导图";
  if (entry.path) {
    const base = String(entry.path).split(/[\\/]/).pop() || entry.path;
    return base.replace(/\.(mind|pearmind|pearmin|mindspace)$/i, "") || base;
  }
  return (entry.doc && entry.doc.root && entry.doc.root.title) || (entry.doc && entry.doc.title) || "未命名导图";
}

export function anyDirtyDocs() {
  return (state.docs || []).some((d) => !!(d && d.dirty));
}

export function syncHostWindowState(docOverride, uiDarkOverride) {
  const entry = activeEntry();
  const doc = docOverride || (entry && entry.doc);
  if (!doc) return;
  const pal = MS.PalettePresets && MS.PalettePresets.getById
    ? MS.PalettePresets.getById(doc.paletteId, state.settings.customPalettes)
    : null;
  const uiDark = typeof uiDarkOverride === "boolean"
    ? uiDarkOverride
    : !!(typeof document !== "undefined" && document.body && document.body.classList && document.body.classList.contains("theme-dark"));
  Host.send("window.setState", {
    title: getEntryDisplayName(entry),
    isDirty: anyDirtyDocs(),
    isDark: uiDark,
    captionColor: uiDark ? "#1C1C1E" : "#F8F9FB",
    textColor: uiDark ? "#F5F5F7" : "#1D1D1F",
    _palDark: !!(pal && pal.isDark)
  });
}

function enqueueSaveForKey(queueKey, taskFn) {
  const prev = pathSaveQueues.get(queueKey);
  const run = prev
    ? prev.catch(() => {}).then(() => taskFn())
    : new Promise((resolve, reject) => {
        try {
          Promise.resolve(taskFn()).then(resolve, reject);
        } catch (err) {
          reject(err);
        }
      });
  const tracked = run.finally(() => {
    if (pathSaveQueues.get(queueKey) === tracked) {
      pathSaveQueues.delete(queueKey);
    }
  });
  pathSaveQueues.set(queueKey, tracked);
  return tracked;
}

export function cancelEntryAutoSave(entry) {
  if (entry && entry._autoSaveTimer) {
    clearTimeout(entry._autoSaveTimer);
    if (hooks.autoSaveTimer === entry._autoSaveTimer) hooks.autoSaveTimer = null;
    entry._autoSaveTimer = null;
  }
}

export function saveEntrySilent(targetEntry) {
  const target = targetEntry || activeEntry();
  if (!ensureEntryMeta(target)) return Promise.resolve(false);
  if (target._closed || !target.path || !isNativeMindPath(target.path) || !target.dirty || state.settings.autoSaveEnabled === false) {
    return Promise.resolve(false);
  }
  const queueKey = "path:" + normalizeFilePathKey(target.path);
  const p = enqueueSaveForKey(queueKey, async () => {
    if (target._closed || !target.path || !isNativeMindPath(target.path) || !target.dirty || state.settings.autoSaveEnabled === false) {
      return false;
    }
    const snapRevision = target.revision;
    const snapPath = target.path;
    const snapTitle = (target.doc && target.doc.root && target.doc.root.title) || (target.doc && target.doc.title) || "未命名导图";
    const snapContent = MS.IO.toMindSpaceJson(target.doc);
    try {
      const res = await Host.request("file.saveSilent", {
        path: snapPath,
        content: snapContent,
        title: snapTitle
      });
      if (Array.isArray(res && res.recentFiles)) state.recentFiles = res.recentFiles;
      target.savedRevision = Math.max(target.savedRevision, snapRevision);
      if (!target._closed && target.path === snapPath && target.revision === target.savedRevision) {
        target.dirty = false;
      }
      if (hooks.renderTabs) hooks.renderTabs();
      syncHostWindowState();
      if (hooks.refreshFileSidebar) hooks.refreshFileSidebar();
      return true;
    } catch (err) {
      if (typeof showToast === "function") {
        showToast("自动保存失败（原文件已保留）：" + ((err && err.message) || err));
      }
      return false;
    }
  });
  target._saveInFlight = p;
  return p;
}

export function saveEntry(targetEntry, forceSaveAs) {
  const target = targetEntry || activeEntry();
  if (!ensureEntryMeta(target) || target._closed) return Promise.resolve(false);
  cancelEntryAutoSave(target);

  const isNative = !!(target.path && isNativeMindPath(target.path));
  const useSaveAs = !!forceSaveAs || !isNative;
  const queueKey = isNative ? ("path:" + normalizeFilePathKey(target.path)) : ("entry:" + target.entryId);

  const p = enqueueSaveForKey(queueKey, async () => {
    if (target._closed) return false;
    const snapRevision = target.revision;
    const snapTitle = (target.doc && target.doc.root && target.doc.root.title) || (target.doc && target.doc.title) || "未命名导图";
    const baseName = getEntryDisplayName(target);
    const payload = {
      path: useSaveAs ? "" : (target.path || ""),
      suggestedName: String(baseName || snapTitle || "未命名导图").replace(/[\\/:*?"<>|]/g, "_"),
      content: MS.IO.toMindSpaceJson(target.doc),
      title: snapTitle
    };
    const cmd = useSaveAs ? "file.saveAs" : "file.save";
    try {
      const res = await Host.request(cmd, payload);
      if (res && !res.canceled && res.path) {
        target.path = res.path;
        target.importedFromPath = null;
        target.importedFormat = null;
        target.savedRevision = Math.max(target.savedRevision, snapRevision);
        if (target.revision === target.savedRevision) {
          target.dirty = false;
        }
        if (Array.isArray(res.recentFiles)) state.recentFiles = res.recentFiles;
        if (hooks.renderTabs) hooks.renderTabs();
        syncHostWindowState();
        if (hooks.onSaveState) hooks.onSaveState();
        if (hooks.refreshFileSidebar) hooks.refreshFileSidebar();
        showToast("已保存至 " + res.path.split(/[\\/]/).pop());
        return true;
      }
      return false;
    } catch (err) {
      showToast("保存失败（原文件已保留）：" + ((err && err.message) || err));
      return false;
    }
  });
  target._saveInFlight = p;
  return p;
}

export async function waitForAllPendingSaves() {
  const ops = [];
  (state.docs || []).forEach((d) => {
    if (d && d._saveInFlight) ops.push(d._saveInFlight.catch(() => false));
  });
  for (const q of pathSaveQueues.values()) {
    ops.push(q.catch(() => false));
  }
  if (ops.length) await Promise.all(ops);
}

export async function guardUnsavedAction(entry) {
  if (!entry || !entry.dirty) return true;
  ensureEntryMeta(entry);
  const label = getEntryDisplayName(entry);
  const choice = await openUnsavedConfirmModal(label);
  if (choice === "discard") return true;
  if (choice === "save") return await saveEntry(entry, false);
  return false;
}

function openMultiUnsavedModal(dirtyEntries) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      closeModal();
      resolve(val);
    };
    const itemsHtml = dirtyEntries.map((d, i) => {
      const tag = d.path ? escHtml(d.path) : (d.importedFormat ? "导入副本 · 尚未另存" : "新建草稿 · 尚未保存");
      return '<div class="field-row" style="padding:4px 0;border-bottom:1px dashed var(--ms-border);">' +
        '<span>' + (i + 1) + '. <strong>' + escHtml(getEntryDisplayName(d)) + '</strong></span>' +
        '<span style="font-size:11.5px;color:var(--ms-text-muted);max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + tag + '</span>' +
      '</div>';
    }).join("");

    openModal(
      "退出前确认未保存文档（" + dirtyEntries.length + " 份）",
      '<div style="font-size:13.5px;line-height:1.55;margin-bottom:8px;">以下打开的思维导图仍有未保存修改，关闭窗口前如何处理？</div>' +
      '<div style="max-height:200px;overflow-y:auto;padding:4px 8px;border:1px solid var(--ms-border);border-radius:8px;background:var(--ms-surface-2);">' +
        itemsHtml +
      '</div>',
      [
        { label: "取消关闭", onClick: () => finish("cancel") },
        { label: "全部不保存", danger: true, onClick: () => finish("discard-all") },
        { label: "逐个确认", onClick: () => finish("each") },
        { label: "全部保存并退出", primary: true, onClick: () => finish("save-all") }
      ],
      { onEscape: () => finish("cancel") }
    );
  });
}

export function buildLocalStatePayload(activeSaveViewportFn) {
  if (typeof activeSaveViewportFn === "function") activeSaveViewportFn();
  const entry = activeEntry();
  ensureEntryMeta(entry);
  const drafts = [];
  (state.docs || []).forEach((d) => {
    if (d && !d.path && d.doc && d.doc.root) {
      ensureEntryMeta(d);
      drafts.push({
        entryId: d.entryId,
        title: getEntryDisplayName(d),
        doc: d.doc
      });
    }
  });
  const isFile = !!(entry && entry.path);
  const payload = {
    lastRunVersion: state.appVersion,
    lastStartupChoice: state.lastStartupChoice || "reopen",
    activeType: isFile ? "file" : "draft",
    activeEntryId: (entry && entry.entryId) || "",
    lastFilePath: isFile ? entry.path : "",
    fileName: getEntryDisplayName(entry),
    panX: Math.round(state.panX * 100) / 100,
    panY: Math.round(state.panY * 100) / 100,
    zoom: Math.round(state.zoom * 1000) / 1000,
    selectedId: state.selectedId || "",
    lastSnapshot: isFile ? null : (entry ? entry.doc : null),
    draftSnapshots: drafts.slice(0, 6)
  };
  state.localState = payload;
  return payload;
}

export async function handleAppCloseRequest({ commitEdit, syncStateAsync }) {
  if (closeFlowPromise) return closeFlowPromise;
  closeFlowPromise = (async () => {
    Host.send("window.closeAck");
    try {
      if (typeof commitEdit === "function") commitEdit();
      await waitForAllPendingSaves();

      const dirtyList = (state.docs || []).filter((d) => d && d.dirty);
      let proceed = true;

      if (dirtyList.length === 1) {
        proceed = await guardUnsavedAction(dirtyList[0]);
      } else if (dirtyList.length > 1) {
        const mode = await openMultiUnsavedModal(dirtyList);
        if (mode === "cancel") {
          proceed = false;
        } else if (mode === "save-all") {
          for (const d of dirtyList) {
            const ok = await saveEntry(d, false);
            if (!ok) { proceed = false; break; }
          }
        } else if (mode === "each") {
          for (const d of dirtyList) {
            const ok = await guardUnsavedAction(d);
            if (!ok) { proceed = false; break; }
          }
        }
      }

      if (!proceed) {
        Host.send("window.cancelClose");
        return false;
      }

      await waitForAllPendingSaves();
      if (typeof syncStateAsync === "function") {
        await syncStateAsync();
      }
      Host.send("window.confirmClose");
      return true;
    } catch (_) {
      Host.send("window.cancelClose");
      return false;
    } finally {
      closeFlowPromise = null;
    }
  })();
  return closeFlowPromise;
}

export function saveActiveViewportToEntry() {
  const entry = activeEntry();
  if (!entry) return;
  entry.view = {
    panX: state.panX,
    panY: state.panY,
    zoom: state.zoom,
    selectedId: state.selectedId,
    selectedIds: (state.selectedIds || []).slice()
  };
}

export function restoreViewportFromEntry(entry, setSelectionFn) {
  if (!entry || !entry.doc || !entry.doc.root) return false;
  if (entry.view && typeof entry.view.zoom === "number") {
    state.panX = entry.view.panX;
    state.panY = entry.view.panY;
    state.zoom = entry.view.zoom;
    const ids = (entry.view.selectedIds && entry.view.selectedIds.length) ? entry.view.selectedIds : [entry.doc.root.id];
    setSelectionFn(ids, entry.view.selectedId || ids[0]);
    return true;
  }
  setSelectionFn([entry.doc.root.id], entry.doc.root.id);
  return false;
}

export async function restoreSavedStartupSession(ls, { cloneDoc, openDocInTab, openDocumentByPath, setSelection, renderAll }) {
  let reopened = false;
  if (ls.activeType !== "draft" && ls.lastFilePath) {
    reopened = await openDocumentByPath(ls.lastFilePath);
    if (!reopened) showToast("上次打开的文件已移动或删除，已为您开启空白导图");
  } else if (ls.lastSnapshot && ls.lastSnapshot.root) {
    openDocInTab(cloneDoc(ls.lastSnapshot), null);
    reopened = true;
  } else if (ls.lastFilePath) {
    reopened = await openDocumentByPath(ls.lastFilePath);
    if (!reopened) showToast("上次打开的文件已移动或删除，已为您开启空白导图");
  }
  if (reopened) {
    if (typeof ls.panX === "number" && typeof ls.panY === "number" && typeof ls.zoom === "number") {
      state.panX = ls.panX; state.panY = ls.panY; state.zoom = ls.zoom;
    }
    if (ls.selectedId) setSelection([ls.selectedId], ls.selectedId);
    renderAll();
  }
}

export function createSidebarSessionHandlers({ openDocumentByPath, createBlankDoc, openDocInTab, renderTabs, renderAll }) {
  return {
    onOpenPath: (p) => openDocumentByPath(p),
    onGuardUnsaved: () => guardUnsavedAction(activeEntry()),
    onActivePathRenamed: (oldP, newP) => {
      const k = normalizeFilePathKey(oldP);
      state.docs.forEach((d) => { if (d.path && normalizeFilePathKey(d.path) === k) d.path = newP; });
      renderTabs();
      syncHostWindowState();
    },
    onClosePath: (p) => {
      const k = normalizeFilePathKey(p);
      const idx = state.docs.findIndex((d) => d.path && normalizeFilePathKey(d.path) === k);
      if (idx >= 0) {
        state.docs[idx]._closed = true;
        if (state.docs[idx]._autoSaveTimer) clearTimeout(state.docs[idx]._autoSaveTimer);
        state.docs.splice(idx, 1);
        if (!state.docs.length) openDocInTab(createBlankDoc(), null);
        else {
          state.activeDocIdx = Math.max(0, Math.min(state.docs.length - 1, state.activeDocIdx));
          renderAll();
        }
      }
    }
  };
}

MS.DocSession = {
  isNativeMindPath,
  normalizeFilePathKey,
  ensureEntryMeta,
  markEntryDirty,
  getEntryDisplayName,
  anyDirtyDocs,
  syncHostWindowState,
  saveEntrySilent,
  saveEntry,
  guardUnsavedAction,
  waitForAllPendingSaves,
  buildLocalStatePayload,
  handleAppCloseRequest
};
