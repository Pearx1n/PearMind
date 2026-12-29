/* MindSpace Bi-directional Outline Editor */
import { sanitizeSvg } from "./sanitize.js";
import { svgIcon } from "./icons-svg.js";

const MS = (window.MS = window.MS || {});

  function flattenOutline(node, depth, parent, branchColor, palette, list) {
    list.push({ node: node, depth: depth, parent: parent, color: branchColor });
    if (!node.collapsed && node.children && node.children.length) {
      for (let i = 0; i < node.children.length; i++) {
        const c = depth === 0 ? palette.branchColors[i % palette.branchColors.length] : branchColor;
        flattenOutline(node.children[i], depth + 1, node, c, palette, list);
      }
    }
  }

  function renderOutline(container, doc, selectedId, palette, actions, selectedIds) {
    if (!container || !doc || !doc.root) return;
    const rows = [];
    flattenOutline(doc.root, 0, null, palette.rootFill, palette, rows);
    const selList = Array.isArray(selectedIds) && selectedIds.length ? selectedIds : [selectedId];

    const focusedId = document.activeElement && typeof document.activeElement.getAttribute === "function"
      ? document.activeElement.getAttribute("data-outline-node")
      : null;
    container.innerHTML = "";

    rows.forEach(function (item) {
      const n = item.node;
      const isRowSel = n.id === selectedId || selList.indexOf(n.id) >= 0;
      const row = document.createElement("div");
      row.className = "outline-row" + (isRowSel ? " selected" : "") + (item.depth === 0 ? " root-row" : "");
      row.setAttribute("data-outline-row", n.id);
      row.style.paddingLeft = (8 + item.depth * 18) + "px";

      const toggle = document.createElement("button");
      toggle.className = "outline-toggle";
      const hasChildren = n.children && n.children.length > 0;
      toggle.innerHTML = hasChildren ? svgIcon(n.collapsed ? "chevronRight" : "chevronDown", 13) : "";
      toggle.style.visibility = hasChildren ? "visible" : "hidden";
      toggle.onclick = function (e) {
        e.stopPropagation();
        actions.toggleCollapse(n.id);
      };
      row.appendChild(toggle);

      if (n.task && n.task.enabled) {
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = !!n.task.done;
        cb.onchange = function (e) {
          e.stopPropagation();
          actions.toggleTaskDone(n.id);
        };
        row.appendChild(cb);
      } else {
        const dot = document.createElement("span");
        dot.className = "outline-bullet";
        dot.style.background = item.color;
        row.appendChild(dot);
      }

      if (n.leadIcon && n.leadIcon.enabled && MS.NodeIcons) {
        const iconWrap = document.createElement("span");
        iconWrap.style.display = "inline-flex";
        iconWrap.style.alignItems = "center";
        const rawSvg = MS.NodeIcons.toHtmlSvg(n.leadIcon.id, 14, n.leadIcon.color || item.color);
        iconWrap.innerHTML = sanitizeSvg(rawSvg);
        row.appendChild(iconWrap);
      }

      const input = document.createElement("input");
      input.type = "text";
      input.className = "outline-input";
      input.value = n.title;
      input.setAttribute("data-outline-node", n.id);
      input.onfocus = function () {
        if (selectedId !== n.id) actions.selectNode(n.id, false);
      };
      input.oninput = function () {
        actions.renameNodeLive(n.id, input.value);
      };
      input.onkeydown = function (e) {
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          if (item.depth === 0) actions.addChild(n.id, true);
          else actions.addSibling(n.id, true);
        } else if (e.key === "Tab") {
          e.preventDefault();
          if (e.shiftKey) actions.outdentNode(n.id);
          else actions.indentNode(n.id);
        } else if (e.key === "Backspace" && input.value === "" && item.depth > 0) {
          e.preventDefault();
          actions.deleteNode(n.id);
        } else if (e.ctrlKey && e.key === "ArrowUp") {
          e.preventDefault();
          actions.moveNode(n.id, -1);
        } else if (e.ctrlKey && e.key === "ArrowDown") {
          e.preventDefault();
          actions.moveNode(n.id, 1);
        }
      };
      row.appendChild(input);

      if (n.note) {
        const b = document.createElement("span");
        b.className = "outline-badge";
        b.textContent = "注";
        row.appendChild(b);
      }
      if (n.latex) {
        const b = document.createElement("span");
        b.className = "outline-badge";
        b.textContent = "fx";
        row.appendChild(b);
      }

      row.onclick = function () {
        actions.selectNode(n.id, false);
      };
      row.ondblclick = function () {
        if (actions.centerNode) actions.centerNode(n.id);
        else actions.selectNode(n.id, true);
      };

      container.appendChild(row);
      if (focusedId === n.id) {
        setTimeout(function () { input.focus(); }, 0);
      }
    });
  }

export { renderOutline };
export const OutlineView = { render: renderOutline };

MS.OutlineView = OutlineView;
