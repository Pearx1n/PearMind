/* Mindmap Tree Operations, Overlap Avoidance, Task Badges & Multi-Node Clipboard */
import {
  el, state, hooks, activeDoc, findNodeAndParent, findNodeInDoc,
  invalidateDocIndex, isDescendant, recordUndo, setSelection, getSelectedNodes,
  getTopLevelSelectedIds, markNodesCreated, showToast
} from "./state.js";
import { openNodeIconModal } from "./modals-core.js";
import { openPasteChoiceModal } from "./modals-settings.js";
import { ensureNodeInSafeViewport } from "./renderer.js";

const MS = (window.MS = window.MS || {});

function cloneSubtree(node, genNewIds) {
  const copy = JSON.parse(JSON.stringify(node));
  const cleanNode = (n) => {
    delete n.dx;
    delete n.dy;
    delete n.manualPos;
    if (genNewIds) n.id = MS.IO.genId("n");
    (n.children || []).forEach(cleanNode);
  };
  cleanNode(copy);
  return copy;
}

function countSubtreeNodes(list) {
  let total = 0;
  const walk = (n) => {
    total += 1;
    (n.children || []).forEach(walk);
  };
  (list || []).forEach(walk);
  return total;
}

function collectIds(node, arr) {
  const out = arr || [];
  out.push(node.id);
  (node.children || []).forEach((c) => collectIds(c, out));
  return out;
}

export function makeNewNodeWithDefaults(doc, depth, text) {
  const node = MS.IO.makeBasicNode(text || (depth === 1 ? "分支主题" : "子主题"));
  if (state.settings.defaultLeadIconEnabled && state.settings.defaultLeadIconId) {
    node.leadIcon = { enabled: true, id: state.settings.defaultLeadIconId, color: "" };
  }
  if (doc && doc.defaultFontFamily) {
    node.style = Object.assign({}, node.style, { fontFamily: doc.defaultFontFamily });
  }
  return node;
}

export function ensureNoOverlapForNodes(doc, nodeIds) {
  if (!doc || !state.settings.preventNodeOverlap || !nodeIds || !nodeIds.length) return;
  if (!MS.LayoutEngine) return;
  const isManual = doc.layoutOverrides && doc.layoutOverrides.structure === "manual";
  for (let pass = 0; pass < 8; pass++) {
    const layout = MS.LayoutEngine.computeLayout(doc, state.settings.customLayouts, state.settings.customPalettes);
    let moved = false;
    nodeIds.forEach((id) => {
      const a = layout.nodeMap[id];
      const f = findNodeInDoc(doc, id);
      if (!a || !f) return;
      if (isManual && !f.node.manualPos) {
        f.node.manualPos = { x: Math.round(a.x + 220), y: Math.round(a.y) };
        a.x += 220;
      }
      Object.keys(layout.nodeMap).forEach((otherId) => {
        if (otherId === id) return;
        const b = layout.nodeMap[otherId];
        if (!b || b.isSummaryNode) return;
        if (MS.LayoutEngine.boxesOverlap(a, b, 10)) {
          if (isManual) {
            f.node.manualPos = f.node.manualPos || { x: a.x, y: a.y };
            f.node.manualPos.y = Math.round(b.y + b.h + 22);
            a.y = f.node.manualPos.y;
          } else {
            f.node.dy = (Number(f.node.dy) || 0) + Math.round(b.h + 18);
            a.y += Math.round(b.h + 18);
          }
          moved = true;
        }
      });
    });
    if (!moved) break;
  }
}

export function selectNode(nodeId) {
  setSelection(nodeId ? [nodeId] : [], nodeId || null);
  hooks.updateFloatingBar();
}

