/* MindSpace Multi-Format Import & Export (.mindspace, MD, OPML, FreeMind, iThoughts, TXT, SVG, PNG/JPG) */
const MS = (window.MS = window.MS || {});

let uidSeq = 1;
export function genId(prefix) {
    return (prefix || "n") + "-" + Date.now().toString(36) + "-" + (uidSeq++).toString(36);
  }

  function makeBasicNode(title) {
    return {
      id: genId("node"),
      title: String(title || "主题").trim() || "主题",
      note: "",
      link: "",
      leadIcon: null,
      stickers: [],
      task: null,
      image: null,
      drawing: null,
      latex: "",
      collapsed: false,
      layoutOverride: null,
      colorOverride: null,
      style: {},
      children: []
    };
  }

  function escapeXml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  // --- EXPORT ---
  function toMindSpaceJson(doc) {
    const ver = (MS.App && MS.App.state && MS.App.state.appVersion) || "2.9.0";
    return JSON.stringify({
      format: "pearmind",
      version: ver,
      exportedAt: new Date().toISOString(),
      document: doc
    }, null, 2);
  }

  function toMarkdown(doc) {
    const lines = [];
    function walk(node, depth) {
      if (depth <= 2) {
        const prefix = "#".repeat(depth + 1) + " ";
        const taskTag = node.task && node.task.enabled ? (node.task.done ? "[x] " : "[ ] ") : "";
        lines.push(prefix + taskTag + node.title.replace(/\r?\n/g, " "));
      } else {
        const indent = "  ".repeat(depth - 3);
        const taskTag = node.task && node.task.enabled ? (node.task.done ? "[x] " : "[ ] ") : "";
        lines.push(indent + "- " + taskTag + node.title.replace(/\r?\n/g, " "));
      }
      if (node.latex) {
        lines.push("  ".repeat(Math.max(0, depth - 2)) + "$$" + node.latex + "$$");
      }
      if (node.link) {
        lines.push("  ".repeat(Math.max(0, depth - 2)) + "> 链接: " + node.link);
      }
      if (node.note) {
        node.note.split(/\r?\n/).forEach(function (nl) {
          lines.push("  ".repeat(Math.max(0, depth - 2)) + "> " + nl);
        });
      }
      if (node.children) {
        node.children.forEach(function (ch) { walk(ch, depth + 1); });
      }
    }
    walk(doc.root, 0);
    return lines.join("\n");
  }

  function toOpml(doc) {
    const out = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<opml version="2.0">',
      "  <head>",
      "    <title>" + escapeXml(doc.title || doc.root.title) + "</title>",
      "  </head>",
      "  <body>"
    ];
    function walk(node, indent) {
      const pad = "  ".repeat(indent);
      let attrs = ' text="' + escapeXml(node.title) + '"';
      if (node.note) attrs += ' _note="' + escapeXml(node.note) + '"';
      if (node.link) attrs += ' url="' + escapeXml(node.link) + '"';
      if (node.task && node.task.enabled) attrs += ' _status="' + (node.task.done ? "checked" : "unchecked") + '"';
      if (node.children && node.children.length) {
        out.push(pad + "<outline" + attrs + ">");
        node.children.forEach(function (ch) { walk(ch, indent + 1); });
        out.push(pad + "</outline>");
      } else {
        out.push(pad + "<outline" + attrs + "/>");
      }
    }
    walk(doc.root, 2);
    out.push("  </body>", "</opml>");
    return out.join("\n");
  }

  function toFreeMind(doc) {
    const out = ['<map version="1.0.1">'];
    function walk(node, indent, pos) {
      const pad = "  ".repeat(indent);
      let attrs = ' ID="' + escapeXml(node.id) + '" TEXT="' + escapeXml(node.title) + '"';
      if (pos) attrs += ' POSITION="' + pos + '"';
      if (node.link) attrs += ' LINK="' + escapeXml(node.link) + '"';
      const hasNote = !!node.note;
      const hasChildren = node.children && node.children.length > 0;
      if (hasNote || hasChildren) {
        out.push(pad + "<node" + attrs + ">");
        if (hasNote) {
          out.push(pad + '  <richcontent TYPE="NOTE"><html><body><p>' + escapeXml(node.note) + "</p></body></html></richcontent>");
        }
        if (hasChildren) {
          node.children.forEach(function (ch, idx) {
            walk(ch, indent + 1, indent === 1 ? (idx % 2 === 0 ? "right" : "left") : null);
          });
        }
        out.push(pad + "</node>");
      } else {
        out.push(pad + "<node" + attrs + "/>");
      }
    }
    walk(doc.root, 1, null);
    out.push("</map>");
    return out.join("\n");
  }

  function toPlainText(doc) {
    const lines = [];
    function walk(node, depth) {
      lines.push("  ".repeat(depth) + (node.task && node.task.enabled ? (node.task.done ? "[x] " : "[ ] ") : "") + node.title.replace(/\r?\n/g, " "));
      if (node.children) node.children.forEach(function (ch) { walk(ch, depth + 1); });
    }
    walk(doc.root, 0);
    return lines.join("\n");
  }

  // --- IMPORT ---
  function parseMarkdown(text, fallbackTitle) {
    const lines = String(text || "").split(/\r?\n/);
    const root = makeBasicNode(fallbackTitle || "Markdown 导图");
    const stack = [{ level: 0, node: root }];
    let rootConsumed = false;

    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i];
      const trimmed = raw.trim();
      if (!trimmed) continue;

      if (trimmed.startsWith(">") && stack.length) {
        const noteText = trimmed.replace(/^>\s?/, "");
        const target = stack[stack.length - 1].node;
        if (noteText.startsWith("链接:") || noteText.startsWith("链接：")) {
          target.link = noteText.replace(/^链接[:：]\s*/, "");
        } else {
          target.note = (target.note ? target.note + "\n" : "") + noteText;
        }
        continue;
      }

      if (trimmed.startsWith("$$") && trimmed.endsWith("$$") && stack.length) {
        stack[stack.length - 1].node.latex = trimmed.slice(2, -2).trim();
        continue;
      }

      const hMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
      const listMatch = raw.match(/^(\s*)[-*+]\s+(.+)$/) || raw.match(/^(\s*)\d+\.\s+(.+)$/);

      let level = 1;
      let content = trimmed;
      if (hMatch) {
        level = hMatch[1].length;
        content = hMatch[2].trim();
        if (level === 1 && !rootConsumed && root.children.length === 0) {
          applyTaskSyntax(root, content);
          rootConsumed = true;
          stack.length = 0;
          stack.push({ level: 1, node: root });
          continue;
        }
      } else if (listMatch) {
        const spaces = listMatch[1].replace(/\t/g, "  ").length;
        level = 4 + Math.floor(spaces / 2);
        content = listMatch[2].trim();
      } else {
        level = stack[stack.length - 1].level + 1;
      }

      const newNode = makeBasicNode("");
      applyTaskSyntax(newNode, content);

      while (stack.length > 1 && stack[stack.length - 1].level >= level) {
        stack.pop();
      }
      stack[stack.length - 1].node.children.push(newNode);
      stack.push({ level: level, node: newNode });
    }

    return wrapDocument(root.title, root);
  }

  function applyTaskSyntax(node, rawText) {
    let t = rawText.trim();
    const taskM = t.match(/^\[(x|X|\s)\]\s+(.+)$/);
    if (taskM) {
      node.task = { enabled: true, done: taskM[1].toLowerCase() === "x" };
      t = taskM[2].trim();
    }
    node.title = t || "未命名节点";
  }

  function parseOpml(xmlText, fallbackTitle) {
    const parser = new DOMParser();
    const xml = parser.parseFromString(xmlText, "text/xml");
    const err = xml.querySelector("parsererror");
    if (err) throw new Error("OPML XML 解析失败");
    const body = xml.querySelector("body");
    if (!body) throw new Error("OPML 缺少 <body> 节点");

    const topOutlines = Array.from(body.children).filter(function (el) { return el.tagName.toLowerCase() === "outline"; });
    function convertOutline(el) {
      const title = el.getAttribute("text") || el.getAttribute("title") || "节点";
      const n = makeBasicNode(title);
      n.note = el.getAttribute("_note") || "";
      n.link = el.getAttribute("url") || el.getAttribute("_link") || "";
      const status = el.getAttribute("_status");
      if (status === "checked" || status === "unchecked") {
        n.task = { enabled: true, done: status === "checked" };
      }
      Array.from(el.children).forEach(function (ch) {
        if (ch.tagName.toLowerCase() === "outline") {
          n.children.push(convertOutline(ch));
        }
      });
      return n;
    }

    let root;
    if (topOutlines.length === 1) {
      root = convertOutline(topOutlines[0]);
    } else {
      const titleEl = xml.querySelector("head > title");
      root = makeBasicNode((titleEl && titleEl.textContent) || fallbackTitle || "OPML 导图");
      topOutlines.forEach(function (el) { root.children.push(convertOutline(el)); });
    }
    return wrapDocument(root.title, root);
  }

  function parseFreeMindOrIThoughts(xmlText, fallbackTitle) {
    const parser = new DOMParser();
    const xml = parser.parseFromString(xmlText, "text/xml");
    const err = xml.querySelector("parsererror");
    if (err) throw new Error("XML 格式解析失败");

    // iThoughts mapdata.xml uses <topics><topic text="..."> or FreeMind uses <map><node TEXT="...">
    const fmRoot = xml.querySelector("map > node");
    if (fmRoot) {
      function convFm(el) {
        const n = makeBasicNode(el.getAttribute("TEXT") || "主题");
        n.link = el.getAttribute("LINK") || "";
        const pos = el.getAttribute("POSITION");
        if (pos === "left" || pos === "right") n.side = pos;
        Array.from(el.children).forEach(function (ch) {
          const tag = ch.tagName.toLowerCase();
          if (tag === "node") n.children.push(convFm(ch));
          else if (tag === "richcontent" && ch.getAttribute("TYPE") === "NOTE") {
            n.note = (ch.textContent || "").trim();
          }
        });
        return n;
      }
      const root = convFm(fmRoot);
      return wrapDocument(root.title, root);
    }

    const itRoot = xml.querySelector("iThoughts > topics > topic") || xml.querySelector("topics > topic") || xml.querySelector("topic");
    if (itRoot) {
      function convIt(el) {
        const n = makeBasicNode(el.getAttribute("text") || "主题");
        n.note = el.getAttribute("note") || "";
        n.link = el.getAttribute("link") || "";
        const prog = el.getAttribute("progress");
        if (prog !== null && prog !== "") {
          n.task = { enabled: true, done: Number(prog) >= 100 };
        }
        Array.from(el.children).forEach(function (ch) {
          if (ch.tagName.toLowerCase() === "topic") n.children.push(convIt(ch));
        });
        return n;
      }
      const root = convIt(itRoot);
      return wrapDocument(root.title, root);
    }

    throw new Error("未识别的 FreeMind / iThoughts XML 结构");
  }

  function parsePlainText(text, fallbackTitle) {
    const lines = String(text || "").split(/\r?\n/).filter(function (l) { return l.trim().length > 0; });
    if (!lines.length) return wrapDocument(fallbackTitle || "新思维导图", makeBasicNode(fallbackTitle || "中心主题"));
    const root = makeBasicNode("");
    applyTaskSyntax(root, lines[0].replace(/\t/g, "  ").trim());
    const stack = [{ indent: -1, node: root }];

    for (let i = 1; i < lines.length; i++) {
      const raw = lines[i].replace(/\t/g, "  ");
      const indent = raw.match(/^\s*/)[0].length;
      const n = makeBasicNode("");
      applyTaskSyntax(n, raw.trim().replace(/^[-*•]\s+/, ""));
      while (stack.length > 1 && stack[stack.length - 1].indent >= indent) {
        stack.pop();
      }
      stack[stack.length - 1].node.children.push(n);
      stack.push({ indent: indent, node: n });
    }
    return wrapDocument(root.title, root);
  }

  function wrapDocument(title, root) {
    return {
      id: genId("doc"),
      title: title || root.title || "未命名导图",
      layoutId: "classic-bezier",
      paletteId: "fresh-pear",
      layoutOverrides: {},
      defaultFontFamily: "",
      customBackground: "",
      showGrid: true,
      root: root,
      associations: [],
      summaries: []
    };
  }

  function importByExtension(ext, content, fileName) {
    const e = String(ext || "").toLowerCase();
    const baseName = String(fileName || "导入导图").replace(/\.[^.]+$/, "");
    if (e === ".mind" || e === ".pearmind" || e === ".pearmin" || e === ".mindspace" || e === ".json") {
      const obj = JSON.parse(content);
      const doc = obj.document ? obj.document : obj;
      if (!doc.root) throw new Error("无效的 梨想 PearMind 文档结构");
      if (!doc.id) doc.id = genId("doc");
      sanitizeDocumentTree(doc);
      return doc;
    }
    const imported = e === ".opml"
      ? parseOpml(content, baseName)
      : (e === ".mm" || e === ".itmz" || e === ".xml")
        ? (content.indexOf("<opml") >= 0 ? parseOpml(content, baseName) : parseFreeMindOrIThoughts(content, baseName))
        : (e === ".md" || e === ".markdown")
          ? parseMarkdown(content, baseName)
          : parsePlainText(content, baseName);
    sanitizeDocumentTree(imported);
    return imported;
  }

  function cleanPlainField(val) {
    if (typeof val !== "string") return "";
    let s = val.replace(/<\s*script[\s\S]*?>[\s\S]*?<\/\s*script\s*>/gi, "");
    if (/<\s*\/?\s*[a-z!]|on[a-z]+\s*=|javascript:/i.test(s)) {
      s = MS.Sanitize && MS.Sanitize.stripTags ? MS.Sanitize.stripTags(s) : s.replace(/<[^>]*>/g, "");
    }
    return s;
  }

  function decodeB64Utf8(b64) {
    if (typeof atob === "function") {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return typeof TextDecoder === "function" ? new TextDecoder("utf-8").decode(bytes) : bin;
    }
    if (typeof Buffer !== "undefined") return Buffer.from(b64, "base64").toString("utf8");
    return "";
  }

  function encodeUtf8B64(str) {
    if (typeof btoa === "function" && typeof TextEncoder === "function") {
      const bytes = new TextEncoder().encode(str);
      let bin = "";
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      return btoa(bin);
    }
    if (typeof Buffer !== "undefined") return Buffer.from(str, "utf8").toString("base64");
    return "";
  }

  function sanitizeSvgDataUrl(rawUrl) {
    const m = String(rawUrl || "").match(/^data:image\/svg\+xml;base64,([a-z0-9+/=\s]+)$/i);
    if (!m) return "";
    let svgText = "";
    try { svgText = decodeB64Utf8(m[1].replace(/\s+/g, "")); } catch (_) { return ""; }
    if (!svgText || svgText.length > 2 * 1024 * 1024 || !/<svg\b/i.test(svgText)) return "";
    if (typeof window !== "undefined" && window.DOMPurify && MS.Sanitize && MS.Sanitize.sanitizeSvg) {
      svgText = MS.Sanitize.sanitizeSvg(svgText);
    }
    svgText = svgText
      .replace(/<\s*(script|foreignobject|iframe|object|embed|style)\b[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, "")
      .replace(/<\s*(script|foreignobject|iframe|object|embed|style)\b[^>]*\/?>/gi, "")
      .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
      .replace(/\s+(?:xlink:)?href\s*=\s*(?:"\s*(?:javascript|vbscript|https?|data:text\/html)[^"]*"|'\s*(?:javascript|vbscript|https?|data:text\/html)[^']*')/gi, "");
    if (!/<svg\b/i.test(svgText)) return "";
    const outB64 = encodeUtf8B64(svgText);
    return outB64 ? ("data:image/svg+xml;base64," + outB64) : "";
  }

  function sanitizeDocumentTree(doc) {
    if (!doc || !MS.Sanitize) return;
    if (typeof doc.title === "string") doc.title = cleanPlainField(doc.title);
    function walk(node) {
      if (!node || typeof node !== "object") return;
      if (typeof node.title === "string") node.title = cleanPlainField(node.title);
      if (typeof node.note === "string") node.note = cleanPlainField(node.note);
      if (typeof node.latex === "string") node.latex = cleanPlainField(node.latex);
      if (node.link) node.link = MS.Sanitize.sanitizeUrl(node.link);
      if (node.image && node.image.dataUrl) {
        const u = String(node.image.dataUrl);
        if (/^data:image\/svg\+xml;base64,/i.test(u)) {
          node.image.dataUrl = sanitizeSvgDataUrl(u);
        } else if (!/^data:image\/(png|jpeg|jpg|webp|gif|bmp);base64,/i.test(u)) {
          node.image.dataUrl = "";
        }
      }
      if (node.drawing && node.drawing.dataUrl) {
        const u = String(node.drawing.dataUrl);
        if (!/^data:image\/png;base64,/i.test(u)) {
          node.drawing.dataUrl = "";
        }
      }
      if (Array.isArray(node.children)) node.children.forEach(walk);
    }
    walk(doc.root);
    if (Array.isArray(doc.associations)) {
      doc.associations.forEach((a) => {
        if (a && typeof a.label === "string") a.label = cleanPlainField(a.label);
      });
    }
    if (Array.isArray(doc.summaries)) {
      doc.summaries.forEach((s) => {
        if (!s) return;
        if (typeof s.text === "string") s.text = cleanPlainField(s.text);
        if (s.summaryNode) walk(s.summaryNode);
      });
    }
  }

  // Standalone vector SVG serializer & Canvas high-DPI PNG/JPG rasterizer
  function buildStandaloneSvg(svgElement, bounds, bgColor) {
    const clone = svgElement.cloneNode(true);
    const vp = clone.querySelector("#viewport-layer");
    if (vp) vp.removeAttribute("transform");
    const guides = clone.querySelector("#guides-layer");
    if (guides) guides.innerHTML = "";
    const sel = clone.querySelectorAll(".selected-outline, .assoc-handle");
    sel.forEach(function (el) { el.remove(); });
    clone.querySelectorAll(".anim-node-wobble").forEach(function (el) { el.classList.remove("anim-node-wobble"); });
    clone.querySelectorAll("[data-editing-hidden]").forEach(function (el) { el.removeAttribute("opacity"); el.removeAttribute("data-editing-hidden"); });

    const bx = Math.round(bounds.minX);
    const by = Math.round(bounds.minY);
    const bw = Math.max(400, Math.round(bounds.width));
    const bh = Math.max(300, Math.round(bounds.height));

    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("xmlns:xhtml", "http://www.w3.org/1999/xhtml");
    clone.setAttribute("viewBox", bx + " " + by + " " + bw + " " + bh);
    clone.setAttribute("width", String(bw));
    clone.setAttribute("height", String(bh));

    let defsEl = clone.querySelector("defs");
    if (!defsEl) {
      defsEl = document.createElementNS("http://www.w3.org/2000/svg", "defs");
      clone.insertBefore(defsEl, clone.firstChild);
    }
    let bgFillAttr = bgColor || "#FFFFFF";
    const gradM = /^linear-gradient\(\s*(\d+)deg\s*,\s*([^,]+?)\s*,\s*([^)]+?)\s*\)$/i.exec(String(bgColor || "").trim());
    if (gradM) {
      const ang = (Number(gradM[1]) || 135) * Math.PI / 180;
      const lg = document.createElementNS("http://www.w3.org/2000/svg", "linearGradient");
      lg.setAttribute("id", "ms-export-bg-grad");
      lg.setAttribute("x1", Math.round(50 - 50 * Math.sin(ang)) + "%");
      lg.setAttribute("y1", Math.round(50 + 50 * Math.cos(ang)) + "%");
      lg.setAttribute("x2", Math.round(50 + 50 * Math.sin(ang)) + "%");
      lg.setAttribute("y2", Math.round(50 - 50 * Math.cos(ang)) + "%");
      const s1 = document.createElementNS("http://www.w3.org/2000/svg", "stop");
      s1.setAttribute("offset", "0%");
      s1.setAttribute("stop-color", gradM[2].trim());
      const s2 = document.createElementNS("http://www.w3.org/2000/svg", "stop");
      s2.setAttribute("offset", "100%");
      s2.setAttribute("stop-color", gradM[3].trim());
      lg.appendChild(s1);
      lg.appendChild(s2);
      defsEl.appendChild(lg);
      bgFillAttr = "url(#ms-export-bg-grad)";
    }

    const bgRect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    bgRect.setAttribute("x", String(bx));
    bgRect.setAttribute("y", String(by));
    bgRect.setAttribute("width", String(bw));
    bgRect.setAttribute("height", String(bh));
    bgRect.setAttribute("fill", bgFillAttr);
    clone.insertBefore(bgRect, defsEl.nextSibling);

    const styleEl = document.createElementNS("http://www.w3.org/2000/svg", "style");
    styleEl.textContent =
      '.mx-math{font-family:"Cambria Math","Times New Roman",serif;display:inline-flex;align-items:center;gap:2px}' +
      '.mx-var{font-style:italic}.mx-frac{display:inline-flex;flex-direction:column;align-items:center;font-size:0.85em}' +
      '.mx-num{border-bottom:1px solid currentColor;padding:0 3px}.mx-den{padding:0 3px}' +
      '.mx-radicand{border-top:1px solid currentColor}';
    clone.insertBefore(styleEl, clone.firstChild);

    const xml = new XMLSerializer().serializeToString(clone);
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + xml;
  }

  function svgToRasterDataUrl(svgString, width, height, mime, bgColor) {
    return new Promise(function (resolve, reject) {
      const baseW = Math.max(1, Number(width) || 800);
      const baseH = Math.max(1, Number(height) || 600);
      const scale = Math.min(2, 4800 / Math.max(baseW, baseH));
      const w = Math.max(1, Math.round(baseW * scale));
      const h = Math.max(1, Math.round(baseH * scale));
      const outMime = mime || "image/png";
      const hexM = /#[0-9a-fA-F]{3,8}/.exec(String(bgColor || ""));
      const fillBg = (bgColor && String(bgColor).indexOf("linear-gradient(") === 0) ? (hexM ? hexM[0] : "#FFFFFF") : (bgColor || "#FFFFFF");
      const img = new Image();
      img.onload = async function () {
        try {
          if (typeof OffscreenCanvas === "function" && OffscreenCanvas.prototype.convertToBlob) {
            const off = new OffscreenCanvas(w, h);
            const ctx = off.getContext("2d");
            ctx.fillStyle = fillBg;
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            const blob = await off.convertToBlob({ type: outMime, quality: 0.94 });
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ""));
            reader.onerror = () => reject(new Error("OffscreenCanvas 转码失败"));
            reader.readAsDataURL(blob);
            return;
          }
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = fillBg;
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL(outMime, 0.94));
        } catch (err) {
          reject(err);
        }
      };
      img.onerror = function () {
        reject(new Error("SVG 图像光栅化失败"));
      };
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgString);
    });
  }

  export {
    makeBasicNode,
    parsePlainText,
    toMindSpaceJson,
    toMarkdown,
    toOpml,
    toFreeMind,
    toPlainText,
    importByExtension,
    sanitizeDocumentTree,
    buildStandaloneSvg,
    svgToRasterDataUrl
  };

  export const IO = {
    genId,
    makeBasicNode,
    parsePlainText,
    toMindSpaceJson,
    toMarkdown,
    toOpml,
    toFreeMind,
    toPlainText,
    importByExtension,
    sanitizeDocumentTree,
    buildStandaloneSvg,
    svgToRasterDataUrl
  };

  MS.IO = IO;
