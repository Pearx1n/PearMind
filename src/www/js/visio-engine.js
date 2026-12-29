/* PearMind Microsoft Visio (.vsdx / .vdx) Exporter, Parser & SVG Renderer */
const MS = (window.MS = window.MS || {});
const PX_PER_IN = 96;

  function escXml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  function extractStops(paint, fallback) {
    if (!paint || typeof paint !== "string") return [fallback || "#FFFFFF"];
    const matches = paint.match(/#[0-9a-fA-F]{3,8}/g);
    if (matches && matches.length) return matches;
    if (paint === "transparent") return ["#FFFFFF"];
    return [fallback || "#FFFFFF"];
  }

  function distEdgePoint(info, targetCx, targetCy) {
    const cx = info.cx;
    const cy = info.cy;
    const dx = targetCx - cx;
    const dy = targetCy - cy;
    if (Math.abs(dx) < 1e-3 && Math.abs(dy) < 1e-3) return { x: cx, y: cy };
    const hw = Math.max(8, info.w / 2);
    const hh = Math.max(8, info.h / 2);
    const tx = Math.abs(dx) > 1e-4 ? hw / Math.abs(dx) : 1e6;
    const ty = Math.abs(dy) > 1e-4 ? hh / Math.abs(dy) : 1e6;
    const t = Math.min(tx, ty, 1);
    return { x: cx + dx * t, y: cy + dy * t };
  }

  function buildVsdxEntries(doc, layout) {
    const pal = layout.palette || MS.PalettePresets.getById(doc.paletteId);
    const b = layout.bounds || { minX: -300, minY: -200, width: 600, height: 400 };
    const marginPx = 80;
    const pageW = Math.max(8.5, (b.width + marginPx * 2) / PX_PER_IN);
    const pageH = Math.max(6.0, (b.height + marginPx * 2) / PX_PER_IN);

    function toInX(px) { return ((px - b.minX) + marginPx) / PX_PER_IN; }
    function toInY(py) { return pageH - (((py - b.minY) + marginPx) / PX_PER_IN); }
    function fmt(n) { return Number(n).toFixed(4); }

    const nodeShapeIdMap = {};
    const shapesXml = [];
    const connectsXml = [];
    let nextId = 1;

    // 1. Export all nodes (including root & summary nodes)
    (layout.nodes || []).forEach(function (info) {
      const sid = nextId++;
      nodeShapeIdMap[info.id] = sid;
      const n = info.node || {};
      const st = n.style || {};
      const wIn = Math.max(0.45, info.w / PX_PER_IN);
      const hIn = Math.max(0.28, info.h / PX_PER_IN);
      const pinX = toInX(info.cx);
      const pinY = toInY(info.cy);

      const rawFill = st.fill || (info.depth === 0 ? pal.rootFill : ((info.shape === "underline" || info.shape === "borderless") ? "#FFFFFF" : pal.nodeFill));
      const fillStops = extractStops(rawFill, "#FFFFFF");
      const fillFg = fillStops[0];
      const fillBg = fillStops[1] || fillFg;
      const isGrad = fillStops.length >= 2 && String(rawFill).indexOf("linear-gradient") === 0;
      const fillPat = (info.shape === "underline" || info.shape === "borderless") && !st.fill ? 0 : (isGrad ? 25 : 1);

      const rawStroke = st.border || (info.depth === 0 ? pal.rootFill : (info.depth === 1 ? info.branchColor : pal.nodeBorder));
      const lineCol = rawStroke === "transparent" ? "#FFFFFF" : extractStops(rawStroke, "#CBD5E1")[0];
      const linePat = rawStroke === "transparent" || info.shape === "borderless" ? 0 : 1;
      const lineW = (((Number(st.borderWidth) || (info.depth <= 1 ? 1.8 : 1.2)) * 0.75) / 72).toFixed(4);

      const textCol = extractStops(st.textColor || (info.depth === 0 ? pal.rootText : pal.nodeText), "#0F172A")[0];
      const fontPt = (info.m && info.m.fontSize) ? info.m.fontSize : 13;
      const fontIn = (fontPt / 72).toFixed(4);
      const styleBits = (info.m && info.m.fontWeight === "700" ? 1 : 0) | (info.m && info.m.fontStyle === "italic" ? 2 : 0);
      const roundIn = info.shape === "pill" ? (hIn / 2) : (info.shape === "sharp" ? 0.03 : 0.11);

      let geomRows = "";
      if (info.shape === "hexagon") {
        const cut = Math.min(0.16, hIn * 0.34);
        geomRows =
          '<Row T="MoveTo" IX="1"><Cell N="X" V="' + fmt(cut) + '"/><Cell N="Y" V="' + fmt(hIn) + '"/></Row>' +
          '<Row T="LineTo" IX="2"><Cell N="X" V="' + fmt(wIn - cut) + '"/><Cell N="Y" V="' + fmt(hIn) + '"/></Row>' +
          '<Row T="LineTo" IX="3"><Cell N="X" V="' + fmt(wIn) + '"/><Cell N="Y" V="' + fmt(hIn / 2) + '"/></Row>' +
          '<Row T="LineTo" IX="4"><Cell N="X" V="' + fmt(wIn - cut) + '"/><Cell N="Y" V="0"/></Row>' +
          '<Row T="LineTo" IX="5"><Cell N="X" V="' + fmt(cut) + '"/><Cell N="Y" V="0"/></Row>' +
          '<Row T="LineTo" IX="6"><Cell N="X" V="0"/><Cell N="Y" V="' + fmt(hIn / 2) + '"/></Row>' +
          '<Row T="LineTo" IX="7"><Cell N="X" V="' + fmt(cut) + '"/><Cell N="Y" V="' + fmt(hIn) + '"/></Row>';
      } else {
        geomRows =
          '<Row T="MoveTo" IX="1"><Cell N="X" V="0"/><Cell N="Y" V="0"/></Row>' +
          '<Row T="LineTo" IX="2"><Cell N="X" V="' + fmt(wIn) + '"/><Cell N="Y" V="0"/></Row>' +
          '<Row T="LineTo" IX="3"><Cell N="X" V="' + fmt(wIn) + '"/><Cell N="Y" V="' + fmt(hIn) + '"/></Row>' +
          '<Row T="LineTo" IX="4"><Cell N="X" V="0"/><Cell N="Y" V="' + fmt(hIn) + '"/></Row>' +
          '<Row T="LineTo" IX="5"><Cell N="X" V="0"/><Cell N="Y" V="0"/></Row>';
      }

      shapesXml.push(
        '    <Shape ID="' + sid + '" NameU="Node.' + sid + '" Type="Shape">' +
          '<Cell N="PinX" V="' + fmt(pinX) + '"/>' +
          '<Cell N="PinY" V="' + fmt(pinY) + '"/>' +
          '<Cell N="Width" V="' + fmt(wIn) + '"/>' +
          '<Cell N="Height" V="' + fmt(hIn) + '"/>' +
          '<Cell N="LocPinX" V="' + fmt(wIn / 2) + '"/>' +
          '<Cell N="LocPinY" V="' + fmt(hIn / 2) + '"/>' +
          '<Cell N="Rounding" V="' + fmt(roundIn) + '"/>' +
          '<Cell N="FillForegnd" V="' + escXml(fillFg) + '"/>' +
          '<Cell N="FillBkgnd" V="' + escXml(fillBg) + '"/>' +
          '<Cell N="FillPattern" V="' + fillPat + '"/>' +
          '<Cell N="LineColor" V="' + escXml(lineCol) + '"/>' +
          '<Cell N="LineWeight" V="' + lineW + '"/>' +
          '<Cell N="LinePattern" V="' + linePat + '"/>' +
          '<Cell N="VerticalAlign" V="1"/>' +
          '<Section N="Character"><Row IX="0">' +
            '<Cell N="Color" V="' + escXml(textCol) + '"/>' +
            '<Cell N="Size" V="' + fontIn + '"/>' +
            '<Cell N="Style" V="' + styleBits + '"/>' +
          '</Row></Section>' +
          '<Section N="Paragraph"><Row IX="0"><Cell N="HorzAlign" V="1"/></Row></Section>' +
          '<Section N="Geometry" IX="0">' +
            '<Cell N="NoFill" V="' + (fillPat === 0 ? 1 : 0) + '"/>' +
            '<Cell N="NoLine" V="' + (linePat === 0 ? 1 : 0) + '"/>' +
            geomRows +
          '</Section>' +
          '<Text>' + escXml(n.title || "主题") + '</Text>' +
        '</Shape>'
      );
    });

    // 2. Export tree edges + associations as 1D Visio connectors
    function emitConnector(fromId, toId, color, strokeWidth, isAssoc, label) {
      const pInfo = layout.nodeMap && layout.nodeMap[fromId];
      const cInfo = layout.nodeMap && layout.nodeMap[toId];
      if (!pInfo || !cInfo) return;
      const pPt = distEdgePoint(pInfo, cInfo.cx, cInfo.cy);
      const cPt = distEdgePoint(cInfo, pInfo.cx, pInfo.cy);
      const bx = toInX(pPt.x), by = toInY(pPt.y);
      const ex = toInX(cPt.x), ey = toInY(cPt.y);
      const dx = ex - bx, dy = ey - by;
      const len = Math.max(0.05, Math.hypot(dx, dy));
      const ang = Math.atan2(dy, dx);
      const cid = nextId++;
      const lCol = extractStops(color || pal.assocColor || "#16A34A", "#16A34A")[0];
      const lw = (((Number(strokeWidth) || 2) * 0.75) / 72).toFixed(4);

      shapesXml.push(
        '    <Shape ID="' + cid + '" NameU="Connector.' + cid + '" Type="Shape">' +
          '<Cell N="PinX" V="' + fmt((bx + ex) / 2) + '"/>' +
          '<Cell N="PinY" V="' + fmt((by + ey) / 2) + '"/>' +
          '<Cell N="Width" V="' + fmt(len) + '"/>' +
          '<Cell N="Height" V="0"/>' +
          '<Cell N="LocPinX" V="' + fmt(len / 2) + '"/>' +
          '<Cell N="LocPinY" V="0"/>' +
          '<Cell N="Angle" V="' + fmt(ang) + '"/>' +
          '<Cell N="BeginX" V="' + fmt(bx) + '"/>' +
          '<Cell N="BeginY" V="' + fmt(by) + '"/>' +
          '<Cell N="EndX" V="' + fmt(ex) + '"/>' +
          '<Cell N="EndY" V="' + fmt(ey) + '"/>' +
          '<Cell N="ObjType" V="2"/>' +
          '<Cell N="LineColor" V="' + escXml(lCol) + '"/>' +
          '<Cell N="LineWeight" V="' + lw + '"/>' +
          '<Cell N="LinePattern" V="' + (isAssoc ? 2 : 1) + '"/>' +
          (isAssoc ? '<Cell N="EndArrow" V="4"/>' : '') +
          '<Section N="Geometry" IX="0">' +
            '<Cell N="NoFill" V="1"/><Cell N="NoLine" V="0"/>' +
            '<Row T="MoveTo" IX="1"><Cell N="X" V="0"/><Cell N="Y" V="0"/></Row>' +
            '<Row T="LineTo" IX="2"><Cell N="X" V="' + fmt(len) + '"/><Cell N="Y" V="0"/></Row>' +
          '</Section>' +
          (label ? '<Text>' + escXml(label) + '</Text>' : '') +
        '</Shape>'
      );

      if (nodeShapeIdMap[fromId]) {
        connectsXml.push('    <Connect FromSheet="' + cid + '" FromCell="BeginX" ToSheet="' + nodeShapeIdMap[fromId] + '" ToCell="PinX"/>');
      }
      if (nodeShapeIdMap[toId]) {
        connectsXml.push('    <Connect FromSheet="' + cid + '" FromCell="EndX" ToSheet="' + nodeShapeIdMap[toId] + '" ToCell="PinX"/>');
      }
    }

    (layout.edges || []).forEach(function (e) {
      emitConnector(e.parentId, e.childId, e.color, e.strokeWidth, false, "");
    });
    (layout.associations || []).forEach(function (a) {
      if (a.assoc) emitConnector(a.assoc.fromId, a.assoc.toId, a.color, 2, true, a.assoc.label || "");
    });

    const titleStr = doc.title || (doc.root && doc.root.title) || "PearMind Diagram";
    const nowIso = new Date().toISOString().replace(/\.\d+Z$/, "Z");

    return {
      "[Content_Types].xml":
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
          '<Default Extension="xml" ContentType="application/xml"/>' +
          '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
          '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-package.extended-properties+xml"/>' +
          '<Override PartName="/visio/document.xml" ContentType="application/vnd.ms-visio.drawing.main+xml"/>' +
          '<Override PartName="/visio/pages/pages.xml" ContentType="application/vnd.ms-visio.pages+xml"/>' +
          '<Override PartName="/visio/pages/page1.xml" ContentType="application/vnd.ms-visio.page+xml"/>' +
        '</Types>',
      "_rels/.rels":
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="visio/document.xml"/>' +
          '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
          '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>' +
        '</Relationships>',
      "docProps/core.xml":
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
          '<dc:title>' + escXml(titleStr) + '</dc:title>' +
          '<dc:creator>PearMind</dc:creator>' +
          '<dcterms:created xsi:type="dcterms:W3CDTF">' + nowIso + '</dcterms:created>' +
        '</cp:coreProperties>',
      "docProps/app.xml":
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">' +
          '<Application>PearMind</Application>' +
        '</Properties>',
      "visio/document.xml":
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<VisioDocument xmlns="http://schemas.microsoft.com/office/visio/2012/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
          '<DocumentSettings/>' +
          '<Colors><ColorEntry IX="0" RGB="#000000"/><ColorEntry IX="1" RGB="#FFFFFF"/><ColorEntry IX="2" RGB="#16A34A"/></Colors>' +
        '</VisioDocument>',
      "visio/_rels/document.xml.rels":
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.microsoft.com/office/visio/2010/relationships/pages" Target="pages/pages.xml"/>' +
        '</Relationships>',
      "visio/pages/pages.xml":
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Pages xmlns="http://schemas.microsoft.com/office/visio/2012/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
          '<Page ID="0" Name="' + escXml(titleStr) + '" NameU="Page-1">' +
            '<PageSheet>' +
              '<Cell N="PageWidth" V="' + fmt(pageW) + '"/>' +
              '<Cell N="PageHeight" V="' + fmt(pageH) + '"/>' +
            '</PageSheet>' +
            '<Rel r:id="rId1"/>' +
          '</Page>' +
        '</Pages>',
      "visio/pages/_rels/pages.xml.rels":
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.microsoft.com/office/visio/2010/relationships/page" Target="page1.xml"/>' +
        '</Relationships>',
      "visio/pages/page1.xml":
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<PageContents xmlns="http://schemas.microsoft.com/office/visio/2012/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">\n' +
          '  <Shapes>\n' + shapesXml.join("\n") + '\n  </Shapes>\n' +
          '  <Connects>\n' + connectsXml.join("\n") + '\n  </Connects>\n' +
        '</PageContents>'
    };
  }

  // --- Namespace-agnostic XML helpers for reading .vsdx and .vdx ---
  function childElems(el, localName) {
    const out = [];
    if (!el || !el.childNodes) return out;
    for (let i = 0; i < el.childNodes.length; i++) {
      const ch = el.childNodes[i];
      if (ch.nodeType === 1 && (!localName || ch.localName === localName)) out.push(ch);
    }
    return out;
  }

  function firstChild(el, localName) {
    if (!el || !el.childNodes) return null;
    for (let i = 0; i < el.childNodes.length; i++) {
      const ch = el.childNodes[i];
      if (ch.nodeType === 1 && ch.localName === localName) return ch;
    }
    return null;
  }

  function getEntryCI(entries, targetName) {
    if (!entries) return null;
    const norm = String(targetName || "").replace(/^\/+/, "").toLowerCase();
    const keys = Object.keys(entries);
    for (let i = 0; i < keys.length; i++) {
      if (keys[i].replace(/^\/+/, "").toLowerCase() === norm) return entries[keys[i]];
    }
    return null;
  }

  function parseXmlDoc(str) {
    if (!str) return null;
    const doc = new DOMParser().parseFromString(str, "application/xml");
    if (doc.querySelector("parsererror")) return null;
    return doc;
  }

  function readCellsIntoMap(parentEl, outMap) {
    if (!parentEl) return outMap;
    childElems(parentEl, "Cell").forEach(function (c) {
      const n = c.getAttribute("N");
      const v = c.getAttribute("V");
      if (n && v != null) outMap[n] = v;
    });
    // .vdx fallback (<PinX>val</PinX>)
    if (!Object.keys(outMap).length) {
      for (let i = 0; i < parentEl.childNodes.length; i++) {
        const ch = parentEl.childNodes[i];
        if (ch.nodeType === 1 && !ch.hasAttribute("N") && ch.childNodes.length === 1 && ch.firstChild.nodeType === 3) {
          outMap[ch.localName] = ch.textContent.trim();
        }
      }
    }
    return outMap;
  }

  function readSectionCells(shapeEl, secName) {
    const map = {};
    const secs = childElems(shapeEl, "Section");
    for (let i = 0; i < secs.length; i++) {
      if (secs[i].getAttribute("N") === secName) {
        const rows = childElems(secs[i], "Row");
        if (rows.length) readCellsIntoMap(rows[0], map);
        readCellsIntoMap(secs[i], map);
      }
    }
    return map;
  }

  function readGeometryPath(shapeEl, wIn, hIn, shapeCells) {
    let geomEl = null;
    const secs = childElems(shapeEl, "Section");
    for (let i = 0; i < secs.length; i++) {
      if (secs[i].getAttribute("N") === "Geometry") {
        geomEl = secs[i];
        break;
      }
    }
    if (!geomEl) geomEl = firstChild(shapeEl, "Geom");
    if (!geomEl) return null;

    const gCells = readCellsIntoMap(geomEl, {});
    const noFill = gCells.NoFill === "1";
    const rows = childElems(geomEl, "Row").concat(
      childElems(geomEl).filter(function (c) {
        return ["MoveTo", "LineTo", "RelMoveTo", "RelLineTo", "Ellipse", "ArcTo", "EllipticalArcTo", "RelCubBezTo", "RelQuadBezTo"].indexOf(c.localName) >= 0;
      })
    );
    if (!rows.length) return null;

    const parts = [];
    rows.forEach(function (r) {
      const t = r.getAttribute("T") || r.localName;
      const rc = readCellsIntoMap(r, {});
      const rx = Number(rc.X || 0);
      const ry = Number(rc.Y || 0);
      const px = function (vx) { return vx * PX_PER_IN; };
      const py = function (vy) { return (hIn - vy) * PX_PER_IN; };

      if (t === "MoveTo") parts.push("M " + px(rx).toFixed(1) + " " + py(ry).toFixed(1));
      else if (t === "LineTo") parts.push("L " + px(rx).toFixed(1) + " " + py(ry).toFixed(1));
      else if (t === "RelMoveTo") parts.push("M " + (rx * wIn * PX_PER_IN).toFixed(1) + " " + ((1 - ry) * hIn * PX_PER_IN).toFixed(1));
      else if (t === "RelLineTo") parts.push("L " + (rx * wIn * PX_PER_IN).toFixed(1) + " " + ((1 - ry) * hIn * PX_PER_IN).toFixed(1));
      else if (t === "RelQuadBezTo") {
        const ax = Number(rc.A || rx) * wIn * PX_PER_IN;
        const ay = (1 - Number(rc.B || ry)) * hIn * PX_PER_IN;
        parts.push("Q " + ax.toFixed(1) + " " + ay.toFixed(1) + " " + (rx * wIn * PX_PER_IN).toFixed(1) + " " + ((1 - ry) * hIn * PX_PER_IN).toFixed(1));
      } else if (t === "Ellipse") {
        const cx = rx * PX_PER_IN;
        const cy = (hIn - ry) * PX_PER_IN;
        const ax = Number(rc.A != null ? rc.A : wIn) * PX_PER_IN;
        const erx = Math.max(4, Math.abs(ax - cx) || (wIn * PX_PER_IN / 2));
        const ery = Math.max(4, hIn * PX_PER_IN / 2);
        parts.push("M " + (cx - erx).toFixed(1) + " " + cy.toFixed(1) +
          " A " + erx.toFixed(1) + " " + ery.toFixed(1) + " 0 1 0 " + (cx + erx).toFixed(1) + " " + cy.toFixed(1) +
          " A " + erx.toFixed(1) + " " + ery.toFixed(1) + " 0 1 0 " + (cx - erx).toFixed(1) + " " + cy.toFixed(1) + " Z");
      }
    });
    if (!parts.length) return null;
    if (!noFill && parts.length >= 3 && parts[parts.length - 1].slice(-1) !== "Z") parts.push("Z");
    return { d: parts.join(" "), noFill: noFill };
  }

  function resolveColorStr(raw, colorMap, fallback) {
    if (!raw || raw === "Inh") return fallback;
    if (/^#[0-9a-fA-F]{3,8}$/.test(raw)) return raw;
    if (colorMap && colorMap[raw]) return colorMap[raw];
    const m = String(raw).match(/RGB\((\d+)\s*,\s*(\d+)\s*,\s*(\d+)\)/i);
    if (m) {
      const hex = function (v) { return Math.min(255, Number(v)).toString(16).padStart(2, "0"); };
      return "#" + hex(m[1]) + hex(m[2]) + hex(m[3]);
    }
    return fallback;
  }

  function parseShapesTree(shapesEl, mastersMap, colorMap, pageH, parentOffsetIn, outShapes, outConnectors) {
    if (!shapesEl) return;
    const offX = parentOffsetIn ? parentOffsetIn.x : 0;
    const offY = parentOffsetIn ? parentOffsetIn.y : 0;

    childElems(shapesEl, "Shape").forEach(function (shEl) {
      const id = shEl.getAttribute("ID") || "";
      const masterId = shEl.getAttribute("Master");
      const mData = masterId && mastersMap[masterId] ? mastersMap[masterId] : null;
      const rawCells = {};
      if (mData && mData.cells) Object.assign(rawCells, mData.cells);
      readCellsIntoMap(shEl, rawCells);

      const textEl = firstChild(shEl, "Text");
      const text = textEl ? textEl.textContent.replace(/\s+/g, " ").trim() : (mData && mData.text ? mData.text : "");
      const charCells = Object.assign({}, mData ? mData.charCells : {}, readSectionCells(shEl, "Character"));

      const has1D = rawCells.BeginX != null && rawCells.BeginY != null && rawCells.EndX != null && rawCells.EndY != null;
      if (has1D || rawCells.ObjType === "2") {
        const bx = (Number(rawCells.BeginX || 0) + offX) * PX_PER_IN;
        const by = (pageH - (Number(rawCells.BeginY || 0) + offY)) * PX_PER_IN;
        const ex = (Number(rawCells.EndX || 0) + offX) * PX_PER_IN;
        const ey = (pageH - (Number(rawCells.EndY || 0) + offY)) * PX_PER_IN;
        outConnectors.push({
          id: id,
          name: shEl.getAttribute("NameU") || ("Connector " + id),
          bx: bx, by: by, ex: ex, ey: ey,
          lineColor: resolveColorStr(rawCells.LineColor, colorMap, "#16A34A"),
          lineWeightPx: Math.max(1.2, (Number(rawCells.LineWeight || 0.02) * PX_PER_IN)),
          dashed: Number(rawCells.LinePattern || 1) > 1,
          endArrow: Number(rawCells.EndArrow || 0) > 0,
          text: text
        });
      } else {
        const wIn = Math.max(0.25, Number(rawCells.Width || 1.2));
        const hIn = Math.max(0.2, Number(rawCells.Height || 0.45));
        const pinX = Number(rawCells.PinX || 1) + offX;
        const pinY = Number(rawCells.PinY || 1) + offY;
        const locX = rawCells.LocPinX != null ? Number(rawCells.LocPinX) : wIn / 2;
        const locY = rawCells.LocPinY != null ? Number(rawCells.LocPinY) : hIn / 2;
        const leftPx = (pinX - locX) * PX_PER_IN;
        const topPx = (pageH - (pinY - locY + hIn)) * PX_PER_IN;
        const wPx = wIn * PX_PER_IN;
        const hPx = hIn * PX_PER_IN;
        const angleRad = Number(rawCells.Angle || 0);

        const fillPat = rawCells.FillPattern != null ? Number(rawCells.FillPattern) : 1;
        const fillFg = fillPat === 0 ? "transparent" : resolveColorStr(rawCells.FillForegnd, colorMap, "#FFFFFF");
        const fillBg = resolveColorStr(rawCells.FillBkgnd, colorMap, fillFg);
        const isGrad = fillPat >= 25 && fillBg && fillBg !== fillFg;
        const linePat = rawCells.LinePattern != null ? Number(rawCells.LinePattern) : 1;
        const lineCol = linePat === 0 ? "transparent" : resolveColorStr(rawCells.LineColor, colorMap, "#CBD5E1");
        const lineW = Math.max(1, Number(rawCells.LineWeight || 0.018) * PX_PER_IN);
        const rx = Math.min(wPx / 2, hPx / 2, Number(rawCells.Rounding || 0) * PX_PER_IN);

        const geom = readGeometryPath(shEl, wIn, hIn, rawCells) || (mData ? mData.geom : null);
        const fontSizePx = Math.max(10, Math.round(Number(charCells.Size || 0.16) * PX_PER_IN * 0.95));
        const textCol = resolveColorStr(charCells.Color, colorMap, "#0F172A");

        outShapes.push({
          id: id,
          name: shEl.getAttribute("NameU") || ("Shape " + id),
          x: leftPx, y: topPx, w: wPx, h: hPx, rx: rx,
          angleDeg: -(angleRad * 180) / Math.PI,
          fillFg: fillFg, fillBg: fillBg, isGrad: isGrad,
          lineCol: lineCol, lineW: lineW,
          text: text, fontSize: fontSizePx, textCol: textCol,
          geom: geom
        });

        const subShapes = firstChild(shEl, "Shapes");
        if (subShapes) {
          parseShapesTree(subShapes, mastersMap, colorMap, pageH, { x: pinX - locX, y: pinY - locY }, outShapes, outConnectors);
        }
      }
    });
  }

  function parseVisioPackage(visioData) {
    const pages = [];
    const colorMap = {};
    const mastersMap = {};

    if (visioData && visioData.vdxXml) {
      const vdoc = parseXmlDoc(visioData.vdxXml);
      if (!vdoc) throw new Error("无法解析 VDX XML 内容");
      const root = vdoc.documentElement;
      const colsEl = firstChild(root, "Colors");
      if (colsEl) {
        childElems(colsEl, "ColorEntry").forEach(function (ce) {
          if (ce.getAttribute("IX") && ce.getAttribute("RGB")) colorMap[ce.getAttribute("IX")] = ce.getAttribute("RGB");
        });
      }
      const pagesEl = firstChild(root, "Pages");
      childElems(pagesEl, "Page").forEach(function (pgEl, idx) {
        const pgSheet = firstChild(pgEl, "PageSheet");
        const pgCells = readCellsIntoMap(pgSheet, {});
        const pageW = Math.max(4, Number(pgCells.PageWidth || 11));
        const pageH = Math.max(4, Number(pgCells.PageHeight || 8.5));
        const shapes = [];
        const connectors = [];
        parseShapesTree(firstChild(pgEl, "Shapes"), mastersMap, colorMap, pageH, null, shapes, connectors);
        const connects = [];
        const connEl = firstChild(pgEl, "Connects");
        childElems(connEl, "Connect").forEach(function (c) {
          connects.push({
            fromSheet: c.getAttribute("FromSheet"),
            fromCell: c.getAttribute("FromCell"),
            toSheet: c.getAttribute("ToSheet")
          });
        });
        pages.push({
          name: pgEl.getAttribute("Name") || pgEl.getAttribute("NameU") || ("页面 " + (idx + 1)),
          widthPx: pageW * PX_PER_IN,
          heightPx: pageH * PX_PER_IN,
          shapes: shapes,
          connectors: connectors,
          connects: connects
        });
      });
      return { fileName: (visioData && (visioData.name || visioData.fileName)) || "diagram.vdx", pages: pages };
    }

    const entries = (visioData && (visioData.entries || visioData.xmlEntries)) || {};
    const docXml = parseXmlDoc(getEntryCI(entries, "visio/document.xml"));
    if (docXml) {
      const colsEl = firstChild(docXml.documentElement, "Colors");
      if (colsEl) {
        childElems(colsEl, "ColorEntry").forEach(function (ce) {
          if (ce.getAttribute("IX") && ce.getAttribute("RGB")) colorMap[ce.getAttribute("IX")] = ce.getAttribute("RGB");
        });
      }
    }

    // Parse Masters if present in external Visio files
    const mastersXml = parseXmlDoc(getEntryCI(entries, "visio/masters/masters.xml"));
    const mastersRels = parseXmlDoc(getEntryCI(entries, "visio/masters/_rels/masters.xml.rels"));
    const masterTargetMap = {};
    if (mastersRels) {
      childElems(mastersRels.documentElement, "Relationship").forEach(function (r) {
        masterTargetMap[r.getAttribute("Id")] = r.getAttribute("Target");
      });
    }
    if (mastersXml) {
      childElems(mastersXml.documentElement, "Master").forEach(function (m) {
        const mid = m.getAttribute("ID");
        const relEl = firstChild(m, "Rel");
        const rid = relEl && (relEl.getAttribute("r:id") || relEl.getAttribute("id"));
        const tgt = rid && masterTargetMap[rid];
        const mFile = tgt ? parseXmlDoc(getEntryCI(entries, "visio/masters/" + tgt.replace(/^masters\//i, ""))) : null;
        if (mFile) {
          const sh = firstChild(firstChild(mFile.documentElement, "Shapes"), "Shape");
          if (sh) {
            const c = readCellsIntoMap(sh, {});
            const wIn = Math.max(0.4, Number(c.Width || 1.2));
            const hIn = Math.max(0.25, Number(c.Height || 0.5));
            mastersMap[mid] = {
              cells: c,
              charCells: readSectionCells(sh, "Character"),
              text: firstChild(sh, "Text") ? firstChild(sh, "Text").textContent.trim() : "",
              geom: readGeometryPath(sh, wIn, hIn, c)
            };
          }
        }
      });
    }

    // Parse Pages
    const pagesXml = parseXmlDoc(getEntryCI(entries, "visio/pages/pages.xml"));
    const pagesRels = parseXmlDoc(getEntryCI(entries, "visio/pages/_rels/pages.xml.rels"));
    const pageTargetMap = {};
    if (pagesRels) {
      childElems(pagesRels.documentElement, "Relationship").forEach(function (r) {
        pageTargetMap[r.getAttribute("Id")] = r.getAttribute("Target");
      });
    }

    const pageElems = pagesXml ? childElems(pagesXml.documentElement, "Page") : [];
    pageElems.forEach(function (pgEl, idx) {
      const relEl = firstChild(pgEl, "Rel");
      const rid = relEl && (relEl.getAttribute("r:id") || relEl.getAttribute("id"));
      const tgt = (rid && pageTargetMap[rid]) || ("page" + (idx + 1) + ".xml");
      const pgPath = tgt.indexOf("visio/") === 0 ? tgt : ("visio/pages/" + tgt.replace(/^pages\//i, "").replace(/^\/+/, ""));
      const pgDoc = parseXmlDoc(getEntryCI(entries, pgPath));
      if (!pgDoc) return;

      const pgSheet = firstChild(pgEl, "PageSheet");
      const pgCells = readCellsIntoMap(pgSheet, {});
      const pageW = Math.max(4, Number(pgCells.PageWidth || 11));
      const pageH = Math.max(4, Number(pgCells.PageHeight || 8.5));
      const shapes = [];
      const connectors = [];
      parseShapesTree(firstChild(pgDoc.documentElement, "Shapes"), mastersMap, colorMap, pageH, null, shapes, connectors);

      const connects = [];
      const connEl = firstChild(pgDoc.documentElement, "Connects");
      childElems(connEl, "Connect").forEach(function (c) {
        connects.push({
          fromSheet: c.getAttribute("FromSheet"),
          fromCell: c.getAttribute("FromCell"),
          toSheet: c.getAttribute("ToSheet")
        });
      });

      pages.push({
        name: pgEl.getAttribute("Name") || pgEl.getAttribute("NameU") || ("页面 " + (idx + 1)),
        widthPx: pageW * PX_PER_IN,
        heightPx: pageH * PX_PER_IN,
        shapes: shapes,
        connectors: connectors,
        connects: connects
      });
    });

    if (!pages.length) throw new Error("该 Visio 文件未包含可渲染页面");
    return { fileName: (visioData && (visioData.name || visioData.fileName)) || "diagram.vsdx", pages: pages };
  }

  function svgNode(tag, attrs) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) { el.setAttribute(k, String(attrs[k])); });
    }
    return el;
  }

  function renderVisioPageSvg(page, svgEl, opts) {
    const o = opts || {};
    svgEl.innerHTML = "";
    const w = Math.max(400, Math.round(page.widthPx));
    const h = Math.max(300, Math.round(page.heightPx));
    svgEl.setAttribute("viewBox", "0 0 " + w + " " + h);
    svgEl.setAttribute("width", w);
    svgEl.setAttribute("height", h);

    const defs = svgNode("defs", {});
    const arrow = svgNode("marker", { id: "vv-arrow", viewBox: "0 0 10 10", refX: 8, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse" });
    arrow.appendChild(svgNode("path", { d: "M 1 1 L 9 5 L 1 9 z", fill: "#16A34A" }));
    defs.appendChild(arrow);
    svgEl.appendChild(defs);

    svgEl.appendChild(svgNode("rect", { x: 0, y: 0, width: w, height: h, rx: 8, fill: "#FFFFFF", stroke: "#D8EADB", "stroke-width": 1.5 }));
    if (o.showGrid !== false) {
      const pat = svgNode("pattern", { id: "vv-grid", width: 24, height: 24, patternUnits: "userSpaceOnUse" });
      pat.appendChild(svgNode("path", { d: "M 24 0 L 0 0 0 24", fill: "none", stroke: "#EEF5F0", "stroke-width": 1 }));
      defs.appendChild(pat);
      svgEl.appendChild(svgNode("rect", { x: 0, y: 0, width: w, height: h, fill: "url(#vv-grid)" }));
    }

    // Connectors behind shapes
    page.connectors.forEach(function (c) {
      const attrs = {
        x1: c.bx, y1: c.by, x2: c.ex, y2: c.ey,
        stroke: c.lineColor, "stroke-width": c.lineWeightPx,
        "stroke-linecap": "round",
        "data-vsdx-shape": c.id
      };
      if (c.dashed) attrs["stroke-dasharray"] = "5 4";
      if (c.endArrow) attrs["marker-end"] = "url(#vv-arrow)";
      svgEl.appendChild(svgNode("line", attrs));
      if (c.text) {
        const tx = (c.bx + c.ex) / 2;
        const ty = (c.by + c.ey) / 2 - 6;
        const tEl = svgNode("text", { x: tx, y: ty, "text-anchor": "middle", "font-size": 11, fill: c.lineColor, "font-weight": 600 });
        tEl.textContent = c.text;
        svgEl.appendChild(tEl);
      }
    });

    // 2D Shapes
    page.shapes.forEach(function (s, idx) {
      const g = svgNode("g", {
        "data-vsdx-shape": s.id,
        transform: "translate(" + s.x.toFixed(1) + "," + s.y.toFixed(1) + ")" + (Math.abs(s.angleDeg) > 0.2 ? " rotate(" + s.angleDeg.toFixed(1) + " " + (s.w / 2).toFixed(1) + " " + (s.h / 2).toFixed(1) + ")" : ""),
        style: "cursor:pointer;"
      });
      let fillAttr = s.fillFg;
      if (s.isGrad) {
        const gid = "vv-grad-" + idx;
        const lg = svgNode("linearGradient", { id: gid, x1: "0%", y1: "0%", x2: "100%", y2: "100%" });
        lg.appendChild(svgNode("stop", { offset: "0%", "stop-color": s.fillFg }));
        lg.appendChild(svgNode("stop", { offset: "100%", "stop-color": s.fillBg }));
        defs.appendChild(lg);
        fillAttr = "url(#" + gid + ")";
      }

      if (s.geom && s.geom.d) {
        g.appendChild(svgNode("path", {
          d: s.geom.d,
          fill: s.geom.noFill ? "none" : fillAttr,
          stroke: s.lineCol,
          "stroke-width": s.lineCol === "transparent" ? 0 : s.lineW,
          "stroke-linejoin": "round"
        }));
      } else {
        g.appendChild(svgNode("rect", {
          x: 0, y: 0, width: s.w, height: s.h, rx: s.rx,
          fill: fillAttr,
          stroke: s.lineCol,
          "stroke-width": s.lineCol === "transparent" ? 0 : s.lineW
        }));
      }

      if (s.text) {
        const txt = svgNode("text", {
          x: s.w / 2, y: s.h / 2 + s.fontSize * 0.35,
          "text-anchor": "middle",
          "font-size": s.fontSize,
          fill: s.textCol,
          "font-family": '"Segoe UI Variable", "Segoe UI", "Microsoft YaHei UI", sans-serif'
        });
        txt.textContent = s.text;
        g.appendChild(txt);
      }
      svgEl.appendChild(g);
    });
  }

  function toMindMapDoc(parsed, pageIdx) {
    const page = (parsed && parsed.pages && parsed.pages[pageIdx || 0]) || null;
    if (!page || !page.shapes.length) throw new Error("当前 Visio 页面没有可转换的图形节点");
    const nodeByShapeId = {}, outAdj = {}, inDeg = {};
    page.shapes.forEach(function (s) {
      const node = MS.IO.makeBasicNode(s.text || s.name || "图形");
      if (s.fillFg && s.fillFg !== "transparent") node.style.fill = s.isGrad ? ("linear-gradient(135deg, " + s.fillFg + ", " + s.fillBg + ")") : s.fillFg;
      if (s.textCol) node.style.textColor = s.textCol;
      if (s.lineCol && s.lineCol !== "transparent") node.style.border = s.lineCol;
      nodeByShapeId[s.id] = node;
      outAdj[s.id] = [];
      inDeg[s.id] = 0;
    });
    const connEndpoints = {};
    (page.connects || []).forEach(function (c) {
      connEndpoints[c.fromSheet] = connEndpoints[c.fromSheet] || {};
      if (c.fromCell === "BeginX" || c.fromCell === "BeginY") connEndpoints[c.fromSheet].from = c.toSheet;
      if (c.fromCell === "EndX" || c.fromCell === "EndY") connEndpoints[c.fromSheet].to = c.toSheet;
    });
    const edges = [];
    Object.keys(connEndpoints).forEach(function (cid) {
      const ep = connEndpoints[cid];
      if (ep.from && ep.to && ep.from !== ep.to && nodeByShapeId[ep.from] && nodeByShapeId[ep.to]) {
        outAdj[ep.from].push(ep.to);
        inDeg[ep.to] = (inDeg[ep.to] || 0) + 1;
        edges.push([ep.from, ep.to]);
      }
    });
    const allKeys = Object.keys(nodeByShapeId);
    const rootKey = allKeys.find(function (k) { return inDeg[k] === 0; }) || allKeys[0];
    const visited = new Set([rootKey]);
    const treeEdges = new Set();
    const bfsFrom = function (startKey) {
      const q = [startKey];
      while (q.length) {
        const u = q.shift();
        (outAdj[u] || []).forEach(function (v) {
          if (!visited.has(v)) {
            visited.add(v);
            treeEdges.add(u + "->" + v);
            nodeByShapeId[u].children.push(nodeByShapeId[v]);
            q.push(v);
          }
        });
      }
    };
    bfsFrom(rootKey);
    allKeys.forEach(function (k) {
      if (!visited.has(k)) {
        visited.add(k);
        nodeByShapeId[rootKey].children.push(nodeByShapeId[k]);
        bfsFrom(k);
      }
    });
    const associations = [];
    edges.forEach(function (pair) {
      const key = pair[0] + "->" + pair[1];
      if (!treeEdges.has(key)) associations.push({ id: MS.IO.genId("assoc"), fromId: nodeByShapeId[pair[0]].id, toId: nodeByShapeId[pair[1]].id, label: "连接" });
    });
    return {
      id: MS.IO.genId("doc"),
      title: page.name || (parsed.fileName || "Visio 导入导图").replace(/\.[^.]+$/, ""),
      layoutId: "classic-bezier",
      paletteId: "fresh-pear",
      layoutOverrides: {},
      defaultFontFamily: "",
      customBackground: "",
      showGrid: true,
      root: nodeByShapeId[rootKey],
      associations: associations,
      summaries: []
    };
  }

export { buildVsdxEntries, parseVisioPackage, renderVisioPageSvg, toMindMapDoc };
export const Visio = { buildVsdxEntries, parseVisioPackage, renderVisioPageSvg, toMindMapDoc };

MS.Visio = Visio;
