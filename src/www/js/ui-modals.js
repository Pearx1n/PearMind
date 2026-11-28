/* MindSpace Modals: Stickers, LaTeX, Draw Pad, Links, Export, AI, Templates, Recent & Settings */
(function (global) {
  "use strict";
  const MS = (global.MS = global.MS || {});

  function el(id) { return document.getElementById(id); }

  function openModal(title, bodyHtml, buttons, opts) {
    el("modal-title").textContent = title;
    const dlg = el("modal-dialog");
    if (dlg) dlg.classList.toggle("wide", !!(opts && opts.wide));
    const body = el("modal-body");
    body.innerHTML = bodyHtml;
    const footer = el("modal-footer");
    footer.innerHTML = "";
    (buttons || []).forEach(function (btn) {
      const b = document.createElement("button");
      b.className = btn.primary ? "primary-btn" : "secondary-btn";
      b.textContent = btn.label;
      b.onclick = function () {
        if (btn.onClick) btn.onClick(body, closeModal);
        if (btn.autoClose !== false) closeModal();
      };
      footer.appendChild(b);
    });
    el("modal-backdrop").classList.add("open");
    return body;
  }

  function closeModal() {
    el("modal-backdrop").classList.remove("open");
    const dlg = el("modal-dialog");
    if (dlg) dlg.classList.remove("wide");
  }

  function escHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function openStickerModal(node, onToggleSticker, onClearStickers) {
    const cats = ["全部"];
    MS.Stickers.list.forEach(function (s) {
      if (cats.indexOf(s.category) < 0) cats.push(s.category);
    });
    let activeCat = "全部";
    let query = "";

    const body = openModal("贴纸库（内置 " + MS.Stickers.list.length + " 款矢量贴纸）",
      '<div style="display:flex;gap:8px;margin-bottom:10px;align-items:center;">' +
        '<input type="text" id="stk-search" class="ctrl-input" style="flex:1" placeholder="搜索贴纸名称..." />' +
        '<button class="secondary-btn" id="stk-clear">清空本节点贴纸</button>' +
      '</div>' +
      '<div class="preset-filter" id="stk-cats"></div>' +
      '<div class="sticker-grid" id="stk-grid"></div>',
      [{ label: "完成", primary: true }]
    );

    function renderGrid() {
      const catEl = body.querySelector("#stk-cats");
      catEl.innerHTML = "";
      cats.forEach(function (c) {
        const b = document.createElement("button");
        b.className = "chip-btn" + (c === activeCat ? " active" : "");
        b.textContent = c;
        b.onclick = function () { activeCat = c; renderGrid(); };
        catEl.appendChild(b);
      });

      const grid = body.querySelector("#stk-grid");
      grid.innerHTML = "";
      const list = MS.Stickers.list.filter(function (s) {
        if (activeCat !== "全部" && s.category !== activeCat) return false;
        if (query && s.name.toLowerCase().indexOf(query.toLowerCase()) < 0) return false;
        return true;
      });
      list.forEach(function (s) {
        const has = (node.stickers || []).indexOf(s.id) >= 0;
        const item = document.createElement("div");
        item.className = "sticker-item";
        if (has) item.style.borderColor = "var(--ms-accent)";
        item.innerHTML = s.svg + "<span>" + escHtml(s.name) + "</span>";
        item.onclick = function () {
          onToggleSticker(s.id);
          renderGrid();
        };
        grid.appendChild(item);
      });
    }

    body.querySelector("#stk-search").oninput = function (e) { query = e.target.value; renderGrid(); };
    body.querySelector("#stk-clear").onclick = function () { onClearStickers(); renderGrid(); };
    renderGrid();
  }

  function openLatexModal(node, onSave) {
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
        { label: "移除公式", onClick: function () { onSave(""); } },
        { label: "取消" },
        { label: "保存公式", primary: true, onClick: function (b) { onSave(b.querySelector("#lx-input").value.trim()); } }
      ]
    );

    const input = body.querySelector("#lx-input");
    const prev = body.querySelector("#lx-preview");
    function updatePrev() {
      const val = input.value.trim();
      prev.innerHTML = val ? MS.Latex.renderHtml(val) : '<span style="color:var(--ms-text-muted)">输入 LaTeX 代码即可预览</span>';
    }
    input.oninput = updatePrev;

    const snipsEl = body.querySelector("#lx-snips");
    snippets.forEach(function (sn) {
      const b = document.createElement("button");
      b.className = "chip-btn";
      b.textContent = sn.label;
      b.onclick = function () { input.value = sn.tex; updatePrev(); };
      snipsEl.appendChild(b);
    });
    updatePrev();
  }

  function openDrawModal(node, onSave) {
    const body = openModal("手绘涂鸦板（支持鼠标与触控笔压感）",
      '<div style="display:flex;gap:8px;align-items:center;margin-bottom:10px;flex-wrap:wrap;">' +
        '<label>画笔颜色 <input type="color" id="dw-color" value="#2563EB" /></label>' +
        '<label>粗细 <input type="range" id="dw-size" min="1" max="14" value="3" /></label>' +
        '<button class="chip-btn" id="dw-eraser">橡皮擦</button>' +
        '<button class="chip-btn" id="dw-undo">撤销一笔</button>' +
        '<button class="chip-btn" id="dw-clear">清空画板</button>' +
      '</div>' +
      '<div class="draw-canvas-wrap"><canvas id="dw-canvas" width="580" height="300" style="width:100%;height:300px;display:block;"></canvas></div>',
      [
        { label: "清除节点绘图", onClick: function () { onSave(null); } },
        { label: "取消" },
        {
          label: "插入节点",
          primary: true,
          onClick: function (b) {
            const c = b.querySelector("#dw-canvas");
            onSave({ dataUrl: c.toDataURL("image/png"), width: 150, height: 78 });
          }
        }
      ]
    );

    const canvas = body.querySelector("#dw-canvas");
    const ctx = canvas.getContext("2d");
    const history = [];
    let drawing = false;
    let eraser = false;
    let lastPt = null;

    if (node.drawing && node.drawing.dataUrl) {
      const img = new Image();
      img.onload = function () { ctx.drawImage(img, 0, 0, canvas.width, canvas.height); };
      img.src = node.drawing.dataUrl;
    }

    function pushSnap() {
      history.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
      if (history.length > 25) history.shift();
    }

    function getPt(e) {
      const r = canvas.getBoundingClientRect();
      return {
        x: (e.clientX - r.left) * (canvas.width / r.width),
        y: (e.clientY - r.top) * (canvas.height / r.height),
        pressure: e.pressure && e.pressure > 0 ? e.pressure : 0.5
      };
    }

    canvas.onpointerdown = function (e) {
      canvas.setPointerCapture(e.pointerId);
      pushSnap();
      drawing = true;
      lastPt = getPt(e);
    };
    canvas.onpointermove = function (e) {
      if (!drawing || !lastPt) return;
      const pt = getPt(e);
      const baseW = Number(body.querySelector("#dw-size").value) || 3;
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      if (eraser) {
        ctx.globalCompositeOperation = "destination-out";
        ctx.lineWidth = baseW * 4;
      } else {
        ctx.strokeStyle = body.querySelector("#dw-color").value;
        ctx.lineWidth = Math.max(1, baseW * (0.5 + pt.pressure));
      }
      ctx.beginPath();
      ctx.moveTo(lastPt.x, lastPt.y);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
      ctx.restore();
      lastPt = pt;
    };
    canvas.onpointerup = function () { drawing = false; lastPt = null; };

    body.querySelector("#dw-eraser").onclick = function (e) {
      eraser = !eraser;
      e.target.classList.toggle("active", eraser);
    };
    body.querySelector("#dw-undo").onclick = function () {
      if (history.length) ctx.putImageData(history.pop(), 0, 0);
    };
    body.querySelector("#dw-clear").onclick = function () {
      pushSnap();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
  }

  function collectAllNodes(root, out) {
    out.push(root);
    if (root.children) root.children.forEach(function (c) { collectAllNodes(c, out); });
    return out;
  }

  function openLinkModal(node, doc, onSave) {
    const allNodes = collectAllNodes(doc.root, []).filter(function (n) { return n.id !== node.id; });
    const isInternal = (node.link || "").startsWith("node://");

    const body = openModal("设置节点链接（支持文档内节点精确跳转）",
      '<div class="field-row"><label>网页 URL 或本地路径：</label></div>' +
      '<input type="text" id="lnk-url" class="ctrl-input" style="width:100%;margin-bottom:12px;" value="' + escHtml(node.link || "") + '" placeholder="https://... 或 C:\\path\\file.pdf 或 node://节点ID" />' +
      '<div class="field-row"><label>或快速选择本文档内的目标节点（本地节点跳转）：</label></div>' +
      '<input type="text" id="lnk-filter" class="ctrl-input" style="width:100%;margin-bottom:8px;" placeholder="筛选节点名称..." />' +
      '<div id="lnk-list" style="max-height:200px;overflow-y:auto;border:1px solid var(--ms-border);border-radius:8px;padding:4px;"></div>' +
      (isInternal ? '<div style="margin-top:6px;font-size:11px;color:var(--ms-accent);">当前已绑定文档内节点跳转</div>' : ""),
      [
        { label: "移除链接", onClick: function () { onSave(""); } },
        { label: "取消" },
        { label: "保存链接", primary: true, onClick: function (b) { onSave(b.querySelector("#lnk-url").value.trim()); } }
      ]
    );

    const urlInput = body.querySelector("#lnk-url");
    function renderNodeList(q) {
      const listEl = body.querySelector("#lnk-list");
      listEl.innerHTML = "";
      allNodes.filter(function (n) {
        return !q || n.title.toLowerCase().indexOf(q.toLowerCase()) >= 0;
      }).forEach(function (n) {
        const row = document.createElement("div");
        row.className = "ctx-item";
        row.innerHTML = "<span>" + escHtml(n.title) + '</span><span class="ctx-kbd">node://' + escHtml(n.id) + "</span>";
        row.onclick = function () { urlInput.value = "node://" + n.id; };
        listEl.appendChild(row);
      });
    }
    body.querySelector("#lnk-filter").oninput = function (e) { renderNodeList(e.target.value); };
    renderNodeList("");
  }

  function openNoteModal(node, onSave) {
    openModal("编辑节点备注（悬停节点“注”图标可快速查看）",
      '<textarea id="nt-text" class="ctrl-textarea" style="min-height:180px;" placeholder="输入补充说明、参考资料或详细步骤...">' + escHtml(node.note || "") + "</textarea>",
      [
        { label: "清空备注", onClick: function () { onSave(""); } },
        { label: "取消" },
        { label: "保存", primary: true, onClick: function (b) { onSave(b.querySelector("#nt-text").value); } }
      ]
    );
  }

  function openExportModal(doc, onExport) {
    const formats = [
      { fmt: "vsdx", title: "Microsoft Visio (.vsdx)", desc: "标准 Visio 矢量图形与连接线格式，兼容 Visio / Draw.io 与本软件内置查看器" },
      { fmt: "pdf", title: "矢量 PDF 文档 (横版)", desc: "通过原生打印引擎输出高清矢量 PDF，适合汇报与打印" },
      { fmt: "pdf-portrait", title: "矢量 PDF 文档 (竖版)", desc: "适合纵向组织架构与长篇大纲导图" },
      { fmt: "png", title: "高清 PNG 图片 (2x)", desc: "无损透明/背景栅格化高清大图，适合分享到文档与微信" },
      { fmt: "jpg", title: "JPEG 图像 (2x)", desc: "体积更小的高清图片格式" },
      { fmt: "svg", title: "独立 SVG 矢量图", desc: "无限放大不失真，可导入 Illustrator / Figma 二次编辑" },
      { fmt: "md", title: "Markdown (.md)", desc: "转换为标准多级标题、列表、任务与备注文本" },
      { fmt: "opml", title: "OPML 2.0 (.opml)", desc: "兼容 OmniOutliner、WorkFlowy、幕布与各类大纲软件" },
      { fmt: "mm", title: "FreeMind (.mm)", desc: "经典跨平台思维导图通用 XML 格式" },
      { fmt: "txt", title: "纯文本大纲 (.txt)", desc: "缩进式纯文本结构，随处可粘贴阅读" }
    ];

    const body = openModal("导出思维导图 — " + (doc.title || doc.root.title),
      '<div class="template-grid" id="exp-grid"></div>',
      [{ label: "关闭" }]
    );

    const grid = body.querySelector("#exp-grid");
    formats.forEach(function (f) {
      const card = document.createElement("div");
      card.className = "template-card";
      card.innerHTML = "<h4>" + f.title + "</h4><p>" + f.desc + "</p>";
      card.onclick = function () {
        closeModal();
        onExport(f.fmt);
      };
      grid.appendChild(card);
    });
  }

  function openAiModal(doc, selectedNode, settings, handlers) {
    if (settings.aiEnabled === false) {
      openModal("AI 智能助手已关闭",
        "<p>您已在系统设置中全局关闭 AI 助手。如需使用分支扩展、长文转脑图或文案润色功能，请先在「设置」中开启 AI 助手。</p>",
        [
          { label: "去开启", primary: true, onClick: function () { handlers.openSettings(); } },
          { label: "取消" }
        ]
      );
      return;
    }

    const hasRemote = !!(settings.aiApiKey && settings.aiEndpoint);
    const engineBadge = hasRemote
      ? '<span style="color:#10B981;font-size:12px;">● 已连接自定义大模型接口 (' + escHtml(settings.aiModel || "default") + ")</span>"
      : '<span style="color:var(--ms-accent);font-size:12px;">● 当前使用内置离线智能引擎（可在「设置」中配置 API Key 升级大模型）</span>';

    const nodeTitle = selectedNode ? selectedNode.title : doc.root.title;
    const body = openModal("✨ AI 智能助手",
      '<div style="margin-bottom:10px;">' + engineBadge + "</div>" +
      '<div class="preset-filter">' +
        '<button class="chip-btn active" data-aitab="expand">分支扩展</button>' +
        '<button class="chip-btn" data-aitab="text2map">长文转导图</button>' +
        '<button class="chip-btn" data-aitab="img2map">图片转导图</button>' +
        '<button class="chip-btn" data-aitab="rewrite">文案重写润色</button>' +
      "</div>" +
      '<div id="ai-panel-expand">' +
        '<div class="field-row"><label>目标节点：<strong>' + escHtml(nodeTitle) + "</strong></label></div>" +
        '<div class="field-row"><label>扩展维度</label>' +
          '<select id="ai-expand-mode" class="ctrl-select">' +
            '<option value="comprehensive">综合逻辑多维拆解</option>' +
            '<option value="5w2h">5W2H 分析框架</option>' +
            '<option value="swot">SWOT 战略分析</option>' +
          "</select>" +
        "</div>" +
        '<button class="primary-btn" id="ai-run-expand">立即扩展子节点</button>' +
      "</div>" +
      '<div id="ai-panel-text2map" style="display:none;">' +
        '<textarea id="ai-long-text" class="ctrl-textarea" style="min-height:150px;" placeholder="粘贴大段文章、会议纪要、提纲或学习笔记，AI 将自动提炼为结构化思维导图..."></textarea>' +
        '<div style="margin-top:8px;"><button class="primary-btn" id="ai-run-text2map">生成新思维导图</button></div>' +
      "</div>" +
      '<div id="ai-panel-img2map" style="display:none;">' +
        '<p style="font-size:12px;color:var(--ms-text-muted);margin-top:0;">选择带有文本或思维导图结构的图片，补充或校对识别内容后一键生成可编辑思维导图。</p>' +
        '<div style="display:flex;gap:8px;margin-bottom:8px;align-items:center;">' +
          '<button class="secondary-btn" id="ai-pick-img">选择图片文件</button>' +
          '<span id="ai-img-name" style="font-size:12px;color:var(--ms-text-muted);">未选择图片</span>' +
        "</div>" +
        '<textarea id="ai-img-text" class="ctrl-textarea" style="min-height:110px;" placeholder="如已配置支持视觉的大模型可自动识图；离线模式请粘贴图片中的文字或要点提纲（如：中心主题 / 分支A / 分支B）..."></textarea>' +
        '<div style="margin-top:8px;"><button class="primary-btn" id="ai-run-img2map">转换为思维导图</button></div>' +
      "</div>" +
      '<div id="ai-panel-rewrite" style="display:none;">' +
        '<div class="field-row"><label>当前文本</label><input type="text" id="ai-rw-src" class="ctrl-input" style="flex:1" value="' + escHtml(nodeTitle) + '"/></div>' +
        '<div class="field-row"><label>润色风格</label>' +
          '<select id="ai-rw-style" class="ctrl-select">' +
            '<option value="concise">精简干练</option>' +
            '<option value="action">行动导向 (OKR/待办)</option>' +
            '<option value="professional">专业商务表达</option>' +
          "</select>" +
        "</div>" +
        '<button class="primary-btn" id="ai-run-rewrite">润色并替换节点文本</button>' +
      "</div>" +
      '<div id="ai-status" style="margin-top:10px;font-size:12px;color:var(--ms-accent);"></div>',
      [{ label: "关闭" }]
    );

    const tabs = body.querySelectorAll("[data-aitab]");
    tabs.forEach(function (t) {
      t.onclick = function () {
        tabs.forEach(function (x) { x.classList.remove("active"); });
        t.classList.add("active");
        const key = t.getAttribute("data-aitab");
        ["expand", "text2map", "img2map", "rewrite"].forEach(function (p) {
          body.querySelector("#ai-panel-" + p).style.display = p === key ? "block" : "none";
        });
      };
    });

    const status = body.querySelector("#ai-status");
    body.querySelector("#ai-run-expand").onclick = async function () {
      status.textContent = "正在生成多维分支...";
      try {
        const mode = body.querySelector("#ai-expand-mode").value;
        const children = await MS.AI.expandNode(nodeTitle, mode, settings);
        handlers.appendChildren(selectedNode ? selectedNode.id : doc.root.id, children);
        closeModal();
      } catch (err) { status.textContent = "失败：" + err.message; }
    };

    body.querySelector("#ai-run-text2map").onclick = async function () {
      const txt = body.querySelector("#ai-long-text").value.trim();
      if (!txt) { status.textContent = "请先粘贴文本内容"; return; }
      status.textContent = "正在解析并生成导图...";
      try {
        const root = await MS.AI.textToMindMap(txt, settings);
        handlers.openGeneratedMap(root);
        closeModal();
      } catch (err) { status.textContent = "失败：" + err.message; }
    };

    body.querySelector("#ai-pick-img").onclick = async function () {
      const picked = await MS.Host.pickImage();
      if (picked && !picked.canceled) {
        body.querySelector("#ai-img-name").textContent = picked.name || "已选择图片";
        if (!body.querySelector("#ai-img-text").value.trim()) {
          body.querySelector("#ai-img-text").value =
            "# " + (picked.name || "图片导图").replace(/\.[^.]+$/, "") + "\n## 核心主题\n- 要点 1\n- 要点 2\n## 补充细节\n- 关键结论";
        }
      }
    };

    body.querySelector("#ai-run-img2map").onclick = async function () {
      const txt = body.querySelector("#ai-img-text").value.trim();
      if (!txt) { status.textContent = "请先选择图片或输入图片中的要点文本"; return; }
      status.textContent = "正在生成图片结构导图...";
      try {
        const root = await MS.AI.textToMindMap(txt, settings);
        handlers.openGeneratedMap(root);
        closeModal();
      } catch (err) { status.textContent = "失败：" + err.message; }
    };

    body.querySelector("#ai-run-rewrite").onclick = async function () {
      const src = body.querySelector("#ai-rw-src").value.trim();
      const style = body.querySelector("#ai-rw-style").value;
      status.textContent = "正在润色文本...";
      try {
        const out = await MS.AI.rewriteText(src, style, settings);
        handlers.renameNode(selectedNode ? selectedNode.id : doc.root.id, out);
        closeModal();
      } catch (err) { status.textContent = "失败：" + err.message; }
    };
  }

  function openTemplatesModal(onSelect) {
    const body = openModal("精选思维导图模板库",
      '<div class="template-grid" id="tpl-grid"></div>',
      [{ label: "取消" }]
    );
    const grid = body.querySelector("#tpl-grid");
    MS.Templates.forEach(function (tpl) {
      const card = document.createElement("div");
      card.className = "template-card";
      card.innerHTML = "<h4>" + escHtml(tpl.name) + "</h4><p>" + escHtml(tpl.desc) + "</p>";
      card.onclick = function () {
        closeModal();
        onSelect(tpl.build());
      };
      grid.appendChild(card);
    });
  }

  function openRecentModal(recentFiles, onOpenPath) {
    const html = (!recentFiles || !recentFiles.length)
      ? '<p style="color:var(--ms-text-muted);">暂无最近打开的文档记录。</p>'
      : '<div id="rec-list"></div>';
    const body = openModal("最近打开的文件", html, [{ label: "关闭" }]);
    const list = body.querySelector("#rec-list");
    if (list) {
      recentFiles.forEach(function (f) {
        const row = document.createElement("div");
        row.className = "ctx-item";
        row.innerHTML = "<span><strong>" + escHtml(f.title) + '</strong></span><span class="ctx-kbd">' + escHtml(f.path) + "</span>";
        row.onclick = function () {
          closeModal();
          onOpenPath(f.path);
        };
        list.appendChild(row);
      });
    }
  }

  function openNodeIconModal(currentLeadIcon, onSelectIcon, onDisableIcon) {
    if (!MS.NodeIcons) return;
    const cats = ["全部"];
    MS.NodeIcons.list.forEach(function (ic) {
      if (cats.indexOf(ic.category) < 0) cats.push(ic.category);
    });
    let activeCat = "全部";
    let query = "";
    let chosenId = (currentLeadIcon && currentLeadIcon.id) || MS.NodeIcons.list[0].id;
    let customColor = (currentLeadIcon && currentLeadIcon.color) || "";

    const body = openModal("节点前置图标库（内置 " + MS.NodeIcons.list.length + " 款与界面统一风格图标）",
      '<div style="display:flex;gap:8px;margin-bottom:10px;align-items:center;flex-wrap:wrap;">' +
        '<input type="text" id="li-search" class="ctrl-input" style="flex:1;min-width:160px;" placeholder="搜索图标名称（例如：灵感、目标、代码、日程）..." />' +
        '<label style="display:inline-flex;align-items:center;gap:4px;font-size:12px;">图标颜色 <input type="color" id="li-color" value="' + escHtml(customColor || "#2563EB") + '" /></label>' +
        '<button class="chip-btn' + (!customColor ? " active" : "") + '" id="li-auto-color">跟随分支色</button>' +
      "</div>" +
      '<div class="preset-filter" id="li-cats"></div>' +
      '<div class="sticker-grid" id="li-grid"></div>',
      [
        {
          label: "关闭前置图标",
          onClick: function () { if (onDisableIcon) onDisableIcon(); }
        },
        {
          label: "启用并应用图标",
          primary: true,
          onClick: function () { if (onSelectIcon) onSelectIcon(chosenId, customColor); }
        }
      ]
    );

    const autoBtn = body.querySelector("#li-auto-color");
    const colorInp = body.querySelector("#li-color");

    function renderGrid() {
      const catEl = body.querySelector("#li-cats");
      catEl.innerHTML = "";
      cats.forEach(function (c) {
        const b = document.createElement("button");
        b.className = "chip-btn" + (c === activeCat ? " active" : "");
        b.textContent = c;
        b.onclick = function () { activeCat = c; renderGrid(); };
        catEl.appendChild(b);
      });

      const grid = body.querySelector("#li-grid");
      grid.innerHTML = "";
      const list = MS.NodeIcons.list.filter(function (ic) {
        if (activeCat !== "全部" && ic.category !== activeCat) return false;
        if (query && ic.name.toLowerCase().indexOf(query.toLowerCase()) < 0 && ic.id.toLowerCase().indexOf(query.toLowerCase()) < 0) return false;
        return true;
      });
      const col = customColor || "var(--ms-accent)";
      list.forEach(function (ic) {
        const item = document.createElement("div");
        item.className = "sticker-item";
        if (ic.id === chosenId) {
          item.style.borderColor = "var(--ms-accent)";
          item.style.background = "var(--ms-accent-soft)";
        }
        item.innerHTML = MS.NodeIcons.toHtmlSvg(ic.id, 22, col) + "<span>" + escHtml(ic.name) + "</span>";
        item.onclick = function () {
          chosenId = ic.id;
          if (onSelectIcon) onSelectIcon(chosenId, customColor, true);
          renderGrid();
        };
        grid.appendChild(item);
      });
    }

    body.querySelector("#li-search").oninput = function (e) { query = e.target.value; renderGrid(); };
    colorInp.oninput = function (e) {
      customColor = e.target.value;
      autoBtn.classList.remove("active");
      renderGrid();
    };
    autoBtn.onclick = function () {
      customColor = "";
      autoBtn.classList.add("active");
      renderGrid();
    };
    renderGrid();
  }

  function openSettingsModal(settings, defaultShortcuts, shortcutLabels, ctxOrSave, maybeSave) {
    const onSave = typeof ctxOrSave === "function" ? ctxOrSave : maybeSave;
    const ctx = typeof ctxOrSave === "object" && ctxOrSave ? ctxOrSave : {};

    const working = Object.assign({
      uiThemeMode: "follow",
      uiDensity: "normal",
      defaultLayoutId: "classic-bezier",
      defaultPaletteId: "fresh-pear",
      defaultShowGrid: true,
      defaultShowMinimap: true,
      autoSaveEnabled: false,
      defaultToolMode: "select",
      wheelBehavior: "zoom",
      zoomSensitivity: 1.1,
      autoEditNewNode: true,
      preventNodeOverlap: true,
      safeViewportFollow: true,
      snapGuidesEnabled: true,
      animationsEnabled: true,
      nodeWobbleAnim: true,
      menuTransitionAnim: true,
      smoothViewportAnim: true,
      animationSpeed: "normal",
      defaultFontFamily: "",
      defaultLeadIconEnabled: false,
      defaultLeadIconId: "spark",
      aiEnabled: true,
      aiEndpoint: "https://api.openai.com/v1",
      aiApiKey: "",
      aiModel: "gpt-4o-mini"
    }, JSON.parse(JSON.stringify(settings || {})));
    working.shortcuts = Object.assign({}, defaultShortcuts, working.shortcuts || {});

    const navTabs = [
      { id: "general", label: "🎨 常规与外观" },
      { id: "interaction", label: "🖱️ 画布与交互" },
      { id: "animations", label: "✨ 动效与体验" },
      { id: "typography", label: "🔤 字体与图标" },
      { id: "shortcuts", label: "⌨️ 快捷键管理" },
      { id: "ai_about", label: "🤖 AI 与关于" },
      { id: "contact", label: "💌 联系我" }
    ];
    let activeTab = ctx.initialTab || "general";
    let pendingFocusId = ctx.focusControlId || "";
    let kbdFilter = "";
    let showKey = false;

    const body = openModal("梨想 PearMind 偏好设置中心",
      '<div class="settings-shell">' +
        '<div class="settings-nav" id="set-nav"></div>' +
        '<div class="settings-content" id="set-content"></div>' +
      "</div>",
      [
        { label: "取消" },
        {
          label: "保存并应用",
          primary: true,
          onClick: function () {
            if (onSave) onSave(working);
          }
        }
      ],
      { wide: true }
    );

    const navEl = body.querySelector("#set-nav");
    const contentEl = body.querySelector("#set-content");

    function renderNav() {
      navEl.innerHTML = "";
      navTabs.forEach(function (t) {
        const b = document.createElement("button");
        b.className = "settings-nav-btn" + (t.id === activeTab ? " active" : "");
        b.setAttribute("data-set-tab", t.id);
        b.textContent = t.label;
        b.onclick = function () {
          activeTab = t.id;
          renderNav();
          renderTabWithFocus();
        };
        navEl.appendChild(b);
      });
    }

    function buildFontOptionsHtml(selectedVal) {
      const builtins = (MS.Fonts && MS.Fonts.builtinFonts) || [];
      const sysFonts = (MS.Fonts && MS.Fonts.systemFonts) || [];
      let html = "";
      html += '<optgroup label="内置开源字体（离线可用）">';
      builtins.forEach(function (f) {
        const val = f.id === "default" ? "" : (f.family || f.id);
        const sel = (selectedVal || "") === val ? " selected" : "";
        html += '<option value="' + escHtml(val) + '"' + sel + ">" + escHtml(f.name) + " — " + escHtml(f.license) + "</option>";
      });
      html += "</optgroup>";
      if (sysFonts.length) {
        html += '<optgroup label="Windows 本地已安装字体 (' + sysFonts.length + ' 款)">';
        sysFonts.forEach(function (name) {
          const sel = selectedVal === name ? " selected" : "";
          html += '<option value="' + escHtml(name) + '"' + sel + ">" + escHtml(name) + "</option>";
        });
        html += "</optgroup>";
      }
      return html;
    }

    function renderTab() {
      if (activeTab === "general") {
        const layoutOpts = MS.LayoutPresets.list.map(function (l) {
          return '<option value="' + escHtml(l.id) + '"' + (working.defaultLayoutId === l.id ? " selected" : "") + ">" + escHtml(l.name) + "</option>";
        }).join("");
        const palOpts = MS.PalettePresets.list.map(function (p) {
          return '<option value="' + escHtml(p.id) + '"' + (working.defaultPaletteId === p.id ? " selected" : "") + ">" + escHtml(p.name) + "</option>";
        }).join("");

        contentEl.innerHTML =
          '<div class="settings-pane">' +
            '<div class="settings-card">' +
              "<h4>界面主题与视觉密度</h4>" +
              '<div class="field-row"><label>应用界面主题</label><select id="sg-theme" class="ctrl-select">' +
                '<option value="follow"' + (working.uiThemeMode === "follow" ? " selected" : "") + ">跟随当前导图配色</option>" +
                '<option value="light"' + (working.uiThemeMode === "light" ? " selected" : "") + ">始终浅色面板</option>" +
                '<option value="dark"' + (working.uiThemeMode === "dark" ? " selected" : "") + ">始终深色护眼面板</option>" +
              "</select></div>" +
              '<div class="field-row"><label>工具栏与面板密度</label><select id="sg-density" class="ctrl-select">' +
                '<option value="normal"' + (working.uiDensity !== "comfortable" ? " selected" : "") + ">标准紧凑（推荐）</option>" +
                '<option value="comfortable"' + (working.uiDensity === "comfortable" ? " selected" : "") + ">宽松大触控</option>" +
              "</select></div>" +
            "</div>" +
            '<div class="settings-card">' +
              "<h4>新建导图默认值</h4>" +
              '<div class="field-row"><label>默认布局预设</label><select id="sg-layout" class="ctrl-select">' + layoutOpts + "</select></div>" +
              '<div class="field-row"><label>默认配色方案</label><select id="sg-palette" class="ctrl-select">' + palOpts + "</select></div>" +
              '<div class="field-row"><label>默认显示背景点阵网格</label><input type="checkbox" id="sg-grid" ' + (working.defaultShowGrid !== false ? "checked" : "") + "/></div>" +
              '<div class="field-row"><label>默认显示右下角导航小地图</label><input type="checkbox" id="sg-minimap" ' + (working.defaultShowMinimap !== false ? "checked" : "") + "/></div>" +
            "</div>" +
          "</div>";

        contentEl.querySelector("#sg-theme").onchange = function (e) { working.uiThemeMode = e.target.value; };
        contentEl.querySelector("#sg-density").onchange = function (e) { working.uiDensity = e.target.value; };
        contentEl.querySelector("#sg-layout").onchange = function (e) { working.defaultLayoutId = e.target.value; };
        contentEl.querySelector("#sg-palette").onchange = function (e) { working.defaultPaletteId = e.target.value; };
        contentEl.querySelector("#sg-grid").onchange = function (e) { working.defaultShowGrid = e.target.checked; };
        contentEl.querySelector("#sg-minimap").onchange = function (e) { working.defaultShowMinimap = e.target.checked; };
        return;
      }

      if (activeTab === "interaction") {
        contentEl.innerHTML =
          '<div class="settings-pane">' +
            '<div class="settings-card">' +
              "<h4>指针工具与框选</h4>" +
              '<div class="field-row"><label>默认鼠标左键工具</label><select id="si-tool" class="ctrl-select">' +
                '<option value="select"' + (working.defaultToolMode !== "pan" ? " selected" : "") + ">框选与多选（V · 拖拽空白区域框选节点）</option>" +
                '<option value="pan"' + (working.defaultToolMode === "pan" ? " selected" : "") + ">抓手平移（H · 拖拽空白区域平移画布）</option>" +
              "</select></div>" +
              '<div class="field-row"><label>鼠标滚轮行为</label><select id="si-wheel" class="ctrl-select">' +
                '<option value="zoom"' + (working.wheelBehavior !== "scroll" ? " selected" : "") + ">缩放画布视图（Ctrl+滚轮亦适用）</option>" +
                '<option value="scroll"' + (working.wheelBehavior === "scroll" ? " selected" : "") + ">上下平移画布（按住 Ctrl 时缩放）</option>" +
              "</select></div>" +
              '<div class="field-row"><label>滚轮缩放灵敏度</label><select id="si-zsens" class="ctrl-select">' +
                '<option value="1.06"' + (Number(working.zoomSensitivity) === 1.06 ? " selected" : "") + ">柔和细腻</option>" +
                '<option value="1.1"' + (Number(working.zoomSensitivity || 1.1) === 1.1 ? " selected" : "") + ">标准平衡</option>" +
                '<option value="1.18"' + (Number(working.zoomSensitivity) === 1.18 ? " selected" : "") + ">快速灵敏</option>" +
              "</select></div>" +
            "</div>" +
            '<div class="settings-card">' +
              "<h4>节点创建与防重叠</h4>" +
              '<div class="field-row"><label>新建节点防重叠自动避让（推荐开启）</label><input type="checkbox" id="si-overlap" ' + (working.preventNodeOverlap !== false ? "checked" : "") + "/></div>" +
              '<div class="field-row"><label>新建节点自动进入文本编辑</label><input type="checkbox" id="si-autoedit" ' + (working.autoEditNewNode !== false ? "checked" : "") + "/></div>" +
              '<div class="field-row"><label>仅在节点超出视口边缘时温和跟随</label><input type="checkbox" id="si-safefollow" ' + (working.safeViewportFollow !== false ? "checked" : "") + "/></div>" +
              '<div class="field-row"><label>自由拖拽时显示中心对齐参考线</label><input type="checkbox" id="si-guides" ' + (working.snapGuidesEnabled !== false ? "checked" : "") + "/></div>" +
            "</div>" +
          "</div>";

        contentEl.querySelector("#si-tool").onchange = function (e) { working.defaultToolMode = e.target.value; };
        contentEl.querySelector("#si-wheel").onchange = function (e) { working.wheelBehavior = e.target.value; };
        contentEl.querySelector("#si-zsens").onchange = function (e) { working.zoomSensitivity = Number(e.target.value) || 1.1; };
        contentEl.querySelector("#si-overlap").onchange = function (e) { working.preventNodeOverlap = e.target.checked; };
        contentEl.querySelector("#si-autoedit").onchange = function (e) { working.autoEditNewNode = e.target.checked; };
        contentEl.querySelector("#si-safefollow").onchange = function (e) { working.safeViewportFollow = e.target.checked; };
        contentEl.querySelector("#si-guides").onchange = function (e) { working.snapGuidesEnabled = e.target.checked; };
        return;
      }

      if (activeTab === "animations") {
        contentEl.innerHTML =
          '<div class="settings-pane">' +
            '<div class="settings-card">' +
              "<h4>微交互与节点动效</h4>" +
              '<div class="field-row"><label>启用全局动效反馈</label><input type="checkbox" id="sa-all" ' + (working.animationsEnabled !== false ? "checked" : "") + "/></div>" +
              '<div class="field-row"><label>新建 / 粘贴节点弹性晃动效果</label><input type="checkbox" id="sa-wobble" ' + (working.nodeWobbleAnim !== false ? "checked" : "") + "/></div>" +
              '<div class="field-row"><label>打开菜单与弹窗渐变展开效果</label><input type="checkbox" id="sa-menu" ' + (working.menuTransitionAnim !== false ? "checked" : "") + "/></div>" +
              '<div class="field-row"><label>适应画布与节点聚焦平滑缓动</label><input type="checkbox" id="sa-viewport" ' + (working.smoothViewportAnim !== false ? "checked" : "") + "/></div>" +
              '<div class="field-row"><label>动画节奏速度</label><select id="sa-speed" class="ctrl-select">' +
                '<option value="fast"' + (working.animationSpeed === "fast" ? " selected" : "") + ">敏捷快节奏 (260ms)</option>" +
                '<option value="normal"' + (!working.animationSpeed || working.animationSpeed === "normal" ? " selected" : "") + ">自然弹性 (420ms · 推荐)</option>" +
                '<option value="relaxed"' + (working.animationSpeed === "relaxed" ? " selected" : "") + ">舒缓展示 (620ms)</option>" +
              "</select></div>" +
            "</div>" +
            '<div class="settings-card">' +
              "<h4>实时效果预览</h4>" +
              '<div style="display:flex;align-items:center;gap:12px;">' +
                '<div class="anim-demo-pill" id="sa-demo-pill">✨ 新建主题节点</div>' +
                '<button class="secondary-btn" id="sa-replay">点击播放晃动动画</button>' +
              "</div>" +
            "</div>" +
          "</div>";

        function triggerDemo() {
          const pill = contentEl.querySelector("#sa-demo-pill");
          if (!pill) return;
          pill.classList.remove("anim-node-wobble");
          void pill.offsetWidth;
          if (working.animationsEnabled !== false && working.nodeWobbleAnim !== false) {
            pill.classList.add("anim-node-wobble");
          }
        }
        contentEl.querySelector("#sa-all").onchange = function (e) { working.animationsEnabled = e.target.checked; };
        contentEl.querySelector("#sa-wobble").onchange = function (e) { working.nodeWobbleAnim = e.target.checked; triggerDemo(); };
        contentEl.querySelector("#sa-menu").onchange = function (e) { working.menuTransitionAnim = e.target.checked; };
        contentEl.querySelector("#sa-viewport").onchange = function (e) { working.smoothViewportAnim = e.target.checked; };
        contentEl.querySelector("#sa-speed").onchange = function (e) { working.animationSpeed = e.target.value; triggerDemo(); };
        contentEl.querySelector("#sa-replay").onclick = triggerDemo;
        contentEl.querySelector("#sa-demo-pill").onclick = triggerDemo;
        return;
      }

      if (activeTab === "typography") {
        const sysCount = (MS.Fonts && MS.Fonts.systemFonts ? MS.Fonts.systemFonts.length : 0);
        const builtinCards = ((MS.Fonts && MS.Fonts.builtinFonts) || []).filter(function (f) { return f.id !== "default"; }).map(function (f) {
          return '<div style="display:flex;justify-content:space-between;align-items:center;padding:5px 0;border-bottom:1px solid var(--ms-border);">' +
            '<span style="font-weight:600;">' + escHtml(f.name) + ' <span style="font-weight:400;font-size:11px;color:var(--ms-text-muted);">(' + escHtml(f.license) + ")</span></span>" +
            '<span style="font-family:' + escHtml(f.css) + ';font-size:14px;">' + escHtml(f.sample) + "</span>" +
          "</div>";
        }).join("");

        contentEl.innerHTML =
          '<div class="settings-pane">' +
            '<div class="settings-card">' +
              "<h4>全局默认字体与本地字体库</h4>" +
              '<div class="field-row"><label>导图默认字体</label>' +
                '<div style="display:flex;gap:6px;align-items:center;">' +
                  '<select id="st-global-font" class="ctrl-select" style="max-width:280px;">' + buildFontOptionsHtml(working.defaultFontFamily) + "</select>" +
                  '<button class="chip-btn" id="st-refresh-fonts">刷新本地字体 (' + sysCount + ")</button>" +
                "</div>" +
              "</div>" +
              '<div class="btn-row" style="margin-top:6px;">' +
                '<button class="chip-btn" id="st-apply-font-now">立即应用到当前打开导图</button>' +
              "</div>" +
              '<div class="font-preview-box" id="st-font-preview" style="font-family:' + escHtml(MS.Fonts ? MS.Fonts.resolveCssFamily(working.defaultFontFamily) : "sans-serif") + ';">' +
                '<div style="font-size:16px;font-weight:700;">思维导图中心主题 · PearMind 2.6 Typography</div>' +
                '<div style="font-size:13px;color:var(--ms-text-muted);">中英混排效果预览：支持本地已安装 Windows 字体与离线内置开源字体 0123456789</div>' +
              "</div>" +
            "</div>" +
            '<div class="settings-card">' +
              "<h4>内置离线开源字体清单</h4>" +
              builtinCards +
            "</div>" +
            '<div class="settings-card">' +
              "<h4>节点前置小图标默认行为</h4>" +
              '<div class="field-row"><label>新建节点默认开启前置图标（建议关闭）</label><input type="checkbox" id="st-def-lead-en" ' + (working.defaultLeadIconEnabled === true ? "checked" : "") + "/></div>" +
              '<div class="field-row"><label>开启时使用的默认图标</label>' +
                '<button class="chip-btn" id="st-pick-def-lead" style="display:inline-flex;align-items:center;gap:6px;">' +
                  (MS.NodeIcons ? MS.NodeIcons.toHtmlSvg(working.defaultLeadIconId || "spark", 15, "var(--ms-accent)") : "") +
                  " 更换默认图标...</button>" +
              "</div>" +
            "</div>" +
          "</div>";

        const fontSel = contentEl.querySelector("#st-global-font");
        const prevBox = contentEl.querySelector("#st-font-preview");
        fontSel.onchange = function (e) {
          working.defaultFontFamily = e.target.value;
          if (MS.Fonts) prevBox.style.fontFamily = MS.Fonts.resolveCssFamily(working.defaultFontFamily);
        };
        contentEl.querySelector("#st-refresh-fonts").onclick = async function () {
          if (ctx.refreshSystemFonts) {
            await ctx.refreshSystemFonts();
            renderTab();
          }
        };
        contentEl.querySelector("#st-apply-font-now").onclick = function () {
          if (ctx.applyDocFont) ctx.applyDocFont(working.defaultFontFamily);
        };
        contentEl.querySelector("#st-def-lead-en").onchange = function (e) {
          working.defaultLeadIconEnabled = e.target.checked;
        };
        contentEl.querySelector("#st-pick-def-lead").onclick = function () {
          const icList = (MS.NodeIcons && MS.NodeIcons.list) || [];
          const idx = icList.findIndex(function (x) { return x.id === (working.defaultLeadIconId || "spark"); });
          const next = icList[(idx + 1) % Math.max(1, icList.length)];
          if (next) {
            working.defaultLeadIconId = next.id;
            renderTab();
          }
        };
        return;
      }

      if (activeTab === "shortcuts") {
        contentEl.innerHTML =
          '<div class="settings-pane">' +
            '<div class="settings-card">' +
              '<div style="display:flex;gap:8px;align-items:center;margin-bottom:10px;">' +
                '<input type="text" id="sk-filter" class="ctrl-input" style="flex:1;" placeholder="筛选快捷键功能名称..." value="' + escHtml(kbdFilter) + '"/>' +
                '<button class="chip-btn" id="sk-reset">全部恢复默认</button>' +
              "</div>" +
              '<div id="sk-list"></div>' +
            "</div>" +
          "</div>";

        function renderKeys() {
          const listEl = contentEl.querySelector("#sk-list");
          listEl.innerHTML = "";
          Object.keys(shortcutLabels).forEach(function (act) {
            const label = shortcutLabels[act];
            if (kbdFilter && label.toLowerCase().indexOf(kbdFilter.toLowerCase()) < 0) return;
            const row = document.createElement("div");
            row.className = "field-row";
            const lbl = document.createElement("label");
            lbl.textContent = label;
            const btn = document.createElement("button");
            btn.className = "chip-btn";
            btn.style.minWidth = "132px";
            btn.textContent = working.shortcuts[act] || "未绑定";
            btn.onclick = function () {
              btn.textContent = "请按下按键...";
              btn.onkeydown = function (e) {
                e.preventDefault();
                e.stopPropagation();
                if (e.key === "Control" || e.key === "Shift" || e.key === "Alt") return;
                const parts = [];
                if (e.ctrlKey) parts.push("Ctrl");
                if (e.shiftKey) parts.push("Shift");
                if (e.altKey) parts.push("Alt");
                const k = e.key === " " ? "Space" : (e.key.length === 1 ? e.key.toUpperCase() : e.key);
                parts.push(k);
                working.shortcuts[act] = parts.join("+");
                btn.onkeydown = null;
                renderKeys();
              };
            };
            row.appendChild(lbl);
            row.appendChild(btn);
            listEl.appendChild(row);
          });
        }
        contentEl.querySelector("#sk-filter").oninput = function (e) { kbdFilter = e.target.value; renderKeys(); };
        contentEl.querySelector("#sk-reset").onclick = function () {
          working.shortcuts = Object.assign({}, defaultShortcuts);
          renderKeys();
        };
        renderKeys();
        return;
      }

      if (activeTab === "contact") {
        const ver = ctx.appVersion || "2.6.0";
        contentEl.innerHTML =
          '<div class="settings-pane">' +
            '<div class="contact-hero">' +
              '<img class="contact-logo-img" src="icon.png" alt="PearMind" onerror="this.style.display=\'none\'" />' +
              '<div>' +
                '<div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">' +
                  '<span style="font-size:18px;font-weight:800;color:var(--ms-text);">PearMind</span>' +
                  '<span style="font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;background:var(--ms-accent-soft);color:var(--ms-accent);">v' + escHtml(ver) + "</span>" +
                "</div>" +
                '<div style="font-size:12px;color:var(--ms-text-muted);">Pear（梨）+ Mind（想）· 清新灵动的 Windows 11 思维导图</div>' +
              "</div>" +
            "</div>" +
            '<div class="about-slogan-banner">✨ 快使用梨想，把你的想法都展示出来吧！</div>' +
            '<div class="contact-msg-box">如果你有软件使用的任何想法需要反馈，请邮箱联系我</div>' +
            '<div class="contact-email-card">' +
              '<div>' +
                '<div style="font-size:11px;color:var(--ms-text-muted);margin-bottom:2px;">作者反馈邮箱</div>' +
                '<div class="contact-email-addr">pearmind@icloud.com</div>' +
              "</div>" +
              '<div style="display:flex;gap:8px;">' +
                '<button class="secondary-btn" id="set-contact-copy">📋 复制邮箱</button>' +
                '<button class="primary-btn" id="set-contact-mailto">✉️ 发送邮件</button>' +
              "</div>" +
            "</div>" +
            '<div class="about-credit-box">本软件由 Google Antigravity 使用 Rust 语言开发，软件参照 Mac Store 中来自于开发者潘佳文的 MindSpace 开发，请支持大佬在 Mac 端订阅使用。</div>' +
          "</div>";

        contentEl.querySelector("#set-contact-copy").onclick = function () {
          if (ctx.onCopyEmail) ctx.onCopyEmail("pearmind@icloud.com");
        };
        contentEl.querySelector("#set-contact-mailto").onclick = function () {
          const subj = encodeURIComponent("PearMind v" + ver + " 使用反馈与想法");
          if (ctx.onSendMail) ctx.onSendMail("mailto:pearmind@icloud.com?subject=" + subj);
        };
        return;
      }

      // AI & About
      const ver = ctx.appVersion || "2.6.0";
      contentEl.innerHTML =
        '<div class="settings-pane">' +
          '<div class="settings-card">' +
            "<h4>AI 智能助手配置与隐私开关</h4>" +
            '<div class="field-row"><label>启用 AI 智能助手</label><input type="checkbox" id="sa-ai-en" ' + (working.aiEnabled !== false ? "checked" : "") + "/></div>" +
            '<div class="btn-row" style="margin-bottom:10px;">' +
              '<button class="chip-btn" data-ai-preset="openai">OpenAI</button>' +
              '<button class="chip-btn" data-ai-preset="deepseek">DeepSeek</button>' +
              '<button class="chip-btn" data-ai-preset="qwen">通义千问</button>' +
              '<button class="chip-btn" data-ai-preset="ollama">Ollama 本地</button>' +
            "</div>" +
            '<div class="field-row"><label>兼容 API Endpoint</label><input type="text" id="sa-ai-ep" class="ctrl-input" style="width:320px;" value="' + escHtml(working.aiEndpoint) + '"/></div>' +
            '<div class="field-row"><label>API Key（留空即使用离线引擎）</label>' +
              '<div style="display:flex;gap:4px;align-items:center;">' +
                '<input type="' + (showKey ? "text" : "password") + '" id="sa-ai-key" class="ctrl-input" style="width:276px;" value="' + escHtml(working.aiApiKey) + '"/>' +
                '<button class="chip-btn" id="sa-toggle-key">' + (showKey ? "隐藏" : "显示") + "</button>" +
              "</div>" +
            "</div>" +
            '<div class="field-row"><label>模型名称</label><input type="text" id="sa-ai-model" class="ctrl-input" style="width:320px;" value="' + escHtml(working.aiModel) + '"/></div>' +
          "</div>" +
          '<div class="settings-card">' +
            "<h4>关于 PearMind for Windows 11</h4>" +
            '<div class="about-slogan-banner" style="margin-bottom:8px;">✨ 快使用梨想，把你的想法都展示出来吧！</div>' +
            '<div style="font-size:12px;line-height:1.65;color:var(--ms-text-muted);">' +
              '<div><strong>版本：</strong>PearMind v' + escHtml(ver) + "（纯 Rust 原生 Win32 + WebView2 架构）</div>" +
              "<div><strong>核心特性：</strong>Visio (.vsdx) 导出与内置查看器 · 多巴胺与渐变配色 · 悬停实时字体试染 · 54 款布局 · 84 款前置图标</div>" +
            "</div>" +
            '<div class="about-credit-box" style="margin-top:8px;">本软件由 Google Antigravity 使用 Rust 语言开发，软件参照 Mac Store 中来自于开发者潘佳文的 MindSpace 开发，请支持大佬在 Mac 端订阅使用。</div>' +
          "</div>" +
        "</div>";

      const epEl = contentEl.querySelector("#sa-ai-ep");
      const keyEl = contentEl.querySelector("#sa-ai-key");
      const modEl = contentEl.querySelector("#sa-ai-model");
      contentEl.querySelector("#sa-ai-en").onchange = function (e) { working.aiEnabled = e.target.checked; };
      epEl.oninput = function (e) { working.aiEndpoint = e.target.value.trim(); };
      keyEl.oninput = function (e) { working.aiApiKey = e.target.value.trim(); };
      modEl.oninput = function (e) { working.aiModel = e.target.value.trim(); };
      contentEl.querySelector("#sa-toggle-key").onclick = function () { showKey = !showKey; renderTab(); };
      contentEl.querySelectorAll("[data-ai-preset]").forEach(function (b) {
        b.onclick = function () {
          const p = b.getAttribute("data-ai-preset");
          if (p === "openai") { working.aiEndpoint = "https://api.openai.com/v1"; working.aiModel = "gpt-4o-mini"; }
          else if (p === "deepseek") { working.aiEndpoint = "https://api.deepseek.com/v1"; working.aiModel = "deepseek-chat"; }
          else if (p === "qwen") { working.aiEndpoint = "https://dashscope.aliyuncs.com/compatible-mode/v1"; working.aiModel = "qwen-plus"; }
          else if (p === "ollama") { working.aiEndpoint = "http://127.0.0.1:11434/v1"; working.aiModel = "qwen2.5:7b"; }
          renderTab();
        };
      });
    }

    function renderTabWithFocus() {
      renderTab();
      if (pendingFocusId) {
        const fid = pendingFocusId;
        pendingFocusId = "";
        setTimeout(function () {
          const ctrl = contentEl.querySelector("#" + fid);
          if (!ctrl) return;
          const row = ctrl.closest(".field-row") || ctrl.closest(".settings-card") || ctrl;
          try { row.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (_) {}
          row.classList.add("search-target-flash");
          setTimeout(function () { row.classList.remove("search-target-flash"); }, 1800);
          if (ctrl.focus) try { ctrl.focus(); } catch (_) {}
        }, 40);
      }
    }

    renderNav();
    renderTabWithFocus();
  }

  function openContactModal(opts) {
    const o = opts || {};
    const ver = o.appVersion || "2.6.0";
    const email = "pearmind@icloud.com";

    const body = openModal("💌 关于与联系我 · PearMind",
      '<div class="contact-hero">' +
        '<img class="contact-logo-img" src="icon.png" alt="PearMind Logo" onerror="this.style.display=\'none\'" />' +
        '<div>' +
          '<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">' +
            '<span style="font-size:20px;font-weight:800;color:var(--ms-text);">PearMind</span>' +
            '<span style="font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;background:var(--ms-accent-soft);color:var(--ms-accent);">v' + escHtml(ver) + "</span>" +
          "</div>" +
          '<div style="font-size:12.5px;color:var(--ms-text-muted);line-height:1.5;">Pear（梨） + Mind（想） · 感谢使用 PearMind 思维导图！</div>' +
        "</div>" +
      "</div>" +
      '<div class="about-slogan-banner">✨ 快使用梨想，把你的想法都展示出来吧！</div>' +
      '<div class="contact-msg-box" id="contact-welcome-msg">' +
        "如果你有软件使用的任何想法需要反馈，请邮箱联系我" +
      "</div>" +
      '<div class="contact-email-card">' +
        '<div>' +
          '<div style="font-size:11px;color:var(--ms-text-muted);margin-bottom:3px;">反馈联系邮箱</div>' +
          '<div class="contact-email-addr" id="contact-email-text">' + escHtml(email) + "</div>" +
        "</div>" +
        '<div style="display:flex;gap:8px;">' +
          '<button class="secondary-btn" id="contact-copy-btn">📋 复制邮箱地址</button>' +
          '<button class="primary-btn" id="contact-mailto-btn">✉️ 写邮件反馈</button>' +
        "</div>" +
      "</div>" +
      '<div class="about-credit-box">' +
        "本软件由 Google Antigravity 使用 Rust 语言开发，软件参照 Mac Store 中来自于开发者潘佳文的 MindSpace 开发，请支持大佬在 Mac 端订阅使用。" +
      "</div>" +
      '<div class="settings-card" style="margin-bottom:0;">' +
        "<h4>快速整理反馈邮件（可选）</h4>" +
        '<div class="field-row"><label>邮件主题</label><input type="text" id="contact-subj" class="ctrl-input" style="width:320px;" value="PearMind v' + escHtml(ver) + ' 使用想法与反馈" /></div>' +
        '<textarea id="contact-body" class="ctrl-textarea" style="min-height:84px;margin-top:6px;" placeholder="例如：希望增加的功能、图标美化建议、使用体验感受等...（填写后点击上方「写邮件反馈」即可直接带入邮件）"></textarea>' +
      "</div>",
      [{ label: "关闭", primary: false }]
    );

    body.querySelector("#contact-copy-btn").onclick = function () {
      if (o.onCopyEmail) o.onCopyEmail(email);
    };
    body.querySelector("#contact-mailto-btn").onclick = function () {
      const subj = encodeURIComponent(body.querySelector("#contact-subj").value.trim() || ("PearMind v" + ver + " 使用反馈"));
      const msg = encodeURIComponent(body.querySelector("#contact-body").value.trim());
      const url = "mailto:" + email + "?subject=" + subj + (msg ? "&body=" + msg : "");
      if (o.onSendMail) o.onSendMail(url);
    };
  }

  function openPasteChoiceModal(info, onChoose) {
    const inf = info || {};
    const roots = inf.rootCount || 1;
    const total = inf.totalCount || 1;
    const childCount = Math.max(0, total - roots);
    const titleHint = inf.previewTitle ? ("「" + escHtml(inf.previewTitle) + "」等") : "已复制分支";

    const body = openModal("选择粘贴方式",
      '<div style="font-size:13px;color:var(--ms-text);line-height:1.55;margin-bottom:8px;">' +
        "剪贴板中的 <strong>" + titleHint + "</strong> 额外包含 <strong>" + childCount + "</strong> 个下级子节点（共 <strong>" + total + "</strong> 个节点），请选择如何粘贴：" +
      "</div>" +
      '<div class="paste-choice-grid">' +
        '<button type="button" class="paste-choice-card" id="paste-choice-all">' +
          '<div class="paste-choice-title">🌿 全部粘贴（含子节点）</div>' +
          '<div class="paste-choice-desc">完整保留所有子分支层级与节点跳转关系，共粘贴 ' + total + " 个节点。</div>" +
        "</button>" +
        '<button type="button" class="paste-choice-card" id="paste-choice-single">' +
          '<div class="paste-choice-title">📄 仅粘贴单个节点</div>' +
          '<div class="paste-choice-desc">剥离下属子分支，仅粘贴选中的顶层节点（共 ' + roots + " 个）。</div>" +
        "</button>" +
      "</div>",
      [{ label: "取消", primary: false }]
    );

    body.querySelector("#paste-choice-all").onclick = function () {
      closeModal();
      if (onChoose) onChoose(false);
    };
    body.querySelector("#paste-choice-single").onclick = function () {
      closeModal();
      if (onChoose) onChoose(true);
    };
  }

  function openVisioViewerModal(opts) {
    const o = opts || {};
    let parsed = o.parsed || { fileName: "未加载图纸", pages: [] };
    let activePageIdx = 0;
    let showGrid = true;
    let zoom = 1;
    let panX = 24;
    let panY = 24;

    const body = openModal("内置 Visio (.vsdx / .vdx) 查看器 — " + (parsed.fileName || "预览"),
      '<div class="vv-shell">' +
        '<div class="vv-bar">' +
          '<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">' +
            '<button type="button" class="secondary-btn" id="vv-open-file">📂 打开本地 .vsdx/.vdx</button>' +
            '<button type="button" class="chip-btn" id="vv-export-vsdx">💾 导出当前导图为 .vsdx</button>' +
            '<button type="button" class="primary-btn" id="vv-to-mindmap">🌿 转为思维导图编辑</button>' +
          "</div>" +
          '<div style="display:flex;gap:4px;align-items:center;">' +
            '<button type="button" class="chip-btn" id="vv-zoom-out">−</button>' +
            '<span id="vv-zoom-lbl" style="min-width:44px;text-align:center;font-weight:600;font-size:12px;">100%</span>' +
            '<button type="button" class="chip-btn" id="vv-zoom-in">+</button>' +
            '<button type="button" class="chip-btn" id="vv-fit">适应</button>' +
            '<button type="button" class="chip-btn active" id="vv-grid-btn">网格</button>' +
          "</div>" +
        "</div>" +
        '<div class="vv-pages" id="vv-pages"></div>' +
        '<div class="vv-stage" id="vv-stage">' +
          '<div class="vv-canvas-wrap" id="vv-wrap"><svg id="vv-svg"></svg></div>' +
        "</div>" +
        '<div class="vv-status"><span id="vv-stat-left">就绪</span><span id="vv-stat-right">提示：拖拽平移 · 滚轮缩放 · 点击图形查看属性</span></div>' +
      "</div>",
      [{ label: "关闭查看器", primary: false }],
      { wide: true }
    );

    const stageEl = body.querySelector("#vv-stage");
    const wrapEl = body.querySelector("#vv-wrap");
    const svgEl = body.querySelector("#vv-svg");
    const pagesEl = body.querySelector("#vv-pages");
    const zoomLbl = body.querySelector("#vv-zoom-lbl");
    const statLeft = body.querySelector("#vv-stat-left");
    const statRight = body.querySelector("#vv-stat-right");

    function applyTransform() {
      wrapEl.style.transform = "translate(" + panX.toFixed(1) + "px," + panY.toFixed(1) + "px) scale(" + zoom.toFixed(3) + ")";
      zoomLbl.textContent = Math.round(zoom * 100) + "%";
    }

    function fitPage() {
      const page = parsed.pages && parsed.pages[activePageIdx];
      if (!page) return;
      const sr = stageEl.getBoundingClientRect();
      const sw = sr.width > 40 ? sr.width : 760;
      const sh = sr.height > 40 ? sr.height : 420;
      zoom = Math.max(0.2, Math.min(1.4, Math.min((sw - 32) / page.widthPx, (sh - 32) / page.heightPx)));
      panX = (sw - page.widthPx * zoom) / 2;
      panY = (sh - page.heightPx * zoom) / 2;
      applyTransform();
    }

    function renderPage(shouldFit) {
      pagesEl.innerHTML = "";
      (parsed.pages || []).forEach(function (pg, i) {
        const pb = document.createElement("button");
        pb.type = "button";
        pb.className = "chip-btn" + (i === activePageIdx ? " active" : "");
        pb.textContent = pg.name || ("页面 " + (i + 1));
        pb.onclick = function () { activePageIdx = i; renderPage(true); };
        pagesEl.appendChild(pb);
      });

      const page = parsed.pages && parsed.pages[activePageIdx];
      if (!page) {
        statLeft.textContent = "未检测到 Visio 页面";
        return;
      }
      MS.Visio.renderVisioPageSvg(page, svgEl, { showGrid: showGrid });
      statLeft.textContent = "页面: " + page.name + " · 图形: " + page.shapes.length + " · 连接线: " + page.connectors.length;
      if (shouldFit) setTimeout(fitPage, 10);
    }

    // Pan & Zoom + Click Inspection inside viewer stage
    let panning = false, pStart = null, pOrig = null, pMoved = false;
    stageEl.onpointerdown = function (e) {
      if (e.button !== 0 && e.button !== 1) return;
      panning = true; pMoved = false;
      pStart = { x: e.clientX, y: e.clientY };
      pOrig = { x: panX, y: panY };
      try { stageEl.setPointerCapture(e.pointerId); } catch (_) {}
    };
    stageEl.onpointermove = function (e) {
      if (!panning || !pStart) return;
      const dx = e.clientX - pStart.x, dy = e.clientY - pStart.y;
      if (Math.hypot(dx, dy) > 4) pMoved = true;
      panX = pOrig.x + dx;
      panY = pOrig.y + dy;
      applyTransform();
    };
    stageEl.onpointerup = function (e) {
      if (panning && !pMoved) {
        const shEl = e.target.closest("[data-vsdx-shape]");
        const page = parsed.pages && parsed.pages[activePageIdx];
        if (shEl && page) {
          const sid = shEl.getAttribute("data-vsdx-shape");
          const s = page.shapes.find(function (x) { return x.id === sid; }) || page.connectors.find(function (x) { return x.id === sid; });
          if (s) {
            statRight.textContent = "已选 [" + (s.name || ("ID " + s.id)) + "] " + (s.text ? ("文本: “" + s.text + "” ") : "") + (s.w ? ("尺寸: " + Math.round(s.w) + "×" + Math.round(s.h) + "px") : "连接线");
          }
        }
      }
      panning = false;
    };
    stageEl.addEventListener("wheel", function (e) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : (1 / 1.12);
      const nz = Math.max(0.15, Math.min(3.5, zoom * factor));
      const r = stageEl.getBoundingClientRect();
      const mx = e.clientX - r.left, my = e.clientY - r.top;
      panX = mx - (mx - panX) * (nz / zoom);
      panY = my - (my - panY) * (nz / zoom);
      zoom = nz;
      applyTransform();
    }, { passive: false });

    body.querySelector("#vv-zoom-in").onclick = function () { zoom = Math.min(3.5, zoom * 1.18); applyTransform(); };
    body.querySelector("#vv-zoom-out").onclick = function () { zoom = Math.max(0.15, zoom / 1.18); applyTransform(); };
    body.querySelector("#vv-fit").onclick = fitPage;
    body.querySelector("#vv-grid-btn").onclick = function (e) {
      showGrid = !showGrid;
      e.currentTarget.classList.toggle("active", showGrid);
      renderPage(false);
    };
    body.querySelector("#vv-open-file").onclick = async function () {
      if (o.onPickVisioFile) {
        const nextData = await o.onPickVisioFile();
        if (nextData) {
          parsed = MS.Visio.parseVisioPackage(nextData);
          activePageIdx = 0;
          el("modal-title") ? (el("modal-title").textContent = "内置 Visio (.vsdx / .vdx) 查看器 — " + (parsed.fileName || "外部图纸")) : (document.getElementById("modal-title").textContent = "内置 Visio (.vsdx / .vdx) 查看器 — " + (parsed.fileName || "外部图纸"));
          renderPage(true);
        }
      }
    };
    body.querySelector("#vv-export-vsdx").onclick = function () {
      if (o.onExportCurrentVsdx) o.onExportCurrentVsdx();
    };
    body.querySelector("#vv-to-mindmap").onclick = function () {
      if (o.onImportToMindMap) {
        o.onImportToMindMap(parsed, activePageIdx);
        closeModal();
      }
    };

    renderPage(true);
  }

  MS.Modals = {
    openModal: openModal,
    closeModal: closeModal,
    openNodeIconModal: openNodeIconModal,
    openStickerModal: openStickerModal,
    openLatexModal: openLatexModal,
    openDrawModal: openDrawModal,
    openLinkModal: openLinkModal,
    openNoteModal: openNoteModal,
    openExportModal: openExportModal,
    openAiModal: openAiModal,
    openTemplatesModal: openTemplatesModal,
    openRecentModal: openRecentModal,
    openSettingsModal: openSettingsModal,
    openContactModal: openContactModal,
    openPasteChoiceModal: openPasteChoiceModal,
    openVisioViewerModal: openVisioViewerModal
  };
})(window);
