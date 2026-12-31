/* Core Modals: Unified Porcelain Modals, Official DOMPurify Sanitization, In-App Prompt/Confirm & Tool Pickers */
import { el } from "./state.js";
import { svgIcon } from "./icons-svg.js";

const MS = (window.MS = window.MS || {});

let modalKeyHandler = null;
let modalCloseHandler = null;
let previousFocusEl = null;

function setBackgroundInert(inert) {
  if (typeof document.querySelector !== "function") return;
  const shell = document.querySelector(".app-shell");
  if (!shell) return;
  try { shell.inert = !!inert; } catch (_) {}
  if (inert) shell.setAttribute("aria-hidden", "true");
  else shell.removeAttribute("aria-hidden");
}

function getModalFocusable(dlg) {
  if (!dlg || typeof dlg.querySelectorAll !== "function") return [];
  return Array.from(dlg.querySelectorAll(
    'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
  )).filter((node) => node && (node.offsetParent !== null || node.getClientRects?.().length > 0 || node === document.activeElement));
}

export function escHtml(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function cleanModalHtml(html) {
  if (MS.Sanitize && MS.Sanitize.sanitizeModalHtml) {
    return MS.Sanitize.sanitizeModalHtml(html);
  }
  return MS.Sanitize ? MS.Sanitize.sanitizeHtml(html) : html;
}

export function closeModal() {
  const mb = el("modal-backdrop");
  if (mb) mb.classList.remove("open");
  setBackgroundInert(false);
  const dlg = el("modal-dialog");
  if (dlg) dlg.classList.remove("wide");
  const body = el("modal-body");
  if (body) body.classList.remove("no-pad");
  if (modalKeyHandler) {
    window.removeEventListener("keydown", modalKeyHandler, true);
    modalKeyHandler = null;
  }
  const onClose = modalCloseHandler;
  modalCloseHandler = null;
  if (onClose) onClose();
  const prev = previousFocusEl;
  previousFocusEl = null;
  if (prev && typeof prev.focus === "function" && (!document.contains || document.contains(prev))) {
    try { prev.focus(); } catch (_) {}
  }
}

export function openModal(title, bodyHtml, buttons, opts) {
  const mb = el("modal-backdrop");
  if (mb && !mb.classList.contains("open")) {
    previousFocusEl = document.activeElement || null;
  }
  if (modalKeyHandler) {
    window.removeEventListener("keydown", modalKeyHandler, true);
    modalKeyHandler = null;
  }
  modalCloseHandler = (opts && typeof opts.onClose === "function") ? opts.onClose : null;
  el("modal-title").textContent = title;
  const dlg = el("modal-dialog");
  if (dlg) dlg.classList.toggle("wide", !!(opts && opts.wide));
  const body = el("modal-body");
  body.classList.toggle("no-pad", !!(opts && opts.noPad));
  body.innerHTML = cleanModalHtml(bodyHtml);

  const footer = el("modal-footer");
  footer.innerHTML = "";
  (buttons || []).forEach((btn) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = btn.primary ? "primary-btn" : (btn.danger ? "danger-btn" : "secondary-btn");
    b.textContent = btn.label;
    b.onclick = () => {
      if (btn.onClick) btn.onClick(body, closeModal);
      if (btn.autoClose !== false) closeModal();
    };
    footer.appendChild(b);
  });

  modalKeyHandler = (e) => {
    const backdrop = el("modal-backdrop");
    if (!backdrop || !backdrop.classList.contains("open")) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (opts && typeof opts.onEscape === "function") opts.onEscape(body, closeModal);
      else closeModal();
      return;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      e.stopPropagation();
      const focusable = getModalFocusable(dlg || backdrop);
      if (focusable.length) {
        const idx = focusable.indexOf(document.activeElement);
        const nextIdx = e.shiftKey
          ? (idx <= 0 ? focusable.length - 1 : idx - 1)
          : (idx < 0 || idx >= focusable.length - 1 ? 0 : idx + 1);
        try { focusable[nextIdx].focus(); } catch (_) {}
      }
      return;
    }
    if (e.key === "Enter" && opts && typeof opts.onEnter === "function") {
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag !== "TEXTAREA" && tag !== "BUTTON") {
        e.preventDefault();
        e.stopPropagation();
        opts.onEnter(body, closeModal);
      }
    }
  };
  window.addEventListener("keydown", modalKeyHandler, true);

  setBackgroundInert(true);
  if (mb) mb.classList.add("open");
  const focusable = getModalFocusable(dlg || body);
  const preferTarget = focusable.find((n) => n.id !== "modal-close") || focusable[0];
  if (preferTarget && typeof preferTarget.focus === "function") {
    try { preferTarget.focus(); } catch (_) {}
  }
  return body;
}

