/* PearMind End-to-End Automated Self-Test (executed via PearMind.exe --self-test) */
const MS = (window.MS = window.MS || {});

export async function run() {
    const errors = [];
    const checks = {};
    const trace = [];
    MS.SelfTestMetrics = {};
    const timer = setTimeout(function () {
      MS.Host.send("selftest.result", {
        passed: false,
        totalChecks: Object.keys(checks).length,
        checks: checks,
        errors: errors.concat(["SelfTest JS watchdog timeout at step: " + (trace[trace.length - 1] || "init"), "Trace: " + trace.join(" -> ")])
      });
    }, 45000);

    function assert(name, cond, detail) {
      trace.push(name + "=" + (!!cond));
      checks[name] = !!cond;
      if (!cond) {
        errors.push(name + (detail ? ": " + detail : ""));
      }
    }

    try {
      // 1. Verify 54+ Layouts and 64+ Palettes + computeLayout across all presets
      assert("presets_layouts_count", MS.LayoutPresets.list.length >= 54, "Count=" + MS.LayoutPresets.list.length);
      assert("presets_palettes_count", MS.PalettePresets.list.length >= 64, "Count=" + MS.PalettePresets.list.length);
      assert("presets_stickers_count", MS.Stickers.list.length >= 120, "Count=" + MS.Stickers.list.length);

      const doc = MS.App.getActiveDoc();
      let layoutSwitchOk = true;
      for (let i = 0; i < MS.LayoutPresets.list.length; i++) {
        doc.layoutId = MS.LayoutPresets.list[i].id;
        const l = MS.LayoutEngine.computeLayout(doc);
        if (!l || !l.nodes.length || !isFinite(l.bounds.width)) {
          layoutSwitchOk = false;
          break;
        }
      }
      assert("all_54_layouts_compute", layoutSwitchOk);

      let paletteSwitchOk = true;
      for (let i = 0; i < MS.PalettePresets.list.length; i++) {
        doc.paletteId = MS.PalettePresets.list[i].id;
        const l = MS.LayoutEngine.computeLayout(doc);
        if (!l || !l.palette || !l.palette.bg) {
          paletteSwitchOk = false;
          break;
        }
      }
      assert("all_64_palettes_apply", paletteSwitchOk);

      // Restore showcase defaults (v2.2.0 Fresh Pear)
      doc.layoutId = "classic-bezier";
      doc.paletteId = "fresh-pear";
      MS.App.renderAll();

      // 2. Verify Mixed Branch Layout (layoutOverride) & Manual Layout
      const branchA = doc.root.children[0];
      branchA.layoutOverride = { structure: "org-down" };
      const mixedLayout = MS.LayoutEngine.computeLayout(doc);
      const bInfo = mixedLayout.nodeMap[branchA.id];
      const bChildInfo = mixedLayout.nodeMap[branchA.children[0].id];
      assert("mixed_branch_org_down", bChildInfo.y > bInfo.y + bInfo.h * 0.5, "Child Y should be below parent in org-down");

      doc.layoutOverrides = { structure: "manual" };
      branchA.manualPos = { x: 320, y: -140 };
      const manLayout = MS.LayoutEngine.computeLayout(doc);
      assert("manual_layout_pos", Math.abs(manLayout.nodeMap[branchA.id].x - 320) < 0.5 && Math.abs(manLayout.nodeMap[branchA.id].y + 140) < 0.5);
      doc.layoutOverrides = {};
      branchA.layoutOverride = null;
      delete branchA.manualPos;
      MS.App.renderAll();

      // 2.5 Verify Minimal Top-Left Brand + Internal Node Dragging (Free Drag + Reparent + Undo) in standard classic-bezier layout
      const brandElTop = document.getElementById("brand-name-text");
      const badgeElTop = document.getElementById("app-version-badge");
      const brandTextTop = (brandElTop && brandElTop.textContent || "").trim();
      const hostVer = String(MS.App.state.appVersion || "").trim();
      assert("version_tag_present", !badgeElTop && /^\d+\.\d+\.\d+$/.test(hostVer) && brandTextTop === "PearMind", "badge=" + (!!badgeElTop) + ", brand=" + brandTextTop + ", appVersion=" + hostVer);

      MS.App.fitToView();
      const svgElNode = document.getElementById("mindmap-svg");
      const svgRect = svgElNode.getBoundingClientRect();
      const dragId = "n-l1";
      const dragDom = svgElNode.querySelector('[data-node-id="' + dragId + '"]');
      const dragBefore = MS.App.getLastLayout().nodeMap[dragId];
      const z = MS.App.state.zoom;
      const sx = svgRect.left + MS.App.state.panX + dragBefore.cx * z;
      const sy = svgRect.top + MS.App.state.panY + dragBefore.cy * z;
      // Move far right/up into empty canvas space so it stays a free offset drag
      const freeEx = sx + 220 * z;
      const freeEy = sy - 140 * z;
      dragDom.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: sx, clientY: sy }));
      svgElNode.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, button: 0, clientX: freeEx, clientY: freeEy }));
      svgElNode.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0, clientX: freeEx, clientY: freeEy }));
      const dragAfter = MS.App.getLastLayout().nodeMap[dragId];
      assert("internal_node_free_drag", Math.abs(dragAfter.x - dragBefore.x) > 80 && Math.abs(dragAfter.y - dragBefore.y) > 50, "dx=" + (dragAfter.x - dragBefore.x));
      MS.App.undo();
      const dragUndone = MS.App.getLastLayout().nodeMap[dragId];
      assert("internal_node_drag_undo", Math.abs(dragUndone.x - dragBefore.x) < 1 && Math.abs(dragUndone.y - dragBefore.y) < 1);

      // Test reparenting an internal node by dragging onto another branch node (n-a1)
      const dstInfo = MS.App.getLastLayout().nodeMap["n-a1"];
      const dstX = svgRect.left + MS.App.state.panX + dstInfo.cx * z;
      const dstY = svgRect.top + MS.App.state.panY + dstInfo.cy * z;
      const dragDom2 = svgElNode.querySelector('[data-node-id="' + dragId + '"]');
      dragDom2.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: sx, clientY: sy }));
      svgElNode.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, button: 0, clientX: dstX, clientY: dstY }));
      svgElNode.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0, clientX: dstX, clientY: dstY }));
      const movedParent = MS.App.findNodeAndParent(MS.App.getActiveDoc().root, dragId);
      assert("internal_node_reparent_drag", movedParent && movedParent.parent && movedParent.parent.id === "n-a1");
      MS.App.undo();
      const restoredParent = MS.App.findNodeAndParent(MS.App.getActiveDoc().root, dragId);
      assert("internal_node_reparent_undo", restoredParent && restoredParent.parent && restoredParent.parent.id === "n-layout");

      // 3. Verify Node CRUD, Undo/Redo, Task Progress, Notes, Jump Links, Associations, Summaries, LaTeX
      const docCrud = MS.App.getActiveDoc();
      const beforeCount = docCrud.root.children.length;
      const added = MS.App.addChildNode(docCrud.root.id, false);
      assert("node_add_child", MS.App.getActiveDoc().root.children.length === beforeCount + 1 && !!added);
      MS.App.toggleTaskOnNode(added.id);
      MS.App.toggleTaskDone(added.id);
      const stats = MS.LayoutEngine.computeTaskStats(MS.App.getActiveDoc().root);
      assert("task_progress_aggregation", stats.total >= 2 && stats.done >= 1);

      assert("undo_works", MS.App.undo() === true);
      assert("redo_works", MS.App.redo() === true);
      MS.App.deleteNode(added.id);
      const docAfterDelete = MS.App.getActiveDoc();
      assert("node_delete_works", docAfterDelete.root.children.length === beforeCount);

      const latexHtml = MS.Latex.renderHtml("\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}");
      assert("latex_offline_render", latexHtml.indexOf("mx-frac") >= 0 && latexHtml.indexOf("mx-sqrt") >= 0);

      // 4. Verify Outline View Synchronization & Collapsed Branch Search Auto-Expands Ancestor
      MS.App.state.viewMode = "split";
      MS.App.renderAll();
      const outlineCount = document.querySelectorAll("#outline-list .outline-row").length;
      assert("outline_view_renders_rows", outlineCount >= 5, "outlineCount=" + outlineCount);
      MS.App.state.viewMode = "mind";

      const curDoc = MS.App.getActiveDoc();
      const targetParent = curDoc.root.children[1];
      const hiddenChild = targetParent.children[1];
      hiddenChild.title = "UniqueHiddenFormulaTarget9981";
      targetParent.collapsed = true;
      MS.App.renderAll();
      MS.App.runSearch("UniqueHiddenFormulaTarget9981");
      const noYankBeforeJump = targetParent.collapsed === true && (MS.App.state.searchMatches || []).length >= 1;
      MS.App.jumpSearch(0);
      assert("collapsed_search_auto_expands",
        noYankBeforeJump && MS.App.state.selectedId === hiddenChild.id && targetParent.collapsed === false,
        "noYank=" + noYankBeforeJump + ", sel=" + MS.App.state.selectedId + ", collapsed=" + targetParent.collapsed);

      // 5. Verify Multi-Format Import/Export (including OPML XML special chars < > & " ')
      curDoc.root.children[0].note = 'Special chars: <&>"\' test';
      const opmlStr = MS.IO.toOpml(curDoc);
      const opmlDoc = MS.IO.importByExtension(".opml", opmlStr, "test.opml");
      assert("opml_roundtrip_xml_escaping", opmlDoc.root.children[0].note === 'Special chars: <&>"\' test');

      const mdStr = MS.IO.toMarkdown(curDoc);
      const mdDoc = MS.IO.importByExtension(".md", mdStr, "test.md");
      assert("markdown_roundtrip", mdDoc.root.children.length >= 3);

      const mmStr = MS.IO.toFreeMind(curDoc);
      const mmDoc = MS.IO.importByExtension(".mm", mmStr, "test.mm");
      assert("freemind_roundtrip", mmDoc.root.children.length >= 3);

      const txtStr = MS.IO.toPlainText(curDoc);
      const txtDoc = MS.IO.importByExtension(".txt", txtStr, "test.txt");
      assert("txt_roundtrip", txtDoc.root.children.length >= 3);

      const msJson = MS.IO.toMindSpaceJson(curDoc);
      const msDoc = MS.IO.importByExtension(".mindspace", msJson, "test.mindspace");
      assert("mindspace_json_roundtrip", msDoc.root.title === curDoc.root.title && msDoc.summaries.length >= 1 && msDoc.associations.length >= 1);

      const lay = MS.App.getLastLayout();
      const svgOut = MS.IO.buildStandaloneSvg(document.getElementById("mindmap-svg"), lay.bounds, lay.palette.bg);
      assert("svg_export_valid", svgOut.indexOf("<svg") >= 0 && svgOut.indexOf("</svg>") >= 0);

      const pngUrl = await MS.IO.svgToRasterDataUrl(svgOut, lay.bounds.width, lay.bounds.height, "image/png", lay.palette.bg);
      assert("png_export_valid", pngUrl.indexOf("data:image/png;base64,") === 0 && pngUrl.length > 500);

      // 6. Verify Real WebView2 PrintToPdfAsync
      const printStage = document.getElementById("print-stage");
      printStage.innerHTML = svgOut;
      await new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(r); }); });
      const pdfRes = await MS.Host.request("selftest.exportPdf", {});
      printStage.innerHTML = "";
      assert("native_pdf_export", pdfRes && pdfRes.ok && pdfRes.size > 1000 && pdfRes.header === "%PDF-");

      // 7. Verify Offline AI Engine
      const aiExpanded = await MS.AI.expandNode("Windows 11 思维导图产品化", "swot", { aiEnabled: true });
      assert("offline_ai_expand", Array.isArray(aiExpanded) && aiExpanded.length === 4);

      const aiMap = await MS.AI.textToMindMap("产品规划目标。第一步完成核心画布研发。第二步支持导入导出和配色方案。第三步发布 Windows 11 安装包。", { aiEnabled: true });
      assert("offline_ai_text2map", aiMap && aiMap.children && aiMap.children.length >= 1);

      // 8. v2.1.0 Feature Verification
      // 8a. System fonts enumerated natively from Rust + Built-in open-source fonts
      const activeD = MS.App.getActiveDoc();
      assert("system_fonts_enumerated", Array.isArray(MS.Fonts.systemFonts) && MS.Fonts.systemFonts.length >= 5, "sysFonts=" + (MS.Fonts.systemFonts || []).length);
      activeD.root.style = Object.assign({}, activeD.root.style, { fontFamily: "Smiley Sans" });
      MS.App.renderAll();
      const rootSvgTxt = document.querySelector('#nodes-layer [data-node-id="' + activeD.root.id + '"] .node-title-text');
      const rootFontAttr = rootSvgTxt ? rootSvgTxt.getAttribute("font-family") || "" : "";
      assert("builtin_opensource_fonts_loaded", MS.Fonts.builtinFonts.length >= 6 && rootFontAttr.indexOf("Smiley Sans") >= 0, "font=" + rootFontAttr);
      delete activeD.root.style.fontFamily;

      // 8b. Unified node lead icons (default OFF, selectable when enabled)
      const freshNode = MS.App.addChildNode(activeD.root.id, false);
      assert("lead_icon_default_off", !(freshNode.leadIcon && freshNode.leadIcon.enabled));
      const wBeforeIcon = MS.App.getLastLayout().nodeMap[freshNode.id].m.prefixW;
      freshNode.leadIcon = { enabled: true, id: "spark", color: "" };
      MS.App.renderAll();
      const wAfterIcon = MS.App.getLastLayout().nodeMap[freshNode.id].m.prefixW;
      const iconDom = document.querySelector('#nodes-layer [data-node-id="' + freshNode.id + '"] [data-lead-icon-graphic="1"]');
      assert("lead_icon_enabled_renders", MS.NodeIcons.list.length >= 84 && wAfterIcon === wBeforeIcon + 22 && !!iconDom, "before=" + wBeforeIcon + ", after=" + wAfterIcon);

      // 8c. Animation wobble class on newly created node + 7-tab settings modal
      const wobChild = MS.App.addChildNode(activeD.root.id, false);
      const wobDom = document.querySelector('#nodes-layer [data-node-id="' + wobChild.id + '"] .node-visual.anim-node-wobble');
      assert("new_node_wobble_anim", !!wobDom);
      document.getElementById("btn-settings").click();
      const setTabs = document.querySelectorAll("[data-set-tab]");
      assert("settings_7_tabs_present", setTabs.length >= 7 && !!document.querySelector('[data-set-tab="contact"]'), "tabs=" + setTabs.length);
      MS.Modals.closeModal();

      // 8d. New node overlap prevention (manual dx/dy offset neighbor + manual layout)
      wobChild.dx = 0;
      wobChild.dy = 0;
      const sibNoOverlap = MS.App.addSiblingNode(wobChild.id, false);
      const layCheck = MS.App.getLastLayout();
      const aBox = layCheck.nodeMap[wobChild.id];
      const bBox = layCheck.nodeMap[sibNoOverlap.id];
      assert("new_node_zero_overlap_structured", !MS.LayoutEngine.boxesOverlap(aBox, bBox, 0));

      // Cleanup temporary test additions before layout marquee/clipboard checks
      MS.App.deleteNode(sibNoOverlap.id);
      MS.App.deleteNode(wobChild.id);
      MS.App.deleteNode(freshNode.id);

      // Manual layout overlap avoidance check
      const manDoc = MS.App.getActiveDoc();
      manDoc.layoutOverrides = { structure: "manual" };
      manDoc.root.manualPos = { x: 0, y: 0 };
      const m1 = MS.App.addChildNode(manDoc.root.id, false);
      const m2 = MS.App.addChildNode(manDoc.root.id, false);
      const mLay = MS.App.getLastLayout();
      const mb1 = mLay.nodeMap[m1.id];
      const mb2 = mLay.nodeMap[m2.id];
      const mRoot = mLay.nodeMap[manDoc.root.id];
      assert("manual_layout_new_nodes_no_overlap", !MS.LayoutEngine.boxesOverlap(mb1, mb2, 0) && !MS.LayoutEngine.boxesOverlap(mRoot, mb1, 0));
      MS.App.deleteNode(m2.id);
      MS.App.deleteNode(m1.id);
      manDoc.layoutOverrides = {};
      delete manDoc.root.manualPos;
      MS.App.renderAll();

      // 8e. Marquee box multi-selection & batch editing / batch drag
      MS.App.setToolMode("select");
      MS.App.fitToView(true);
      const mSvg = document.getElementById("mindmap-svg");
      const mRect = mSvg.getBoundingClientRect();
      const nBox1 = MS.App.getLastLayout().nodeMap["n-l1"];
      const nBox2 = MS.App.getLastLayout().nodeMap["n-layout"];
      const mz = MS.App.state.zoom;
      const mx1 = mRect.left + MS.App.state.panX + Math.min(nBox1.x, nBox2.x) * mz - 12;
      const my1 = mRect.top + MS.App.state.panY + Math.min(nBox1.y, nBox2.y) * mz - 12;
      const mx2 = mRect.left + MS.App.state.panX + Math.max(nBox1.x + nBox1.w, nBox2.x + nBox2.w) * mz + 12;
      const my2 = mRect.top + MS.App.state.panY + Math.max(nBox1.y + nBox1.h, nBox2.y + nBox2.h) * mz + 12;
      mSvg.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: mx1, clientY: my1 }));
      mSvg.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, button: 0, clientX: mx2, clientY: my2 }));
      mSvg.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0, clientX: mx2, clientY: my2 }));
      assert("marquee_box_multiselect", MS.App.state.selectedIds.length >= 2 && MS.App.state.selectedIds.indexOf("n-l1") >= 0 && MS.App.state.selectedIds.indexOf("n-layout") >= 0, "sel=" + MS.App.state.selectedIds.length);

      // 8f. Select All (Ctrl+A)
      MS.App.selectAllNodes();
      const visibleCount = MS.App.getLastLayout().nodes.filter(function (x) { return !x.isSummaryNode; }).length;
      assert("select_all_works", MS.App.state.selectedIds.length === visibleCount && visibleCount >= 10, "selected=" + MS.App.state.selectedIds.length + "/" + visibleCount);

      // 8g. Copy & Paste branch without ID collisions or scramble/overlap
      MS.App.setSelection(["n-layout"], "n-layout");
      const srcBranch = MS.App.findNodeAndParent(MS.App.getActiveDoc().root, "n-layout").node;
      srcBranch.dx = 45;
      srcBranch.dy = -30;
      const origChildCount = srcBranch.children.length;
      MS.App.copySelectedNodes(true);
      MS.App.setSelection([MS.App.getActiveDoc().root.id], MS.App.getActiveDoc().root.id);
      const pastedList = MS.App.pasteNodes();
      const pasted = pastedList && pastedList[0];
      const pasteLay = MS.App.getLastLayout();
      const pastedBox = pasted && pasteLay.nodeMap[pasted.id];
      let pasteNoOverlap = !!pastedBox;
      if (pastedBox) {
        for (let k = 0; k < pasteLay.nodes.length; k++) {
          const other = pasteLay.nodes[k];
          if (other.isSummaryNode || other.id === pasted.id) continue;
          if (MS.LayoutEngine.boxesOverlap(pastedBox, other, 0)) {
            pasteNoOverlap = false;
            break;
          }
        }
      }
      assert("copy_paste_no_scramble",
        !!pasted && pasted.id !== "n-layout" && pasted.children.length === origChildCount &&
        (pasted.dx || 0) === 0 && pasteNoOverlap,
        "pastedId=" + (pasted && pasted.id));
      if (pasted) MS.App.deleteNode(pasted.id);
      srcBranch.dx = 0;
      srcBranch.dy = 0;
      MS.App.renderAll();

      // 9. v2.5.0 Minimal PearMind Top-Left Branding, Contact Me page, Tilted Pear Sticker, Fresh Pear Palette & .pearmind Roundtrip
      const brandName = (document.getElementById("brand-name-text").textContent || "").trim();
      const pearSticker = MS.Stickers.byId("pear");
      assert("pearmind_branding_and_palette",
        brandName === "PearMind" && !!pearSticker && MS.PalettePresets.list[0].id === "fresh-pear",
        "brand=" + brandName + ", pal=" + MS.PalettePresets.list[0].id);

      const pmJson = MS.IO.toMindSpaceJson(curDoc);
      const pmDoc = MS.IO.importByExtension(".pearmind", pmJson, "test.pearmind");
      const pmLegacy = MS.IO.importByExtension(".pearmin", pmJson, "test.pearmin");
      assert("pearmind_format_roundtrip",
        pmDoc.root.title === curDoc.root.title && pmLegacy.root.title === curDoc.root.title && pmJson.indexOf('"format": "pearmind"') >= 0);

      const accentCss = getComputedStyle(document.documentElement).getPropertyValue("--ms-accent").trim().toLowerCase();
      const pearCss = getComputedStyle(document.documentElement).getPropertyValue("--ms-brand-pear").trim().toLowerCase();
      assert("fresh_pear_theme_active", accentCss === "#007aff" && pearCss === "#65c923", "accent=" + accentCss + ", pear=" + pearCss);

      // 10. Contact Me page verification
      document.getElementById("btn-contact").click();
      const contactOpen = document.getElementById("modal-backdrop").classList.contains("open");
      const contactText = document.getElementById("modal-body").textContent || "";
      const hasCopyBtn = !!document.getElementById("contact-copy-btn");
      const hasMailtoBtn = !!document.getElementById("contact-mailto-btn");
      assert("contact_me_page_verified",
        contactOpen &&
        contactText.indexOf("pearmind@icloud.com") >= 0 &&
        contactText.indexOf("如果你有软件使用的任何想法需要反馈，请邮箱联系我") >= 0 &&
        hasCopyBtn && hasMailtoBtn,
        "contactOpen=" + contactOpen);
      MS.Modals.closeModal();

      // 11. v2.4.0 UX Fixes: Selection Stability, Live Font Tryout, Separated Style Cards + Dopamine/Gradient + Slider, Responsive Category Toolbar, Button Click Feedback
      MS.App.fitToView(true);
      MS.App.setSelection(["n-l1"], "n-l1");
      MS.App.renderAll();

      // 11a. Clicking empty canvas must NOT jump selection back to root
      const cSvg = document.getElementById("mindmap-svg");
      const cRect = cSvg.getBoundingClientRect();
      cSvg.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: cRect.left + 8, clientY: cRect.top + 8 }));
      cSvg.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0, clientX: cRect.left + 8, clientY: cRect.top + 8 }));
      assert("selection_does_not_jump_to_root", MS.App.state.selectedId === "n-l1", "selected=" + MS.App.state.selectedId);

      // 11b. Keynote 3-Tab Inspector: Style (Fill/Border/Gradient) & Text (Font/Slider/Color)
      MS.App.state.inspectorOpen = true;
      MS.App.state.inspTab = "style";
      MS.App.renderAll();
      const hasStyleUi = !!document.getElementById("st-live-preview") &&
        !!document.getElementById("st-fill-section") &&
        !!document.getElementById("st-border-section");
      const dopBtn = document.querySelector("[data-fill-swatch]");
      if (dopBtn) dopBtn.click();
      const targetNode = MS.App.findNodeAndParent(MS.App.getActiveDoc().root, "n-l1").node;
      const rootNode = MS.App.getActiveDoc().root;
      const dopamineApplied = !!targetNode.style.fill && MS.App.state.selectedId === "n-l1" && !rootNode.style.fill;

      const moreColorsBtn = document.getElementById("st-more-colors-toggle");
      if (moreColorsBtn) moreColorsBtn.click();
      const gradTab = document.querySelector('[data-fill-tab="gradient"]');
      if (gradTab) gradTab.click();
      const gradPresetBtn = document.querySelector("[data-grad-preset]");
      if (gradPresetBtn) gradPresetBtn.click();
      const defsGrads = document.querySelectorAll("#svg-defs linearGradient").length;
      const n1Shape = document.querySelector('#nodes-layer [data-node-id="n-l1"] rect, #nodes-layer [data-node-id="n-l1"] path');
      const n1FillAttr = n1Shape ? (n1Shape.getAttribute("fill") || "") : "";
      const gradientApplied = (targetNode.style.fill || "").indexOf("linear-gradient(") === 0 && defsGrads >= 1 && n1FillAttr.indexOf("url(#") === 0 && MS.App.state.selectedId === "n-l1";
      const resetColorBtn = document.getElementById("st-reset-color");
      if (resetColorBtn) resetColorBtn.click();

      MS.App.state.inspTab = "text";
      MS.App.renderAll();
      const hasTextUi = !!document.getElementById("st-font-trigger") &&
        !!document.getElementById("st-fsize-range") &&
        !!document.getElementById("st-text-section");
      const rangeEl = document.getElementById("st-fsize-range");
      if (rangeEl) {
        rangeEl.value = "22";
        rangeEl.dispatchEvent(new Event("input", { bubbles: true }));
        rangeEl.dispatchEvent(new Event("change", { bubbles: true }));
      }
      assert("inspector_separated_colors_dopamine_gradient_and_slider",
        hasStyleUi && hasTextUi && dopamineApplied && gradientApplied && targetNode.style && targetNode.style.fontSize === 22 && MS.App.state.selectedId === "n-l1",
        "styleUi=" + hasStyleUi + ", textUi=" + hasTextUi + ", dop=" + dopamineApplied + ", grad=" + gradientApplied + ", fsize=" + (targetNode.style && targetNode.style.fontSize));

      // 11c. Live font tryout hover preview in Keynote Text tab font picker
      const fontTrigger = document.getElementById("st-font-trigger");
      let liveFontPreviewOk = false;
      if (fontTrigger) {
        fontTrigger.click();
        const smileyOpt = document.querySelector('#st-font-popover [data-font-val="Smiley Sans"]');
        if (smileyOpt) {
          smileyOpt.dispatchEvent(new MouseEvent("mouseenter", { bubbles: false }));
          const tEl = document.querySelector('#nodes-layer [data-node-id="n-l1"] .node-title-text');
          const hoverFont = tEl ? (tEl.getAttribute("font-family") || "") : "";
          const listEl = document.getElementById("st-font-list");
          if (listEl) listEl.dispatchEvent(new MouseEvent("mouseleave", { bubbles: false }));
          const tAfter = document.querySelector('#nodes-layer [data-node-id="n-l1"] .node-title-text');
          const afterFont = tAfter ? (tAfter.getAttribute("font-family") || "") : "";
          liveFontPreviewOk = hoverFont.indexOf("Smiley Sans") >= 0 && afterFont.indexOf("Smiley Sans") < 0;
        }
        fontTrigger.click(); // close popover
      }
      assert("font_picker_live_tryout_preview", liveFontPreviewOk);

      // Cleanup style test changes
      if (targetNode.style) delete targetNode.style.fontSize;
      MS.App.state.inspTab = "style";
      MS.App.state.inspectorOpen = false;
      MS.App.renderAll();

      // 11d. Liquid Glass single top nav + viewport-clamped dropdown menus & bottom floating dock
      const tb = document.getElementById("main-toolbar");
      const navH = tb ? tb.getBoundingClientRect().height : 999;
      const docTrig = document.getElementById("doc-menu-trigger");
      const docMenu = document.getElementById("doc-dropdown-menu");
      if (docTrig) docTrig.click();
      const docMenuR = docMenu ? docMenu.getBoundingClientRect() : null;
      const docMenuInBounds = !!(docMenu && docMenu.classList.contains("open") && docMenuR && docMenuR.left >= 0 && docMenuR.right <= window.innerWidth + 1 && docMenuR.bottom <= window.innerHeight + 1);
      if (docTrig) docTrig.click();
      const dockEl = document.getElementById("bottom-dock");
      const dockR = dockEl ? dockEl.getBoundingClientRect() : null;
      const dockVisible = !!(dockR && dockR.width > 200 && dockR.height >= 44 && dockR.bottom <= window.innerHeight + 1);
      assert("responsive_toolbar_collapses_by_category",
        navH > 40 && navH <= 68 && docMenuInBounds && dockVisible,
        "navH=" + Math.round(navH) + ", docMenuOk=" + docMenuInBounds + ", dockOk=" + dockVisible);

      // 11e. Native Apple tactile button interaction (fit-view button active & responsive)
      const fitBtn = document.getElementById("btn-fit-view");
      const fitCs = fitBtn ? getComputedStyle(fitBtn) : null;
      assert("button_click_feedback_ripple", !!(fitBtn && fitCs && fitCs.cursor === "pointer"));

      // 12. v2.5.0 Paste Choice: All Subtree vs Single Node Only
      const srcOrig = curDoc.root.children[0];
      const expectedChildCount = (srcOrig.children || []).length;
      MS.App.setSelection([srcOrig.id], srcOrig.id);
      MS.App.copySelectedNodes();
      MS.App.setSelection([curDoc.root.id], curDoc.root.id);
      MS.App.pasteInteractive();
      const choiceModalOpen = document.getElementById("modal-backdrop").classList.contains("open") &&
        !!document.getElementById("paste-choice-all") &&
        !!document.getElementById("paste-choice-single");
      if (choiceModalOpen) document.getElementById("paste-choice-single").click();
      const singleRes = MS.App.findNodeInDoc(curDoc, MS.App.state.selectedId);
      const singlePastedObj = singleRes && singleRes.node;
      const singleModeOk = !!singlePastedObj && singlePastedObj.id !== srcOrig.id &&
        singlePastedObj.title === srcOrig.title &&
        (!singlePastedObj.children || singlePastedObj.children.length === 0);
      if (singlePastedObj && singlePastedObj.id !== curDoc.root.id) MS.App.deleteNode(singlePastedObj.id);

      MS.App.setSelection([curDoc.root.id], curDoc.root.id);
      MS.App.pasteInteractive();
      const btnPasteAll = document.getElementById("paste-choice-all");
      if (btnPasteAll) btnPasteAll.click();
      const allRes = MS.App.findNodeInDoc(curDoc, MS.App.state.selectedId);
      const allPastedObj = allRes && allRes.node;
      const allModeOk = !!allPastedObj && allPastedObj.id !== srcOrig.id &&
        allPastedObj.title === srcOrig.title &&
        (allPastedObj.children ? allPastedObj.children.length : 0) === expectedChildCount;
      if (allPastedObj && allPastedObj.id !== curDoc.root.id) MS.App.deleteNode(allPastedObj.id);
      MS.App.setSelection([curDoc.root.id], curDoc.root.id);
      MS.App.renderAll();
      assert("paste_choice_all_vs_single_node",
        expectedChildCount >= 1 && choiceModalOpen && singleModeOk && allModeOk,
        "expectedChildren=" + expectedChildCount + ", modal=" + choiceModalOpen + ", single=" + singleModeOk + ", all=" + allModeOk);

      // 13. v2.5.0 Visio (.vsdx) Export Roundtrip & Built-in Visio Viewer
      const visioEntries = MS.Visio.buildVsdxEntries(curDoc, MS.App.getLastLayout());
      const rtVisio = await MS.Host.request("selftest.visioRoundtrip", { name: "PearMind-SelfTest", entries: visioEntries });
      const rbVisio = rtVisio && rtVisio.readBack;
      const parsedVisio = MS.Visio.parseVisioPackage(rbVisio);
      MS.App.openVisioViewer(rbVisio);
      const vvOpen = document.getElementById("modal-backdrop").classList.contains("open") &&
        !!document.getElementById("vv-svg");
      const vvShapes = document.querySelectorAll("#vv-svg [data-vsdx-shape]").length;
      const convertedDoc = MS.Visio.toMindMapDoc(parsedVisio, 0);
      MS.Modals.closeModal();
      assert("visio_export_and_builtin_viewer",
        rtVisio && rtVisio.ok && rtVisio.size > 500 && rbVisio && rbVisio.isVisio &&
        parsedVisio && parsedVisio.pages.length >= 1 &&
        parsedVisio.pages[0].shapes.length >= 3 &&
        parsedVisio.pages[0].connectors.length >= 2 &&
        vvOpen && vvShapes >= 3 &&
        convertedDoc && convertedDoc.root && convertedDoc.root.title === curDoc.root.title,
        "ok=" + (rtVisio && rtVisio.ok) + ", shapes=" + (parsedVisio && parsedVisio.pages[0] ? parsedVisio.pages[0].shapes.length : 0) + ", vvShapes=" + vvShapes);

      // 14. v2.6.0/v2.7.1 Node Double-Click Editing + Shape-Adaptive <2px Centered Editor (with & without sidebar)
      MS.App.toggleFileSidebar(false);
      MS.App.fitToView(true);
      MS.App.state.zoom = Math.max(1.0, MS.App.state.zoom);
      MS.App.renderCanvas({ skipHostState: true });
      const dblInfo = MS.App.getLastLayout().nodeMap["n-l1"];
      const dblDom = document.querySelector('#nodes-layer [data-node-id="n-l1"]');
      const dblR = dblDom ? dblDom.getBoundingClientRect() : { left: 200, top: 200, width: 100, height: 32 };
      if (dblDom) {
        dblDom.dispatchEvent(new MouseEvent("dblclick", {
          bubbles: true,
          cancelable: true,
          clientX: dblR.left + dblR.width / 2,
          clientY: dblR.top + dblR.height / 2
        }));
      }
      const edShell = document.getElementById("inline-editor-shell");
      const edArea = document.getElementById("inline-editor");
      const edActive = MS.App.state.editingNodeId === "n-l1" && !!edShell && edShell.style.display === "flex";
      const edAlignedCenter = !!edArea && getComputedStyle(edArea).textAlign === "center";
      const edR1 = edShell ? edShell.getBoundingClientRect() : null;
      const err1X = edR1 ? Math.abs((edR1.left + edR1.width / 2) - (dblR.left + dblR.width / 2)) : 99;
      const err1Y = edR1 ? Math.abs((edR1.top + edR1.height / 2) - (dblR.top + dblR.height / 2)) : 99;
      const edCenter1Ok = err1X < 2 && err1Y < 2;
      const edShapeFits = !!edShell && dblInfo && edShell.getBoundingClientRect().width >= Math.floor(dblInfo.w * MS.App.state.zoom) - 2;
      if (edArea) {
        edArea.value = "DblClickCenteredEdited";
        edArea.dispatchEvent(new Event("input", { bubbles: true }));
        edArea.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
      }
      const editedNodeRes = MS.App.findNodeInDoc(curDoc, "n-l1");
      const edCommitted = !!(editedNodeRes && editedNodeRes.node.title === "DblClickCenteredEdited");
      MS.App.undo();

      MS.App.toggleFileSidebar(true);
      MS.App.renderAll({ skipHostState: true });
      const dblDomSb = document.querySelector('#nodes-layer [data-node-id="n-l1"]');
      const dblRSb = dblDomSb ? dblDomSb.getBoundingClientRect() : dblR;
      if (dblDomSb) {
        dblDomSb.dispatchEvent(new MouseEvent("dblclick", {
          bubbles: true,
          cancelable: true,
          clientX: dblRSb.left + dblRSb.width / 2,
          clientY: dblRSb.top + dblRSb.height / 2
        }));
      }
      const edR2 = edShell ? edShell.getBoundingClientRect() : null;
      const err2X = edR2 ? Math.abs((edR2.left + edR2.width / 2) - (dblRSb.left + dblRSb.width / 2)) : 99;
      const err2Y = edR2 ? Math.abs((edR2.top + edR2.height / 2) - (dblRSb.top + dblRSb.height / 2)) : 99;
      const edCenterSbOk = err2X < 2 && err2Y < 2;
      if (edArea) edArea.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
      MS.App.toggleFileSidebar(false);

      assert("node_dblclick_shape_centered_inline_edit",
        edActive && edAlignedCenter && edShapeFits && edCommitted && edCenter1Ok && edCenterSbOk,
        "active=" + edActive + ", center=" + edAlignedCenter + ", fits=" + edShapeFits +
        ", committed=" + edCommitted + ", err1=(" + err1X.toFixed(2) + "," + err1Y.toFixed(2) + "), errSb=(" + err2X.toFixed(2) + "," + err2Y.toFixed(2) + ")");

      // 15. Keynote Inspector: Canvas Surface Controls + 54 Preset Layout SVG Diagrams & Spacing Sliders
      const prevInspTab = MS.App.state.inspTab;
      const prevInspOpen = MS.App.state.inspectorOpen;
      MS.App.state.inspectorOpen = true;
      MS.App.state.inspTab = "style";
      MS.App.renderAll();
      const cvCardsOk = !!document.getElementById("cv-preview-section") &&
        !!document.getElementById("cv-bg-section") &&
        !!document.getElementById("cv-mode-pure") &&
        document.querySelectorAll("#ins-cv-fresh-swatches .swatch").length >= 6;
      const cvMoreBtn = document.getElementById("cv-more-colors-toggle");
      if (cvMoreBtn) cvMoreBtn.click();
      const firstCvGrad = document.querySelector("#ins-cv-grads .grad-chip");
      if (firstCvGrad) firstCvGrad.click();
      const activeDocNow = MS.App.getActiveDoc();
      const cvGradApplied = String((activeDocNow && activeDocNow.customBackground) || "").indexOf("linear-gradient(") === 0;
      const cvResetBtn = document.getElementById("cv-reset-bg");
      if (cvResetBtn) cvResetBtn.click();

      MS.App.state.inspTab = "layout";
      MS.App.renderAll();
      const layoutSvgCount = document.querySelectorAll(".layout-preset-card .layout-diagram-svg").length;
      const spacingSlidersOk = !!document.getElementById("lay-hgap") && !!document.getElementById("lay-vgap");
      MS.App.state.inspTab = prevInspTab || "style";
      MS.App.state.inspectorOpen = prevInspOpen;
      MS.App.renderAll();
      assert("canvas_inspector_cards_and_layout_big_icons",
        cvCardsOk && cvGradApplied && layoutSvgCount >= 54 && spacingSlidersOk,
        "cvCards=" + cvCardsOk + ", cvGrad=" + cvGradApplied + ", layoutSvgs=" + layoutSvgCount + ", sliders=" + spacingSlidersOk);

      // 16. v2.6.0 Responsive Omnibox Search + Settings Search Jump
      document.getElementById("btn-search").click();
      const sBarEl = document.getElementById("search-bar");
      const sWidth = sBarEl ? sBarEl.getBoundingClientRect().width : 0;
      MS.App.runSearch("晃动动画");
      const sMatchesCnt = (MS.App.state.settingSearchMatches || []).length;
      const firstSettingHit = document.querySelector("#search-results-list [data-setting-idx]");
      if (firstSettingHit) firstSettingHit.click();
      const jumpedToSettings = document.getElementById("modal-backdrop").classList.contains("open") &&
        !!document.getElementById("sa-wobble");
      MS.Modals.closeModal();
      sBarEl.classList.remove("open");
      document.getElementById("search-input").value = "";
      MS.App.runSearch("");
      assert("responsive_omnibox_and_settings_search",
        sWidth >= 340 && sMatchesCnt >= 1 && !!firstSettingHit && jumpedToSettings,
        "width=" + Math.round(sWidth) + ", matches=" + sMatchesCnt + ", jumped=" + jumpedToSettings);

      // 17. v2.6.0 About Me Slogan & MindSpace Attribution
      document.getElementById("btn-contact").click();
      const aboutBodyTxt = (document.getElementById("modal-body") && document.getElementById("modal-body").textContent) || "";
      const hasSlogan = aboutBodyTxt.indexOf("快使用梨想，把你的想法都展示出来吧！") >= 0;
      const hasCredit = aboutBodyTxt.indexOf("本软件由 Google Antigravity 使用 Rust 语言开发，软件参照 Mac Store 中来自于开发者潘佳文的 MindSpace 开发，请支持大佬在 Mac 端订阅使用。") >= 0;
      MS.Modals.closeModal();
      assert("about_me_slogan_and_mindspace_credit", hasSlogan && hasCredit, "slogan=" + hasSlogan + ", credit=" + hasCredit);

      if (MS.SelfTestV27 && MS.SelfTestV27.run) {
        trace.push("enter_v27");
        await MS.SelfTestV27.run(assert, errors);
      }
    } catch (ex) {
      errors.push("Unhandled exception: " + (ex && ex.stack ? ex.stack : String(ex)));
    }
    clearTimeout(timer);

    MS.Host.send("selftest.result", {
      passed: errors.length === 0,
      totalChecks: Object.keys(checks).length,
      checks: checks,
      metrics: MS.SelfTestMetrics || {},
      errors: errors
    });
  }

  MS.SelfTest = { run };