export function addChildNode(parentId, startEdit) {
  const doc = activeDoc();
  if (!doc) return null;
  const pid = parentId || state.selectedId || doc.root.id;
  const target = findNodeInDoc(doc, pid);
  if (!target) return null;
  recordUndo("添加子节点");
  target.node.collapsed = false;
  target.node.children = target.node.children || [];
  const child = makeNewNodeWithDefaults(doc, target.depth + 1, target.depth === 0 ? "分支主题" : "子主题");
  target.node.children.push(child);
  invalidateDocIndex(doc);
  markNodesCreated([child.id]);
  setSelection([child.id], child.id);
  ensureNoOverlapForNodes(doc, [child.id]);
  hooks.renderAll();
  ensureNodeInSafeViewport(child.id, false);
  const shouldEdit = startEdit === undefined ? state.settings.autoEditNewNode !== false : !!startEdit;
  if (shouldEdit && hooks.beginInlineEdit) hooks.beginInlineEdit(child.id, true);
  return child;
}

export function addSiblingNode(nodeId, startEdit) {
  const doc = activeDoc();
  if (!doc) return null;
  const nid = nodeId || state.selectedId || doc.root.id;
  if (nid === doc.root.id) return addChildNode(doc.root.id, startEdit);
  const found = findNodeAndParent(doc.root, nid, null);
  if (!found || !found.parent) return null;
  recordUndo("添加同级节点");
  const sibs = found.parent.children || [];
  const idx = sibs.findIndex((c) => c.id === nid);
  const depth = (findNodeInDoc(doc, found.parent.id) || { depth: 0 }).depth + 1;
  const sib = makeNewNodeWithDefaults(doc, depth, "同级主题");
  sibs.splice(idx >= 0 ? idx + 1 : sibs.length, 0, sib);
  invalidateDocIndex(doc);
  markNodesCreated([sib.id]);
  setSelection([sib.id], sib.id);
  ensureNoOverlapForNodes(doc, [sib.id]);
  hooks.renderAll();
  ensureNodeInSafeViewport(sib.id, false);
  const shouldEdit = startEdit === undefined ? state.settings.autoEditNewNode !== false : !!startEdit;
  if (shouldEdit && hooks.beginInlineEdit) hooks.beginInlineEdit(sib.id, true);
  return sib;
}

export function removeNodeById(parent, targetId) {
  if (!parent || !parent.children) return false;
  const idx = parent.children.findIndex((c) => c.id === targetId);
  if (idx >= 0) {
    parent.children.splice(idx, 1);
    return true;
  }
  for (let i = 0; i < parent.children.length; i++) {
    if (removeNodeById(parent.children[i], targetId)) return true;
  }
  return false;
}

export function deleteNode(nodeId) {
  const doc = activeDoc();
  if (!doc) return;
  const targets = nodeId ? [nodeId] : getTopLevelSelectedIds(doc, state.selectedIds);
  const removable = targets.filter((id) => id && id !== doc.root.id);
  if (!removable.length) {
    showToast("中心主题不可删除");
    return;
  }
  let nextFocus = doc.root.id;
  const firstFound = findNodeAndParent(doc.root, removable[0], null);
  if (firstFound && firstFound.parent) nextFocus = firstFound.parent.id;

  recordUndo(removable.length > 1 ? "批量删除节点" : "删除节点");
  removable.forEach((id) => removeNodeById(doc.root, id));
  if (Array.isArray(doc.associations)) {
    const idSet = new Set(removable);
    doc.associations = doc.associations.filter((a) => !idSet.has(a.fromId) && !idSet.has(a.toId));
  }
  if (Array.isArray(doc.summaries)) {
    const idSet = new Set(removable);
    doc.summaries = doc.summaries.filter((s) => !idSet.has(s.targetId) && !idSet.has(s.parentId) && !(s.summaryNode && idSet.has(s.summaryNode.id)));
  }
  invalidateDocIndex(doc);
  setSelection([nextFocus], nextFocus);
  hooks.renderAll();
}

export function indentNode(nodeId) {
  const doc = activeDoc();
  if (!doc) return;
  const nid = nodeId || state.selectedId;
  if (!nid || nid === doc.root.id) return;
  const f = findNodeAndParent(doc.root, nid, null);
  if (!f || !f.parent) return;
  const idx = f.parent.children.findIndex((c) => c.id === nid);
  if (idx <= 0) { showToast("该节点已是第一个子节点，无法降级"); return; }
  recordUndo("降级缩进节点");
  const [moved] = f.parent.children.splice(idx, 1);
  const prevSib = f.parent.children[idx - 1];
  prevSib.collapsed = false;
  prevSib.children = prevSib.children || [];
  prevSib.children.push(moved);
  invalidateDocIndex(doc);
  hooks.renderAll();
}