export function openInputModal(title, label, defaultValue, opts) {
  const o = opts || {};
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      closeModal();
      resolve(val);
    };
    const body = openModal(
      title,
      '<div class="field-row" style="margin-bottom:6px;"><label>' + escHtml(label) + '</label></div>' +
      '<input type="text" id="pm-inapp-input" class="ctrl-input" style="width:100%;" value="' + escHtml(defaultValue || "") + '" placeholder="' + escHtml(o.placeholder || "") + '" />' +
      '<div class="form-error-msg" id="pm-inapp-err"></div>',
      [
        { label: "取消", onClick: () => finish(null) },
        {
          label: o.confirmLabel || "确定",
          primary: true,
          autoClose: false,
          onClick: () => submit()
        }
      ],
      {
        onEnter: () => submit(),
        onEscape: () => finish(null),
        onClose: () => { if (!settled) { settled = true; resolve(null); } }
      }
    );
    const inp = body.querySelector("#pm-inapp-input");
    const errEl = body.querySelector("#pm-inapp-err");
    function submit() {
      const val = String((inp && inp.value) || "").trim();
      if (typeof o.validate === "function") {
        const err = o.validate(val);
        if (err) {
          if (errEl) errEl.textContent = err;
          if (inp) inp.focus();
          return;
        }
      }
      finish(val);
    }
    setTimeout(() => {
      if (inp) { inp.focus(); inp.select(); }
    }, 20);
  });
}

export function openConfirmModal(title, message, opts) {
  const o = opts || {};
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      closeModal();
      resolve(ok);
    };
    openModal(
      title,
      '<div style="font-size:13.5px;line-height:1.6;color:var(--ms-text);">' + escHtml(message) + '</div>',
      [
        { label: o.cancelLabel || "取消", onClick: () => finish(false) },
        {
          label: o.confirmLabel || "确定",
          primary: !o.danger,
          danger: !!o.danger,
          onClick: () => finish(true)
        }
      ],
      {
        onEnter: () => finish(true),
        onEscape: () => finish(false),
        onClose: () => { if (!settled) { settled = true; resolve(false); } }
      }
    );
  });
}

export function openUnsavedConfirmModal(docTitle) {
  return new Promise((resolve) => {
    let resolved = false;
    const finish = (choice) => {
      if (resolved) return;
      resolved = true;
      closeModal();
      resolve(choice);
    };
    openModal(
      "未保存的更改",
      '<div style="font-size:13.5px;line-height:1.6;color:var(--ms-text);">导图「' + escHtml(docTitle || "未命名导图") + '」有尚未保存的修改，离开前是否保存？</div>',
      [],
      {
        onEscape: () => finish("cancel"),
        onClose: () => { if (!resolved) { resolved = true; resolve("cancel"); } }
      }
    );
    const footer = el("modal-footer");
    footer.innerHTML = "";
    [
      { id: "unsaved-cancel", label: "取消", cls: "secondary-btn", val: "cancel" },
      { id: "unsaved-discard", label: "不保存", cls: "danger-btn", val: "discard" },
      { id: "unsaved-save", label: "保存", cls: "primary-btn", val: "save" }
    ].forEach((b) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.id = b.id;
      btn.className = b.cls;
      btn.textContent = b.label;
      btn.onclick = () => finish(b.val);
      footer.appendChild(btn);
    });
  });
}

