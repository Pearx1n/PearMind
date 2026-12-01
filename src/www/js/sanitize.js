/* Offline DOMPurify-Compatible HTML, SVG & URI Whitelist Sanitizer (Optimization 2) */
(function (global) {
  "use strict";
  const MS = (global.MS = global.MS || {});

  const ALLOWED_HTML_TAGS = new Set([
    "a", "b", "br", "code", "div", "em", "h1", "h2", "h3", "h4", "hr",
    "i", "img", "li", "mark", "ol", "p", "pre", "span", "strong",
    "sub", "sup", "table", "tbody", "td", "th", "thead", "tr", "u", "ul"
  ]);

  const ALLOWED_SVG_TAGS = new Set([
    "svg", "g", "path", "rect", "circle", "ellipse", "polygon", "polyline",
    "line", "defs", "lineargradient", "radialgradient", "stop", "text", "tspan", "title"
  ]);

  const ALLOWED_ATTRS = new Set([
    "class", "style", "title", "role", "aria-hidden", "data-setting-idx", "data-search-idx",
    "href", "target", "rel", "src", "alt", "width", "height", "viewbox", "xmlns",
    "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-dasharray",
    "opacity", "fill-opacity", "stroke-opacity", "transform", "d", "x", "y", "x1", "y1", "x2", "y2",
    "cx", "cy", "r", "rx", "ry", "points", "offset", "stop-color", "stop-opacity",
    "gradientunits", "text-anchor", "font-size", "font-weight", "font-family", "preserveaspectratio"
  ]);

  const BLOCKED_TAGS = new Set([
    "script", "iframe", "object", "embed", "applet", "foreignobject",
    "meta", "link", "base", "form", "input", "button", "textarea", "select", "style", "template"
  ]);

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function isSafeUrl(raw, allowDataImage) {
    const val = String(raw || "").trim();
    if (!val) return true;
    const compact = val.replace(/[\u0000-\u0020]+/g, "").toLowerCase();
    if (compact.startsWith("javascript:") || compact.startsWith("vbscript:")) return false;
    if (compact.startsWith("data:")) {
      if (!allowDataImage) return false;
      return /^data:image\/(png|jpeg|jpg|webp|gif|bmp);base64,/i.test(compact);
    }
    if (compact.startsWith("#") || compact.startsWith("node://") || compact.startsWith("/")) return true;
    return /^(https?:|mailto:|file:)/i.test(compact);
  }

  function sanitizeUrl(raw) {
    const val = String(raw || "").trim();
    return isSafeUrl(val, true) ? val : "";
  }

  function sanitizeStyleText(raw) {
    const s = String(raw || "");
    if (/expression\s*\(|javascript:|vbscript:|url\s*\(|@import|behavior\s*:/i.test(s)) {
      return "";
    }
    return s;
  }

  function cleanElementTree(rootEl, allowSvg) {
    const stack = Array.from(rootEl.childNodes || []);
    while (stack.length) {
      const node = stack.pop();
      if (!node || node.nodeType === 3) continue;
      if (node.nodeType !== 1) {
        node.remove();
        continue;
      }
      const tag = String(node.tagName || "").toLowerCase();
      const allowed = ALLOWED_HTML_TAGS.has(tag) || (allowSvg && ALLOWED_SVG_TAGS.has(tag));
      if (BLOCKED_TAGS.has(tag) || !allowed) {
        node.remove();
        continue;
      }

      const attrs = Array.from(node.attributes || []);
      for (let i = 0; i < attrs.length; i++) {
        const attr = attrs[i];
        const nameLower = attr.name.toLowerCase();
        const val = attr.value || "";
        if (nameLower.startsWith("on") || !ALLOWED_ATTRS.has(nameLower)) {
          node.removeAttribute(attr.name);
          continue;
        }
        if (nameLower === "href" || nameLower === "xlink:href") {
          if (!isSafeUrl(val, false)) {
            node.removeAttribute(attr.name);
          }
        } else if (nameLower === "src") {
          if (!isSafeUrl(val, true)) {
            node.removeAttribute(attr.name);
          }
        } else if (nameLower === "style") {
          const cleanStyle = sanitizeStyleText(val);
          if (!cleanStyle) node.removeAttribute("style");
          else if (cleanStyle !== val) node.setAttribute("style", cleanStyle);
        }
      }

      if (tag === "a" && node.hasAttribute("href")) {
        node.setAttribute("rel", "noopener noreferrer");
      }

      const kids = Array.from(node.childNodes || []);
      for (let k = 0; k < kids.length; k++) stack.push(kids[k]);
    }
  }

  function sanitizeHtml(dirty, opts) {
    const str = String(dirty == null ? "" : dirty);
    if (!str) return "";
    const allowSvg = !(opts && opts.USE_PROFILES && opts.USE_PROFILES.svg === false);
    const parser = new DOMParser();
    const doc = parser.parseFromString("<!DOCTYPE html><body>" + str + "</body>", "text/html");
    const body = doc && doc.body;
    if (!body) return escapeHtml(str);
    cleanElementTree(body, allowSvg);
    return body.innerHTML;
  }

  function sanitizeSvg(dirtySvg) {
    const str = String(dirtySvg == null ? "" : dirtySvg).trim();
    if (!str) return "";
    const parser = new DOMParser();
    const doc = parser.parseFromString("<!DOCTYPE html><body>" + str + "</body>", "text/html");
    const body = doc && doc.body;
    if (!body) return "";
    cleanElementTree(body, true);
    const svg = body.querySelector("svg");
    return svg ? svg.outerHTML : body.innerHTML;
  }

  function setSafeHtml(targetEl, dirtyHtml) {
    if (!targetEl) return;
    targetEl.innerHTML = sanitizeHtml(dirtyHtml, {});
  }

  function stripTags(dirtyText) {
    const str = String(dirtyText == null ? "" : dirtyText);
    if (!str) return "";
    const parser = new DOMParser();
    const doc = parser.parseFromString("<!DOCTYPE html><body>" + sanitizeHtml(str, {}) + "</body>", "text/html");
    return doc && doc.body ? (doc.body.textContent || "") : str.replace(/<[^>]*>/g, "");
  }

  const DOMPurifyCompat = {
    version: "ms-dompurify-2.7.0",
    isSupported: true,
    sanitize: function (dirty, cfg) {
      if (cfg && cfg.RETURN_DOM_FRAGMENT) {
        const frag = document.createDocumentFragment();
        const tpl = document.createElement("template");
        tpl.innerHTML = sanitizeHtml(dirty, cfg);
        while (tpl.content.firstChild) frag.appendChild(tpl.content.firstChild);
        return frag;
      }
      return sanitizeHtml(dirty, cfg);
    }
  };

  if (!global.DOMPurify) {
    global.DOMPurify = DOMPurifyCompat;
  }

  MS.Sanitize = {
    escapeHtml: escapeHtml,
    sanitizeUrl: sanitizeUrl,
    sanitizeHtml: sanitizeHtml,
    sanitizeSvg: sanitizeSvg,
    setSafeHtml: setSafeHtml,
    stripTags: stripTags,
    DOMPurify: DOMPurifyCompat
  };
})(window);