export function outdentNode(nodeId) {
  const doc = activeDoc();
  if (!doc) return;
  const nid = nodeId || state.selectedId;
  if (!nid || nid === doc.root.id) return;
  const f = findNodeAndParent(doc.root, nid, null);
  if (!f || !f.parent || f.parent.id === doc.root.id) { showToast("已是顶层分支，无法升级"); return; }
  const gf = findNodeAndParent(doc.root, f.parent.id, null);
  if (!gf || !gf.parent) return;
  recordUndo("升级节点层级");
  const idx = f.parent.children.findIndex((c) => c.id === nid);
  const [moved] = f.parent.children.splice(idx, 1);
  const pIdx = gf.parent.children.findIndex((c) => c.id === f.parent.id);
  gf.parent.children.splice(pIdx + 1, 0, moved);
  invalidateDocIndex(doc);
  hooks.renderAll();
}

export function moveSiblingNode(nodeId, dir) {
  const doc = activeDoc();
  if (!doc) return;
  const nid = nodeId || state.selectedId;
  const f = findNodeAndParent(doc.root, nid, null);
  if (!f || !f.parent) return;
  const arr = f.parent.children;
  const idx = arr.findIndex((c) => c.id === nid);
  const next = idx + dir;
  if (idx < 0 || next < 0 || next >= arr.length) return;
  recordUndo(dir < 0 ? "上移节点" : "下移节点");
  const tmp = arr[idx];
  arr[idx] = arr[next];
  arr[next] = tmp;
  invalidateDocIndex(doc);
  hooks.renderAll();
}

export function toggleCollapseNode(nodeId) {
  const doc = activeDoc();
  if (!doc) return;
  const f = findNodeInDoc(doc, nodeId || state.selectedId);
  if (!f || !f.node.children || !f.node.children.length) return;
  recordUndo(f.node.collapsed ? "展开分支" : "折叠分支");
  f.node.collapsed = !f.node.collapsed;
  hooks.renderAll();
}

export function toggleTaskOnNode(nodeId) {
  const doc = activeDoc();
  if (!doc) return;
  const f = findNodeInDoc(doc, nodeId || state.selectedId);
  if (!f) return;
  recordUndo(f.node.task && f.node.task.enabled ? "移除任务标记" : "设为待办任务");
  if (f.node.task && f.node.task.enabled) f.node.task = null;
  else f.node.task = { enabled: true, done: false };
  hooks.renderAll();
}

export function toggleTaskDone(nodeId) {
  const doc = activeDoc();
  if (!doc) return;
  const f = findNodeInDoc(doc, nodeId || state.selectedId);
  if (!f) return;
  if (!f.node.task || !f.node.task.enabled) {
    toggleTaskOnNode(f.node.id);
    return;
  }
  recordUndo(f.node.task.done ? "标为未完成" : "完成待办任务");
  f.node.task.done = !f.node.task.done;
  hooks.renderAll();
}

export function resetNodeOffset(nodeId) {
  const doc = activeDoc();
  if (!doc) return;
  const targets = nodeId ? [nodeId] : state.selectedIds;
  let changed = false;
  targets.forEach((id) => {
    const f = findNodeInDoc(doc, id);
    if (f && (f.node.dx || f.node.dy || f.node.manualPos)) {
      if (!changed) { recordUndo("复位节点位置"); changed = true; }
      delete f.node.dx;
      delete f.node.dy;
      delete f.node.manualPos;
    }
  });
  if (changed) hooks.renderAll();
}

export function resetAllOffsets() {
  const doc = activeDoc();
  if (!doc) return;
  recordUndo("清除全部自由偏移");
  const clear = (n) => {
    delete n.dx;
    delete n.dy;
    delete n.manualPos;
    (n.children || []).forEach(clear);
  };
  clear(doc.root);
  hooks.renderAll();
}