export function openShortcutsModal(shortcuts, labels) {
  const rows = Object.keys(labels || {}).map((k) => {
    const combo = (shortcuts && shortcuts[k]) || "未绑定";
    return '<div class="field-row"><span>' + escHtml(labels[k]) + '</span><span class="ctx-kbd" style="font-size:12px;">' + escHtml(combo) + "</span></div>";
  }).join("");
  openModal("梨想 PearMind 快捷键一览 (Ctrl+/)",
    '<div style="max-height:56vh;overflow-y:auto;">' + rows + "</div>",
    [{ label: "知道了", primary: true }]
  );
}

export function openStickerModal(node, onToggleSticker, onClearStickers) {
  const cats = ["全部"];
  MS.Stickers.list.forEach((s) => { if (cats.indexOf(s.category) < 0) cats.push(s.category); });
  let activeCat = "全部";
  let query = "";

  const body = openModal("贴纸库（内置 " + MS.Stickers.list.length + " 款矢量贴纸）",
    '<div style="display:flex;gap:8px;margin-bottom:10px;align-items:center;">' +
      '<input type="text" id="stk-search" class="ctrl-input" style="flex:1" placeholder="搜索贴纸名称..." />' +
      '<button type="button" class="secondary-btn" id="stk-clear">清空本节点贴纸</button>' +
    '</div>' +
    '<div class="preset-filter" id="stk-cats"></div>' +
    '<div class="sticker-grid" id="stk-grid"></div>',
    [{ label: "完成", primary: true }]
  );

  function renderGrid() {
    const catEl = body.querySelector("#stk-cats");
    catEl.innerHTML = "";
    cats.forEach((c) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "chip-btn" + (c === activeCat ? " active" : "");
      b.textContent = c;
      b.onclick = () => { activeCat = c; renderGrid(); };
      catEl.appendChild(b);
    });
    const grid = body.querySelector("#stk-grid");
    grid.innerHTML = "";
    MS.Stickers.list.filter((s) => (activeCat === "全部" || s.category === activeCat) && (!query || s.name.toLowerCase().indexOf(query.toLowerCase()) >= 0))
      .forEach((s) => {
        const has = (node.stickers || []).indexOf(s.id) >= 0;
        const item = document.createElement("div");
        item.className = "sticker-item";
        if (has) item.style.borderColor = "var(--ms-accent)";
        item.innerHTML = MS.Sanitize ? MS.Sanitize.sanitizeSvg(s.svg) : s.svg;
        const sp = document.createElement("span");
        sp.textContent = s.name;
        item.appendChild(sp);
        item.onclick = () => { onToggleSticker(s.id); renderGrid(); };
        grid.appendChild(item);
      });
  }
  body.querySelector("#stk-search").oninput = (e) => { query = e.target.value; renderGrid(); };
  body.querySelector("#stk-clear").onclick = () => { onClearStickers(); renderGrid(); };
  renderGrid();
}

export function openLatexModal(node, onSave) {
  const snippets = [
    { label: "求根公式", tex: "x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}" },
    { label: "质能方程", tex: "E = mc^2" },
    { label: "求和级数", tex: "\\sum_{i=1}^{n} i^2 = \\frac{n(n+1)(2n+1)}{6}" },
    { label: "高斯积分", tex: "\\int_{-\\infty}^{\\infty} e^{-x^2} dx = \\sqrt{\\pi}" },
    { label: "极限", tex: "\\lim_{x \\to 0} \\frac{\\sin x}{x} = 1" },
    { label: "矩阵", tex: "A = \\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}" }
  ];
  const body = openModal("插入 / 编辑 LaTeX 数学方程",
    '<div class="btn-row" id="lx-snips" style="margin-bottom:10px;"></div>' +
    '<textarea id="lx-input" class="ctrl-textarea" placeholder="例如：\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}">' + escHtml(node.latex || "") + "</textarea>" +
    '<div style="margin-top:12px;font-size:12px;color:var(--ms-text-muted);">实时渲染预览：</div>' +
    '<div id="lx-preview" style="margin-top:6px;padding:14px;border-radius:8px;border:1px solid var(--ms-border);min-height:54px;font-size:16px;display:flex;align-items:center;justify-content:center;"></div>',
    [
      { label: "移除公式", onClick: () => onSave("") },
      { label: "取消" },
      { label: "保存公式", primary: true, onClick: (b) => onSave(b.querySelector("#lx-input").value.trim()) }
    ]
  );
  const input = body.querySelector("#lx-input");
  const prev = body.querySelector("#lx-preview");
  function updatePrev() {
    const val = input.value.trim();
    prev.innerHTML = val ? (MS.Sanitize ? MS.Sanitize.sanitizeHtml(MS.Latex.renderHtml(val)) : MS.Latex.renderHtml(val)) : '<span style="color:var(--ms-text-muted)">输入 LaTeX 代码即可预览</span>';
  }
  input.oninput = updatePrev;
  const snipsEl = body.querySelector("#lx-snips");
  snippets.forEach((sn) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip-btn";
    b.textContent = sn.label;
    b.onclick = () => { input.value = sn.tex; updatePrev(); };
    snipsEl.appendChild(b);
  });
  updatePrev();
}

