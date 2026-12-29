/* Paste Mindmap Command Parser & Modal (Indent / Markdown / OPML / FreeMind) */
import { el, state, hooks, activeDoc, findNodeInDoc, invalidateDocIndex, markNodesCreated, recordUndo, setSelection, showToast } from "./state.js";
import { openModal, closeModal, escHtml } from "./modals-core.js";
import { fitToView } from "./renderer.js";
import { svgIcon } from "./icons-svg.js";

const MS = (window.MS = window.MS || {});

function cleanText(raw) {
  const s = String(raw == null ? "" : raw).trim();
  return MS.Sanitize ? MS.Sanitize.stripTags(s).trim() : s.replace(/[<>]/g, "");
}

function makeCmdNode(text) {
  return MS.IO ? MS.IO.makeBasicNode(text || "分支主题") : {
    id: "n_" + Math.random().toString(36).slice(2, 10),
    title: text || "分支主题",
    note: "", link: "",
    collapsed: false, stickers: [], edgeStyle: "",
    image: null, latex: "", task: null,
    style: {}, children: []
  };
}

function summarizeTree(root) {
  if (!root) return { nodeCount: 0, maxDepth: 0 };
  let count = 0;
  let maxD = 0;
  const walk = (n, d) => {
    count += 1;
    if (d > maxD) maxD = d;
    (n.children || []).forEach((c) => walk(c, d + 1));
  };
  walk(root, 1);
  return { nodeCount: count, maxDepth: maxD };
}

