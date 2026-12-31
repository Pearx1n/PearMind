/* PearMind v2.9.0 Automated Feature Verification, Cold-Start & 1000-Node Soak Benchmark Engine */
const MS = (window.MS = window.MS || {});

  const nextRaf = () => new Promise((r) => requestAnimationFrame(r));
  const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));

  function countTreeNodes(root) {
    if (!root) return 0;
    let c = 0;
    const walk = (n) => {
      c += 1;
      const ch = n.children || [];
      for (let i = 0; i < ch.length; i++) walk(ch[i]);
    };
    walk(root);
    return c;
  }

  function buildSyntheticDoc(targetCount, titlePrefix) {
    const root = MS.IO.makeBasicNode(titlePrefix || "压测总览图");
    root.style = { fontSize: 18, bold: true };
    const flatIds = [root.id];
    const leafIds = [];
    const shapes = ["rounded", "pill", "sharp", "hexagon"];
    const branchCols = ["#ECFCCB", "#E0F2FE", "#FCE7F3", "#FEF3C7", "#EDE9FE"];

    let count = 1;
    let bIdx = 0;
    while (count < targetCount) {
      const l1 = MS.IO.makeBasicNode("核心分支-" + (++bIdx));
      l1.style = { fill: branchCols[bIdx % branchCols.length], shape: shapes[bIdx % shapes.length] };
      root.children.push(l1);
      flatIds.push(l1.id);
      count++;

      for (let j = 0; j < 11 && count < targetCount; j++) {
        const l2 = MS.IO.makeBasicNode("模块-" + bIdx + "." + (j + 1));
        l1.children.push(l2);
        flatIds.push(l2.id);
        count++;

        for (let k = 0; k < 8 && count < targetCount; k++) {
          const l3 = MS.IO.makeBasicNode("节点指标-" + count);
          if (k % 3 === 0) l3.edgeStyle = "straight";
          l2.children.push(l3);
          flatIds.push(l3.id);
          leafIds.push(l3.id);
          count++;
        }
      }
    }

    return {
      doc: {
        id: MS.IO.genId("doc"),
        title: titlePrefix || "压测总览图",
        layoutId: "classic-bezier",
        paletteId: "fresh-pear",
        layoutOverrides: {},
        defaultFontFamily: "",
        customBackground: "",
        showGrid: true,
        gridStyle: "dot",
        showMinimap: true,
        root,
        associations: [],
        summaries: []
      },
      totalNodes: count,
      leafIds,
      flatIds
    };
  }

  async function run(assert, errors) {
    const restoreDoc = MS.App.getActiveDoc();
    let tempDirs = [];
    try {
      // V27-1: DOMPurify 3.x + Modal/Tree/SVG XSS Sanitization (F-10, F-11)
      window.__xssTriggered = false;
      const purifyOk = !!(window.DOMPurify && String(window.DOMPurify.version || "").indexOf("3.") === 0);
      const dirtyHtml = MS.Sanitize.sanitizeHtml('<img src="x" onerror="window.__xssTriggered=true"><script>window.__xssTriggered=true;</script><span>正常内容</span>');
      const dirtyModal = MS.Sanitize.sanitizeModalHtml('<div style="position:fixed;color:#16A34A" onclick="window.__xssTriggered=true"><script>window.__xssTriggered=true</script>模态框正文</div>');
      const dirtySvg = MS.Sanitize.sanitizeSvg('<svg onload="window.__xssTriggered=true"><rect width="10" height="10"/></svg>');
      const badUrl = MS.Sanitize.sanitizeUrl("javascript:alert(1)");
      const hostBox = document.createElement("div");
      hostBox.style.display = "none";
      hostBox.innerHTML = dirtyHtml + dirtyModal + dirtySvg;
      document.body.appendChild(hostBox);
      await sleepMs(10);
      hostBox.remove();
      const xssMd = MS.IO.importByExtension(".md", "# <script>alert(1)</script>标题\n- <img onerror=alert(1)>子项", "xss.md");
      xssMd.root.note = '<img src="x" onerror="window.__xssTriggered=true">备注文本';
      xssMd.root.latex = '<script>window.__xssTriggered=true</script>E=mc^2';
      xssMd.associations = [{ id: "a-xss", from: xssMd.root.id, to: xssMd.root.children[0].id, label: '<svg onload="alert(1)">关联</svg>' }];
      xssMd.summaries = [{ id: "s-xss", parentId: xssMd.root.id, startIdx: 0, endIdx: 0, text: '<script>bad</script>汇总' }];
      MS.IO.sanitizeDocumentTree(xssMd);
      assert("v27_xss_sanitization",
        purifyOk && !window.__xssTriggered &&
        dirtyHtml.indexOf("<script") < 0 && dirtyHtml.indexOf("onerror") < 0 &&
        dirtyModal.indexOf("<script") < 0 && dirtyModal.indexOf("position") < 0 &&
        dirtySvg.indexOf("onload") < 0 && badUrl === "" &&
        xssMd.root.title.indexOf("<script") < 0 && xssMd.root.children[0].title.indexOf("onerror") < 0 &&
        xssMd.root.note.indexOf("onerror") < 0 && xssMd.root.latex.indexOf("<script") < 0 &&
        xssMd.associations[0].label.indexOf("onload") < 0 && xssMd.summaries[0].text.indexOf("<script") < 0,
        "purify=" + purifyOk + ", triggered=" + window.__xssTriggered);

      // V27-2: Keyed Incremental SVG Renderer & 100-Node Drag >= 50 FPS (Optimization 1)
      MS.App.state.isDraggingNode = false;
      MS.App.state.scheduler.pendingDegraded = false;
      MS.App.state.scheduler.effectiveDegraded = false;
      const built100 = buildSyntheticDoc(100, "100节点增效测试");
      MS.App.openDocInTab(built100.doc, null);
      await nextRaf();
      MS.App.state.scheduler.pendingDegraded = false;
      MS.App.state.scheduler.effectiveDegraded = false;
      MS.RendererStats.reset();
      const leaf1 = MS.App.findNodeInDoc(built100.doc, built100.leafIds[0]).node;
      leaf1.title = leaf1.title + "!";
      MS.App.renderAll({ skipHostState: true });
      const incRebuilds100 = MS.RendererStats.fullRebuilds;
      const incPatched100 = MS.RendererStats.lastPatchedNodes;
      const incOk = incRebuilds100 === 0 && incPatched100 === 1;

      const dragNode100 = built100.doc.root.children[0];
      let workTotalMs = 0;
      const tDragStart = performance.now();
      for (let f = 0; f < 30; f++) {
        dragNode100.dx = (dragNode100.dx || 0) + 2;
        dragNode100.dy = (dragNode100.dy || 0) + 1;
        const tW0 = performance.now();
        MS.App.renderCanvas({ skipHostState: true });
        workTotalMs += performance.now() - tW0;
        await nextRaf();
      }
      const wall100Ms = performance.now() - tDragStart;
      const avgWorkMs100 = workTotalMs / 30;
      const rafFps100 = (30 * 1000) / Math.max(1, wall100Ms);
      const capFps100 = 1000 / Math.max(0.1, avgWorkMs100);
      assert("v27_incremental_svg_and_100node_fps",
        incOk && capFps100 >= 50,
        "fullRebuilds=" + incRebuilds100 + ", patched=" + incPatched100 +
        ", avgWorkMs=" + avgWorkMs100.toFixed(2) + ", rafFps=" + rafFps100.toFixed(1));

      // V27-3: AutoSave ON by default + silent disk write (Optimization 3)
      const autoDefOn = MS.App.state.settings.autoSaveEnabled === true;
      const td1 = await MS.Host.request("selftest.tempDir", { action: "create" });
      if (td1 && td1.path) tempDirs.push(td1.path);
      const createdAuto = await MS.Host.request("fs.createFile", {
        folder: td1.path,
        name: "autosave-check.mind",
        content: MS.IO.toMindSpaceJson(MS.Templates[MS.Templates.length - 1].build())
      });
      const autoDoc = MS.IO.importByExtension(".mind", MS.IO.toMindSpaceJson(MS.Templates[MS.Templates.length - 1].build()), "autosave-check.mind");
      MS.App.openDocInTab(autoDoc, createdAuto.path);
      autoDoc.root.title = "PearMindAutoSaved270";
      MS.App.state.docs[MS.App.state.activeDocIdx].dirty = true;
      const savedSilentOk = await MS.App.saveActiveSilent();
      const rbAuto = await MS.Host.request("file.openPath", { path: createdAuto.path });
      assert("v27_autosave_default_and_silent_write",
        autoDefOn && savedSilentOk && rbAuto && rbAuto.content && rbAuto.content.indexOf("PearMindAutoSaved270") >= 0,
        "autoDef=" + autoDefOn + ", saved=" + savedSilentOk);

      // V27-4: state.json Startup Lifecycle (Requirement 2)
      await MS.Host.request("state.reset");
      const stBefore = await MS.Host.request("state.load");
      MS.Modals.openFirstLaunchModal("2.7.0", MS.App.state.changelogSection || "## [2.7.0]\n- 新版特性", () => {});
      const chgOpen = document.getElementById("modal-backdrop").classList.contains("open") &&
        !!document.getElementById("first-run-changelog") &&
        document.getElementById("first-run-changelog").textContent.length > 5;
      MS.Modals.closeModal();
      await MS.Host.request("state.save", {
        state: {
          lastRunVersion: "2.7.0",
          lastStartupChoice: "reopen",
          lastFilePath: createdAuto.path,
          fileName: "测试恢复页.mind",
          panX: 123, panY: -77, zoom: 1.2, selectedId: autoDoc.root.id
        }
      });
      const stAfter = await MS.Host.request("state.load");
      MS.Modals.openStartupChoiceModal(stAfter.localState, "reopen", () => {});
      const choiceOk = !!document.getElementById("st-choice-reopen") && !!document.getElementById("st-choice-new");
      MS.Modals.closeModal();
      await MS.Host.request("state.reset");
      const stCleared = await MS.Host.request("state.load");
      assert("v27_startup_state_json_lifecycle",
        !stBefore.hasStateFile && chgOpen && stAfter.hasStateFile &&
        stAfter.localState.panX === 123 && choiceOk && !stCleared.hasStateFile,
        "before=" + stBefore.hasStateFile + ", chg=" + chgOpen + ", after=" + stAfter.hasStateFile);

      // V27-5: Command Paste Modal 100 lines <1s, Chaotic Indent Errors & Ctrl+Z Undo (Requirement 3)
      const cmdLines = ["命令行总根"];
      for (let i = 0; i < 10; i++) {
        cmdLines.push("    章节-" + i);
        if (i === 2) {
          cmdLines.push("  混乱缩进错行"); // intentional dedent mismatch (indent 2 after 4 without 2 on stack)
          cmdLines.push("    -   ");        // intentional empty bullet
        }
        for (let j = 0; j < 9; j++) cmdLines.push("        子条目-" + i + "-" + j);
      }
      const cmdText = cmdLines.join("\n");
      const tCmd0 = performance.now();
      const parsedCmd = MS.CommandPaste.parseMindCommand(cmdText);
      const cmdParseMs = performance.now() - tCmd0;
      const beforeGenTitle = MS.App.getActiveDoc().root.title;
      document.getElementById("btn-cmd-paste").click();
      const cmdInp = document.getElementById("cmd-paste-input");
      if (cmdInp) {
        cmdInp.value = cmdText;
        cmdInp.dispatchEvent(new Event("input", { bubbles: true }));
      }
      const genBtn = document.querySelector("#modal-footer .primary-btn");
      if (genBtn) genBtn.click();
      const genCount = countTreeNodes(MS.App.getActiveDoc().root);
      MS.App.undo();
      const restoredAfterCmdUndo = MS.App.getActiveDoc().root.title === beforeGenTitle;
      const cleanIndent = MS.CommandPaste.parseMindCommand("总主题\n    分支1\n        子节点1.1\n    分支2");
      const cleanIndentOk = cleanIndent.errors.length === 0 && cleanIndent.nodeCount === 4;
      assert("v27_command_paste_100lines_errors_and_undo",
        cmdParseMs < 1000 && parsedCmd.nodeCount >= 100 && parsedCmd.errors.length >= 2 &&
        genCount >= 100 && restoredAfterCmdUndo && cleanIndentOk,
        "ms=" + cmdParseMs.toFixed(1) + ", parsed=" + parsedCmd.nodeCount + ", errs=" + parsedCmd.errors.length + ", gen=" + genCount + ", cleanOk=" + cleanIndentOk);

      // V27-6: Floating Scrollable Node Bar (<100ms, 6 items, popover controls, 800px scroll, hides on empty click)
      MS.App.openDocInTab(MS.Templates[0].build(), null);
      MS.App.fitToView(true);
      const tFb0 = performance.now();
      const targetEl = document.querySelector('#nodes-layer g[data-node-id="n-l1"]');
      const tRect = targetEl.getBoundingClientRect();
      targetEl.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: tRect.left + 8, clientY: tRect.top + 8 }));
      targetEl.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0, clientX: tRect.left + 8, clientY: tRect.top + 8 }));
      const fbElapsedMs = performance.now() - tFb0;
      const fbEl = document.getElementById("node-floating-bar");
      const colorPop = document.getElementById("fb-color-popover");
      const linePop = document.getElementById("fb-line-popover");
      const has6Items = !!fbEl && !!fbEl.querySelector("#fb-font-inc") && !!fbEl.querySelector("#fb-color-btn") &&
        !!fbEl.querySelector("#fb-line-btn") && !!fbEl.querySelector("#fb-copy") &&
        !!fbEl.querySelector("#fb-paste") && !!fbEl.querySelector("#fb-delete") &&
        !!document.getElementById("fb-text-picker");
      const lineBtn = fbEl && fbEl.querySelector("#fb-line-btn");
      if (lineBtn) lineBtn.click();
      const linePopOpened = !!(linePop && linePop.classList.contains("open"));
      const noneLineOpt = linePop && linePop.querySelector('[data-fb-line="none"]');
      if (noneLineOpt) noneLineOpt.click();
      const noLineApplied = MS.App.findNodeInDoc(MS.App.getActiveDoc(), "n-l1").node.edgeStyle === "none";
      const stageEl = document.getElementById("canvas-stage");
      const prevW = stageEl.style.width;
      stageEl.style.width = "800px";
      MS.App.renderAll({ skipHostState: true });
      const fbBox800 = fbEl.getBoundingClientRect();
      const overflowCss = getComputedStyle(fbEl).overflowX;
      stageEl.style.width = prevW;
      const cSvg = document.getElementById("mindmap-svg");
      const cR = cSvg.getBoundingClientRect();
      cSvg.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: cR.left + 6, clientY: cR.top + 6 }));
      cSvg.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0, clientX: cR.left + 6, clientY: cR.top + 6 }));
      const hidOnEmpty = !fbEl.classList.contains("open") && !(colorPop && colorPop.classList.contains("open")) &&
        !(linePop && linePop.classList.contains("open")) && MS.App.state.selectedId === "n-l1";
      assert("v27_floating_bar_speed_6items_scroll_hide",
        fbElapsedMs < 100 && has6Items && linePopOpened && noLineApplied && fbBox800.width <= 800 && overflowCss === "auto" && hidOnEmpty,
        "ms=" + fbElapsedMs.toFixed(1) + ", linePop=" + linePopOpened + ", w800=" + Math.round(fbBox800.width) + ", hid=" + hidOnEmpty);

      // V27-7: Typora Sidebar 100 .mind Files + Header Layout + Recycle Bin Delete + Unsaved Confirmation
      const td2 = await MS.Host.request("selftest.tempDir", { action: "create" });
      if (td2 && td2.path) tempDirs.push(td2.path);
      const sampleJson = MS.IO.toMindSpaceJson(MS.Templates[MS.Templates.length - 1].build());
      for (let batch = 0; batch < 100; batch += 25) {
        const proms = [];
        for (let k = batch; k < batch + 25; k++) {
          proms.push(MS.Host.request("fs.createFile", { folder: td2.path, name: "note-" + k + ".mind", content: sampleJson }));
        }
        await Promise.all(proms);
      }
      MS.App.state.currentFolder = td2.path;
      const tFs0 = performance.now();
      MS.App.toggleFileSidebar(true);
      const lsRes = await MS.Host.request("fs.listDir", { folder: td2.path });
      MS.App.state.folderFiles = (lsRes && lsRes.files) || [];
      MS.App.renderAll({ skipHostState: true });
      const fsLoadMs = performance.now() - tFs0;
      const fsInp = document.getElementById("fs-search-inp");
      const searchPlaceholderOk = !!fsInp && fsInp.placeholder === "输入要查找的内容";
      const fsBtnsSingleLine = ["#fs-new-btn", "#fs-pick-btn", "#fs-pin-btn", "#fs-hide-btn"].every((sel) => {
        const b = document.querySelector(sel);
        return b && b.getBoundingClientRect().height <= 38;
      });
      if (fsInp) {
        fsInp.value = "note-99";
        fsInp.dispatchEvent(new Event("input", { bubbles: true }));
      }
      const filteredRows = document.querySelectorAll("#fs-scroll-list [data-sidebar-file]").length;
      if (fsInp) { fsInp.value = ""; fsInp.dispatchEvent(new Event("input", { bubbles: true })); }
      MS.App.state.docs[MS.App.state.activeDocIdx].dirty = true;
      const firstFileBtn = document.querySelector("#fs-scroll-list [data-sidebar-file]");
      let unsavedGuardTriggered = false;
      if (firstFileBtn) {
        firstFileBtn.click();
        await sleepMs(40);
        unsavedGuardTriggered = !!document.getElementById("unsaved-cancel") && !!document.getElementById("unsaved-save");
        if (document.getElementById("unsaved-cancel")) document.getElementById("unsaved-cancel").click();
      }
      MS.App.state.docs[MS.App.state.activeDocIdx].dirty = false;
      const delTargetPath = MS.App.state.folderFiles[0] && MS.App.state.folderFiles[0].path;
      const fsHierarchyOk = !!document.querySelector("#fs-scroll-list .fs-sec-title .fs-sec-count") &&
        !!document.querySelector("#fs-scroll-list .fs-item.is-file .fs-item-ico");
      const delRes = delTargetPath ? await MS.Host.request("fs.deleteFile", { path: delTargetPath }) : null;
      const recycleDeletedOk = !!(delRes && delRes.recycleBin === true);
      MS.App.toggleFileSidebar(false);
      assert("v27_typora_sidebar_100files_and_guard",
        MS.App.state.folderFiles.length === 100 && fsLoadMs < 2500 && searchPlaceholderOk && fsBtnsSingleLine &&
        filteredRows === 1 && unsavedGuardTriggered && recycleDeletedOk && fsHierarchyOk,
        "count=" + MS.App.state.folderFiles.length + ", ms=" + fsLoadMs.toFixed(0) + ", ph=" + searchPlaceholderOk +
        ", btnsOk=" + fsBtnsSingleLine + ", filtered=" + filteredRows + ", recycle=" + recycleDeletedOk + ", hier=" + fsHierarchyOk);

      // V27-8: Hardware Scheduler Mode Transitions & Drag-Lock IPC + Degradation Lock (Requirement 6)
      await MS.Host.request("scheduler.setMode", { mode: "performance" });
      await MS.Host.request("scheduler.setMode", { mode: "powersave" });
      await MS.Host.request("scheduler.setMode", { mode: "balanced" });
      const stSched = await MS.Host.request("scheduler.getStatus");
      const logsStr = (stSched && Array.isArray(stSched.logs) ? stSched.logs : []).join("\n");
      const dragOn = await MS.Host.request("scheduler.setDragging", { dragging: true });
      MS.App.state.scheduler.pendingDegraded = false;
      MS.App.state.scheduler.effectiveDegraded = false;
      MS.App.state.isDraggingNode = true;
      const simHigh = await MS.Host.request("scheduler.simulateHighLoad", { cpuPercent: 95 });
      await sleepMs(60);
      const lockedDuringDrag = simHigh && simHigh.degraded === true && MS.App.state.scheduler.effectiveDegraded === false;
      MS.App.state.isDraggingNode = false;
      const dragOff = await MS.Host.request("scheduler.setDragging", { dragging: false });
      window.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
      if (MS.App.state.scheduler.pendingDegraded) MS.App.state.scheduler.effectiveDegraded = MS.App.state.scheduler.pendingDegraded;
      await MS.Host.request("scheduler.simulateHighLoad", { cpuPercent: null });
      MS.App.state.scheduler.pendingDegraded = false;
      MS.App.state.scheduler.effectiveDegraded = false;
      assert("v27_hardware_scheduler_modes_and_drag_lock",
        logsStr.indexOf("mode_switch") >= 0 && lockedDuringDrag && dragOn.dragging === true && dragOff.dragging === false,
        "lockedDuringDrag=" + lockedDuringDrag);

      // V27-9: >=50 Undo Steps Status Pill, Ctrl+/ Shortcuts Modal & Compare Pane
      MS.App.openDocInTab(MS.Templates[MS.Templates.length - 1].build(), null);
      const uDoc = MS.App.getActiveDoc();
      for (let u = 0; u < 52; u++) {
        uDoc.root.title = "步骤_" + u;
        MS.App.state.docs[MS.App.state.activeDocIdx].undo.push({
          label: "修改名称_" + u,
          snapshot: JSON.parse(JSON.stringify(uDoc))
        });
      }
      MS.App.renderAll({ skipHostState: true });
      const pillEl9 = document.getElementById("undo-status-label");
      const pillTxt = (pillEl9 && pillEl9.textContent) || "";
      const pillTitle = (pillEl9 && pillEl9.title) || "";
      let undo50Ok = true;
      for (let u = 0; u < 50; u++) { if (!MS.App.undo()) { undo50Ok = false; break; } }
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "/", ctrlKey: true, bubbles: true }));
      const shortcutModalOk = document.getElementById("modal-backdrop").classList.contains("open") &&
        (document.getElementById("modal-body").textContent || "").indexOf("Ctrl+Shift+V") >= 0;
      MS.Modals.closeModal();
      MS.App.toggleComparePane(true);
      const cmpOk = document.getElementById("compare-pane").classList.contains("open") &&
        document.querySelectorAll("#compare-svg g").length >= 1;
      MS.App.toggleComparePane(false);
      assert("v27_undo50_shortcuts_modal_and_compare",
        pillTxt.indexOf("/30") > 0 && pillTitle.indexOf("可撤销：") === 0 && undo50Ok && shortcutModalOk && cmpOk,
        "pill=" + pillTxt + ", undo50=" + undo50Ok + ", cmp=" + cmpOk);

      // V27-10: v2.7.1 Font Apply, One-Click Palette Override Clear, 50/50 Split Click-to-Edit, Dark Mode & 800px Width
      const prevThemeMode = MS.App.state.settings.uiThemeMode;
      const prevTabMode = MS.App.state.inspTab;
      const cmpDoc = MS.Templates[0].build();
      cmpDoc.root.title = "对照分屏副图";
      MS.App.openDocInTab(cmpDoc, null);
      const idxB = MS.App.state.activeDocIdx;
      MS.App.openDocInTab(MS.Templates[MS.Templates.length - 1].build(), null);
      const idxA = MS.App.state.activeDocIdx;
      MS.App.openSettingsModalTo("general");
      const sgFont = document.getElementById("sg-quick-font");
      if (sgFont) {
        sgFont.value = "Smiley Sans";
        sgFont.dispatchEvent(new Event("change", { bubbles: true }));
      }
      const fontAppliedOk = MS.App.getActiveDoc().defaultFontFamily === "Smiley Sans";
      if (sgFont) {
        sgFont.value = "";
        sgFont.dispatchEvent(new Event("change", { bubbles: true }));
      }
      MS.Modals.closeModal();
      MS.App.state.settings.defaultFontFamily = "";

      const activeDocPal = MS.App.getActiveDoc();
      activeDocPal.root.children[0].style = activeDocPal.root.children[0].style || {};
      activeDocPal.root.children[0].style.fill = "#FF0000";
      MS.App.state.inspTab = "palette";
      MS.App.renderAll({ skipHostState: true });
      const palCard = document.querySelector('[data-palette-id]:not(.active)');
      if (palCard) palCard.click();
      const palOverrideCleared = !(activeDocPal.root.children[0].style && activeDocPal.root.children[0].style.fill);

      MS.App.state.compareDocIdx = idxB;
      MS.App.toggleComparePane(true);
      const swapBefore = MS.App.state.activeDocIdx;
      MS.App.activateDocFromSplit(idxB, null);
      const splitSwappedOk = MS.App.state.activeDocIdx === idxB && swapBefore === idxA &&
        !!document.getElementById("main-workspace")?.classList.contains("compare-swap");
      MS.App.toggleComparePane(false);

      MS.App.state.settings.uiThemeMode = "dark";
      MS.App.renderAll({ skipHostState: true });
      const darkAppliedOk = document.body.classList.contains("theme-dark");
      MS.App.state.settings.uiThemeMode = prevThemeMode || "system";
      MS.App.state.inspTab = prevTabMode || "style";
      MS.App.renderAll({ skipHostState: true });
      const noHorizontalOverflow = document.documentElement.scrollWidth <= window.innerWidth + 2;
      assert("v271_ui_fixes_and_split_edit",
        fontAppliedOk && palOverrideCleared && splitSwappedOk && darkAppliedOk && noHorizontalOverflow,
        "font=" + fontAppliedOk + ", palClear=" + palOverrideCleared + ", split=" + splitSwappedOk +
        ", dark=" + darkAppliedOk + ", overflow=" + noHorizontalOverflow);

      // V27-11: Node Font Persistence After mouseleave (Floating Bar + Inspector)
      const fDoc = MS.App.getActiveDoc();
      MS.App.setSelection(["n-l1"], "n-l1");
      MS.App.renderAll({ skipHostState: true });
      const fbNodeDom = document.querySelector('#nodes-layer g[data-node-id="n-l1"]');
      const fbNodeRect = fbNodeDom ? fbNodeDom.getBoundingClientRect() : { left: 100, top: 100 };
      if (fbNodeDom) {
        fbNodeDom.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: fbNodeRect.left + 8, clientY: fbNodeRect.top + 8 }));
        fbNodeDom.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0, clientX: fbNodeRect.left + 8, clientY: fbNodeRect.top + 8 }));
      }
      const fbFontBtn = document.getElementById("fb-font-btn");
      if (fbFontBtn) fbFontBtn.click();
      const fbFontPop = document.getElementById("fb-font-popover");
      const fbKaitiOpt = document.querySelector('#fb-font-list [data-fb-font-val="KaiTi"]');
      if (fbKaitiOpt) fbKaitiOpt.click();
      const domCnt = document.querySelectorAll('#nodes-layer [data-node-id="n-l1"]').length;
      const fbFontList = document.getElementById("fb-font-list");
      if (fbFontList) fbFontList.dispatchEvent(new MouseEvent("mouseleave", { bubbles: false }));
      const svgFontAfterFb = (document.querySelector('#nodes-layer [data-node-id="n-l1"] .node-title-text')?.getAttribute("font-family")) || "";
      const fbCommitOk = !!(fbFontPop && MS.App.findNodeInDoc(fDoc, "n-l1")?.node?.style?.fontFamily === "KaiTi" && svgFontAfterFb.indexOf("KaiTi") >= 0);

      MS.App.state.inspTab = "text";
      MS.App.state.inspectorOpen = true;
      MS.App.renderAll({ skipHostState: true });
      const stTrig = document.getElementById("st-font-trigger");
      if (stTrig) stTrig.click();
      const stListBeforeClick = document.getElementById("st-font-list");
      const stSimSunOpt = document.querySelector('#st-font-list [data-font-val="SimSun"]');
      if (stSimSunOpt) stSimSunOpt.click();
      if (stListBeforeClick) stListBeforeClick.dispatchEvent(new MouseEvent("mouseleave", { bubbles: false }));
      const svgFontAfterSt = (document.querySelector('#nodes-layer [data-node-id="n-l1"] .node-title-text')?.getAttribute("font-family")) || "";
      const stCommitOk = !!(MS.App.findNodeInDoc(fDoc, "n-l1")?.node?.style?.fontFamily === "SimSun" && svgFontAfterSt.indexOf("SimSun") >= 0);
      const resetFontTarget = MS.App.findNodeInDoc(fDoc, "n-l1");
      if (resetFontTarget && resetFontTarget.node && resetFontTarget.node.style) delete resetFontTarget.node.style.fontFamily;
      MS.App.renderAll({ skipHostState: true });
      assert("v27_node_font_commit_persists", fbCommitOk && stCommitOk && domCnt === 1,
        "fbOk=" + fbCommitOk + ", stOk=" + stCommitOk + ", domCnt=" + domCnt + ", fbSvg=" + svgFontAfterFb + ", stSvg=" + svgFontAfterSt);

      // V27-12: Settings Menu Reachability, Zero-Jump Tab Stability & Performance Tab Zero Horizontal Overflow
      const docMenuTrig = document.getElementById("doc-menu-trigger");
      if (docMenuTrig) docMenuTrig.click();
      const topSetBtn = document.getElementById("btn-settings");
      const topSetR = topSetBtn ? topSetBtn.getBoundingClientRect() : null;
      const setEntriesVisible = !!(topSetR && topSetR.width > 0 && topSetR.right <= window.innerWidth + 1);
      if (docMenuTrig) docMenuTrig.click();
      MS.App.openSettingsModalTo("general");
      await nextRaf();
      const dlgEl = document.querySelector(".modal-dialog");
      const genTop = dlgEl ? dlgEl.offsetTop : -1;
      const genH = dlgEl ? dlgEl.offsetHeight : -1;
      const perfTabBtn = document.querySelector('[data-set-tab="performance"]');
      if (perfTabBtn) perfTabBtn.click();
      await nextRaf();
      const perfTop = dlgEl ? dlgEl.offsetTop : -2;
      const perfH = dlgEl ? dlgEl.offsetHeight : -2;
      const settingsStablePos = genH > 300 && Math.abs(genTop - perfTop) <= 1 && Math.abs(genH - perfH) <= 1;
      const setContentEl = document.getElementById("set-content");
      const spModeEl = document.getElementById("sp-perf-mode");
      const noSetOverflow = !!(setContentEl && setContentEl.clientWidth > 200 &&
        setContentEl.scrollWidth <= setContentEl.clientWidth + 2 &&
        spModeEl && dlgEl && spModeEl.getBoundingClientRect().right <= dlgEl.getBoundingClientRect().right + 1);
      MS.Modals.closeModal();
      assert("v271_settings_always_visible_and_perf_overflow", setEntriesVisible && settingsStablePos && noSetOverflow,
        "menuEntry=" + setEntriesVisible + ", stablePos=" + settingsStablePos +
        " (gen=" + genTop + "/" + genH + ", perf=" + perfTop + "/" + perfH + "), noOverflow=" + noSetOverflow +
        ", cw=" + (setContentEl && setContentEl.clientWidth) + ", sw=" + (setContentEl && setContentEl.scrollWidth));

      // V27-13: v2.7.2 Undo Limit (10/30/50, Default 30) & History Panel, Window Zoom IPC & UI Font Size
      const origV272Settings = JSON.parse(JSON.stringify(MS.App.state.settings));
      try {
        MS.App.state.settings.uiFontSize = 14;
        MS.App.state.settings.windowZoomPercent = 100;
        MS.App.applySettingsToDom();
        delete MS.App.state.settings.undoHistoryLimit;
        const defaultLimIs30 = MS.App.getUndoLimit() === 30;
        MS.App.state.settings.undoHistoryLimit = 30;

        MS.App.openDocInTab(MS.Templates[MS.Templates.length - 1].build(), null);
        const d272 = MS.App.getActiveDoc();
        const e272 = MS.App.state.docs[MS.App.state.activeDocIdx];
        for (let i = 0; i < 35; i++) {
          MS.App.recordUndo("变更_" + i);
          d272.root.title = "节点_" + i;
        }
        const cap30Ok = e272.undo.length === 30;
        const pill30Txt = (document.getElementById("undo-status-label") && document.getElementById("undo-status-label").textContent) || "";

        document.getElementById("undo-status-label").click();
        await nextRaf();
        const histModalRows30 = document.querySelectorAll("#modal-body .undo-history-item").length;
        const step3Btn = document.querySelector('#modal-body [data-undo-steps="3"]');
        if (step3Btn) step3Btn.click();
        await nextRaf();
        const afterUndoDoc = MS.App.getActiveDoc();
        const multiUndoOk = e272.undo.length === 27 && !!(afterUndoDoc && afterUndoDoc.root && afterUndoDoc.root.title === "节点_31");

        MS.App.openSettingsModalTo("general");
        const sgUndoSel = document.getElementById("sg-undo-limit");
        if (sgUndoSel) { sgUndoSel.value = "10"; sgUndoSel.dispatchEvent(new Event("change", { bubbles: true })); }
        document.querySelector("#modal-footer .primary-btn").click();
        await nextRaf();
        const trim10Ok = MS.App.getUndoLimit() === 10 && e272.undo.length === 10;

        MS.App.openSettingsModalTo("general");
        const sgUndoSel2 = document.getElementById("sg-undo-limit");
        if (sgUndoSel2) { sgUndoSel2.value = "50"; sgUndoSel2.dispatchEvent(new Event("change", { bubbles: true })); }
        document.querySelector("#modal-footer .primary-btn").click();
        await nextRaf();
        for (let i = 0; i < 55; i++) {
          MS.App.recordUndo("扩展_" + i);
          MS.App.getActiveDoc().root.title = "扩展_" + i;
        }
        const cap50Ok = e272.undo.length === 50;
        document.getElementById("undo-status-label").click();
        await nextRaf();
        const histModalRows50 = document.querySelectorAll("#modal-body .undo-history-item").length;
        MS.Modals.closeModal();

        const z115 = await MS.Host.request("window.setZoom", { percent: 115 });
        const z100 = await MS.Host.request("window.setZoom", { percent: 100 });
        const zoomIpcOk = !!(z115 && z115.ok && Math.round(z115.percent) === 115 && z100 && z100.ok && Math.round(z100.percent) === 100);

        MS.App.openSettingsModalTo("general");
        const sgFs = document.getElementById("sg-ui-font-size");
        if (sgFs) { sgFs.value = "16"; sgFs.dispatchEvent(new Event("change", { bubbles: true })); }
        await nextRaf();
        const rootCs = getComputedStyle(document.documentElement);
        const fs16Var = rootCs.getPropertyValue("--ms-ui-font-size").trim();
        const delta16Var = rootCs.getPropertyValue("--ms-font-delta").trim();
        const setBodyEl = document.getElementById("set-content");
        const fs16NoOverflow = !!(setBodyEl && setBodyEl.scrollWidth <= setBodyEl.clientWidth + 2);
        if (sgFs) { sgFs.value = "12"; sgFs.dispatchEvent(new Event("change", { bubbles: true })); }
        await nextRaf();
        const fs12Var = rootCs.getPropertyValue("--ms-ui-font-size").trim();
        document.querySelector("#modal-footer .secondary-btn").click();
        await nextRaf();
        const fsRevertVar = getComputedStyle(document.documentElement).getPropertyValue("--ms-ui-font-size").trim();

        MS.App.runSearch("撤销历史");
        const searchUndoHit = (MS.App.state.settingSearchMatches || []).some((m) => m.ctrlId === "sg-undo-limit");
        MS.App.runSearch("全局窗口缩放");
        const searchZoomHit = (MS.App.state.settingSearchMatches || []).some((m) => m.ctrlId === "sg-window-zoom");
        MS.App.runSearch("软件页面界面字号");
        const searchFontHit = (MS.App.state.settingSearchMatches || []).some((m) => m.ctrlId === "sg-ui-font-size");
        MS.App.runSearch("");

        assert("v272_undo_limit_window_zoom_and_ui_font_size",
          defaultLimIs30 && cap30Ok && pill30Txt === "30/30" &&
          histModalRows30 === 30 && multiUndoOk && trim10Ok && cap50Ok && histModalRows50 === 50 &&
          zoomIpcOk && fs16Var === "16px" && delta16Var === "2px" && fs16NoOverflow &&
          fs12Var === "12px" && fsRevertVar === "14px" && searchUndoHit && searchZoomHit && searchFontHit,
          "def30=" + defaultLimIs30 + ", cap30=" + cap30Ok + ", pill=" + pill30Txt +
          ", rows30=" + histModalRows30 + ", multi=" + multiUndoOk + ", trim10=" + trim10Ok +
          ", cap50=" + cap50Ok + ", rows50=" + histModalRows50 + ", zoomOk=" + zoomIpcOk +
          ", fs16=" + fs16Var + ", ov16=" + fs16NoOverflow + ", fs12=" + fs12Var + ", rev=" + fsRevertVar +
          ", srch=" + searchUndoHit + "/" + searchZoomHit + "/" + searchFontHit);
        // V29-1: Liquid Glass Canvas-First UI, Document Library, Pure-White Toggle, Root Pear Toggle, Hardware Degradation & Panel-Deducted 50/50 Split
      MS.App.state.inspectorOpen = true;
      MS.App.toggleComparePane(true);
      await nextRaf();
      const mainR2 = document.getElementById("canvas-stage").getBoundingClientRect();
      const cmpR2 = document.getElementById("compare-pane").getBoundingClientRect();
      const splitPanelDeductOk = mainR2.width > 160 && cmpR2.width > 160 && Math.abs(mainR2.width - cmpR2.width) <= 6;
      MS.App.toggleComparePane(false);
      MS.App.state.inspectorOpen = false;
      MS.App.renderAll({ skipHostState: true });

      const lgDoc = MS.App.getActiveDoc();
      lgDoc.pureWhiteCanvas = true;
      MS.App.renderCanvas({ skipHostState: true });
      const pureWhiteOk = document.getElementById("canvas-stage").classList.contains("pure-white-canvas");
      lgDoc.pureWhiteCanvas = false;
      MS.App.renderCanvas({ skipHostState: true });

      MS.App.state.scheduler.effectiveDegraded = true;
      MS.App.renderCanvas({ skipHostState: true });
      const degradedClassOk = document.body.classList.contains("perf-degraded");
      MS.App.state.scheduler.effectiveDegraded = false;
      MS.App.renderCanvas({ skipHostState: true });

      MS.App.openDocumentLibrary("templates");
      await nextRaf();
      const libOpenOk = document.getElementById("doc-library-overlay").classList.contains("open");
      const libCardCount = document.querySelectorAll("#lib-grid .lib-card").length;
      const libSvgCount = document.querySelectorAll("#lib-grid .lib-card-thumb svg").length;
      MS.App.closeDocumentLibrary();
      assert("v29_liquid_glass_ui_and_doc_library",
        splitPanelDeductOk && pureWhiteOk && degradedClassOk && libOpenOk && libCardCount >= 11 && libSvgCount >= 11,
        "splitDeduct=" + splitPanelDeductOk + ", pureW=" + pureWhiteOk + ", deg=" + degradedClassOk +
        ", libOpen=" + libOpenOk + ", cards=" + libCardCount + ", svgs=" + libSvgCount);
    } finally {
        MS.Modals.closeModal();
        MS.App.state.settings = origV272Settings;
        MS.App.applySettingsToDom();
        MS.App.trimUndoStacks();
        try { await MS.Host.request("window.setZoom", { percent: 100 }); } catch (_) {}
      }

      // V28-1: Tauri 2.x Cold-Start < 1.5s & 1000-Node Incremental Performance + RSS Delta
      const bootMs = MS.App.state.bootElapsedMs || 0;
      const coldStartOk = bootMs > 0 && bootMs < 1500;
      MS.App.state.isDraggingNode = false;
      MS.App.state.scheduler.pendingDegraded = false;
      MS.App.state.scheduler.effectiveDegraded = false;
      const schedBefore1k = await MS.Host.request("scheduler.getStatus");
      const rssBefore = Number((schedBefore1k && schedBefore1k.appRssMb) || 0);
      const tBuild1k0 = performance.now();
      const built1k = buildSyntheticDoc(1000, "千节点Tauri性能验收");
      const nodeCnt1k = countTreeNodes(built1k.doc.root);
      const tLoad1k0 = performance.now();
      MS.App.openDocInTab(built1k.doc, null);
      await nextRaf();
      const load1kMs = performance.now() - tLoad1k0;
      const schedAfter1k = await MS.Host.request("scheduler.getStatus");
      const rssAfter = Number((schedAfter1k && schedAfter1k.appRssMb) || 0);

      MS.App.state.scheduler.pendingDegraded = false;
      MS.App.state.scheduler.effectiveDegraded = false;
      MS.RendererStats.reset();
      const leaf1k = MS.App.findNodeInDoc(built1k.doc, built1k.leafIds[0]).node;
      leaf1k.title = leaf1k.title + "!";
      MS.App.renderAll({ skipHostState: true });
      const inc1kRebuilds = MS.RendererStats.fullRebuilds;
      const inc1kPatched = MS.RendererStats.lastPatchedNodes;
      const inc1kOk = inc1kRebuilds === 0 && inc1kPatched === 1;

      let work1kTotalMs = 0;
      for (let f = 0; f < 15; f++) {
        MS.App.state.panX += 4;
        const tw0 = performance.now();
        MS.App.renderCanvas({ skipHostState: true });
        work1kTotalMs += performance.now() - tw0;
        await nextRaf();
      }
      const avgWork1kMs = work1kTotalMs / 15;
      if (MS.SelfTestMetrics) {
        MS.SelfTestMetrics.bootElapsedMs = bootMs;
        MS.SelfTestMetrics.nodes1000 = nodeCnt1k;
        MS.SelfTestMetrics.build1000Ms = Math.round(performance.now() - tBuild1k0 - load1kMs);
        MS.SelfTestMetrics.load1000Ms = Math.round(load1kMs);
        MS.SelfTestMetrics.avgWork1000Ms = Number(avgWork1kMs.toFixed(2));
        MS.SelfTestMetrics.fullRebuilds1000 = inc1kRebuilds;
        MS.SelfTestMetrics.patched1000 = inc1kPatched;
        MS.SelfTestMetrics.rssBefore1000Mb = rssBefore;
        MS.SelfTestMetrics.rssAfter1000Mb = rssAfter;
        MS.SelfTestMetrics.rssDelta1000Mb = Number((rssAfter - rssBefore).toFixed(2));
      }
      assert("v28_tauri_cold_start_and_1000node_perf",
        coldStartOk && nodeCnt1k >= 1000 && load1kMs < 2500 && inc1kOk && avgWork1kMs < 60,
        "bootMs=" + bootMs + ", nodes=" + nodeCnt1k + ", loadMs=" + Math.round(load1kMs) +
        ", fullRebuilds=" + inc1kRebuilds + ", patched=" + inc1kPatched +
        ", avgWorkMs=" + avgWork1kMs.toFixed(2));

      // V29-0: Modal Key Isolation, No-Arg Visio Preview, 50/50 Compare Split, Hidden Uncollapsed Carets & Outline Search
      MS.App.openDocInTab(MS.Templates[0].build(), null);
      await nextRaf();
      const docV290 = MS.App.getActiveDoc();
      const baseChildrenCnt = docV290.root.children.length;
      document.getElementById("btn-export").click();
      await nextRaf();
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
      const modalTabNoLeak = docV290.root.children.length === baseChildrenCnt;
      MS.Modals.closeModal();

      MS.App.openVisioViewer();
      await nextRaf();
      const visioBtnPreviewOk = document.getElementById("modal-backdrop").classList.contains("open") &&
        document.querySelectorAll("#vv-svg [data-vsdx-shape]").length >= 3;
      MS.Modals.closeModal();

      MS.App.openDocInTab(MS.Templates[0].build(), null);
      MS.App.toggleComparePane(true);
      await nextRaf();
      const mainR = document.getElementById("canvas-stage").getBoundingClientRect();
      const cmpR = document.getElementById("compare-pane").getBoundingClientRect();
      const splitEvenOk = mainR.width > 200 && cmpR.width > 200 && Math.abs(mainR.width - cmpR.width) <= 6;
      MS.App.toggleComparePane(false);

      MS.App.updateToolbarResponsiveLayout();
      const catBtnsOk = Array.from(document.querySelectorAll(".tb-group:not(.is-collapsed) > .tb-cat-btn"))
        .every((b) => getComputedStyle(b).display === "none");

      const prevViewMode = MS.App.state.viewMode;
      document.getElementById("mode-outline").click();
      await nextRaf();
      document.getElementById("btn-search").click();
      await nextRaf();
      const sbR = document.getElementById("search-bar").getBoundingClientRect();
      const outlineSearchVisible = document.getElementById("search-bar").classList.contains("open") && sbR.width > 200 && sbR.height > 30;
      document.getElementById("btn-search-close").click();
      if (prevViewMode === "mind") document.getElementById("mode-mind").click();

      assert("v290_reliability_modal_visio_compare_and_menus",
        modalTabNoLeak && visioBtnPreviewOk && splitEvenOk && catBtnsOk && outlineSearchVisible,
        "modalNoLeak=" + modalTabNoLeak + ", visioPreview=" + visioBtnPreviewOk +
        ", splitW=(" + Math.round(mainR.width) + "," + Math.round(cmpR.width) + "), catHidden=" + catBtnsOk +
        ", outlineSearch=" + outlineSearchVisible);
      // V29-1: Liquid Glass Canvas-First UI, Document Library, Pure-White Toggle, Root Pear Toggle, Hardware Degradation & Panel-Deducted 50/50 Split
      MS.App.state.inspectorOpen = true;
      MS.App.toggleComparePane(true);
      await nextRaf();
      const mainR2 = document.getElementById("canvas-stage").getBoundingClientRect();
      const cmpR2 = document.getElementById("compare-pane").getBoundingClientRect();
      const splitPanelDeductOk = mainR2.width > 160 && cmpR2.width > 160 && Math.abs(mainR2.width - cmpR2.width) <= 6;
      MS.App.toggleComparePane(false);
      MS.App.state.inspectorOpen = false;
      MS.App.renderAll({ skipHostState: true });

      const lgDoc = MS.App.getActiveDoc();
      lgDoc.pureWhiteCanvas = true;
      MS.App.renderCanvas({ skipHostState: true });
      const pureWhiteOk = document.getElementById("canvas-stage").classList.contains("pure-white-canvas");
      lgDoc.pureWhiteCanvas = false;
      MS.App.renderCanvas({ skipHostState: true });

      MS.App.state.scheduler.effectiveDegraded = true;
      MS.App.renderCanvas({ skipHostState: true });
      const degradedClassOk = document.body.classList.contains("perf-degraded");
      MS.App.state.scheduler.effectiveDegraded = false;
      MS.App.renderCanvas({ skipHostState: true });

      MS.App.openDocumentLibrary("templates");
      await nextRaf();
      const libOpenOk = document.getElementById("doc-library-overlay").classList.contains("open");
      const libCardCount = document.querySelectorAll("#lib-grid .lib-card").length;
      const libSvgCount = document.querySelectorAll("#lib-grid .lib-card-thumb svg").length;
      MS.App.closeDocumentLibrary();
      assert("v29_liquid_glass_ui_and_doc_library",
        splitPanelDeductOk && pureWhiteOk && degradedClassOk && libOpenOk && libCardCount >= 11 && libSvgCount >= 11,
        "splitDeduct=" + splitPanelDeductOk + ", pureW=" + pureWhiteOk + ", deg=" + degradedClassOk +
        ", libOpen=" + libOpenOk + ", cards=" + libCardCount + ", svgs=" + libSvgCount);
    } finally {
      for (const td of tempDirs) {
        try { await MS.Host.request("selftest.tempDir", { action: "cleanup", path: td }); } catch (_) {}
      }
      if (restoreDoc) MS.App.openDocInTab(restoreDoc, null);
    }
  }

  export { run };
  MS.SelfTestV27 = { run };