export function openDrawModal(node, onSave) {
  const body = openModal("手绘涂鸦板（支持鼠标与触控笔压感）",
    '<div style="display:flex;gap:8px;align-items:center;margin-bottom:10px;flex-wrap:wrap;">' +
      '<label class="color-well-label"><input type="color" id="dw-color" value="#16A34A" /><span>画笔颜色</span></label>' +
      '<label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;"><span>粗细</span><input type="range" id="dw-size" class="ms-range" style="width:110px;" min="1" max="14" value="3" /></label>' +
      '<button type="button" class="chip-btn" id="dw-eraser">橡皮擦</button>' +
      '<button type="button" class="chip-btn" id="dw-undo">撤销一笔</button>' +
      '<button type="button" class="chip-btn" id="dw-clear">清空画板</button>' +
    '</div>' +
    '<div class="draw-canvas-wrap"><canvas id="dw-canvas" width="580" height="300" style="width:100%;height:300px;display:block;"></canvas></div>',
    [
      { label: "清除节点绘图", onClick: () => onSave(null) },
      { label: "取消" },
      { label: "插入节点", primary: true, onClick: (b) => onSave({ dataUrl: b.querySelector("#dw-canvas").toDataURL("image/png"), width: 150, height: 78 }) }
    ]
  );
  const canvas = body.querySelector("#dw-canvas");
  const ctx = canvas.getContext("2d");
  const history = [];
  let drawing = false, eraser = false, lastPt = null;
  if (node.drawing && node.drawing.dataUrl) {
    const img = new Image();
    img.onload = () => ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    img.src = node.drawing.dataUrl;
  }
  const pushSnap = () => {
    history.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
    if (history.length > 25) history.shift();
  };
  const getPt = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (canvas.width / r.width), y: (e.clientY - r.top) * (canvas.height / r.height), pressure: e.pressure > 0 ? e.pressure : 0.5 };
  };
  canvas.onpointerdown = (e) => { canvas.setPointerCapture(e.pointerId); pushSnap(); drawing = true; lastPt = getPt(e); };
  canvas.onpointermove = (e) => {
    if (!drawing || !lastPt) return;
    const pt = getPt(e);
    const baseW = Number(body.querySelector("#dw-size").value) || 3;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (eraser) { ctx.globalCompositeOperation = "destination-out"; ctx.lineWidth = baseW * 4; }
    else { ctx.strokeStyle = body.querySelector("#dw-color").value; ctx.lineWidth = Math.max(1, baseW * (0.5 + pt.pressure)); }
    ctx.beginPath(); ctx.moveTo(lastPt.x, lastPt.y); ctx.lineTo(pt.x, pt.y); ctx.stroke(); ctx.restore();
    lastPt = pt;
  };
  canvas.onpointerup = () => { drawing = false; lastPt = null; };
  body.querySelector("#dw-eraser").onclick = (e) => { eraser = !eraser; e.target.classList.toggle("active", eraser); };
  body.querySelector("#dw-undo").onclick = () => { if (history.length) ctx.putImageData(history.pop(), 0, 0); };
  body.querySelector("#dw-clear").onclick = () => { pushSnap(); ctx.clearRect(0, 0, canvas.width, canvas.height); };
}