function detectFormat(trimmed) {
  if (!trimmed) return "indent";
  if (/^<\?xml|^<opml\b|<outline\b/i.test(trimmed)) return "opml";
  if (/^<map\b|<node\b[^>]*TEXT=/i.test(trimmed)) return "freemind";
  const lines = trimmed.split(/\r?\n/);
  let mdCount = 0;
  for (let i = 0; i < Math.min(lines.length, 40); i++) {
    if (/^\s*#{1,6}\s+\S/.test(lines[i])) mdCount++;
  }
  return mdCount > 0 ? "markdown" : "indent";
}

function parseOpmlOrMm(text, kind) {
  const errors = [];
  const doc = new DOMParser().parseFromString(text, "text/xml");
  const errEl = doc.querySelector("parsererror");
  if (errEl) {
    errors.push({ line: 1, reason: (kind === "opml" ? "OPML" : "FreeMind") + " XML 语法存在错误：" + cleanText(errEl.textContent).slice(0, 72) });
  }
  const tagName = kind === "opml" ? "outline" : "node";
  const topNodes = kind === "opml"
    ? Array.from(doc.querySelectorAll("body > outline"))
    : Array.from(doc.querySelectorAll("map > node"));
  const roots = topNodes.length
    ? topNodes
    : Array.from(doc.querySelectorAll(tagName)).filter((nodeEl) => !nodeEl.parentElement || nodeEl.parentElement.tagName.toLowerCase() !== tagName);
  if (!roots.length) {
    errors.push({ line: 1, reason: "未检测到有效的 " + tagName + " 节点标签" });
    return { format: kind, root: null, nodeCount: 0, maxDepth: 0, errors };
  }
  const conv = (domEl) => {
    const label = cleanText(
      domEl.getAttribute("text") || domEl.getAttribute("TEXT") ||
      domEl.getAttribute("title") || domEl.getAttribute("_note") || "节点"
    ) || "节点";
    const node = makeCmdNode(label);
    Array.from(domEl.children).forEach((ch) => {
      if (ch.tagName && ch.tagName.toLowerCase() === tagName) node.children.push(conv(ch));
    });
    return node;
  };
  let root;
  if (roots.length === 1) root = conv(roots[0]);
  else {
    root = makeCmdNode("导入思维导图");
    roots.forEach((r) => root.children.push(conv(r)));
  }
  const stats = summarizeTree(root);
  return { format: kind, root, nodeCount: stats.nodeCount, maxDepth: stats.maxDepth, errors };
}

function parseMarkdownOutline(lines) {
  const errors = [];
  const roots = [];
  const stack = []; // { level, indent, node, isBullet }
  let lastHeadingLvl = 0;

  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const raw = lines[i];
    if (!raw.trim()) continue;

    const mHead = raw.match(/^\s*(#{1,12})([\t ]*)(.*)$/);
    if (mHead) {
      let lvl = mHead[1].length;
      const ws = mHead[2] || "";
      const txt = cleanText(mHead[3] || "");
      if (!ws && txt) errors.push({ line: lineNo, reason: "标题 '#' 后缺少空格，仍按 H" + Math.min(lvl, 6) + " 解析" });
      if (lvl > 6) {
        errors.push({ line: lineNo, reason: "超过 6 级 Markdown 标题，已按 H6 处理" });
        lvl = 6;
      }
      if (!txt) {
        errors.push({ line: lineNo, reason: "Markdown 标题内容为空，已跳过" });
        continue;
      }
      if (lastHeadingLvl > 0 && lvl > lastHeadingLvl + 1) {
        errors.push({ line: lineNo, reason: "标题层级跳跃（H" + lastHeadingLvl + " 直接到 H" + lvl + "），已自动挂载到最近父节点" });
      }
      lastHeadingLvl = lvl;
      const node = makeCmdNode(txt);
      while (stack.length && (stack[stack.length - 1].isBullet || stack[stack.length - 1].level >= lvl)) {
        stack.pop();
      }
      if (stack.length) stack[stack.length - 1].node.children.push(node);
      else roots.push(node);
      stack.push({ level: lvl, indent: -1, node, isBullet: false });
      continue;
    }

    // Bullet / indented text inside markdown outline
    const ws = (raw.match(/^[\t ]*/) || [""])[0];
    if (/\t +| +\t/.test(ws)) {
      errors.push({ line: lineNo, reason: "列表混用了 Tab 与空格缩进" });
    }
    const ind = ws.replace(/\t/g, "    ").length;
    const txt = cleanText(raw.trim().replace(/^(?:[-*+]|\d+[.)])\s*/, ""));
    if (!txt) {
      errors.push({ line: lineNo, reason: "列表项文本为空，已跳过" });
      continue;
    }
    const node = makeCmdNode(txt);
    while (stack.length && stack[stack.length - 1].isBullet && stack[stack.length - 1].indent >= ind) {
      stack.pop();
    }
    if (stack.length) stack[stack.length - 1].node.children.push(node);
    else {
      if (ind > 0) errors.push({ line: lineNo, reason: "缺少上级标题且首行存在缩进，已作为顶层节点" });
      roots.push(node);
    }
    stack.push({ level: (stack.length ? stack[stack.length - 1].level : 0) + 1, indent: ind, node, isBullet: true });
  }

  let root = null;
  if (roots.length === 1) root = roots[0];
  else if (roots.length > 1) {
    root = makeCmdNode("Markdown 思维导图");
    roots.forEach((r) => root.children.push(r));
  }
  const stats = summarizeTree(root);
  return { format: "markdown", root, nodeCount: stats.nodeCount, maxDepth: stats.maxDepth, errors };
}

function parseIndentOutline(lines) {
  const errors = [];
  const roots = [];
  const stack = []; // { indent, node }
  let seenFirst = false;

  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const raw = lines[i];
    if (!raw.trim()) continue;

    const ws = (raw.match(/^[\t ]*/) || [""])[0];
    if (/\t +| +\t/.test(ws)) {
      errors.push({ line: lineNo, reason: "混用 Tab 与空格缩进，已按 1 Tab = 4 空格归一化" });
    }
    const indent = ws.replace(/\t/g, "    ").length;
    const stripped = raw.trim().replace(/^(?:[-*+]|\d+[.)])\s*/, "");
    const label = cleanText(stripped);
    if (!label) {
      errors.push({ line: lineNo, reason: "节点文本为空（仅包含符号/空白），已跳过" });
      continue;
    }

    if (!seenFirst) {
      seenFirst = true;
      if (indent > 0) {
        errors.push({ line: lineNo, reason: "首行包含 " + indent + " 格缩进，已作为初始层级处理" });
      }
    }

    const node = makeCmdNode(label);
    const matchedExistingLevel = stack.some((item) => item.indent === indent);
    let poppedHigher = false;
    while (stack.length && stack[stack.length - 1].indent >= indent) {
      stack.pop();
      poppedHigher = true;
    }
    if (stack.length && poppedHigher && stack[stack.length - 1].indent < indent) {
      if (!matchedExistingLevel && indent > 0) {
        errors.push({
          line: lineNo,
          reason: "缩进宽度 (" + indent + ") 与已有层级不对齐，已挂载到“" + String(stack[stack.length - 1].node.title || "").slice(0, 12) + "”"
        });
      }
    } else if (stack.length && indent - stack[stack.length - 1].indent > 12) {
      errors.push({ line: lineNo, reason: "缩进跨度过大 (" + indent + " 空格)，已按直接子节点处理" });
    }

    if (stack.length) stack[stack.length - 1].node.children.push(node);
    else roots.push(node);
    stack.push({ indent, node });
  }

  let root = null;
  if (roots.length === 1) root = roots[0];
  else if (roots.length > 1) {
    root = makeCmdNode("粘贴命令导图");
    roots.forEach((r) => root.children.push(r));
  }
  const stats = summarizeTree(root);
  return { format: "indent", root, nodeCount: stats.nodeCount, maxDepth: stats.maxDepth, errors };
}