export function openLeadIconPickerForSelection() {
  const doc = activeDoc();
  if (!doc || !state.selectedId) return;
  const target = findNodeInDoc(doc, state.selectedId);
  if (!target) return;
  openNodeIconModal(
    target.node.leadIcon,
    (iconId, color) => {
      recordUndo("设置引导图标");
      getSelectedNodes().forEach((n) => {
        n.leadIcon = { enabled: true, id: iconId, color: color !== undefined ? color : ((n.leadIcon && n.leadIcon.color) || "") };
      });
      hooks.renderAll();
    },
    () => {
      recordUndo("隐藏引导图标");
      getSelectedNodes().forEach((n) => {
        if (n.leadIcon) n.leadIcon.enabled = false;
      });
      hooks.renderAll();
    }
  );
}

export function selectAllNodes() {
  const doc = activeDoc();
  if (!doc) return;
  const all = collectIds(doc.root, []);
  setSelection(all, doc.root.id);
  hooks.updateFloatingBar();
  showToast("已全选 " + all.length + " 个节点");
}

function serializeSubtreeOutline(nodes, depth) {
  const lines = [];
  (nodes || []).forEach((n) => {
    lines.push("  ".repeat(depth) + (n.title || "分支"));
    if (n.children && n.children.length) lines.push(serializeSubtreeOutline(n.children, depth + 1));
  });
  return lines.join("\n");
}

export function copySelectedNodes(quiet) {
  const doc = activeDoc();
  if (!doc) return;
  const topIds = getTopLevelSelectedIds(doc, state.selectedIds);
  const copied = [];
  topIds.forEach((id) => {
    const f = findNodeInDoc(doc, id);
    if (f) copied.push(cloneSubtree(f.node, false));
  });
  if (!copied.length) return;
  state.clipboard = copied;
  const plain = serializeSubtreeOutline(copied, 0);
  state.clipboardTextSnapshot = plain;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(plain).catch(() => {});
  }
  if (!quiet) showToast("已复制 " + countSubtreeNodes(copied) + " 个节点");
}

export function cutSelectedNodes() {
  const doc = activeDoc();
  if (!doc) return;
  copySelectedNodes(true);
  const topIds = getTopLevelSelectedIds(doc, state.selectedIds).filter((id) => id !== doc.root.id);
  if (!topIds.length) { showToast("中心主题已复制，不可剪切删除"); return; }
  deleteNode();
  showToast("已剪切所选节点");
}

function buildNodesFromText(rawText) {
  const sanitized = MS.Sanitize ? MS.Sanitize.stripTags(rawText) : String(rawText || "");
  if (MS.CommandPaste && sanitized.trim()) {
    const res = MS.CommandPaste.parseMindCommand(sanitized);
    if (res && res.root) return [res.root];
  }
  const lines = sanitized.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  return lines.slice(0, 60).map((t) => makeNewNodeWithDefaults(activeDoc(), 1, t));
}

export function pasteNodes(extText, opts) {
  const doc = activeDoc();
  if (!doc) return;
  const o = opts || {};
  const singleOnly = !!(o.singleOnly || o.mode === "single");
  const targetRes = findNodeInDoc(doc, state.selectedId || doc.root.id) || { node: doc.root, depth: 0 };
  const parent = targetRes.node;

  let sourceNodes = null;
  if (typeof extText === "string" && extText.trim() && extText.trim() !== state.clipboardTextSnapshot) {
    sourceNodes = buildNodesFromText(extText);
  } else if (state.clipboard && state.clipboard.length) {
    sourceNodes = state.clipboard.map((n) => cloneSubtree(n, true));
  } else if (typeof extText === "string" && extText.trim()) {
    sourceNodes = buildNodesFromText(extText);
  }
  if (!sourceNodes || !sourceNodes.length) { showToast("剪贴板暂无可粘贴节点"); return; }

  const toAttach = sourceNodes.map((n) => {
    const c = cloneSubtree(n, true);
    if (singleOnly) c.children = [];
    return c;
  });

  recordUndo(singleOnly ? "仅粘贴单个节点" : "粘贴节点");
  parent.collapsed = false;
  parent.children = parent.children || [];
  const createdIds = [];
  toAttach.forEach((n) => {
    parent.children.push(n);
    collectIds(n, createdIds);
  });
  invalidateDocIndex(doc);
  markNodesCreated(createdIds);
  setSelection([toAttach[0].id], toAttach[0].id);
  ensureNoOverlapForNodes(doc, createdIds);
  hooks.renderAll();
  ensureNodeInSafeViewport(toAttach[0].id, false);
  return toAttach;
}