export function openLinkModal(node, doc, onSave) {
  const allNodes = [];
  (function walk(r) { allNodes.push(r); if (r.children) r.children.forEach(walk); })(doc.root);
  const filteredNodes = allNodes.filter((n) => n.id !== node.id);
  const body = openModal("设置节点链接（支持文档内节点精确跳转）",
    '<div class="field-row"><label>网页 URL 或本地路径：</label></div>' +
    '<input type="text" id="lnk-url" class="ctrl-input" style="width:100%;margin-bottom:12px;" value="' + escHtml(node.link || "") + '" placeholder="https://... 或 C:\\path\\file.mind 或 node://节点ID" />' +
    '<div class="field-row"><label>或快速选择本文档内的目标节点：</label></div>' +
    '<input type="text" id="lnk-filter" class="ctrl-input" style="width:100%;margin-bottom:8px;" placeholder="筛选节点名称..." />' +
    '<div id="lnk-list" style="max-height:200px;overflow-y:auto;border:1px solid var(--ms-border);border-radius:8px;padding:4px;"></div>',
    [
      { label: "移除链接", onClick: () => onSave("") },
      { label: "取消" },
      { label: "保存链接", primary: true, onClick: (b) => onSave(MS.Sanitize ? MS.Sanitize.sanitizeUrl(b.querySelector("#lnk-url").value.trim()) : b.querySelector("#lnk-url").value.trim()) }
    ]
  );
  const urlInput = body.querySelector("#lnk-url");
  function renderNodeList(q) {
    const listEl = body.querySelector("#lnk-list");
    listEl.innerHTML = "";
    filteredNodes.filter((n) => !q || n.title.toLowerCase().indexOf(q.toLowerCase()) >= 0).forEach((n) => {
      const row = document.createElement("div");
      row.className = "ctx-item";
      const sp1 = document.createElement("span"); sp1.textContent = n.title;
      const sp2 = document.createElement("span"); sp2.className = "ctx-kbd"; sp2.textContent = "node://" + n.id;
      row.appendChild(sp1); row.appendChild(sp2);
      row.onclick = () => { urlInput.value = "node://" + n.id; };
      listEl.appendChild(row);
    });
  }
  body.querySelector("#lnk-filter").oninput = (e) => renderNodeList(e.target.value);
  renderNodeList("");
}

export function openNoteModal(node, onSave) {
  openModal("编辑节点备注（悬停节点“注”图标可快速查看）",
    '<textarea id="nt-text" class="ctrl-textarea" style="min-height:180px;" placeholder="输入补充说明、参考资料或详细步骤...">' + escHtml(node.note || "") + "</textarea>",
    [
      { label: "清空备注", onClick: () => onSave("") },
      { label: "取消" },
      { label: "保存", primary: true, onClick: (b) => onSave(b.querySelector("#nt-text").value) }
    ]
  );
}

export function openExportModal(doc, onExport) {
  const formats = [
    { fmt: "vsdx", title: "Microsoft Visio (.vsdx)", desc: "标准 Visio 矢量图形与连接线格式，兼容 Visio / Draw.io 与内置查看器" },
    { fmt: "pdf", title: "矢量 PDF 文档 (横版)", desc: "原生打印引擎输出高清矢量 PDF，适合汇报与打印" },
    { fmt: "pdf-portrait", title: "矢量 PDF 文档 (竖版)", desc: "适合纵向组织架构与长篇大纲导图" },
    { fmt: "png", title: "高清 PNG 图片 (2x)", desc: "无损高清大图，适合分享与嵌入文档" },
    { fmt: "jpg", title: "JPEG 图像 (2x)", desc: "体积更小的高清图片格式" },
    { fmt: "svg", title: "独立 SVG 矢量图", desc: "无限放大不失真，可导入设计软件二次编辑" },
    { fmt: "md", title: "Markdown (.md)", desc: "转换为标准多级标题、列表、任务与备注" },
    { fmt: "opml", title: "OPML 2.0 (.opml)", desc: "兼容 OmniOutliner、WorkFlowy、幕布等大纲工具" },
    { fmt: "mm", title: "FreeMind (.mm)", desc: "经典跨平台思维导图 XML 格式" },
    { fmt: "txt", title: "纯文本大纲 (.txt)", desc: "缩进式纯文本结构" }
  ];
  const body = openModal("导出思维导图 — " + (doc.title || doc.root.title), '<div class="template-grid" id="exp-grid"></div>', [{ label: "关闭" }]);
  const grid = body.querySelector("#exp-grid");
  formats.forEach((f) => {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "template-card";
    const h = document.createElement("h4"); h.textContent = f.title;
    const p = document.createElement("p"); p.textContent = f.desc;
    card.appendChild(h); card.appendChild(p);
    card.onclick = () => { closeModal(); onExport(f.fmt); };
    grid.appendChild(card);
  });
}