export function parseMindCommand(text) {
  const src = String(text == null ? "" : text).replace(/\r\n?/g, "\n");
  const trimmed = src.trim();
  if (!trimmed) {
    return { format: "indent", root: null, nodeCount: 0, maxDepth: 0, errors: [] };
  }
  const fmt = detectFormat(trimmed);
  if (fmt === "opml" || fmt === "freemind") return parseOpmlOrMm(trimmed, fmt);
  const lines = src.split("\n");
  if (fmt === "markdown") return parseMarkdownOutline(lines);
  return parseIndentOutline(lines);
}

const FORMAT_LABELS = {
  indent: "缩进大纲 (Tab/空格)",
  markdown: "Markdown 标题 (#)",
  opml: "OPML 大纲",
  freemind: "FreeMind (.mm)"
};

const SAMPLES = {
  indent: "PearMind 2.8 发布计划\n    架构升级\n        Tauri 2.x 跨平台\n        DOMPurify XSS 消毒\n    核心功能\n        Typora 本地侧栏\n        浮动快捷控制栏\n        硬件负载调度",
  markdown: "# 产品季度规划\n## 用户增长\n### 社区内容运营\n### 邀请裂变激励\n## 稳定性建设\n### 大图增量渲染\n### Job Object 进程回收",
  opml: '<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0">\n  <body>\n    <outline text="OPML 导入示例">\n      <outline text="目标拆解">\n        <outline text="本周重点"/>\n      </outline>\n      <outline text="风险评估"/>\n    </outline>\n  </body>\n</opml>',
  freemind: '<map version="1.0.1">\n  <node TEXT="FreeMind 示例">\n    <node TEXT="思路发散"/>\n    <node TEXT="任务落地">\n      <node TEXT="里程碑 1"/>\n    </node>\n  </node>\n</map>'
};

