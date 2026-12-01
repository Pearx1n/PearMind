/* Floating Scrollable Node Control Bar (Requirement 4: appears <100ms, 6+ items, scrollable at 800px) */
import { el, state, hooks, activeDoc, findNodeInDoc, getSelectedNodes, recordUndo } from "./state.js";
import { deleteNode, copySelectedNodes, pasteInteractive } from "./tree-ops.js";

const QUICK_TEXT_COLORS = ["#0F172A", "#FFFFFF", "#16A34A", "#2563EB", "#EF4444"];

function getPrimaryNodeAndInfo() {
  const doc = activeDoc();
  if (!doc || !state.selectedId) return null;
  const res = findNodeInDoc(doc, state.selectedId);
  const info = hooks.lastLayout && hooks.lastLayout.nodeMap[state.selectedId];
  return res && info ? { doc, node: res.node, info } : null;
}

export function hideFloatingBar() {
  state.floatingBarOpen = false;
  state.floatingBarVisible = false;
  const bar = el("node-floating-bar");
  if (bar) bar.classList.remove("open");
}

export function showFloatingBarForSelection() {
  state.floatingBarOpen = true;
  updateFloatingBar();
}

export function updateFloatingBar() {
  const bar = el("node-floating-bar");
  if (!bar) return;
  if (!state.floatingBarOpen || state.editingNodeId || state.viewMode === "outline" || state.isDraggingNode) {
    bar.classList.remove("open");
    state.floatingBarVisible = false;
    return;
  }
  const target = getPrimaryNodeAndInfo();
  const stage = el("canvas-stage");
  if (!target || !stage) {
    bar.classList.remove("open");
    state.floatingBarVisible = false;
    return;
  }

  const n = target.node;
  const st = n.style || {};
  const fSize = Number(st.fontSize) || (target.info.depth === 0 ? 18 : 13);
  const curLine = n.edgeStyle || (hooks.lastLayout.globalCfg && hooks.lastLayout.globalCfg.lineStyle) || "bezier";
  const curTextColor = st.textColor || (hooks.lastLayout.palette && (target.info.depth === 0 ? hooks.lastLayout.palette.rootText : hooks.lastLayout.palette.nodeText)) || "#0F172A";

  if (!bar._built) {
    bar._built = true;
    bar.innerHTML =
      '<div class="fb-group">' +
        '<button type="button" class="fb-btn" id="fb-font-dec" title="缩小字号">A-</button>' +
        '<span id="fb-font-size" style="font-size:11px;min-width:28px;text-align:center;font-weight:700;">13</span>' +
        '<button type="button" class="fb-btn" id="fb-font-inc" title="放大字号">A+</button>' +
      '</div>' +
      '<div class="fb-group" id="fb-color-group">' +
        '<span style="font-size:11px;color:var(--ms-text-muted);">字色</span>' +
        QUICK_TEXT_COLORS.map((c) => '<button type="button" class="fb-dot" data-fb-text="' + c + '" title="文字颜色 ' + c + '" style="background:' + c + ';"></button>').join("") +
        '<input type="color" id="fb-text-picker" title="自定义文字颜色" style="width:22px;height:22px;border:none;padding:0;background:transparent;cursor:pointer;" />' +
      '</div>' +
      '<div class="fb-group">' +
        '<span style="font-size:11px;color:var(--ms-text-muted);">连线</span>' +
        '<select id="fb-line-type" class="fb-select" title="节点线条类型">' +
          '<option value="bezier">曲线</option>' +
          '<option value="straight">直线</option>' +
          '<option value="elbow-round">折线</option>' +
          '<option value="none">无连线</option>' +
        '</select>' +
      '</div>' +
      '<div class="fb-group">' +
        '<button type="button" class="fb-btn" id="fb-copy" title="复制节点 (Ctrl+C)">复制</button>' +
        '<button type="button" class="fb-btn" id="fb-paste" title="粘贴为子节点 (Ctrl+V)">粘贴</button>' +
        '<button type="button" class="fb-btn danger" id="fb-delete" title="删除节点 (Del)">删除</button>' +
      '</div>';

    bar.addEventListener("pointerdown", (e) => e.stopPropagation());
    bar.addEventListener("wheel", (e) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        bar.scrollLeft += e.deltaY;
        e.preventDefault();
      }
    }, { passive: false });

    const patchFontSize = (delta) => {
      const t = getPrimaryNodeAndInfo();
      if (!t) return;
      recordUndo(delta > 0 ? "放大字号" : "缩小字号");
      getSelectedNodes().forEach((node) => {
        const cur = Number((node.style && node.style.fontSize) || (node.id === t.doc.root.id ? 18 : 13));
        node.style = Object.assign({}, node.style, { fontSize: Math.max(10, Math.min(42, cur + delta)) });
      });
      hooks.renderAll();
    };
    bar.querySelector("#fb-font-dec").onclick = () => patchFontSize(-2);
    bar.querySelector("#fb-font-inc").onclick = () => patchFontSize(2);

    const applyTextColor = (col) => {
      recordUndo("修改文字颜色");
      getSelectedNodes().forEach((node) => { node.style = Object.assign({}, node.style, { textColor: col }); });
      hooks.renderAll();
    };
    bar.querySelectorAll("[data-fb-text]").forEach((b) => {
      b.onclick = () => applyTextColor(b.getAttribute("data-fb-text"));
    });
    bar.querySelector("#fb-text-picker").oninput = (e) => applyTextColor(e.target.value);

    bar.querySelector("#fb-line-type").onchange = (e) => {
      const val = e.target.value;
      const t = getPrimaryNodeAndInfo();
      if (!t) return;
      recordUndo("修改线条类型");
      if (t.info.depth === 0) {
        t.doc.layoutOverrides = Object.assign({}, t.doc.layoutOverrides || {}, { lineStyle: val });
      } else {
        getSelectedNodes().forEach((node) => {
          node.edgeStyle = val;
        });
      }
      hooks.renderAll();
    };

    bar.querySelector("#fb-copy").onclick = () => copySelectedNodes(false);
    bar.querySelector("#fb-paste").onclick = () => pasteInteractive();
    bar.querySelector("#fb-delete").onclick = () => deleteNode();
  }

  bar.querySelector("#fb-font-size").textContent = String(fSize);
  const picker = bar.querySelector("#fb-text-picker");
  if (picker && /^#[0-9a-fA-F]{6}$/.test(curTextColor)) picker.value = curTextColor;
  const lineSel = bar.querySelector("#fb-line-type");
  if (lineSel) {
    lineSel.value = ["bezier", "straight", "elbow-round", "none"].indexOf(curLine) >= 0 ? curLine : "bezier";
  }

  bar.classList.add("open");
  state.floatingBarVisible = true;

  // Position neatly above the selected node without covering the node itself
  const stageW = stage.clientWidth || 800;
  const stageH = stage.clientHeight || 600;
  const nodeLeft = state.panX + target.info.x * state.zoom;
  const nodeTop = state.panY + target.info.y * state.zoom;
  const nodeW = target.info.w * state.zoom;
  const nodeH = target.info.h * state.zoom;

  const barW = Math.min(stageW - 24, bar.scrollWidth || 430);
  const barH = bar.offsetHeight || 38;
  bar.style.maxWidth = Math.max(220, stageW - 24) + "px";

  const clampedLeft = Math.max(12, Math.min(stageW - barW - 12, Math.round(nodeLeft + nodeW / 2 - barW / 2)));
  let targetTop = Math.round(nodeTop - barH - 12);
  if (targetTop < 10) {
    targetTop = Math.min(stageH - barH - 54, Math.round(nodeTop + nodeH + 12));
  }
  bar.style.left = clampedLeft + "px";
  bar.style.top = Math.max(10, targetTop) + "px";
}