export function openAiModal(doc, selectedNode, settings, handlers) {
  if (settings.aiEnabled === false) {
    openModal("AI 智能助手已关闭", "<p>您已在系统设置中全局关闭 AI 助手。如需使用，请先在「设置」中开启。</p>", [
      { label: "去开启", primary: true, onClick: () => handlers.openSettings() },
      { label: "取消" }
    ]);
    return;
  }
  const endpointVal = String(settings.aiEndpoint || settings.endpoint || "").trim();
  const keyVal = String(settings.aiApiKey || settings.apiKey || "").trim();
  const modelVal = String(settings.aiModel || settings.model || "gpt-4o-mini").trim();
  const hasRemote = !!(keyVal && endpointVal);
  let endpointHost = endpointVal;
  try { endpointHost = new URL(endpointVal).host || endpointVal; } catch (_) {}
  const badge = hasRemote
    ? '<span style="color:var(--ms-accent);font-size:12px;">● 已配置自定义接口（' + escHtml(modelVal) + " · 外发目标：" + escHtml(endpointHost) + "，首次调用将发送选中节点文本）</span>"
    : '<span style="color:var(--ms-accent);font-size:12px;">● 当前使用内置离线智能引擎（数据保留在本地）</span>';
  const nodeTitle = selectedNode ? selectedNode.title : doc.root.title;
  const targetDocRef = doc;
  const targetNodeId = selectedNode ? selectedNode.id : doc.root.id;
  const body = openModal("AI 智能助手",
    '<div style="margin-bottom:10px;">' + badge + "</div>" +
    '<div class="preset-filter"><button type="button" class="chip-btn active" data-aitab="expand">分支扩展</button><button type="button" class="chip-btn" data-aitab="text2map">长文转导图</button><button type="button" class="chip-btn" data-aitab="rewrite">文案润色</button></div>' +
    '<div id="ai-panel-expand"><div class="field-row"><label>目标节点：<strong>' + escHtml(nodeTitle) + '</strong></label></div><div class="field-row"><label>扩展维度</label><select id="ai-expand-mode" class="ctrl-select"><option value="comprehensive">综合多维拆解</option><option value="5w2h">5W2H</option><option value="swot">SWOT</option></select></div><button type="button" class="primary-btn" id="ai-run-expand">立即扩展子节点</button></div>' +
    '<div id="ai-panel-text2map" style="display:none;"><textarea id="ai-long-text" class="ctrl-textarea" style="min-height:150px;" placeholder="粘贴长文或提纲..."></textarea><div style="margin-top:8px;"><button type="button" class="primary-btn" id="ai-run-text2map">生成新思维导图</button></div></div>' +
    '<div id="ai-panel-rewrite" style="display:none;"><div class="field-row"><label>当前文本</label><input type="text" id="ai-rw-src" class="ctrl-input" style="flex:1" value="' + escHtml(nodeTitle) + '"/></div><div class="field-row"><label>风格</label><select id="ai-rw-style" class="ctrl-select"><option value="concise">精简干练</option><option value="action">行动导向</option><option value="professional">商务专业</option></select></div><button type="button" class="primary-btn" id="ai-run-rewrite">润色替换</button></div>' +
    '<div id="ai-status" style="margin-top:10px;font-size:12px;color:var(--ms-accent);"></div>',
    [{ label: "关闭" }]
  );
  body.querySelectorAll("[data-aitab]").forEach((t) => {
    t.onclick = () => {
      body.querySelectorAll("[data-aitab]").forEach((x) => x.classList.remove("active"));
      t.classList.add("active");
      const k = t.getAttribute("data-aitab");
      ["expand", "text2map", "rewrite"].forEach((p) => { body.querySelector("#ai-panel-" + p).style.display = p === k ? "block" : "none"; });
    };
  });
  const status = body.querySelector("#ai-status");
  body.querySelector("#ai-run-expand").onclick = async () => {
    status.textContent = hasRemote ? ("正在请求 " + endpointHost + " ...") : "正在离线生成...";
    try {
      const children = await MS.AI.expandNode(nodeTitle, body.querySelector("#ai-expand-mode").value, settings);
      if (MS.App && MS.App.findNodeInDoc && !MS.App.findNodeInDoc(targetDocRef, targetNodeId)) {
        throw new Error("原目标节点已不存在");
      }
      handlers.appendChildren(targetNodeId, children);
      closeModal();
    } catch (err) { status.textContent = "请求失败：" + err.message; }
  };
  body.querySelector("#ai-run-text2map").onclick = async () => {
    const txt = body.querySelector("#ai-long-text").value.trim();
    if (!txt) { status.textContent = "请先粘贴文本"; return; }
    status.textContent = hasRemote ? ("正在请求 " + endpointHost + " ...") : "正在离线生成导图...";
    try { handlers.openGeneratedMap(await MS.AI.textToMindMap(txt, settings)); closeModal(); }
    catch (err) { status.textContent = "请求失败：" + err.message; }
  };
  body.querySelector("#ai-run-rewrite").onclick = async () => {
    status.textContent = hasRemote ? ("正在请求 " + endpointHost + " ...") : "正在离线润色...";
    try {
      const nextText = await MS.AI.rewriteText(body.querySelector("#ai-rw-src").value.trim(), body.querySelector("#ai-rw-style").value, settings);
      if (MS.App && MS.App.findNodeInDoc && !MS.App.findNodeInDoc(targetDocRef, targetNodeId)) {
        throw new Error("原目标节点已不存在");
      }
      handlers.renameNode(targetNodeId, nextText);
      closeModal();
    } catch (err) { status.textContent = "请求失败：" + err.message; }
  };
}

