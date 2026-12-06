/* Official Vendored DOMPurify Wrapper with Strict CSS Property & URI Policy */
const MS = (window.MS = window.MS || {});

const ALLOWED_STYLE_PROPS = new Set([
  "color", "background", "background-color", "font-size", "font-weight", "font-style",
  "font-family", "text-align", "text-decoration", "text-overflow", "white-space", "line-height",
  "letter-spacing", "user-select", "margin", "margin-top", "margin-right", "margin-bottom", "margin-left",
  "padding", "padding-top", "padding-right", "padding-bottom", "padding-left",
  "display", "flex", "flex-direction", "flex-wrap", "flex-shrink", "align-items", "justify-content", "gap",
  "grid-template-columns", "width", "min-width", "max-width", "height", "min-height", "max-height",
  "border", "border-top", "border-right", "border-bottom", "border-left", "border-color", "border-radius",
  "opacity", "cursor", "overflow", "overflow-x", "overflow-y", "resize", "accent-color",
  "transform-origin", "box-sizing", "vertical-align"
]);

let hooksRegistered = false;

function getPurifier() {
  const dp = window.DOMPurify;
  if (!dp || typeof dp.sanitize !== "function") {
    throw new Error("Official DOMPurify library is not loaded.");
  }
  if (!hooksRegistered && typeof dp.addHook === "function") {
    hooksRegistered = true;
    dp.addHook("uponSanitizeAttribute", (_node, data) => {
      if (!data) return;
      const attr = String(data.attrName || "").toLowerCase();
      if (attr.startsWith("on")) {
        data.keepAttr = false;
        return;
      }
      if (attr === "style") {
        const clean = sanitizeStyleText(data.attrValue || "");
        if (!clean) {
          data.keepAttr = false;
        } else {
          data.attrValue = clean;
        }
      } else if (attr === "href" || attr === "xlink:href") {
        if (!isSafeUrl(data.attrValue, false)) {
          data.keepAttr = false;
        }
      } else if (attr === "src") {
        if (!isSafeUrl(data.attrValue, true)) {
          data.keepAttr = false;
        }
      }
    });
  }
  return dp;
}

export function escapeHtml(str) {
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
  return /^(https?:|mailto:|file:|tauri:|app\.pearmind\.local)/i.test(compact) || /^[a-z0-9_.\-/]+\.(png|jpg|jpeg|svg|webp)$/i.test(compact);
}

export function sanitizeUrl(raw) {
  const val = String(raw || "").trim();
  return isSafeUrl(val, true) ? val : "";
}

export function sanitizeStyleText(raw) {
  const s = String(raw || "");
  if (!s || /expression\s*\(|javascript:|vbscript:|url\s*\(|@import|behavior\s*:/i.test(s)) {
    return "";
  }
  const safeParts = [];
  const decls = s.split(";");
  for (let i = 0; i < decls.length; i++) {
    const part = decls[i].trim();
    if (!part) continue;
    const colon = part.indexOf(":");
    if (colon <= 0) continue;
    const prop = part.slice(0, colon).trim().toLowerCase();
    const val = part.slice(colon + 1).trim();
    if (!ALLOWED_STYLE_PROPS.has(prop)) continue;
    if (!val || /url\s*\(|expression\s*\(|javascript:|vbscript:/i.test(val)) continue;
    safeParts.push(prop + ":" + val);
  }
  return safeParts.join(";");
}

export function sanitizeHtml(dirty, opts) {
  const str = String(dirty == null ? "" : dirty);
  if (!str) return "";
  const dp = getPurifier();
  const allowSvg = !(opts && opts.USE_PROFILES && opts.USE_PROFILES.svg === false);
  const cfg = Object.assign({
    USE_PROFILES: { html: true, svg: allowSvg, svgFilters: false },
    FORBID_TAGS: ["script", "iframe", "object", "embed", "applet", "style", "foreignobject", "form", "base", "meta", "link"],
    FORBID_ATTR: ["onerror", "onload", "onclick", "onmouseover", "onfocus", "onblur"],
    ALLOW_DATA_ATTR: true
  }, opts || {});
  return dp.sanitize(str, cfg);
}

const MODAL_ADD_TAGS = [
  "button", "input", "textarea", "select", "option", "optgroup", "label", "canvas", "kbd"
];
const MODAL_ADD_ATTR = [
  "id", "type", "name", "value", "placeholder", "rows", "min", "max", "step",
  "checked", "disabled", "selected", "readonly", "for", "autocomplete", "tabindex",
  "width", "height", "aria-label", "aria-hidden",
  "data-aitab", "data-set-tab", "data-fill-tab", "data-cv-tab", "data-pm",
  "data-search-scope", "data-setting-idx", "data-search-idx", "data-cat-toggle", "data-cat"
];

export function sanitizeModalHtml(dirty) {
  const str = String(dirty == null ? "" : dirty);
  if (!str) return "";
  const dp = getPurifier();
  return dp.sanitize(str, {
    USE_PROFILES: { html: true, svg: true, svgFilters: false },
    ADD_TAGS: MODAL_ADD_TAGS,
    ADD_ATTR: MODAL_ADD_ATTR,
    FORBID_TAGS: ["script", "iframe", "object", "embed", "applet", "style", "foreignobject", "form", "base", "meta", "link"],
    ALLOW_DATA_ATTR: true
  });
}

export function sanitizeSvg(dirtySvg) {
  const str = String(dirtySvg == null ? "" : dirtySvg).trim();
  if (!str) return "";
  const dp = getPurifier();
  return dp.sanitize(str, {
    USE_PROFILES: { svg: true, svgFilters: false },
    FORBID_TAGS: ["script", "iframe", "object", "embed", "foreignobject", "style"],
    ALLOW_DATA_ATTR: true
  });
}

export function setSafeHtml(targetEl, dirtyHtml) {
  if (!targetEl) return;
  targetEl.innerHTML = sanitizeHtml(dirtyHtml, {});
}

export function stripTags(dirtyText) {
  const str = String(dirtyText == null ? "" : dirtyText);
  if (!str) return "";
  const dp = getPurifier();
  const frag = dp.sanitize(str, {
    ALLOWED_TAGS: [],
    ALLOWED_ATTR: [],
    RETURN_DOM_FRAGMENT: true
  });
  return frag && frag.textContent ? frag.textContent : "";
}

MS.Sanitize = {
  escapeHtml,
  sanitizeUrl,
  sanitizeStyleText,
  sanitizeHtml,
  sanitizeModalHtml,
  sanitizeSvg,
  setSafeHtml,
  stripTags,
  DOMPurify: window.DOMPurify
};