export function pasteInteractive(extText) {
  const doc = activeDoc();
  if (!doc) return;
  let candidate = null;
  if (typeof extText === "string" && extText.trim() && extText.trim() !== state.clipboardTextSnapshot) {
    candidate = buildNodesFromText(extText);
  } else if (state.clipboard && state.clipboard.length) {
    candidate = state.clipboard;
  } else if (typeof extText === "string" && extText.trim()) {
    candidate = buildNodesFromText(extText);
  }
  if (!candidate || !candidate.length) { showToast("剪贴板暂无内容"); return; }
  const rootCount = candidate.length;
  const totalCount = countSubtreeNodes(candidate);
  if (totalCount > rootCount) {
    openPasteChoiceModal({ rootCount, totalCount }, (singleOnly) => {
      pasteNodes(extText, { singleOnly: !!singleOnly });
    });
  } else {
    pasteNodes(extText, { singleOnly: false });
  }
}

export function duplicateSelectedNodes() {
  const doc = activeDoc();
  if (!doc) return;
  const topIds = getTopLevelSelectedIds(doc, state.selectedIds).filter((id) => id !== doc.root.id);
  if (!topIds.length) return;
  recordUndo("快速复制分支");
  const created = [];
  topIds.forEach((id) => {
    const f = findNodeAndParent(doc.root, id, null);
    if (!f || !f.parent) return;
    const dup = cloneSubtree(f.node, true);
    const idx = f.parent.children.findIndex((c) => c.id === id);
    f.parent.children.splice(idx + 1, 0, dup);
    collectIds(dup, created);
  });
  if (created.length) {
    invalidateDocIndex(doc);
    markNodesCreated(created);
    setSelection([created[0]], created[0]);
    ensureNoOverlapForNodes(doc, created);
    hooks.renderAll();
  }
}

export function addSummaryForNode(nodeId) {
  const doc = activeDoc();
  if (!doc) return;
  const nid = nodeId || state.selectedId || doc.root.id;
  const found = findNodeAndParent(doc.root, nid, null);
  const parent = (found && found.parent) ? found.parent : doc.root;
  const childIdx = parent.children ? parent.children.findIndex((c) => c.id === nid) : -1;
  const startIdx = childIdx >= 0 ? childIdx : 0;
  const endIdx = childIdx >= 0 ? childIdx : Math.max(0, (parent.children ? parent.children.length : 1) - 1);
  doc.summaries = doc.summaries || [];
  const exist = doc.summaries.find((s) => s.parentId === parent.id && s.startIdx === startIdx && s.endIdx === endIdx);
  if (exist) {
    recordUndo("移除概括总结");
    doc.summaries = doc.summaries.filter((s) => s.id !== exist.id);
    invalidateDocIndex(doc);
    hooks.renderAll();
    return;
  }
  recordUndo("添加概括总结");
  doc.summaries.push({
    id: MS.IO.genId("sum"),
    parentId: parent.id,
    startIdx,
    endIdx,
    style: "curly",
    text: "阶段总结",
    summaryNode: MS.IO.makeBasicNode("阶段总结")
  });
  invalidateDocIndex(doc);
  hooks.renderAll();
}

MS.TreeOps = {
  makeNewNodeWithDefaults, ensureNoOverlapForNodes, selectNode, addChildNode, addSiblingNode,
  removeNodeById, deleteNode, indentNode, outdentNode, moveSiblingNode, toggleCollapseNode,
  toggleTaskOnNode, toggleTaskDone, resetNodeOffset, resetAllOffsets,
  openLeadIconPickerForSelection, selectAllNodes, copySelectedNodes, cutSelectedNodes,
  pasteNodes, pasteInteractive, duplicateSelectedNodes, addSummaryForNode
};