export function openTemplatesModal(onSelect) {
  const body = openModal("选择导图模板", '<div class="template-grid" id="tpl-grid"></div>', [{ label: "取消" }], { wide: true });
  const grid = body.querySelector("#tpl-grid");
  if (MS.DocLibrary && MS.DocLibrary.renderTemplateCards) {
    MS.DocLibrary.renderTemplateCards(grid, (builtDoc) => {
      closeModal();
      if (onSelect) onSelect(builtDoc);
    });
    return;
  }
  MS.Templates.forEach((tpl) => {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "template-card";
    const h = document.createElement("h4"); h.textContent = tpl.name;
    const p = document.createElement("p"); p.textContent = tpl.desc;
    card.appendChild(h); card.appendChild(p);
    card.onclick = () => { closeModal(); onSelect(tpl.build()); };
    grid.appendChild(card);
  });
}

export function openRecentModal(recentFiles, onOpenPath) {
  const body = openModal("最近打开的文件", '<div id="rec-list"></div>', [{ label: "关闭" }]);
  const list = body.querySelector("#rec-list");
  if (!recentFiles || !recentFiles.length) {
    const empty = document.createElement("p"); empty.style.color = "var(--ms-text-muted)"; empty.textContent = "暂无最近打开的文档记录。";
    list.appendChild(empty);
    return;
  }
  recentFiles.forEach((f) => {
    const row = document.createElement("div");
    row.className = "ctx-item";
    const sp1 = document.createElement("strong"); sp1.textContent = f.title || "未命名";
    const sp2 = document.createElement("span"); sp2.className = "ctx-kbd"; sp2.textContent = f.path || "";
    row.appendChild(sp1); row.appendChild(sp2);
    row.onclick = () => { closeModal(); onOpenPath(f.path); };
    list.appendChild(row);
  });
}