export function openCommandPasteModal(initialText) {
  const body =
    '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">' +
      '<button type="button" class="chip-btn" id="cmd-sample-indent">缩进示例</button>' +
      '<button type="button" class="chip-btn" id="cmd-sample-md">Markdown 示例</button>' +
      '<button type="button" class="chip-btn" id="cmd-sample-opml">OPML 示例</button>' +
      '<button type="button" class="chip-btn" id="cmd-sample-mm">FreeMind 示例</button>' +
      '<button type="button" class="chip-btn" id="cmd-sample-clear">清空</button>' +
    '</div>' +
    '<div id="cmd-paste-preview" class="cmd-preview-bar">识别格式：待输入</div>' +
    '<textarea id="cmd-paste-input" class="field-input" rows="11" style="width:100%;font-family:var(--ms-font-mono);font-size:12.5px;line-height:1.5;resize:vertical;" placeholder="直接粘贴 Tab/空格缩进大纲、Markdown # 标题大纲、OPML 或 FreeMind XML...">' +
      escHtml(initialText || "") +
    '</textarea>' +
    '<label style="display:flex;align-items:center;gap:6px;margin-top:8px;font-size:12px;color:var(--ms-text-muted);cursor:pointer;">' +
      '<input type="checkbox" id="cmd-paste-append" />' +
      '<span>作为子分支追加到当前选中节点（不勾选则替换当前导图结构并套用当前主题）</span>' +
    '</label>' +
    '<div id="cmd-paste-errors" class="cmd-error-list" style="display:none;"></div>';

  let lastParsed = null;
  const applyGeneration = () => {
    const inp = el("cmd-paste-input");
    const parsed = parseMindCommand(inp ? inp.value : "");
    if (!parsed.root || !parsed.nodeCount) {
      showToast("请先输入有效的大纲内容");
      return;
    }
    const doc = activeDoc();
    if (!doc) return;
    const t0 = performance.now();
    const appendOnly = !!(el("cmd-paste-append") && el("cmd-paste-append").checked);
    recordUndo("粘贴命令生成导图");

    const collectAllIds = (n, arr) => {
      arr.push(n.id);
      (n.children || []).forEach((c) => collectAllIds(c, arr));
      return arr;
    };

    if (appendOnly && state.selectedId) {
      const target = findNodeInDoc(doc, state.selectedId);
      const hostNode = target ? target.node : doc.root;
      hostNode.collapsed = false;
      hostNode.children = hostNode.children || [];
      hostNode.children.push(parsed.root);
      markNodesCreated(collectAllIds(parsed.root, []));
      setSelection([parsed.root.id], parsed.root.id);
    } else {
      invalidateDocIndex(doc);
      doc.associations = [];
      doc.summaries = [];
      doc.root = parsed.root;
      invalidateDocIndex(doc);
      markNodesCreated(collectAllIds(doc.root, []));
      setSelection([doc.root.id], doc.root.id);
    }
    closeModal();
    hooks.renderAll();
    fitToView(true);
    const ms = Math.max(1, Math.round(performance.now() - t0));
    showToast("已生成 " + parsed.nodeCount + " 个节点（" + ms + "ms），支持 Ctrl+Z 撤销");
  };

  openModal("粘贴思维导图命令（Ctrl+Shift+V）", body, [
    { label: "取消" },
    { label: "生成导图 (Ctrl+Enter)", primary: true, autoClose: false, onClick: applyGeneration }
  ]);

  const refreshPreview = () => {
    const inp = el("cmd-paste-input");
    const prev = el("cmd-paste-preview");
    const errBox = el("cmd-paste-errors");
    if (!inp || !prev || !errBox) return;
    const trimmed = String(inp.value || "").trim();
    const genBtn = el("modal-footer") && el("modal-footer").querySelector(".primary-btn");
    if (!trimmed) {
      prev.innerHTML = '<span>格式：<strong>待输入</strong></span><span style="color:var(--ms-text-muted);">粘贴或点击上方示例开始</span>';
      errBox.style.display = "none";
      errBox.innerHTML = "";
      if (genBtn) genBtn.disabled = true;
      return;
    }
    if (genBtn) genBtn.disabled = false;
    lastParsed = parseMindCommand(inp.value);
    const warnCount = lastParsed.errors.length;
    prev.innerHTML =
      '<span>格式：<strong>' + escHtml(FORMAT_LABELS[lastParsed.format] || lastParsed.format) + '</strong></span>' +
      '<span>有效节点：<strong>' + lastParsed.nodeCount + '</strong> 个</span>' +
      '<span>最大层级：<strong>' + lastParsed.maxDepth + '</strong> 级</span>' +
      '<span style="display:inline-flex;align-items:center;gap:4px;color:' + (warnCount ? "var(--ms-warn)" : "var(--ms-accent)") + ';font-weight:700;">' +
        svgIcon(warnCount ? "alert" : "check", 13) +
        (warnCount ? "异常提示 " + warnCount + " 行（其余节点仍可正常生成）" : "语法完整") +
      '</span>';

    if (warnCount) {
      errBox.style.display = "block";
      errBox.innerHTML = "";
      lastParsed.errors.slice(0, 60).forEach((er) => {
        const row = document.createElement("div");
        row.style.cssText = "cursor:pointer;padding:2px 0;border-bottom:1px dashed rgba(239,68,68,0.18);";
        row.textContent = "第 " + er.line + " 行：" + er.reason;
        row.onclick = () => {
          const allLines = inp.value.split("\n");
          let start = 0;
          for (let k = 0; k < er.line - 1 && k < allLines.length; k++) start += allLines[k].length + 1;
          const end = start + (allLines[er.line - 1] ? allLines[er.line - 1].length : 0);
          inp.focus();
          inp.setSelectionRange(start, end);
        };
        errBox.appendChild(row);
      });
    } else {
      errBox.style.display = "none";
      errBox.innerHTML = "";
    }
  };

  const inp = el("cmd-paste-input");
  if (inp) {
    inp.oninput = refreshPreview;
    inp.onkeydown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        applyGeneration();
      }
    };
    setTimeout(() => inp.focus(), 20);
  }
  const setSample = (txt) => {
    if (!inp) return;
    inp.value = txt;
    refreshPreview();
  };
  if (el("cmd-sample-indent")) el("cmd-sample-indent").onclick = () => setSample(SAMPLES.indent);
  if (el("cmd-sample-md")) el("cmd-sample-md").onclick = () => setSample(SAMPLES.markdown);
  if (el("cmd-sample-opml")) el("cmd-sample-opml").onclick = () => setSample(SAMPLES.opml);
  if (el("cmd-sample-mm")) el("cmd-sample-mm").onclick = () => setSample(SAMPLES.freemind);
  if (el("cmd-sample-clear")) el("cmd-sample-clear").onclick = () => setSample("");
  refreshPreview();
}

MS.CommandPaste = { parseMindCommand, openCommandPasteModal };