export function openNodeIconModal(currentLeadIcon, onSelectIcon, onDisableIcon) {
  if (!MS.NodeIcons) return;
  const cats = ["全部"];
  MS.NodeIcons.list.forEach((ic) => { if (cats.indexOf(ic.category) < 0) cats.push(ic.category); });
  let activeCat = "全部", query = "", chosenId = (currentLeadIcon && currentLeadIcon.id) || MS.NodeIcons.list[0].id, customColor = (currentLeadIcon && currentLeadIcon.color) || "";
  const body = openModal("节点前置图标库（" + MS.NodeIcons.list.length + " 款）",
    '<div style="display:flex;gap:8px;margin-bottom:10px;align-items:center;flex-wrap:wrap;">' +
      '<input type="text" id="li-search" class="ctrl-input" style="flex:1;min-width:160px;" placeholder="搜索图标名称..." />' +
      '<label class="color-well-label"><input type="color" id="li-color" value="' + escHtml(customColor || "#16A34A") + '" /><span>图标颜色</span></label>' +
      '<button type="button" class="chip-btn' + (!customColor ? " active" : "") + '" id="li-auto-color">跟随分支色</button>' +
    '</div><div class="preset-filter" id="li-cats"></div><div class="sticker-grid" id="li-grid"></div>',
    [
      { label: "关闭前置图标", onClick: () => { if (onDisableIcon) onDisableIcon(); } },
      { label: "启用并应用", primary: true, onClick: () => { if (onSelectIcon) onSelectIcon(chosenId, customColor); } }
    ]
  );
  const autoBtn = body.querySelector("#li-auto-color");
  function renderGrid() {
    const catEl = body.querySelector("#li-cats"); catEl.innerHTML = "";
    cats.forEach((c) => {
      const b = document.createElement("button"); b.type = "button"; b.className = "chip-btn" + (c === activeCat ? " active" : ""); b.textContent = c;
      b.onclick = () => { activeCat = c; renderGrid(); }; catEl.appendChild(b);
    });
    const grid = body.querySelector("#li-grid"); grid.innerHTML = "";
    const col = customColor || "var(--ms-accent)";
    MS.NodeIcons.list.filter((ic) => (activeCat === "全部" || ic.category === activeCat) && (!query || ic.name.toLowerCase().indexOf(query.toLowerCase()) >= 0))
      .forEach((ic) => {
        const item = document.createElement("div"); item.className = "sticker-item";
        if (ic.id === chosenId) { item.style.borderColor = "var(--ms-accent)"; item.style.background = "var(--ms-accent-soft)"; }
        const svgStr = MS.NodeIcons.toHtmlSvg(ic.id, 22, col);
        item.innerHTML = MS.Sanitize ? MS.Sanitize.sanitizeSvg(svgStr) : svgStr;
        const lbl = document.createElement("span"); lbl.textContent = ic.name; item.appendChild(lbl);
        item.onclick = () => { chosenId = ic.id; if (onSelectIcon) onSelectIcon(chosenId, customColor, true); renderGrid(); };
        grid.appendChild(item);
      });
  }
  body.querySelector("#li-search").oninput = (e) => { query = e.target.value; renderGrid(); };
  body.querySelector("#li-color").oninput = (e) => { customColor = e.target.value; autoBtn.classList.remove("active"); renderGrid(); };
  autoBtn.onclick = () => { customColor = ""; autoBtn.classList.add("active"); renderGrid(); };
  renderGrid();
}

export const _unusedSvgRef = svgIcon;

MS.Modals = Object.assign(MS.Modals || {}, {
  openModal, closeModal, openInputModal, openConfirmModal,
  openUnsavedConfirmModal, openShortcutsModal,
  openStickerModal, openLatexModal, openDrawModal, openLinkModal,
  openNoteModal, openExportModal, openAiModal, openTemplatesModal,
  openRecentModal, openNodeIconModal
});
